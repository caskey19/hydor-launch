import * as THREE from 'three';
import { DIM, decalMats, createBottle } from './bottle.js';
import { makeStudioEnvironment, makeBackdrop, fitBackdrop, addStudioLights } from './studio.js';

/* ------------------------------------------------------------------
   Pack images for the shop and cart, rendered once from the same 3D
   bottle in a short-lived second WebGL context, then released.
   ------------------------------------------------------------------ */

// Bottles stand in a shallow arc with no bottle hidden behind another: a clear bottle
// cannot refract another transmissive bottle in real-time WebGL, so overlap looks wrong.
// The pack count itself is shown as a label on the image.
// One clean bottle portrait; pack sizes are shown as a typographic card in the page,
// since Hydor has no official case packaging to depict.
const LAYOUTS = {
  hero: { n: 1, elev: 0.05 },
};

function setDecalsForCamera(root, camera) {
  const n = new THREE.Vector3(), p = new THREE.Vector3(), cpos = new THREE.Vector3();
  camera.getWorldPosition(cpos);
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.userData || !o.userData.decal) return;
    const m = decalMats(o);
    const a = o.userData.center;
    n.set(Math.sin(a), 0, Math.cos(a)).transformDirection(o.matrixWorld);
    o.getWorldPosition(p);
    const facing = n.dot(cpos.clone().sub(p).normalize()) > 0.15;
    o.material = facing ? m.mClear : m.mOpaque;
    o.renderOrder = facing ? 3 : 0;
  });
}

export async function renderPackShots({ size = 720, ids = Object.keys(LAYOUTS) } = {}) {
  // a fresh, untouched model (the live one is mid-animation and its decal state is per-frame)
  const sourceBottle = await createBottle({ quality: 'mid', condensation: false });
  const canvas = document.createElement('canvas');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  } catch {
    return {};
  }
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.environment = makeStudioEnvironment(renderer);
  addStudioLights(scene);
  const camera = new THREE.PerspectiveCamera(24, 1, 0.5, 600);
  scene.add(camera);
  const bd = makeBackdrop();
  bd.uniforms.uAspect.value = 1;
  bd.uniforms.uCenter.value.set(0.5, 0.42);
  bd.uniforms.uRadius.value.set(0.5, 0.55);
  camera.add(bd.mesh);

  const out = {};
  for (const id of ids) {
    const L = LAYOUTS[id];
    const group = new THREE.Group();
    const gap = 2.25;
    for (let i = 0; i < L.n; i++) {
      const b = sourceBottle.object.clone(true);
      const o = i - (L.n - 1) / 2;
      // gentle arc: centre bottle forward, outer ones back and turned in
      b.position.set(o * gap, 0, -Math.abs(o) * 0.9);
      b.rotation.y = -0.28 + o * 0.09;
      group.add(b);
    }
    scene.add(group);

    // frame the pack
    const w = L.n * gap, h = DIM.height;
    const radius = Math.max(w * 0.95, h * 1.12) * 0.6;
    const dist = radius / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(Math.sin(-0.12) * dist, Math.sin(L.elev) * dist, Math.cos(L.elev) * dist);
    camera.lookAt(0, -0.15, -0.6);
    camera.updateProjectionMatrix();
    fitBackdrop(bd.mesh, camera, dist + 40);

    setDecalsForCamera(group, camera);
    renderer.render(scene, camera);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9));
    if (blob) out[id] = URL.createObjectURL(blob);
    scene.remove(group);
    // yield to the main thread between packs so scrolling stays smooth
    await new Promise((r) => setTimeout(r, 30));
  }

  scene.environment.dispose();
  sourceBottle.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}

import * as THREE from 'three';
import { createBottle, DIM } from './bottle.js';
import { makeStudioEnvironment, makeBackdrop, fitBackdrop, addStudioLights } from './studio.js';

/* ------------------------------------------------------------------
   One bottle, six scenes. Scroll position gives a continuous scene
   coordinate c ∈ [0, 5]; every visual parameter is keyframed per
   scene (separately for portrait phones and landscape screens) and
   interpolated, so the motion is exactly reversible and scrubbable.
   ------------------------------------------------------------------ */

const PI = Math.PI;

// x, y: bottle centre in normalised viewport units (-1..1)
// size: bottle height as a fraction of viewport height (or width when lying down, see 'fitW')
// ry/rz/rx: rotations; cap: lid lift (body units), spin: lid twist
// glow: backdrop light centre (0..1), radius, intensity, tint
const PORTRAIT = [
  { x: 0, y: -0.5, size: 0.44, ry: -0.42, rz: 0.05, rx: 0.05, cap: 0, spin: 0, gx: 0.5, gy: 0.24, gi: 1, tint: 0, warm: 0 },
  { x: 0, y: -0.08, fitW: 0.94, ry: 0, rz: -PI / 2, rx: 0.1, cap: 0, spin: 0, gx: 0.5, gy: 0.52, gi: 0.85, tint: 0, warm: 0 },
  { x: 0.04, y: 0.2, size: 0.5, ry: -1.15, rz: 0.08, rx: 0.04, cap: 0, spin: 0, gx: 0.5, gy: 0.6, gi: 1.05, tint: 0.55, warm: 0 },
  { x: 0, y: 0.16, size: 0.47, ry: PI * 2 - 0.3, rz: -0.32, rx: 0.02, cap: 0.85, spin: -2.6, gx: 0.5, gy: 0.58, gi: 1, tint: 0.1, warm: 0 },
  { x: 0, y: 0.2, size: 0.5, ry: PI * 4 - 0.5, rz: 0.06, rx: 0.04, cap: 0, spin: 0, gx: 0.5, gy: 0.6, gi: 1.15, tint: 0, warm: 1 },
  { x: 0, y: -0.4, size: 0.5, ry: PI * 4, rz: 0, rx: 0.05, cap: 0, spin: 0, gx: 0.5, gy: 0.3, gi: 1.1, tint: 0, warm: 0 },
];
const LANDSCAPE = [
  { x: 0.42, y: -0.02, size: 0.86, ry: -0.42, rz: 0.06, rx: 0.04, cap: 0, spin: 0, gx: 0.71, gy: 0.5, gi: 1, tint: 0, warm: 0 },
  { x: 0, y: 0.12, fitW: 0.62, ry: 0, rz: -PI / 2, rx: 0.08, cap: 0, spin: 0, gx: 0.5, gy: 0.56, gi: 0.85, tint: 0, warm: 0 },
  { x: -0.38, y: 0, size: 0.84, ry: -1.15, rz: 0.07, rx: 0.04, cap: 0, spin: 0, gx: 0.31, gy: 0.5, gi: 1.05, tint: 0.55, warm: 0 },
  { x: 0.4, y: -0.1, size: 0.7, ry: PI * 2 - 0.3, rz: -0.3, rx: 0.02, cap: 0.85, spin: -2.6, gx: 0.7, gy: 0.5, gi: 1, tint: 0.1, warm: 0 },
  { x: -0.38, y: 0, size: 0.84, ry: PI * 4 - 0.5, rz: 0.06, rx: 0.04, cap: 0, spin: 0, gx: 0.31, gy: 0.5, gi: 1.15, tint: 0, warm: 1 },
  { x: 0.38, y: -0.02, size: 0.84, ry: PI * 4, rz: 0, rx: 0.05, cap: 0, spin: 0, gx: 0.69, gy: 0.5, gi: 1.1, tint: 0, warm: 0 },
];
const KEYS = ['x', 'y', 'ry', 'rz', 'rx', 'cap', 'spin', 'gx', 'gy', 'gi', 'tint', 'warm'];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

export async function createStage({ canvas, reduceMotion = false, coarse = false, onProgress = () => {} }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
  } catch {
    return null;
  }
  const gl = renderer.getContext();
  if (!gl) return null;

  // desktop screens are big: 1.5 is sharp on retina and keeps the transmission pass cheap
  const maxDpr = coarse ? 2 : 1.5;
  let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 1);

  const scene = new THREE.Scene();
  onProgress(0.15);
  scene.environment = makeStudioEnvironment(renderer);
  addStudioLights(scene);
  onProgress(0.3);

  const camera = new THREE.PerspectiveCamera(22, 1, 0.5, 400);
  camera.position.set(0, 0, 40);
  scene.add(camera);
  const backdrop = makeBackdrop();
  camera.add(backdrop.mesh);
  const BACK = 90;

  // a phone GPU gets 1024² condensation and slightly fewer segments
  const quality = coarse ? 'mid' : 'high';
  const bottle = await createBottle({ quality, condensation: false });
  onProgress(0.85);
  scene.add(bottle.object);

  // tilt pivot so "lying down" rotates about the bottle's centre
  const holder = new THREE.Group();
  scene.remove(bottle.object);
  holder.add(bottle.object);
  scene.add(holder);

  /* ---------- sizing ---------- */
  let W = 1, H = 1, portrait = true;
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    portrait = W / H < 0.9;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // wider lens on phones keeps perspective natural at short distances
    camera.fov = portrait ? 26 : 22;
    camera.updateProjectionMatrix();
    fitBackdrop(backdrop.mesh, camera, BACK);
    backdrop.uniforms.uAspect.value = W / H;
    needs = true;
  };

  /* ---------- state ---------- */
  let c = 0;               // scene coordinate from scroll
  let visible = true;
  let needs = true;
  const st = { x: 0, y: 0, ry: 0, rz: 0, rx: 0, cap: 0, spin: 0, gx: 0.5, gy: 0.5, gi: 1, tint: 0, warm: 0, scale: 1 };
  let first = true;
  const intro = { t: reduceMotion ? 1 : 0, start: -1 };

  // drag to turn (adds to the choreographed rotation, eases back when released)
  const drag = { on: false, x0: 0, last: 0, v: 0, off: 0, id: null };
  canvas.addEventListener('pointerdown', (e) => {
    drag.on = true; drag.id = e.pointerId; drag.x0 = e.clientX; drag.last = e.clientX; drag.v = 0;
  });
  addEventListener('pointermove', (e) => {
    if (!drag.on || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.last; drag.last = e.clientX;
    const k = (PI * 1.6) / Math.max(320, W);
    drag.off += dx * k; drag.v = dx * k * 60;
    needs = true;
    onDrag?.();
  }, { passive: true });
  const end = (e) => { if (e.pointerId === drag.id) drag.on = false; };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  let onDrag = null;

  /* ---------- frame ---------- */
  const tmp = {};
  const target = (cc) => {
    const set = portrait ? PORTRAIT : LANDSCAPE;
    const i = Math.min(Math.floor(cc), set.length - 2);
    const t = clamp(cc - i);
    const a = set[i], b = set[i + 1];
    for (const k of KEYS) tmp[k] = lerp(a[k], b[k], t);
    tmp.scale = lerp(scaleFor(a), scaleFor(b), t);
    return tmp;
  };
  // world height visible at the bottle's depth
  const viewH = () => 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
  function scaleFor(k) {
    const vh = viewH(), vw = vh * camera.aspect;
    const len = DIM.height;
    if (k.fitW) return Math.min((k.fitW * vw) / len, (0.7 * vh) / len);
    return (k.size * vh) / len;
  }

  let lastT = performance.now();
  const delta = () => { const n = performance.now(); const d = (n - lastT) / 1000; lastT = n; return d; };
  let time = 0, frames = 0, slowAcc = 0, lastAdapt = 0;

  function frame() {
    const dt = Math.min(delta(), 1 / 20);
    time += dt;
    if (!visible) return;

    // intro: bottle rises out of the dark once the preloader lifts
    if (intro.start >= 0 && intro.t < 1) { intro.t = clamp((performance.now() - intro.start) / 1600); needs = true; }
    const ie = 1 - Math.pow(1 - intro.t, 3);

    const tg = target(c);
    const lam = reduceMotion ? 60 : 9;
    for (const k of [...KEYS, 'scale']) st[k] = first ? tg[k] : damp(st[k], tg[k], lam, dt);
    first = false;

    // drag inertia + spring back to the choreography
    if (!drag.on) {
      drag.off += drag.v * dt;
      drag.v *= Math.exp(-4 * dt);
      drag.off = damp(drag.off, 0, 1.6, dt);
    }

    const vh = viewH(), vw = vh * camera.aspect;
    const idle = reduceMotion ? 0 : 1;
    const bob = Math.sin(time * 0.9) * 0.012 * vh * idle;
    const sway = Math.sin(time * 0.45) * 0.07 * idle;

    holder.position.set(st.x * vw * 0.5, st.y * vh * 0.5 + bob - (1 - ie) * vh * 0.08, 0);
    holder.rotation.set(st.rx, 0, st.rz + Math.sin(time * 0.6) * 0.008 * idle);
    holder.scale.setScalar(st.scale * (0.94 + 0.06 * ie));
    bottle.object.rotation.y = st.ry + drag.off + sway - (1 - ie) * 0.9;
    bottle.setCap(st.cap, st.spin);

    // backdrop light follows the bottle; cyan for "Boost", sunset for "Live"
    const u = backdrop.uniforms;
    u.uCenter.value.set(st.gx, st.gy);
    u.uIntensity.value = st.gi * ie;
    u.uTintAmt.value = st.tint * 0.6;
    u.uColor.value.setRGB(
      lerp(0.56, 0.78, st.warm), lerp(0.533, 0.47, st.warm), lerp(0.514, 0.3, st.warm),
    );
    u.uTime.value = time;

    bottle.update(camera);
    renderer.render(scene, camera);
    needs = false;

    // adaptive resolution: if a phone can't hold ~50fps, step the pixel ratio down
    frames++;
    if (dt > 1 / 45) slowAcc++;
    if (frames - lastAdapt > 90) {
      if (slowAcc > 45 && dpr > 1.25) {
        dpr = Math.max(1.25, dpr - 0.375);
        renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
      }
      slowAcc = 0; lastAdapt = frames;
    }
  }

  resize();
  addEventListener('resize', resize);
  // first frames: compile shaders before the reveal so nothing hitches
  renderer.compile(scene, camera);
  frame();
  onProgress(1);

  renderer.setAnimationLoop(frame);

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); renderer.setAnimationLoop(null); api.lost?.(); });

  const api = {
    renderer, scene, camera, bottle,
    setScene(v) { c = v; needs = true; },
    setVisible(v) { visible = v; renderer.setAnimationLoop(v ? frame : null); if (v) delta(); },
    startIntro() { if (intro.start < 0) intro.start = performance.now(); },
    set onDrag(fn) { onDrag = fn; },
    lost: null,
  };
  return api;
}

import * as THREE from 'three';
import { makeCondensation, makeFrontPrint, makeBackPrint } from './textures.js';

/* ------------------------------------------------------------------
   The Hydor bottle, modelled from the brand's own footage.

   Units: body radius = 1. Measured ratios (from Hydor_Bottle_Video_C
   and Hydor_Media_Block_Video_v3_C frames):
     overall height ≈ 3.5 × body diameter
     cap Ø ≈ 0.65 × body Ø, cap height ≈ 0.27 × body Ø, fine knurl
     short rounded shoulder into a clear neck with a support ring
     print directly on the PET: HYDOR runs bottom→top, tops face left,
     O is a cyan teardrop, CELLULAR HYDRATION beside it
   ------------------------------------------------------------------ */

export const DIM = {
  R: 1,
  baseR: 0.16,          // rounded heel
  shoulderY: 5.22,       // body becomes shoulder (dome ≈ 0.4 × Ø tall, from the golf-course frame)
  neckR: 0.6,
  neckY: 6.18,          // top of shoulder dome
  fill: 6.02,           // water line, just under the neck
  ringY: 6.25, ringR: 0.705, ringH: 0.05,
  capY0: 6.33, capH: 0.56, capR: 0.655,
  get height() { return this.capY0 + this.capH; },
};

const TAU = Math.PI * 2;

/* Domain-warped interference pattern: thin bright folds like sunlight through rippled water.
   Sixteen sin() calls, so it is cheap enough for the water and the backdrop on phones. */
export const CAUSTIC_GLSL = /* glsl */`
float hydorCausticLayer(vec2 p, float t, float o) {
  vec2 q = p + vec2(
    0.45 * sin(p.y * 1.7 + t * 0.8 + o) + 0.2 * sin(p.y * 3.1 - t * 1.1 + o * 2.0),
    0.45 * sin(p.x * 1.5 - t * 0.7 + o * 1.3) + 0.2 * sin(p.x * 2.9 + t * 0.9 + o * 3.0));
  float c = 1.0 - abs(sin(q.x * 2.2)) * abs(sin(q.y * 2.2));
  c *= c; float c4 = c * c; float c8 = c4 * c4;
  return c8 * c;                       // ^10: thin bright folds
}
// two drifting layers; where their folds cross they focus into bright knots, as real caustics do
float hydorCaustic(vec2 p, float t) {
  float a = hydorCausticLayer(p, t, 0.0);
  float b = hydorCausticLayer(p * 1.37 + vec2(1.3, -0.7), t * 1.2, 2.0);
  return min(a * 0.55 + b * 0.45 + a * b * 1.5, 1.5);
}
`;

// Decal material pairs, keyed by geometry (shared by clones). Not kept in userData,
// because Object3D.clone() deep-copies userData through JSON.
const DECAL_MATS = new WeakMap();
export const decalMats = (mesh) => DECAL_MATS.get(mesh.geometry);

/** Outer profile (r, y) from base centre up to the top of the neck finish. */
function outerProfile({ to = DIM.neckY + 0.12, inset = 0 } = {}) {
  const pts = [];
  const R = DIM.R - inset;
  // base: very shallow push-up, then the rounded heel
  pts.push(new THREE.Vector2(0.0001, 0.07));
  pts.push(new THREE.Vector2(0.35, 0.055));
  pts.push(new THREE.Vector2(0.62, 0.02));
  pts.push(new THREE.Vector2(R - DIM.baseR, 0.0));
  for (let i = 1; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(R - DIM.baseR + Math.cos(a) * DIM.baseR, DIM.baseR + Math.sin(a) * DIM.baseR));
  }
  // straight body (a few rows so normals stay clean)
  for (let i = 1; i <= 6; i++) pts.push(new THREE.Vector2(R, DIM.baseR + (DIM.shoulderY - DIM.baseR) * (i / 6)));
  // shoulder: superellipse from (R, shoulderY) to (neckR, neckY), dome-like
  const a = R - DIM.neckR, b = DIM.neckY - DIM.shoulderY;
  for (let i = 1; i <= 22; i++) {
    const t = (i / 22) * (Math.PI / 2);
    const c = Math.cos(t), s = Math.sin(t);
    // near-elliptical dome, a touch fuller at the top so the neck sits on a soft crown
    const r = DIM.neckR + a * Math.pow(c, 0.95);
    const y = DIM.shoulderY + b * Math.pow(s, 0.92);
    if (y > to) break;
    pts.push(new THREE.Vector2(r - (inset ? inset * (1 - c) : 0), y));
  }
  if (to > DIM.neckY) pts.push(new THREE.Vector2(DIM.neckR - inset, to));
  return pts;
}

/** Give a lathe UVs where u wraps the circumference and v is height / circumference,
 *  so square texels stay square (needed for round water beads). */
function cylindricalUV(geo, offset = 0) {
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let u = Math.atan2(x, z) / TAU + 0.5;
    // keep the seam column consistent with the lathe's own u
    if (uv.getX(i) > 0.999) u = 1; else if (uv.getX(i) < 0.001) u = 0;
    uv.setXY(i, u, (y + offset) / TAU);
  }
  uv.needsUpdate = true;
}

function waterGeometry(seg) {
  // Body + water volume as one solid: a full bottle behaves as a water lens.
  const pts = outerProfile({ to: DIM.fill });
  const last = pts[pts.length - 1];
  pts.push(new THREE.Vector2(last.x * 0.6, DIM.fill + 0.004)); // meniscus
  pts.push(new THREE.Vector2(0.0001, DIM.fill + 0.006));
  const g = new THREE.LatheGeometry(pts, seg);
  cylindricalUV(g);
  g.computeVertexNormals();
  return g;
}

function shellGeometry(seg) {
  // Thin PET above the water line: shoulder, neck and the support ring.
  const pts = [];
  const base = outerProfile({ to: DIM.neckY });
  const startIdx = base.findIndex(p => p.y >= DIM.fill - 0.05);
  for (let i = Math.max(0, startIdx - 1); i < base.length; i++) pts.push(base[i]);
  const n = DIM.neckR;
  pts.push(new THREE.Vector2(n, DIM.ringY - DIM.ringH * 0.9));
  pts.push(new THREE.Vector2(DIM.ringR - 0.01, DIM.ringY - DIM.ringH * 0.75));
  pts.push(new THREE.Vector2(DIM.ringR, DIM.ringY - DIM.ringH * 0.3));
  pts.push(new THREE.Vector2(DIM.ringR, DIM.ringY + DIM.ringH * 0.3));
  pts.push(new THREE.Vector2(DIM.ringR - 0.015, DIM.ringY + DIM.ringH * 0.6));
  pts.push(new THREE.Vector2(n, DIM.ringY + DIM.ringH * 0.62));
  pts.push(new THREE.Vector2(n, DIM.capY0 + 0.12)); // disappears under the cap
  const g = new THREE.LatheGeometry(pts, seg);
  cylindricalUV(g);
  g.computeVertexNormals();
  return g;
}

/** Black screw cap with a fine vertical knurl and a separate tamper band. */
function capParts(seg, mat) {
  const ribs = 90;
  const H = DIM.capH, R = DIM.capR;
  const bandH = 0.085;
  const lid = new THREE.Group();

  // knurled skirt: rounded-square ribs pushed out of the cylinder wall
  const skirtH = H - bandH - 0.045;
  const skirt = new THREE.CylinderGeometry(R, R, skirtH, ribs * 6, 1, true);
  const p = skirt.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const w = Math.cos(Math.atan2(x, z) * ribs);
    const k = 1 + 0.0105 * Math.sign(w) * Math.pow(Math.abs(w), 0.35);
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  skirt.computeVertexNormals();
  const skirtMesh = new THREE.Mesh(skirt, mat);
  skirtMesh.position.y = DIM.capY0 + bandH + 0.01 + skirtH / 2;
  lid.add(skirtMesh);

  // crown: smooth top with a rolled edge
  const y0 = DIM.capY0 + H - 0.035;
  const crownPts = [new THREE.Vector2(R * 1.004, y0 - 0.002)];
  for (let i = 0; i <= 8; i++) {
    const t = (i / 8) * (Math.PI / 2);
    crownPts.push(new THREE.Vector2(R - 0.035 + Math.cos(t) * 0.035, y0 + Math.sin(t) * 0.035));
  }
  crownPts.push(new THREE.Vector2(R * 0.55, y0 + 0.033), new THREE.Vector2(0.0001, y0 + 0.03));
  const crown = new THREE.LatheGeometry(crownPts, seg);
  crown.computeVertexNormals();
  lid.add(new THREE.Mesh(crown, mat));

  // tamper-evident band: stays on the neck when the cap is twisted off
  const band = new THREE.LatheGeometry([
    new THREE.Vector2(R * 0.965, DIM.capY0),
    new THREE.Vector2(R * 0.985, DIM.capY0 + 0.01),
    new THREE.Vector2(R * 0.985, DIM.capY0 + bandH - 0.01),
    new THREE.Vector2(R * 0.97, DIM.capY0 + bandH),
    new THREE.Vector2(DIM.neckR, DIM.capY0 + bandH),
  ], seg);
  band.computeVertexNormals();
  return { lid, band: new THREE.Mesh(band, mat) };
}

function threadsGeometry() {
  // Two-start thread on the clear neck finish, only seen when the cap is off.
  const geo = new THREE.TubeGeometry(new (class extends THREE.Curve {
    getPoint(t, target = new THREE.Vector3()) {
      const a = t * TAU * 2.2;
      const y = DIM.capY0 + 0.13 + t * 0.32;
      return target.set(Math.sin(a) * (DIM.neckR + 0.012), y, Math.cos(a) * (DIM.neckR + 0.012));
    }
  })(), 160, 0.018, 6, false);
  return geo;
}

/**
 * Build materials + meshes. Returns { group, update(camera) }.
 * quality: 'high' | 'mid' | 'low'
 */
export async function createBottle({ quality = 'high', envIntensity = 1, condensation = true } = {}) {
  const seg = quality === 'low' ? 96 : quality === 'mid' ? 144 : 192;
  const texSize = quality === 'high' ? 2048 : 1024;

  // Condensation beads look great in a still, but while the bottle turns they shimmer and
  // cost a lot of GPU (normal + roughness maps through the transmission pass). The live
  // stage uses a clean, dry bottle; stills can still opt in.
  const cond = condensation ? makeCondensation(texSize, 11) : { normal: null, rough: null };
  if (condensation) { cond.normal.repeat.set(2, 2); cond.rough.repeat.set(2, 2); }

  /* ---- materials ---- */
  const water = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: condensation ? 0.12 : 0.025,
    roughnessMap: cond.rough,
    normalMap: cond.normal,
    normalScale: new THREE.Vector2(0.55, 0.55), // refraction wobble through the beads
    transmission: 1,
    thickness: 1.7,
    ior: 1.34,
    // a little density so the core reads as deep, cold water rather than grey glass
    attenuationColor: new THREE.Color(condensation ? '#b9c8cf' : '#cfdadf'),
    attenuationDistance: condensation ? 4.5 : 6.5,
    dispersion: condensation && quality !== 'low' ? 0.6 : 0, // 3× transmission samples: stills only
    specularIntensity: 1,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    clearcoatNormalMap: cond.normal,
    clearcoatNormalScale: new THREE.Vector2(1.0, 1.0),
    envMapIntensity: envIntensity,
  });

  // Living water, all in the shader (no extra geometry): light ripples moving through the
  // water (caustics, seen with depth parallax), a bright meniscus line at the water surface,
  // and both driven by the slosh/swirl spring simulation in stage.js.
  const waterU = {
    uWT: { value: 0 },                          // flow clock (runs faster when agitated)
    uWTilt: { value: new THREE.Vector2() },     // surface tilt, object space (x, z slopes)
    uWLag: { value: 0 },                        // how far the water's spin trails the bottle
    uWEnergy: { value: 0 },                     // 0 calm .. 1 sloshing
    uWLevel: { value: DIM.fill - 0.045 },       // resting surface height
    uWUp: { value: 1 },                         // 1 upright, 0 lying down (no visible surface)
    uWStr: { value: 1 },
    uWCam: { value: new THREE.Vector3(0, 3, 40) }, // camera in the water mesh's space
  };
  water.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, waterU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWObj = transformed;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWObj;
uniform float uWT, uWLag, uWEnergy, uWLevel, uWUp, uWStr;
uniform vec2 uWTilt;
uniform vec3 uWCam;
${CAUSTIC_GLSL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // a point a little way inside the water along the view ray, so the light moves with depth
  vec3 rd = normalize(vWObj - uWCam);
  vec3 pin = vWObj + rd * 0.85;
  float cl = cos(uWLag), sl = sin(uWLag);
  pin.xz = mat2(cl, -sl, sl, cl) * pin.xz;
  float facing = pow(clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 1.3);
  // the water surface: a plane that tilts with the slosh and carries small ripples
  float ang = atan(vWObj.x, vWObj.z);
  float rip = (sin(ang * 5.0 + uWT * 3.1) + sin(ang * 3.0 - uWT * 2.3)) * (0.0025 + 0.01 * uWEnergy);
  float d = vWObj.y - (uWLevel + dot(uWTilt, vWObj.xz) + rip);
  float below = mix(1.0, smoothstep(0.012, -0.02, d), uWUp);
  float c = hydorCaustic(vec2(pin.x * 1.25 + pin.z * 0.6, pin.y * 1.25), uWT);
  totalEmissiveRadiance += vec3(0.86, 0.95, 1.0) * c * (0.075 + 0.09 * uWEnergy) * facing * below * uWStr;
  // meniscus: total internal reflection makes the water line a thin bright band
  float line = exp(-d * d / 0.00012) * uWUp;
  totalEmissiveRadiance += vec3(0.95, 0.98, 1.0) * line * (0.32 + 0.25 * uWEnergy) * uWStr;
}`);
  };

  const shell = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.06,
    roughnessMap: cond.rough,
    normalMap: cond.normal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    transmission: 1,
    thickness: 0.06,
    ior: 1.5,
    side: THREE.DoubleSide,
    specularIntensity: 1,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: envIntensity,
  });

  const capMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c0c0d,
    roughness: 0.38,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.45,
    sheen: 0.15,
    sheenColor: new THREE.Color('#888'),
    envMapIntensity: envIntensity,
  });

  /* ---- geometry ---- */
  const group = new THREE.Group();
  group.name = 'hydor-bottle';

  const waterMesh = new THREE.Mesh(waterGeometry(seg), water);
  waterMesh.renderOrder = 1;
  const shellMesh = new THREE.Mesh(shellGeometry(seg), shell);
  shellMesh.renderOrder = 2;
  const { lid, band } = capParts(seg, capMat);
  const threads = new THREE.Mesh(threadsGeometry(), shell);
  group.add(waterMesh, shellMesh, band, threads, lid);

  /* ---- print (decals hugging the outer surface) ---- */
  // Layout measured from the footage, in body units (radius = 1).
  const front = {
    arc: 1.5, height: 4.9, top: 5.3,
    layout: {
      top: 5.3,
      capH: 0.5,            // letter cap height across the bottle (≈ 0.25 × Ø)
      start: 0.8,           // H starts this high above the base
      length: 3.25,         // H to R (≈ 1.6 × Ø, from the drinking shot)
      baselineS: 0.07,      // letters sit to the left of this line (tops face left)
      subCapH: 0.13,        // CELLULAR HYDRATION ≈ 0.3 × logo cap height
      subStart: 0.82,
      subLength: 3.2,       // runs the same length as the word mark
      subBaselineS: 0.36,
    },
  };
  const [frontTex, backTex] = await Promise.all([
    makeFrontPrint({ arc: front.arc, height: front.height, ppu: quality === 'low' ? 360 : 560, layout: front.layout }),
    makeBackPrint({ arc: 1.4, height: 1.8, ppu: 340, top: 2.2 }),
  ]);
  [frontTex, backTex].forEach(t => { t.anisotropy = 8; });

  const printMat = (map, transparent) => new THREE.MeshPhysicalMaterial({
    map,
    color: 0xffffff,
    // a touch of self-light so the cyan droplet still reads on the dark set; black ink stays black
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: 0.22,
    roughness: 0.42,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    clearcoatNormalMap: cond.normal,
    clearcoatNormalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: cond.rough,
    transparent,
    alphaTest: transparent ? 0 : 0.5,
    alphaToCoverage: !transparent,
    depthWrite: !transparent,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    envMapIntensity: envIntensity,
  });

  const makeDecal = (tex, { arc, height, top, center = 0, r = 1.0028 }) => {
    const geo = new THREE.CylinderGeometry(r, r, height, Math.ceil(seg * arc / TAU) + 8, 1, true, center - arc / 2, arc);
    // uv  (channel 0) = the body's layout, so condensation beads line up across ink and PET
    // uv1 (channel 1) = the artwork's own 0..1 layout
    const pos = geo.attributes.position;
    geo.setAttribute('uv1', geo.attributes.uv.clone());
    const body = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      body[i * 2] = Math.atan2(pos.getX(i), pos.getZ(i)) / TAU + 0.5;
      body[i * 2 + 1] = (pos.getY(i) + top - height / 2) / TAU;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(body, 2));
    tex.channel = 1;
    const mesh = new THREE.Mesh(geo, printMat(tex, false));
    mesh.position.y = top - height / 2;
    mesh.userData = { decal: true, center };
    DECAL_MATS.set(geo, { mOpaque: mesh.material, mClear: printMat(tex, true) });
    return mesh;
  };

  const frontDecal = makeDecal(frontTex, { arc: front.arc, height: front.height, top: front.top, center: 0 });
  const backDecal = makeDecal(backTex, { arc: 1.4, height: 1.8, top: 2.2, center: Math.PI });
  group.add(frontDecal, backDecal);
  const decals = [frontDecal, backDecal];

  // centre the model on its own height so rotations look natural
  const pivot = new THREE.Group();
  group.position.y = -DIM.height / 2;
  pivot.add(group);

  const tmpN = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpC = new THREE.Vector3();
  const lidBase = lid.position.clone();

  return {
    object: pivot,
    inner: group,
    lid,
    materials: { water, shell, capMat },
    /** Per frame: decals facing the camera draw after the water (no refraction ghost);
     *  decals facing away stay opaque so the water refracts them, like real ink seen through. */
    water: waterU,
    /** Per-frame water state from the slosh simulation. */
    setWater({ t, tiltX = 0, tiltZ = 0, lag = 0, energy = 0, up = 1 }) {
      waterU.uWT.value = t;
      waterU.uWTilt.value.set(tiltX, tiltZ);
      waterU.uWLag.value = lag;
      waterU.uWEnergy.value = energy;
      waterU.uWUp.value = up;
    },
    update(camera) {
      camera.getWorldPosition(tmpC);
      waterMesh.worldToLocal(waterU.uWCam.value.copy(tmpC));
      for (const d of decals) {
        const a = d.userData.center;
        tmpN.set(Math.sin(a), 0, Math.cos(a)).transformDirection(d.matrixWorld);
        d.getWorldPosition(tmpP);
        const facing = tmpN.dot(tmpC.sub(tmpP).normalize()) > 0.15;
        const m = DECAL_MATS.get(d.geometry);
        d.material = facing ? m.mClear : m.mOpaque;
        d.renderOrder = facing ? 3 : 0;
      }
    },
    setCap(lift = 0, spin = 0) {
      lid.position.set(lidBase.x, lidBase.y + lift, lidBase.z);
      lid.rotation.y = spin;
    },
    dispose() {
      pivot.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    },
  };
}

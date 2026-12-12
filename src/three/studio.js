import * as THREE from 'three';
import { CAUSTIC_GLSL } from './bottle.js';

/* ------------------------------------------------------------------
   Studio lighting + backdrop, modelled on the brand's bottle film:
   black sweep, a warm-grey glow behind the bottle, two tall strip
   lights that put a bright vertical edge on each side of the PET.
   ------------------------------------------------------------------ */

/** Environment map from a tiny virtual studio (rendered once into PMREM). */
export function makeStudioEnvironment(renderer) {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x000000);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const panel = (w, h, d, x, y, z, intensity, color = 0xffffff) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });
    const mesh = new THREE.Mesh(box, m);
    mesh.scale.set(w, h, d); mesh.position.set(x, y, z);
    mesh.lookAt(0, y * 0.3, 0);
    env.add(mesh);
  };
  // dark room shell (keeps reflections black, like a cyclorama)
  const room = new THREE.Mesh(new THREE.BoxGeometry(40, 30, 40), new THREE.MeshBasicMaterial({ color: 0x050505, side: THREE.BackSide }));
  env.add(room);
  // tall strip boxes behind-left and behind-right: the bright edge lines in the footage
  panel(1.6, 18, 0.2, -6, 1, -6, 16, 0xfff6ec);
  panel(1.0, 18, 0.2, 6.5, 1, -5.5, 7, 0xf4f8ff);
  // hard key strip camera-left: the bright white edge line down the left side in the film
  panel(0.9, 18, 0.2, -10, 1, 1.5, 22, 0xffffff);
  // big soft box overhead, slightly to the front
  panel(10, 0.2, 6, 0, 11, 2, 2.2, 0xffffff);
  // weak frontal fill so the black print and cap read
  panel(8, 6, 0.2, -2, 1, 12, 0.35, 0xfff2e6);
  // warm backdrop glow behind the bottle (lights the water from behind)
  panel(12, 8, 0.2, 0, -2, -14, 1.1, 0xb9b0a8);
  // floor bounce
  panel(20, 0.2, 20, 0, -9, 0, 0.12, 0xffffff);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0.02);
  pmrem.dispose();
  env.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return rt.texture;
}

/** Full-screen backdrop that lives inside the scene, so the water refracts it.
 *  Radial warm-grey glow on black with blue-noise-ish dithering (no banding on phones). */
export function makeBackdrop() {
  const uniforms = {
    uCenter: { value: new THREE.Vector2(0.62, 0.42) },
    uRadius: { value: new THREE.Vector2(0.36, 0.44) },
    uColor: { value: new THREE.Color(0x8f8883) },
    uTint: { value: new THREE.Color(0x00aeef) },
    uTintAmt: { value: 0 },
    uIntensity: { value: 1 },
    uAspect: { value: 1 },
    uTime: { value: 0 },
    // light focused through the bottle onto the set behind it: centre (uv), half length/width
    uCaus: { value: new THREE.Vector4(0.5, 0.5, 0.2, 0.05) },
    uCausRot: { value: 0 },
    uCausAmt: { value: 0 },
    uCausT: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    depthWrite: false,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform vec2 uCenter, uRadius;
      uniform vec3 uColor, uTint;
      uniform float uTintAmt, uIntensity, uAspect, uTime;
      uniform vec4 uCaus;
      uniform float uCausRot, uCausAmt, uCausT;
      ${CAUSTIC_GLSL}
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 p = vUv - uCenter;
        p.x *= uAspect;
        vec2 r = uRadius; r.x *= max(uAspect, 0.6);
        float d = length(p / r);
        // soft falloff with a long tail, like a lit sweep fading to black
        float g = exp(-d * d * 1.8) * 0.78 + exp(-d * 2.4) * 0.07;
        vec3 col = mix(uColor, uTint * 0.55, uTintAmt) * g * uIntensity;
        // caustic: the bottle acts as a water lens and throws rippling light on the set
        if (uCausAmt > 0.001) {
          vec2 q = vUv - uCaus.xy; q.x *= uAspect;
          float cs = cos(uCausRot), sn = sin(uCausRot);
          vec2 a = vec2(cs * q.x + sn * q.y, -sn * q.x + cs * q.y);   // a.y runs along the bottle
          vec2 e = a / vec2(uCaus.w, uCaus.z);
          float m = exp(-e.x * e.x * 1.8 - e.y * e.y * 2.2);
          if (m > 0.004) {
            float c = hydorCaustic(a / uCaus.w * 3.2, uCausT);
            float focus = exp(-e.x * e.x * 14.0);                           // the cylinder's focus line
            col += mix(vec3(1.0, 0.97, 0.93), uTint, uTintAmt * 0.5) * (c * 0.6 + focus * (0.18 + 0.22 * c)) * m * uCausAmt;
          }
        }
        // slight vignette
        col *= smoothstep(1.35, 0.25, length((vUv - 0.5) * vec2(uAspect, 1.0)));
        // dither: two-pixel noise kills 8-bit gradient banding
        col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0 * 1.5;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

/** Size + place the backdrop so it fills the view at a fixed distance behind the bottle. */
export function fitBackdrop(mesh, camera, distance) {
  const h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distance;
  mesh.scale.set(h * camera.aspect * 1.04, h * 1.04, 1);
  mesh.position.set(0, 0, -distance);
}

/** Two punctual lights for the crisp vertical edge highlights seen in the film
 *  (the environment alone blurs them through the condensation). */
export function addStudioLights(scene) {
  const key = new THREE.DirectionalLight(0xffffff, 3.2);
  key.position.set(-10, 3, -6);
  const fill = new THREE.DirectionalLight(0xf2f6ff, 1.1);
  fill.position.set(10, 2, -5);
  const front = new THREE.DirectionalLight(0xfff4ea, 0.5);
  front.position.set(-3, 6, 10);
  scene.add(key, fill, front);
  return { key, fill, front };
}

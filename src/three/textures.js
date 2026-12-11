import * as THREE from 'three';

/* ------------------------------------------------------------------
   Procedural textures for the Hydor bottle.
   Everything is generated at runtime so the page ships no fake
   "product" bitmaps: condensation, the printed logo and back print.
   ------------------------------------------------------------------ */

// Small seeded PRNG so the condensation pattern is identical every visit
// (a page that looks different on every reload reads as "generated").
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Condensation: a tileable height field of water drops on cold PET,
 * converted to a tangent-space normal map plus a roughness map
 * (fine mist between drops is rough, drops and drip trails are glossy).
 * Modelled on the brand's own studio footage: dense micro-mist, many
 * small beads, a few large beads that have started to run.
 */
export function makeCondensation(size = 1024, seed = 7) {
  const S = size, N = S * S;
  const h = new Float32Array(N);      // drop height
  const mist = new Float32Array(N).fill(1); // 1 = fogged, 0 = cleared
  const rand = rng(seed);
  const k = S / 1024;                 // scale radii with texture size

  const idx = (x, y) => (((y % S) + S) % S) * S + (((x % S) + S) % S);

  // spatial hash to stop larger drops overlapping (real beads merge instead)
  const cell = Math.max(8, Math.round(24 * k));
  const gw = Math.ceil(S / cell);
  const grid = Array.from({ length: gw * gw }, () => []);
  const placed = [];
  const fits = (x, y, r) => {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    const reach = Math.ceil((r + 30 * k) / cell);
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
      const list = grid[(((cy + j) % gw) + gw) % gw * gw + (((cx + i) % gw) + gw) % gw];
      for (const d of list) {
        let dx = Math.abs(d.x - x); dx = Math.min(dx, S - dx);
        let dy = Math.abs(d.y - y); dy = Math.min(dy, S - dy);
        if (dx * dx + dy * dy < (d.r + r + 1.5 * k) ** 2) return false;
      }
    }
    return true;
  };
  const add = (x, y, r) => {
    const d = { x, y, r };
    placed.push(d);
    grid[Math.floor(y / cell) % gw * gw + Math.floor(x / cell) % gw].push(d);
  };

  // stamp one bead: a flattened dome, slightly heavier at the bottom (gravity)
  const stamp = (x, y, r, flat = 0.55, sag = 1.18) => {
    const R = Math.ceil(r * sag) + 2;
    for (let j = -R; j <= R; j++) {
      const yy = j > 0 ? j / sag : j;           // bulge downward
      for (let i = -R; i <= R; i++) {
        const d2 = (i * i + yy * yy) / (r * r);
        const p = idx(Math.round(x) + i, Math.round(y) + j);
        if (d2 < 1) {
          const v = Math.sqrt(1 - d2) * r * flat;
          if (v > h[p]) h[p] = v;
          mist[p] = 0;
        } else if (d2 < 2.2) {
          // a bead pulls the surrounding mist into itself: thin cleared halo
          mist[p] = Math.min(mist[p], 0.25 + (d2 - 1) * 0.6);
        }
      }
    }
  };

  // drip trails: a big bead that ran, leaving a glossy cleared streak
  const trails = Math.round(9 * (S / 1024));
  for (let t = 0; t < trails; t++) {
    let x = rand() * S, y = rand() * S * 0.5;
    const len = (160 + rand() * 420) * k;
    let w = (4 + rand() * 4) * k;
    for (let s = 0; s < len; s++) {
      x += (rand() - 0.5) * 0.9 * k;
      const ww = w * (0.75 + 0.25 * Math.sin(s * 0.05 + t));
      for (let i = -Math.ceil(ww) - 3; i <= Math.ceil(ww) + 3; i++) {
        const p = idx(Math.round(x) + i, Math.round(y + s));
        const q = Math.abs(i) / ww;
        if (q < 1) { const v = Math.sqrt(1 - q * q) * ww * 0.22; if (v > h[p]) h[p] = v; mist[p] = 0; }
        else if (q < 1.8) mist[p] = Math.min(mist[p], 0.15);
      }
      // little beads left behind along the trail
      if (rand() < 0.015) stamp(x + (rand() - 0.5) * ww * 2, y + s, (1.5 + rand() * 2.5) * k);
    }
    const r = w * 1.9;
    stamp(x, y + len + r * 0.5, r, 0.6, 1.35);
    add(x, (y + len) % S, r * 1.5);
  }

  // low-frequency, tileable density so the beading isn't uniform (real condensation is patchy)
  const G = 6, lattice = Array.from({ length: G * G }, () => rand());
  const density = (x, y) => {
    const fx = (x / S) * G, fy = (y / S) * G;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const L = (i, j) => lattice[((j % G) + G) % G * G + ((i % G) + G) % G];
    const a = L(x0, y0) + (L(x0 + 1, y0) - L(x0, y0)) * sx;
    const b = L(x0, y0 + 1) + (L(x0 + 1, y0 + 1) - L(x0, y0 + 1)) * sx;
    return 0.3 + 0.7 * (a + (b - a) * sy);
  };

  // beads, largest first so the small ones fill the gaps
  const tiers = [
    [34, 12, 21], [150, 6.5, 12], [1300, 3, 6.5], [6500, 1.3, 3], [14000, 0.6, 1.3],
  ];
  for (const [count, rmin, rmax] of tiers) {
    const n = Math.round(count * (S / 1024) ** 2);
    for (let c = 0, tries = 0; c < n && tries < n * 6; tries++) {
      const r = (rmin + Math.pow(rand(), 1.6) * (rmax - rmin)) * k;
      const x = rand() * S, y = rand() * S;
      if (rand() > density(x, y)) continue;
      if (r > 2.5 * k && !fits(x, y, r)) continue;
      if (r > 2.5 * k) add(x, y, r);
      if (r > 6 * k && rand() < 0.55) {
        // merged bead: two or three lobes, the irregular outline real drops have
        const lobes = 1 + Math.floor(rand() * 2);
        for (let l = 0; l < lobes; l++) {
          const a = rand() * Math.PI * 2;
          stamp(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.45, r * (0.55 + rand() * 0.25));
        }
      }
      stamp(x, y, r);
      c++;
    }
  }

  // normals from height (tangent space, OpenGL convention: +G = up = +v)
  const nCanvas = document.createElement('canvas'); nCanvas.width = nCanvas.height = S;
  const rCanvas = document.createElement('canvas'); rCanvas.width = rCanvas.height = S;
  const nCtx = nCanvas.getContext('2d'), rCtx = rCanvas.getContext('2d');
  const nImg = nCtx.createImageData(S, S), rImg = rCtx.createImageData(S, S);
  const strength = 1.25;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = y * S + x;
    const dx = (h[idx(x + 1, y)] - h[idx(x - 1, y)]) * 0.5 * strength;
    const dv = (h[idx(x, y - 1)] - h[idx(x, y + 1)]) * 0.5 * strength; // canvas y is down, v is up
    let nx = -dx, ny = -dv, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const o = p * 4;
    nImg.data[o] = (nx * 0.5 + 0.5) * 255;
    nImg.data[o + 1] = (ny * 0.5 + 0.5) * 255;
    nImg.data[o + 2] = (nz * 0.5 + 0.5) * 255;
    nImg.data[o + 3] = 255;
    // roughness: glossy bead tops, misty film elsewhere with a little grain
    const m = mist[p];
    const grain = (rand() - 0.5) * 0.08;
    const rough = h[p] > 0.05 ? 0.03 : 0.07 + m * (0.42 + grain);
    rImg.data[o] = rImg.data[o + 1] = rImg.data[o + 2] = Math.max(0, Math.min(255, rough * 255));
    rImg.data[o + 3] = 255;
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normal = new THREE.CanvasTexture(nCanvas);
  const rough = new THREE.CanvasTexture(rCanvas);
  for (const t of [normal, rough]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    t.generateMipmaps = true;
  }
  return { normal, rough };
}

/* ---------------- printed artwork ---------------- */

export const PRINT = {
  ink: '#0b0c0d',
  drop: '#279fd6', // the droplet "O" as printed on the bottle (deeper than the web #00AEEF)
};

/** Teardrop outline, tip up, sitting on the baseline. Coordinates in text space (y down). */
export function dropletPath(ctx, cx, baseline, capH, stroke) {
  const r = capH * 0.47;                    // bowl radius (outer edge)
  const over = capH * 0.015;                // round letters overshoot the baseline slightly
  const cy = baseline - r + over;           // bowl centre
  const tipY = baseline - capH * 1.13 + over; // tip rises a little above cap height, like the print
  // One closed contour: tip -> right tangent -> around the bowl -> left tangent -> tip.
  const contour = (rad, tip) => {
    const d = cy - tip;
    const a = Math.acos(Math.min(0.999, rad / d)); // angle between "up" and the tangent radius
    ctx.moveTo(cx, tip);
    ctx.arc(cx, cy, rad, -Math.PI / 2 + a, -Math.PI / 2 - a + Math.PI * 2, false);
    ctx.closePath();
  };
  ctx.beginPath();
  contour(r, tipY);
  contour(r - stroke, tipY + stroke * 1.6); // inner contour; even-odd fill leaves a ring
  return { width: r * 2, r };
}

async function fontsReady() {
  try {
    await Promise.all([
      document.fonts.load('400 100px Montserrat'),
      document.fonts.load('500 100px Montserrat'),
    ]);
  } catch { /* system fallback is fine */ }
}

/**
 * Front print: HYDOR (with the droplet O) running up the bottle,
 * letter tops toward the left, CELLULAR HYDRATION beside it.
 * Canvas maps 1:1 onto an arc of the cylinder: x = arc length, y = height.
 */
export async function makeFrontPrint({ arc, height, ppu = 512, layout }) {
  await fontsReady();
  const W = Math.round(arc * ppu), H = Math.round(height * ppu);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const toPx = (s, y) => [(s + arc / 2) * ppu, (layout.top - y) * ppu];

  // --- HYDOR ---
  const capH = layout.capH * ppu;
  ctx.font = `400 100px Montserrat, "Helvetica Neue", Arial, sans-serif`;
  const asc = ctx.measureText('H').actualBoundingBoxAscent || 70;
  const fontPx = 100 * capH / asc;
  ctx.font = `400 ${fontPx}px Montserrat, "Helvetica Neue", Arial, sans-serif`;
  const stem = fontPx * 0.088;
  const letters = ['H', 'Y', 'D', 'O', 'R'];
  const widths = letters.map(l => l === 'O' ? capH * 0.96 : ctx.measureText(l).width);
  ctx.save();
  const [bx, by] = toPx(layout.baselineS, layout.start);
  ctx.translate(bx, by);
  ctx.rotate(-Math.PI / 2);
  let x = 0;
  // tracking is solved so the word spans the length measured from the footage
  const extra = (layout.length * ppu - widths.reduce((a, b) => a + b, 0)) / (letters.length - 1);
  letters.forEach((l, i) => {
    if (l === 'O') {
      ctx.fillStyle = PRINT.drop;
      const w = widths[i];
      dropletPath(ctx, x + w / 2, 0, capH, stem * 1.3);
      ctx.fill('evenodd');
    } else {
      ctx.fillStyle = PRINT.ink;
      ctx.fillText(l, x, 0);
    }
    x += widths[i] + extra;
  });
  ctx.restore();

  // --- CELLULAR HYDRATION ---
  ctx.save();
  const subCap = layout.subCapH * ppu;
  ctx.font = `500 100px Montserrat, "Helvetica Neue", Arial, sans-serif`;
  const sAsc = ctx.measureText('C').actualBoundingBoxAscent || 70;
  const sPx = 100 * subCap / sAsc;
  ctx.font = `500 ${sPx}px Montserrat, "Helvetica Neue", Arial, sans-serif`;
  const text = 'CELLULAR HYDRATION';
  const chars = [...text];
  const cw = chars.map(ch => ctx.measureText(ch).width);
  const sLen = layout.subLength * ppu;
  const sExtra = (sLen - cw.reduce((a, b) => a + b, 0)) / (chars.length - 1);
  const [sx, sy] = toPx(layout.subBaselineS, layout.subStart);
  ctx.translate(sx, sy);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = PRINT.ink;
  let xx = 0;
  chars.forEach((ch, i) => { ctx.fillText(ch, xx, 0); xx += cw[i] + sExtra; });
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Back print: barcode and small regulatory-style text block, seen through the water. */
export async function makeBackPrint({ arc, height, ppu = 384, top }) {
  await fontsReady();
  const W = Math.round(arc * ppu), H = Math.round(height * ppu);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const toPx = (s, y) => [(s + arc / 2) * ppu, (top - y) * ppu];
  ctx.fillStyle = PRINT.ink;

  // barcode, bars across the bottle (it reads up the bottle like the logo)
  const rand = rng(42);
  const [bx, by] = toPx(-0.32, 0.5);
  const bw = 0.26 * ppu, bh = 0.6 * ppu;
  let y = 0;
  while (y < bh) {
    const t = 1 + Math.floor(rand() * 4);
    const g = 1 + Math.floor(rand() * 3);
    const u = bh / 95;
    ctx.fillRect(bx, by - y - t * u, bw, t * u);
    y += (t + g) * u;
  }

  // small vertical text block
  ctx.save();
  ctx.font = `500 ${0.036 * ppu}px Montserrat, Arial, sans-serif`;
  const lines = [
    'HYDOR  ·  CELLULAR HYDRATION',
    'PURIFIED DRINKING WATER',
    'BASHA BOTTLING CO. LLC',
    'HYDORWATER.COM',
  ];
  const [tx, ty] = toPx(0.02, 0.5);
  ctx.translate(tx, ty);
  ctx.rotate(-Math.PI / 2);
  lines.forEach((l, i) => ctx.fillText(l, 0, i * 0.06 * ppu));
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

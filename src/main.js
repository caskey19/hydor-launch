import '@fontsource/montserrat/300.css';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/500.css';
import '@fontsource/montserrat/600.css';
import './styles.css';

import { mountWordmarks } from './logo.js';
import { mountShop, setPackImages } from './shop.js';
import { mountCart } from './cart/ui.js';
import { mountCheckout } from './cart/checkout.js';
import { clamp, smooth } from './util.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* iOS-safe video: pick the file in JS (Safari ignores <source media>), force the
   muted/inline flags as properties, and if autoplay is refused (Low Power Mode,
   data saver) start on the first touch or scroll instead. */
const portraitScreen = matchMedia('(max-aspect-ratio: 1/1)').matches;
const pendingVideos = new Set();
function prepVideo(v) {
  v.muted = true; v.defaultMuted = true; v.playsInline = true;
  v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  const src = portraitScreen ? v.dataset.portrait : v.dataset.landscape;
  if (src && !v.src.endsWith(src)) { v.src = src; v.load(); }
}
// The film only shows once frames are really moving ("live"); until then the poster still
// underneath is what you see, never an empty or frozen box.
function watchLive(v) {
  if (v._watching) return;
  v._watching = true;
  const on = () => { if (v.currentTime > 0 && !v.paused && v.readyState >= 3) v.classList.add('live'); };
  ['playing', 'timeupdate'].forEach((ev) => v.addEventListener(ev, on));
}
// iPhones in Low Power Mode refuse every video autoplay, muted or not. When that happens
// (or nothing is moving after a few seconds) swap in an animated WebP cut of the same
// footage: images always animate, so the film still just plays.
function animFallback(v) {
  if (!v.dataset.anim || v.dataset.swapped || v.classList.contains('live')) return;
  v.dataset.swapped = '1';
  const img = new Image();
  img.className = v.className;
  img.alt = '';
  img.setAttribute('aria-hidden', 'true');
  img.decoding = 'async';
  img.onload = () => {
    // the video won the race after all: keep it
    if (v.classList.contains('live') && !v.paused) return;
    img.classList.add('live');
    v.replaceWith(img);
    v.pause();
    pendingVideos.delete(v);
  };
  img.src = v.dataset.anim;
}
function playVideo(v) {
  if (v.dataset.swapped && !v.isConnected) return Promise.resolve(true);
  prepVideo(v);
  watchLive(v);
  let p;
  try { p = v.play(); } catch { p = Promise.reject(); }
  clearTimeout(v._watch);
  v._watch = setTimeout(() => { if (v.isConnected && v.dataset.wanted === '1' && !v.classList.contains('live')) animFallback(v); }, 4000);
  return (p ? p : Promise.resolve()).then(() => { pendingVideos.delete(v); return true; }).catch(() => {
    pendingVideos.add(v);
    animFallback(v);
    return true;
  });
}
const kick = () => pendingVideos.forEach((v) => { if (v.dataset.wanted === '1') playVideo(v); });
['touchend', 'click', 'keydown', 'scroll'].forEach((ev) => addEventListener(ev, kick, { passive: true }));
document.querySelectorAll('video[data-portrait]').forEach(prepVideo);
const coarse = matchMedia('(pointer: coarse)').matches;
const $ = (s) => document.querySelector(s);

mountWordmarks();
$('#year').textContent = new Date().getFullYear();

/* ------------------------------------------------------------------
   Commerce
   ------------------------------------------------------------------ */
const checkout = mountCheckout();
const cartUI = mountCart({ onCheckout: () => checkout.open() });
mountShop({ onAdded: (key) => cartUI.added(key) });

/* ------------------------------------------------------------------
   Welcome: the hydorwater.com opening on the studio film.
   The 3D bottle loads underneath while this plays, so there is no preloader.
   ------------------------------------------------------------------ */
const welcome = $('#welcome');
let wVideo = $('#welcome-video');
const wMedia = () => welcome.querySelector('.welcome__media');
const wCopy = $('.welcome__copy');
const wScroll = $('.welcome__scroll');
let loaded = 0;
if (!portraitScreen) $('#welcome-poster').src = 'media/studio.jpg?v=3';
// the opening film is a slow, silent studio shot, so it plays even with Reduce Motion on
wVideo.dataset.wanted = '1';
playVideo(wVideo);
const startWelcome = () => requestAnimationFrame(() => welcome.classList.add('in'));
// wait for the font (so the wordmark doesn't reflow mid-animation), but never longer than 1.2s
Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1200))]).then(startWelcome);
wScroll.addEventListener('click', (e) => { e.preventDefault(); goScene(0); });

function welcomeScroll() {
  const r = welcome.getBoundingClientRect();
  if (r.bottom < 0) return;
  const p = clamp(-r.top / Math.max(1, r.height - innerHeight));
  // copy lifts away first, then the film sinks into black as the 3D stage arrives
  wCopy.style.opacity = (1 - smooth(p / 0.55)).toFixed(3);
  wCopy.style.translate = `0 ${(-p * 60).toFixed(1)}px`;
  wScroll.style.opacity = (1 - smooth(p / 0.25)).toFixed(3);
  const m = wMedia();
  m.style.opacity = welcome.classList.contains('in') ? (1 - smooth((p - 0.35) / 0.6)).toFixed(3) : '';
  m.style.scale = (1 + p * 0.12).toFixed(4);
}
new IntersectionObserver(([e]) => {
  wVideo.dataset.wanted = e.isIntersecting ? '1' : '0';
  if (e.isIntersecting) playVideo(wVideo); else wVideo.pause();
}).observe(welcome);

/* ------------------------------------------------------------------
   Scroll → scene coordinate (holds on each scene, eases between)
   ------------------------------------------------------------------ */
const root = $('#root');
const stage = $('#stage');
const N = 6;
const fxs = [...document.querySelectorAll('.fx')].map((el) => ({ el, a: +el.dataset.a, b: +el.dataset.b, v: -1, side: el.classList.contains('scene') }));
const dots = [...document.querySelectorAll('.steps__dots i')];
const stepCount = $('#step-count');
const bar = $('#bar');
const buybar = $('#buybar');
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// fully visible inside [a-0.25, b+0.25], gone by ±0.55
const span = (c, a, b) => Math.min(smooth((c - (a - 0.55)) / 0.3), smooth((b + 0.55 - c) / 0.3));

function sceneCoord() {
  const r = root.getBoundingClientRect();
  const travel = r.height - stage.clientHeight;
  const p = travel > 0 ? clamp(-r.top / travel) : 0;
  const t = p * (N - 1);
  const i = Math.min(Math.floor(t), N - 2);
  const hold = 0.16;
  return i + ease(clamp((t - i - hold) / (1 - 2 * hold)));
}
function goScene(s) {
  const r = root.getBoundingClientRect();
  const travel = r.height - stage.clientHeight;
  scrollTo({ top: scrollY + r.top + travel * (s / (N - 1)) + 2, behavior: reduce ? 'auto' : 'smooth' });
}
document.querySelectorAll('[data-scene]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); goScene(+el.dataset.scene); }));
document.querySelectorAll('[data-buy]').forEach((el) => el.addEventListener('click', (e) => {
  e.preventDefault();
  $('#shop').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}));

let stageApi = null;
let lastStep = -1, overlayOpen = false, shopVisible = false;

function paint() {
  const c = sceneCoord();
  stageApi?.setScene(c);
  for (const f of fxs) {
    // the hero is on screen before any scroll; it waits for the intro instead
    let v = span(c, f.a, f.b);
    if (Math.abs(v - f.v) < 0.002) continue;
    f.v = v;
    f.el.style.opacity = v.toFixed(3);
    f.el.style.visibility = v < 0.01 ? 'hidden' : 'visible';
    f.el.style.setProperty('--p', v.toFixed(3));
    if (f.side) f.el.style.translate = `0 ${((1 - v) * 24).toFixed(1)}px`;
  }
  const s = Math.round(c);
  if (s >= 2 && s <= 4 && s !== lastStep) {
    lastStep = s;
    stepCount.textContent = `0${s - 1} / 03`;
    dots.forEach((d, i) => d.classList.toggle('on', i === s - 2));
  }
  const rb = root.getBoundingClientRect().bottom;
  bar.classList.toggle('solid', rb < 60 || overlayOpen);
  buybar.classList.toggle('on', c > 0.6 && !shopVisible && !overlayOpen);
}

let ticking = false;
const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; paint(); film(); welcomeScroll(); }); } };
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
document.addEventListener('overlay', (e) => { overlayOpen = e.detail; paint(); });

new IntersectionObserver(([e]) => { shopVisible = e.isIntersecting; paint(); }, { rootMargin: '0px 0px -30% 0px' }).observe($('#shop'));

/* ------------------------------------------------------------------
   3D stage (lazy chunk) with a real-footage fallback
   ------------------------------------------------------------------ */
const canvas = $('#gl');
function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}
function useFallback() {
  const fb = $('#fallback');
  fb.hidden = false;
  canvas.hidden = true;
  $('#drag-hint').hidden = true;
  const v = fb.querySelector('video');
  v.preload = 'auto';
  v.dataset.wanted = '1';
  if (!reduce) playVideo(v);
  stage.classList.add('ready');
}

if (!webglOK() || new URLSearchParams(location.search).has('nogl')) {
  useFallback();
} else {
  // let the opening film take the connection first: start the 3D download once the film is
  // moving, on the first scroll, or after 2.5s, whichever comes first
  new Promise((go) => {
    setTimeout(go, 2500);
    addEventListener('scroll', go, { once: true, passive: true });
    wVideo.addEventListener('playing', () => setTimeout(go, 300), { once: true });
  }).then(() => import('./three/stage.js')).then(async ({ createStage }) => {
    stageApi = await createStage({ canvas, reduceMotion: reduce, coarse, onProgress: (p) => { loaded = Math.max(loaded, p); } });
    if (!stageApi) return useFallback();
    stageApi.lost = useFallback;
    canvas.classList.add('on');
    paint();
    // pause rendering when the stage is off screen
    new IntersectionObserver(([e]) => stageApi.setVisible(e.isIntersecting)).observe(stage);
    if (stage.classList.contains('ready')) stageApi.startIntro();
    document.addEventListener('visibilitychange', () => stageApi.setVisible(!document.hidden));
    // hide the drag hint once someone has turned the bottle
    const hint = $('#drag-hint');
    stageApi.onDrag = () => { hint.style.display = 'none'; };
    // pack renders for the shop and cart, once the main bottle is up and the page is idle
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
    idle(async () => {
      const { renderPackShots } = await import('./three/packshots.js');
      const shots = await renderPackShots({ size: coarse ? 640 : 800 });
      setPackImages(shots);
    }, { timeout: 4000 });
  }).catch((err) => { console.error(err); useFallback(); });
}

/* ------------------------------------------------------------------
   Film: the brand's footage opens out of the Hydor droplet
   ------------------------------------------------------------------ */
const filmEl = $('.film');
const drop = $('#film-drop');
const glow = $('.film__glow');
const filmCopy = $('.film__copy');
const video = $('#film-video');
const playBtn = $('#film-play');
let filmIn = false;

function film() {
  const r = filmEl.getBoundingClientRect();
  const vh = innerHeight;
  if (r.bottom < 0 || r.top > vh) return;
  const p = clamp(-r.top / Math.max(1, r.height - vh));
  const open = reduce ? 1 : ease(clamp((p - 0.04) / 0.62));
  drop.style.setProperty('--r', open.toFixed(4));
  glow.style.setProperty('--r', open.toFixed(4));
  glow.style.opacity = (1 - clamp(open * 4)).toFixed(3);
  filmCopy.classList.toggle('on', open > 0.82);
}
new IntersectionObserver(([e]) => {
  filmIn = e.isIntersecting;
  video.dataset.wanted = filmIn ? '1' : '0';
  if (filmIn && !reduce) { video.preload = 'auto'; playVideo(video); }
  else if (!filmIn) video.pause();
}, { threshold: 0.05 }).observe(filmEl);
if (reduce) playBtn.hidden = false;
playBtn.addEventListener('click', () => {
  if (video.paused) { prepVideo(video); video.play(); playBtn.textContent = 'Pause film'; }
  else { video.pause(); playBtn.textContent = 'Play film'; }
});

/* stills settle in as they arrive */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.2 });
document.querySelectorAll('.still').forEach((s) => io.observe(s));

// the bottle rises and the hero copy reveals the first time the stage comes into view
new IntersectionObserver(([e], obs) => {
  if (!e.isIntersecting) return;
  stage.classList.add('ready');
  stageApi?.startIntro();
  obs.disconnect();
}, { threshold: 0.3 }).observe(stage);

paint();
film();
welcomeScroll();

/* ?debug shows what the opening film is doing, so a phone screenshot tells the whole story */
if (new URLSearchParams(location.search).has('debug')) {
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;z-index:99;left:6px;bottom:6px;margin:0;padding:6px 8px;font:11px/1.35 ui-monospace,monospace;color:#9fe;background:rgba(0,0,0,.75);border-radius:6px;pointer-events:none;white-space:pre-wrap;max-width:94vw';
  document.body.append(box);
  const t0 = performance.now();
  setInterval(() => {
    const m = welcome.querySelector('.welcome__video');
    const v = m?.tagName === 'VIDEO' ? m : null;
    const b = v && v.buffered.length ? v.buffered.end(v.buffered.length - 1).toFixed(1) : '-';
    box.textContent = [
      `t ${((performance.now() - t0) / 1000).toFixed(1)}s  ${portraitScreen ? 'portrait' : 'landscape'}  reduce ${reduce}`,
      v ? `video ${v.currentSrc.split('/').pop()}` : `image fallback ${m?.src.split('/').pop()}`,
      v ? `state ${v.readyState} net ${v.networkState} paused ${v.paused} time ${v.currentTime.toFixed(1)} buf ${b}s live ${v.classList.contains('live')}${v.error ? ' err ' + v.error.code : ''}` : '',
      `in ${welcome.classList.contains('in')}  ${innerWidth}x${innerHeight} dpr ${devicePixelRatio}`,
    ].join('\n');
  }, 400);
}

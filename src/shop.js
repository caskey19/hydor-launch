import { PACKS, PLANS, SHIPPING, MAX_QTY, money, packById, unitPrice } from './products.js';
import { cart } from './cart/store.js';

/* Product panel: pack size, one-time vs subscription, quantity, add to cart. */

export const packImages = {}; // id -> image URL (3D renders once ready, real photo until then)
const listeners = new Set();
export const onPackImages = (fn) => listeners.add(fn);
export function setPackImages(map) {
  Object.assign(packImages, map);
  listeners.forEach((fn) => fn());
}

export function mountShop({ onAdded }) {
  const form = document.getElementById('buy-form');
  const packsEl = document.getElementById('packs');
  const plansEl = document.getElementById('plans');
  const qtyEl = document.getElementById('qty');
  const img = document.getElementById('pack-img');
  const thumbs = document.getElementById('pack-thumbs');
  const priceNow = document.getElementById('price-now');
  const priceWas = document.getElementById('price-was');
  const pricePer = document.getElementById('price-per');
  const addSum = document.getElementById('add-sum');
  const addBtn = document.getElementById('add-btn');
  document.getElementById('free-over').textContent = money(SHIPPING.freeOver);

  const state = { packId: 'case', plan: 'once', every: 4, qty: 1 };

  packsEl.innerHTML = PACKS.map((p) => `
    <label class="choice">
      <input type="radio" name="pack" value="${p.id}" ${p.id === state.packId ? 'checked' : ''}>
      <span class="choice__box">
        <span class="choice__t">${p.label}</span>
        <span class="choice__s">${money(p.price)}</span>
      </span>
      ${p.badge ? `<span class="choice__badge">${p.badge}</span>` : ''}
    </label>`).join('');

  plansEl.innerHTML = PLANS.map((pl) => `
    <label class="choice">
      <input type="radio" name="plan" value="${pl.id}" ${pl.id === state.plan ? 'checked' : ''}>
      <span class="choice__box">
        <span class="choice__t">${pl.label}${pl.discount ? ` <span class="choice__s">· ${Math.round(pl.discount * 100)}% off</span>` : ''}</span>
        <span class="choice__s" data-plan-price="${pl.id}"></span>
        ${pl.every ? `<span class="every" hidden>${pl.every.map((w) => `
          <label><input type="radio" name="every" value="${w}" ${w === state.every ? 'checked' : ''}><span>Every ${w} weeks</span></label>`).join('')}
        </span>` : ''}
      </span>
    </label>`).join('');

  thumbs.innerHTML = PACKS.map((p) => `
    <li><button type="button" data-thumb="${p.id}" aria-label="Show ${p.label}" aria-pressed="${p.id === state.packId}">
      <span class="thumb__n">${p.count}</span><span class="thumb__l">${p.count >= 48 ? '2 cases' : p.count >= 24 ? '1 case' : 'pack'}</span>
    </button></li>`).join('');

  // droplet grid: one mark per bottle, laid out like bottles in a case
  const gridEl = document.getElementById('pack-grid');
  const nEl = document.getElementById('pack-n');
  const lEl = document.getElementById('pack-l');
  const DROP = '<svg viewBox="0 -22 100 124"><path d="M50 -11.5 L82.25 28.38 A41.5 41.5 0 1 1 17.75 28.38 Z"/></svg>';
  const COLS = { 12: 4, 24: 6, 48: 8 };
  let shownCount = 0;
  const drawPack = (pack) => {
    if (pack.count === shownCount) return;
    shownCount = pack.count;
    nEl.textContent = pack.count;
    lEl.textContent = pack.count >= 48 ? 'bottles · two cases' : pack.count >= 24 ? 'bottles · one case' : 'bottles · one pack';
    gridEl.style.setProperty('--cols', COLS[pack.count] || Math.ceil(Math.sqrt(pack.count * 1.5)));
    gridEl.innerHTML = Array.from({ length: pack.count }, (_, i) => `<i style="--i:${i}">${DROP}</i>`).join('');
    gridEl.classList.remove('in'); void gridEl.offsetWidth; gridEl.classList.add('in');
  };

  const showImage = () => {
    const src = packImages.hero;
    if (!src || img.getAttribute('src') === src) return;
    img.classList.add('swap');
    const next = new Image();
    next.onload = () => { img.src = src; img.alt = 'Hydor bottle'; requestAnimationFrame(() => img.classList.remove('swap')); };
    next.src = src;
  };
  onPackImages(showImage);

  const render = () => {
    const pack = packById(state.packId);
    const unit = unitPrice(state.packId, state.plan);
    priceNow.textContent = money(unit);
    drawPack(pack);
    priceWas.hidden = unit === pack.price;
    priceWas.textContent = money(pack.price);
    pricePer.textContent = pack.count > 1 ? `${money(unit / pack.count)} per bottle` : '';
    plansEl.querySelectorAll('[data-plan-price]').forEach((el) => { el.textContent = money(unitPrice(state.packId, el.dataset.planPrice)); });
    plansEl.querySelectorAll('.every').forEach((el) => { el.hidden = state.plan !== 'sub'; });
    addSum.textContent = `· ${money(unit * state.qty)}`;
    qtyEl.value = state.qty;
    thumbs.querySelectorAll('[data-thumb]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.thumb === state.packId)));
    document.getElementById('buybar-price').textContent = `Cases from ${money(PACKS[0].price)}`;
    showImage();
  };

  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'pack') state.packId = t.value;
    if (t.name === 'plan') state.plan = t.value;
    if (t.name === 'every') state.every = +t.value;
    render();
  });
  thumbs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-thumb]');
    if (!b) return;
    state.packId = b.dataset.thumb;
    form.querySelector(`input[name="pack"][value="${state.packId}"]`).checked = true;
    render();
  });
  form.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
    state.qty = Math.max(1, Math.min(MAX_QTY, state.qty + +b.dataset.step));
    render();
  }));
  qtyEl.addEventListener('input', () => {
    const v = parseInt(qtyEl.value, 10);
    if (!Number.isNaN(v)) { state.qty = Math.max(1, Math.min(MAX_QTY, v)); addSum.textContent = `· ${money(unitPrice(state.packId, state.plan) * state.qty)}`; }
  });
  qtyEl.addEventListener('blur', render);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const key = cart.add({ packId: state.packId, plan: state.plan, every: state.every, qty: state.qty });
    addBtn.querySelector('span').textContent = 'Added';
    setTimeout(() => { addBtn.querySelector('span').textContent = 'Add to cart'; }, 1400);
    onAdded?.(key);
  });

  render();
  return { select(packId) { state.packId = packId; render(); } };
}

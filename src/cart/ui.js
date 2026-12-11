import { cart } from './store.js';
import { money, SHIPPING, MAX_QTY, packById } from '../products.js';
const packLabel = (id) => packById(id).label;
import { packImages, onPackImages } from '../shop.js';
import { trapFocus } from '../util.js';

/* Cart drawer: slide-in panel, quantity steppers, remove with undo. */

export function mountCart({ onCheckout }) {
  const el = document.getElementById('cart');
  const scrim = document.getElementById('scrim');
  const list = document.getElementById('cart-lines');
  const countBadge = document.getElementById('cart-count');
  const openBtn = document.getElementById('cart-open');
  const toast = document.getElementById('toast');
  let lastFocus = null, release = null, freshKey = null, toastTimer = 0;

  const open = () => {
    if (!el.hidden && el.classList.contains('on')) return;
    lastFocus = document.activeElement;
    el.hidden = false; scrim.hidden = false;
    document.documentElement.classList.add('lock');
    requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add('on'); scrim.classList.add('on'); }));
    release = trapFocus(el);
    setTimeout(() => el.querySelector('[data-close]')?.focus({ preventScroll: true }), 60);
    document.dispatchEvent(new CustomEvent('overlay', { detail: true }));
  };
  const close = () => {
    el.classList.remove('on'); scrim.classList.remove('on');
    document.documentElement.classList.remove('lock');
    release?.();
    const done = () => { el.hidden = true; scrim.hidden = true; };
    matchMedia('(prefers-reduced-motion: reduce)').matches ? done() : setTimeout(done, 500);
    lastFocus?.focus?.({ preventScroll: true });
    document.dispatchEvent(new CustomEvent('overlay', { detail: false }));
  };

  openBtn.addEventListener('click', open);
  scrim.addEventListener('click', close);
  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-close]');
    if (c) { close(); if (c.getAttribute('href') === '#shop') document.getElementById('shop').scrollIntoView({ behavior: 'smooth' }); e.preventDefault(); }
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  list.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const key = b.closest('[data-key]')?.dataset.key;
    if (b.dataset.step) {
      const line = cart.lines().find((l) => l.key === key);
      if (line) {
        if (line.qty + +b.dataset.step <= 0) removeLine(key);
        else cart.setQty(key, line.qty + +b.dataset.step);
      }
    }
    if (b.dataset.remove != null) removeLine(key);
  });
  list.addEventListener('change', (e) => {
    const input = e.target.closest('input');
    if (!input) return;
    const key = input.closest('[data-key]').dataset.key;
    const v = parseInt(input.value, 10);
    if (Number.isNaN(v) || v <= 0) removeLine(key);
    else cart.setQty(key, Math.min(MAX_QTY, v));
  });

  function removeLine(key) {
    const li = list.querySelector(`[data-key="${CSS.escape(key)}"]`);
    const go = () => {
      const removed = cart.remove(key);
      if (!removed) return;
      const label = `Hydor · ${removed.line.qty > 1 ? `${removed.line.qty} × ` : ''}${packLabel(removed.line.packId)}`;
      showToast(`Removed ${label}`, () => cart.restore(removed));
    };
    if (li && !matchMedia('(prefers-reduced-motion: reduce)').matches) { li.classList.add('out'); setTimeout(go, 280); }
    else go();
  }

  function showToast(msg, undo) {
    clearTimeout(toastTimer);
    toast.hidden = false;
    toast.innerHTML = `<span>${msg}</span><button type="button">Undo</button>`;
    toast.querySelector('button').onclick = () => { undo(); toast.hidden = true; };
    toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
  }

  const render = () => {
    const lines = cart.lines();
    const n = cart.count();
    const t = cart.totals();
    el.classList.toggle('empty', !lines.length);
    document.getElementById('cart-n').textContent = n ? `(${n})` : '';
    countBadge.hidden = !n;
    if (countBadge.textContent !== String(n)) {
      countBadge.textContent = n;
      countBadge.classList.remove('bump'); void countBadge.offsetWidth; countBadge.classList.add('bump');
    }
    openBtn.setAttribute('aria-label', `Open cart, ${n} item${n === 1 ? '' : 's'}`);

    const ship = document.getElementById('ship-msg');
    ship.innerHTML = t.toFree > 0
      ? `You’re <strong>${money(t.toFree)}</strong> away from free standard shipping.`
      : `<strong>Free standard shipping</strong> unlocked.`;
    document.getElementById('ship-meter').style.transform = `scaleX(${Math.min(1, t.subtotal / SHIPPING.freeOver)})`;

    list.innerHTML = lines.map((l) => {
      const src = packImages[l.packId] || 'media/studio-portrait.jpg?v=3';
      const sub = l.plan === 'sub' ? `Subscription · every ${l.every} weeks` : 'One-time purchase';
      return `
      <li class="line-item${l.key === freshKey ? ' new' : ''}" data-key="${l.key}">
        <div class="line-item__img"><img src="${src}" alt="" data-pack="${l.packId}"></div>
        <div>
          <p class="line-item__t">Hydor · ${l.pack.label}</p>
          <p class="line-item__s">${sub}</p>
          <div class="qty qty--sm" role="group" aria-label="Quantity for ${l.pack.label}">
            <button type="button" data-step="-1" aria-label="${l.qty === 1 ? 'Remove' : 'Decrease'}">−</button>
            <input type="number" inputmode="numeric" min="1" max="${MAX_QTY}" value="${l.qty}" aria-label="Quantity">
            <button type="button" data-step="1" aria-label="Increase" ${l.qty >= MAX_QTY ? 'disabled' : ''}>+</button>
          </div>
        </div>
        <div class="line-item__r">
          <span class="line-item__p">${money(l.unit * l.qty)}${l.unit !== l.pack.price ? `<s>${money(l.pack.price * l.qty)}</s>` : ''}</span>
          <button class="link-btn" type="button" data-remove>Remove</button>
        </div>
      </li>`;
    }).join('');
    freshKey = null;

    document.getElementById('sum-sub').textContent = money(t.subtotal);
    document.getElementById('sum-save-row').hidden = !t.savings;
    document.getElementById('sum-save').textContent = `−${money(t.savings)}`;
  };

  onPackImages(() => list.querySelectorAll('img[data-pack]').forEach((i) => { const s = packImages[i.dataset.pack]; if (s) i.src = s; }));
  cart.on(render);
  render();
  document.getElementById('checkout-btn').addEventListener('click', () => { close(); onCheckout(); });

  return {
    open,
    close,
    added(key) { freshKey = key; render(); open(); },
  };
}

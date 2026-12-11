import { cart } from './store.js';
import { money, SHIPPING } from '../products.js';
import { trapFocus } from '../util.js';

/* Demo checkout: information → shipping → review → confirmation.
   Validates like a real store and keeps the contact details for next time,
   but takes no payment. Swap placeOrder() for Shopify/Stripe to go live. */

const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
const INFO_KEY = 'hydor:checkout:v1';

export function mountCheckout() {
  const el = document.getElementById('checkout');
  const panes = [...el.querySelectorAll('[data-pane]')];
  const steps = [...el.querySelectorAll('#co-steps li')];
  const info = el.querySelector('[data-pane="info"]');
  const shipForm = el.querySelector('[data-pane="ship"]');
  const review = el.querySelector('[data-pane="review"]');
  const state = { step: 'info', ship: 'standard', data: load() };
  let release = null, lastFocus = null;

  info.querySelector('select[name="state"]').innerHTML = `<option value="">Select</option>${STATES.map((s) => `<option>${s}</option>`).join('')}`;
  for (const [k, v] of Object.entries(state.data)) { const f = info.elements[k]; if (f) f.value = v; }

  function load() { try { return JSON.parse(localStorage.getItem(INFO_KEY) || '{}'); } catch { return {}; } }
  function save() { try { localStorage.setItem(INFO_KEY, JSON.stringify(state.data)); } catch { /* ignore */ } }

  const go = (step) => {
    state.step = step;
    panes.forEach((p) => { p.hidden = p.dataset.pane !== step; });
    const order = ['info', 'ship', 'review'];
    const i = order.indexOf(step);
    steps.forEach((li, j) => { li.classList.toggle('on', j === i); li.classList.toggle('done', i < 0 ? true : j < i); });
    el.querySelector('#co-summary').hidden = step === 'done';
    render();
    el.scrollTop = 0;
    const focusTarget = step === 'done' ? el.querySelector('[data-pane="done"]') : el.querySelector(`[data-pane="${step}"] input, [data-pane="${step}"] button[type="submit"]`);
    setTimeout(() => focusTarget?.focus({ preventScroll: true }), 50);
  };

  const summaryHTML = (withShip) => {
    const t = cart.totals(withShip ? state.ship : null);
    return `${cart.lines().map((l) => `<div class="co-line"><span>${l.qty} × ${l.pack.label}${l.plan === 'sub' ? ` · every ${l.every} wks` : ''}</span><span>${money(l.unit * l.qty)}</span></div>`).join('')}
      <div class="co-totals">
        <div><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
        ${t.savings ? `<div><span>Subscription savings</span><span>−${money(t.savings)}</span></div>` : ''}
        <div><span>Shipping</span><span>${withShip ? (t.shipping ? money(t.shipping) : 'Free') : 'Next step'}</span></div>
        <div><span>Tax</span><span>Calculated by your payment provider</span></div>
        <div class="t"><span>Total</span><span>${money(t.total)}</span></div>
      </div>`;
  };

  const render = () => {
    const withShip = state.step !== 'info';
    el.querySelector('#co-summary-body').innerHTML = summaryHTML(withShip);
    el.querySelector('#co-total-top').textContent = money(cart.totals(withShip ? state.ship : null).total);
    const t = cart.totals();
    el.querySelector('#ship-opts').innerHTML = SHIPPING.methods.map((m) => {
      const free = m.id === 'standard' && t.subtotal >= SHIPPING.freeOver;
      return `<label class="choice"><input type="radio" name="ship" value="${m.id}" ${m.id === state.ship ? 'checked' : ''}>
        <span class="choice__box"><span><span class="choice__t">${m.label}</span><br><span class="choice__s">${m.eta}</span></span><span class="choice__t">${free ? 'Free' : money(m.price)}</span></span></label>`;
    }).join('');
    const d = state.data;
    el.querySelector('#co-addr').textContent = d.address1 ? `Ship to ${d.first} ${d.last}, ${d.address1}${d.address2 ? `, ${d.address2}` : ''}, ${d.city}, ${d.state} ${d.zip}` : '';
    el.querySelector('#co-review').innerHTML = `${summaryHTML(true)}<p class="co__addr">${d.email || ''}<br>${el.querySelector('#co-addr').textContent}</p>`;
  };

  // ---- validation ----
  const check = (input) => {
    const field = input.closest('.field');
    let msg = '';
    const v = input.value.trim();
    if (input.required && !v) msg = 'Required';
    else if (input.type === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) msg = 'Enter a valid email';
    else if (input.name === 'zip' && v && !/^\d{5}(-\d{4})?$/.test(v)) msg = 'Enter a 5-digit ZIP';
    field.classList.toggle('bad', !!msg);
    let err = field.querySelector('.err');
    if (msg) {
      if (!err) { err = document.createElement('span'); err.className = 'err'; err.id = `err-${input.name}`; field.append(err); }
      err.textContent = msg;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', err.id);
    } else {
      err?.remove();
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
    return !msg;
  };
  info.addEventListener('blur', (e) => { if (e.target.matches('input, select') && e.target.value) check(e.target); }, true);
  info.addEventListener('input', (e) => { if (e.target.closest('.field.bad')) check(e.target); });

  info.addEventListener('submit', (e) => {
    e.preventDefault();
    const fields = [...info.querySelectorAll('input, select')];
    const bad = fields.filter((f) => !check(f));
    if (bad.length) { bad[0].focus(); return; }
    fields.forEach((f) => { state.data[f.name] = f.value.trim(); });
    save();
    go('ship');
  });
  shipForm.addEventListener('change', (e) => { if (e.target.name === 'ship') { state.ship = e.target.value; render(); } });
  shipForm.addEventListener('submit', (e) => { e.preventDefault(); go('review'); });
  el.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => go(b.dataset.back)));

  review.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = el.querySelector('#place-btn');
    btn.disabled = true; btn.textContent = 'Placing order…';
    const order = await placeOrder({ lines: cart.lines(), totals: cart.totals(state.ship), customer: state.data, shipping: state.ship });
    btn.disabled = false; btn.textContent = 'Place order';
    cart.clear();
    el.querySelector('#done-msg').textContent = `Order ${order.id} is confirmed (demo). A receipt would go to ${state.data.email}.`;
    go('done');
  });

  el.addEventListener('click', (e) => { if (e.target.closest('[data-co-close]')) close(); });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  function open() {
    if (!cart.count()) return;
    lastFocus = document.activeElement;
    el.hidden = false;
    document.documentElement.classList.add('lock');
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
    release = trapFocus(el);
    go('info');
    document.dispatchEvent(new CustomEvent('overlay', { detail: true }));
  }
  function close() {
    el.classList.remove('on');
    document.documentElement.classList.remove('lock');
    release?.();
    setTimeout(() => { el.hidden = true; }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450);
    lastFocus?.focus?.({ preventScroll: true });
    document.dispatchEvent(new CustomEvent('overlay', { detail: false }));
  }
  cart.on(() => { if (!el.hidden && state.step !== 'done') render(); });
  return { open, close };
}

/** Stand-in for a payment provider. */
async function placeOrder(payload) {
  await new Promise((r) => setTimeout(r, 900));
  const id = `HY-${Date.now().toString(36).slice(-6).toUpperCase()}`;
  try {
    const past = JSON.parse(localStorage.getItem('hydor:orders:v1') || '[]');
    past.push({ id, at: new Date().toISOString(), total: payload.totals.total, items: payload.lines.map((l) => ({ pack: l.packId, plan: l.plan, qty: l.qty })) });
    localStorage.setItem('hydor:orders:v1', JSON.stringify(past.slice(-20)));
  } catch { /* ignore */ }
  return { id };
}

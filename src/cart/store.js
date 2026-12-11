import { PACKS, MAX_QTY, SHIPPING, packById, planById, unitPrice } from '../products.js';

/* Cart state, saved in localStorage and kept in sync across tabs. */

const KEY = 'hydor:cart:v1';
const bus = new EventTarget();
let lines = load();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    // drop anything that no longer matches the catalogue
    return raw
      .filter((l) => l && PACKS.some((p) => p.id === l.packId))
      .map((l) => ({
        packId: l.packId,
        plan: planById(l.plan).id,
        every: l.plan === 'sub' ? (+l.every || 4) : null,
        qty: Math.max(1, Math.min(MAX_QTY, Math.round(+l.qty) || 1)),
      }));
  } catch {
    return [];
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* private mode: keep in memory */ }
  bus.dispatchEvent(new CustomEvent('change'));
}

export const keyOf = (l) => `${l.packId}|${l.plan}|${l.every ?? ''}`;

export const cart = {
  on(fn) { bus.addEventListener('change', fn); return () => bus.removeEventListener('change', fn); },
  lines: () => lines.map((l) => ({ ...l, key: keyOf(l), pack: packById(l.packId), unit: unitPrice(l.packId, l.plan) })),
  count: () => lines.reduce((n, l) => n + l.qty, 0),
  bottles: () => lines.reduce((n, l) => n + l.qty * packById(l.packId).count, 0),

  add({ packId, plan = 'once', every = null, qty = 1 }) {
    const line = { packId, plan, every: plan === 'sub' ? every || 4 : null, qty: 0 };
    const k = keyOf(line);
    const found = lines.find((l) => keyOf(l) === k);
    if (found) found.qty = Math.min(MAX_QTY, found.qty + qty);
    else lines.push({ ...line, qty: Math.min(MAX_QTY, qty) });
    save();
    return k;
  },
  setQty(key, qty) {
    const l = lines.find((x) => keyOf(x) === key);
    if (!l) return;
    if (qty <= 0) return cart.remove(key);
    l.qty = Math.min(MAX_QTY, Math.round(qty));
    save();
  },
  remove(key) {
    const i = lines.findIndex((x) => keyOf(x) === key);
    if (i < 0) return null;
    const [removed] = lines.splice(i, 1);
    save();
    return { line: removed, index: i };
  },
  restore({ line, index }) {
    const k = keyOf(line);
    const found = lines.find((l) => keyOf(l) === k);
    if (found) found.qty = Math.min(MAX_QTY, found.qty + line.qty);
    else lines.splice(Math.min(index, lines.length), 0, line);
    save();
  },
  clear() { lines = []; save(); },

  totals(shippingId = null) {
    const ls = cart.lines();
    const full = ls.reduce((s, l) => s + l.pack.price * l.qty, 0);
    const subtotal = ls.reduce((s, l) => s + l.unit * l.qty, 0);
    const savings = Math.max(0, full - subtotal);
    const free = subtotal >= SHIPPING.freeOver;
    const method = SHIPPING.methods.find((m) => m.id === shippingId);
    const shipping = !method || !ls.length ? 0 : method.id === 'standard' && free ? 0 : method.price;
    return {
      full, subtotal, savings, shipping,
      toFree: Math.max(0, SHIPPING.freeOver - subtotal),
      total: subtotal + shipping,
    };
  },
};

// another tab changed the cart
addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  lines = load();
  bus.dispatchEvent(new CustomEvent('change'));
});

/* ------------------------------------------------------------------
   Catalogue + store settings.

   PLACEHOLDERS: hydorwater.com lists no bottle size, prices or pack
   options, so every number below is a stand-in. Change them here and
   the whole page (shop, cart, checkout) follows.
   ------------------------------------------------------------------ */

export const CURRENCY = 'USD';
export const LOCALE = 'en-US';

export const PRODUCT = {
  name: 'Hydor',
  subtitle: 'Cellular Hydration Water',
  volume: '', // e.g. '1 L' once confirmed; left empty rather than guessed
};

export const PACKS = [
  { id: 'single', label: 'Single bottle', short: '1', count: 1, price: 3.5 },
  { id: 'six', label: '6-pack', short: '6', count: 6, price: 19 },
  { id: 'twelve', label: '12-pack', short: '12', count: 12, price: 36, badge: 'Popular' },
  { id: 'case', label: 'Case of 24', short: '24', count: 24, price: 66, badge: 'Best value' },
];

export const PLANS = [
  { id: 'once', label: 'One-time purchase', discount: 0 },
  { id: 'sub', label: 'Subscribe & save', discount: 0.1, every: [2, 4, 6] }, // weeks
];

export const SHIPPING = {
  freeOver: 50,
  methods: [
    { id: 'standard', label: 'Standard', eta: '3 to 5 business days', price: 6.95 },
    { id: 'express', label: 'Express', eta: '1 to 2 business days', price: 14.95 },
  ],
};

export const MAX_QTY = 99;

const fmt = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY });
export const money = (n) => fmt.format(Math.round(n * 100) / 100);
export const packById = (id) => PACKS.find((p) => p.id === id) || PACKS[0];
export const planById = (id) => PLANS.find((p) => p.id === id) || PLANS[0];
export const unitPrice = (packId, planId) => {
  const p = packById(packId), plan = planById(planId);
  return Math.round(p.price * (1 - plan.discount) * 100) / 100;
};

/* The Hydor wordmark: HYD + droplet + R. Rendered as text + inline SVG so it stays sharp
   at any size and inherits colour; the droplet uses the brand cyan. */
const DROP = '<svg viewBox="0 -22 100 124" aria-hidden="true" focusable="false"><path pathLength="1" d="M50 -11.5 L82.25 28.38 A41.5 41.5 0 1 1 17.75 28.38 Z"/></svg>';

export function mountWordmarks(root = document) {
  root.querySelectorAll('[data-wordmark]').forEach((el) => {
    if (el.dataset.done) return;
    el.dataset.done = '1';
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', 'Hydor');
    el.innerHTML = `<span aria-hidden="true">HYD</span>${DROP}<span aria-hidden="true">R</span>`;
  });
}

/* Keep keyboard focus inside a modal panel. Returns a release function. */
export function trapFocus(root) {
  const sel = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
  const onKey = (e) => {
    if (e.key !== 'Tab') return;
    const items = [...root.querySelectorAll(sel)].filter((n) => n.offsetParent !== null || n === document.activeElement);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  root.addEventListener('keydown', onKey);
  // everything else becomes inert while the panel is open
  const others = [...document.body.children].filter((n) => n !== root && !root.contains(n) && n.tagName !== 'SCRIPT');
  others.forEach((n) => n.setAttribute('inert', ''));
  return () => {
    root.removeEventListener('keydown', onKey);
    others.forEach((n) => n.removeAttribute('inert'));
  };
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };

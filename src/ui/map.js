// The map's canvas: pan, zoom, keys and the frame loop. What is drawn comes from paintInto(g, view, now).
import { HALF_M } from '../constants.js';
export function createMap(canvas, { paint, moving, hover, down, move, up, click, double }) {
  const g = canvas.getContext('2d', { alpha: false }), v = { cx: 0, cy: 0, s: 0.1, w: 1, h: 1, k: 1 };
  let queued = false, fitted = true, glide = 0;
  const frame = (now) => { queued = false; paint(g, v, now); if (moving()) draw(); };
  const draw = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  const fitScale = () => Math.min(v.w, v.h) * 0.965 / (2 * HALF_M);
  const limit = () => { v.s = Math.min(6 * v.k, Math.max(fitScale() * 0.6, v.s)); v.cx = Math.max(-HALF_M, Math.min(HALF_M, v.cx)); v.cy = Math.max(-HALF_M, Math.min(HALF_M, v.cy)); };
  const world = (x, y) => [v.cx + (x - v.w / 2) / v.s, v.cy - (y - v.h / 2) / v.s];
  const at = (e) => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * v.k, (e.clientY - b.top) * v.k]; };
  function fit() { cancelAnimationFrame(glide); fitted = true; v.cx = v.cy = 0; v.s = fitScale(); draw(); }
  function pan(dx, dy) { cancelAnimationFrame(glide); fitted = false; v.cx -= dx / v.s; v.cy += dy / v.s; limit(); draw(); }
  function zoom(f, x = v.w / 2, y = v.h / 2) { cancelAnimationFrame(glide); fitted = false; const [a, b] = world(x, y); v.s *= f; limit(); v.cx = a - (x - v.w / 2) / v.s; v.cy = b + (y - v.h / 2) / v.s; limit(); draw(); }
  function goTo(x, y, s = v.s) {                         // a short glide, or a jump when motion is unwelcome
    fitted = false; const from = { ...v }, t0 = performance.now(), ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260;
    cancelAnimationFrame(glide);
    const go = (now) => { const t = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1, e = t * (2 - t); v.cx = from.cx + (x - from.cx) * e; v.cy = from.cy + (y - from.cy) * e; v.s = from.s * (s / from.s) ** e; limit(); draw(); if (t < 1) glide = requestAnimationFrame(go); };
    go(t0);
  }
  new ResizeObserver(() => {
    const k = devicePixelRatio || 1, b = canvas.getBoundingClientRect(); if (!b.width) return;
    v.s *= k / v.k; v.k = k; v.w = canvas.width = Math.round(b.width * k); v.h = canvas.height = Math.round(b.height * k);
    if (fitted) fit(); limit(); draw();
  }).observe(canvas);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); const m = (e.deltaMode ? 24 : 1) * v.k;
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.01), ...at(e)); else pan(-e.deltaX * m, -e.deltaY * m);
  }, { passive: false });
  let held = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return; canvas.setPointerCapture(e.pointerId); canvas.focus({ preventScroll: true });
    const [x, y] = at(e); held = { x, y, x0: x, y0: y, taken: down(x, y, ...world(x, y)), moved: false }; draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = at(e); if (hover(...world(x, y))) draw(); if (!held) return;
    if (!held.moved && Math.hypot(x - held.x0, y - held.y0) > 4 * v.k) held.moved = true;
    if (held.taken) { move(...world(x, y)); draw(); } else if (held.moved) { canvas.style.cursor = 'grabbing'; pan(x - held.x, y - held.y); }
    held.x = x; held.y = y;
  });
  const release = (e) => { if (!held) return; const q = held; held = null; canvas.style.cursor = ''; if (q.taken) up(); else if (!q.moved && e.type === 'pointerup') click(q.x, q.y, ...world(q.x, q.y)); draw(); };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('dblclick', (e) => { const p = at(e); double(...p, ...world(...p)); draw(); });
  canvas.addEventListener('pointerleave', () => hover(null));
  canvas.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const d = 80 * v.k, act = { ArrowLeft: () => pan(d, 0), ArrowRight: () => pan(-d, 0), ArrowUp: () => pan(0, d), ArrowDown: () => pan(0, -d), '+': () => zoom(1.35), '=': () => zoom(1.35), '-': () => zoom(1 / 1.35), _: () => zoom(1 / 1.35), 0: fit }[e.key];
    if (act) { e.preventDefault(); act(); }
  });
  return { view: v, draw, fit, zoom, goTo };
}

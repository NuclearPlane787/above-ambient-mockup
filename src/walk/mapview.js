// The map while walking: the whole world on one canvas, to zoom, drag and point at, with the trackpad, a mouse or the keys.
// What stands on it (you, your way, a trip, a guess) is put into `marks` by hud.js; this file only draws and reads.
import { HALF_M, SIZE_M } from '../constants.js';
import { centroid } from '../geometry.js';
import { BIOMES, TREES } from '../colour.js';
import { KINDS, ICE, LAKE_ICE } from './cover.js';
import { markSign } from '../ui/draw.js';
import { all, SYMBOLS } from '../formations/list.js';

const INK = '#f1f4ef', DARK = 'rgba(13,17,20,0.78)', WARM = '#f0a75c', COOL = '#a9dcff', FONT = 'system-ui, sans-serif', SIDE_PX = 280, STONE = '#f6efdc', signs = {};   // SIDE_PX: kept free for the card on the right

// ---- the ground from above: the planner's own picture if there is one, else drawn from what the walk has loaded anyway
function shade(px, j, r, g, b, gx, gy) {                              // light from the north-west, as on the planner's map
  const l = Math.sqrt(gx * gx * 2.56 + gy * gy * 2.56 + 1), s = (gx * 0.88 - gy * 0.88 + 0.63) / l, q = 0.42 + 0.92 * Math.max(0, s);
  px[j] = r * q; px[j + 1] = g * q; px[j + 2] = b * q + (s < 0.6 ? (0.6 - s) * 14 : 0); px[j + 3] = 255;
}
const blank = (m) => { const c = document.createElement('canvas'); c.width = c.height = m; const g = c.getContext('2d'); return { c, g, im: g.createImageData(m, m) }; };
function fromCover(land, cover) {
  const { n, step, top, W } = land, q = n > 1009 ? 2 : 1, m = Math.floor((n - 1) / q) + 1, { c, g, im } = blank(m), px = im.data, tops = KINDS.map((id) => TREES[BIOMES[id]?.tree]?.top ?? [58, 78, 52]), { albedo: A, mix: M } = cover;
  const at = (i) => W.waterKind[i] ? W.waterLevel[i] : top[i];
  for (let r = 0; r < m; r++) for (let a = 0; a < m; a++) {
    const R = r * q, C = a * q, i = R * n + C, k = i * 4, e = C < n - 1 ? i + 1 : i, w = C ? i - 1 : i, no = R ? i - n : i, so = R < n - 1 ? i + n : i, gx = (at(e) - at(w)) / ((e - w) * step), gy = (at(no) - at(so)) / ((so - no) / n * step);
    let x = A[k], y = A[k + 1], z = A[k + 2]; const id = M[k], t = M[k + 2] / 255 * 0.75, s = A[k + 3] / 255, tree = tops[id];
    if (W.waterKind[i] && !W.frozen[i]) { const d = 1 - 1 / (1 + Math.max(0, W.waterLevel[i] - W.h[i]) / 9); x = 92 - 76 * d; y = 150 - 100 * d; z = 158 - 70 * d; }
    else if (id === LAKE_ICE || W.waterKind[i]) { x = 198; y = 218; z = 230; } else if (id === ICE) { const v = Math.min(1, Math.sqrt(gx * gx + gy * gy) * 1.1); x = 232 - 128 * v; y = 240 - 74 * v; z = 244 - 24 * v; }
    else { if (tree) { x += (tree[0] - x) * t; y += (tree[1] - y) * t; z += (tree[2] - z) * t; } x += (228 - x) * s; y += (234 - y) * s; z += (242 - z) * s; }
    shade(px, (r * m + a) * 4, x, y, z, gx, gy);
  }
  g.putImageData(im, 0, 0); return c;
}
async function fromKinds(land, m = 252) {                             // slower and plainer, a few rows a frame
  const { c, g, im } = blank(m), cell = SIZE_M / (m - 1); let t = performance.now();
  for (let r = 0; r < m; r++) {
    for (let a = 0; a < m; a++) {
      const x = a * cell - HALF_M, y = HALF_M - r * cell, k = land.kind(x, y), w = land.water(x, y), s = land.slope(x, y), j = (r * m + a) * 4;
      const [R, G, B] = w && !w.frozen ? [40, 96, 122] : k.ice || k.snow > 0.55 || w ? [224, 231, 238] : k.rock > 0.5 ? BIOMES[k.id]?.rock ?? [120, 117, 118] : BIOMES[k.id]?.a ?? (k.mean < -8 ? [135, 130, 111] : k.mean < 3 ? [140, 132, 96] : k.wet > 0.5 ? [112, 148, 74] : [196, 168, 96]);
      shade(im.data, j, R, G, B, w ? 0 : s.x, w ? 0 : s.y);
    }
    if (performance.now() - t > 7) { await new Promise((f) => setTimeout(f)); t = performance.now(); }
  }
  g.putImageData(im, 0, 0); return c;
}
export async function worldPicture({ mapImage, land, cover }) {
  try { const p = typeof mapImage === 'function' ? await mapImage() : await mapImage; if (p?.width) return p; } catch (e) { console.warn(`walk: the planner's map: ${e.message}`); }
  return cover ? fromCover(land, cover) : fromKinds(land);
}

export const signSize = (s) => Math.min(2, Math.max(0.85, s * 6));     // a formation's sign, against its box of 16: s: dots to a metre
// ---- the view. click(x, y): a place pointed at, in metres. marks: { img, bare, me, trail, trip, spot, guess }, all but img optional
export function createMapView(canvas, land, { click }) {
  const g = canvas.getContext('2d', { alpha: false }), v = { cx: 0, cy: 0, s: 0.08, w: 1, h: 1, k: 1, ox: 0, oy: 0 }, marks = {}, L = land.L, shapes = all(L);
  let queued = 0, fitted = true, held = null, cross = null;            // cross: the pointer of somebody using the keys
  const X = (x) => (x - v.cx) * v.s + v.ox, Y = (y) => v.oy - (y - v.cy) * v.s, world = (px, py) => [v.cx + (px - v.ox) / v.s, v.cy - (py - v.oy) / v.s];
  const draw = () => { queued ||= requestAnimationFrame(() => { queued = 0; if (v.w > 1) paint(); }); };
  const whole = () => (Math.min(v.h, v.w) - 24 * v.k) / SIZE_M, clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
  function fit() { fitted = true; v.cx = v.cy = 0; v.s = whole(); const half = v.s * HALF_M; v.oy = v.h / 2; v.ox = Math.max(half + 8 * v.k, Math.min(v.w / 2, v.w - SIDE_PX * v.k - half)); draw(); }
  function limit() { v.s = clamp(v.s, whole(), 4 * v.k); if (v.s <= whole() * 1.001) return fit(); v.cx = clamp(v.cx, -HALF_M, HALF_M); v.cy = clamp(v.cy, -HALF_M, HALF_M); }
  function zoom(f, px = v.ox, py = v.oy) { const [a, b] = world(px, py); fitted = false; v.s = clamp(v.s * f, whole(), 4 * v.k); v.cx = a - (px - v.ox) / v.s; v.cy = b + (py - v.oy) / v.s; limit(); draw(); }
  function pan(dx, dy) { fitted = false; v.cx -= dx / v.s; v.cy += dy / v.s; limit(); draw(); }
  const seen = new ResizeObserver(() => { const b = canvas.getBoundingClientRect(), k = devicePixelRatio || 1; if (!b.width) return; v.s *= k / v.k; v.k = k; v.w = canvas.width = Math.round(b.width * k); v.h = canvas.height = Math.round(b.height * k); if (fitted) fit(); else limit(); draw(); });
  seen.observe(canvas);

  // ---- hands
  const at = (e) => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * v.k, (e.clientY - b.top) * v.k]; }, inside = ([x, y]) => Math.abs(x) <= HALF_M && Math.abs(y) <= HALF_M;
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); const d = clamp(e.deltaY * (e.deltaMode ? 24 : 1), -120, 120); zoom(Math.exp(-d * (e.ctrlKey ? 0.012 : 0.0028)), ...at(e)); }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => { if (e.button) return; canvas.setPointerCapture(e.pointerId); const [x, y] = at(e); held = { x, y, x0: x, y0: y, moved: false }; cross = null; });
  canvas.addEventListener('pointermove', (e) => { if (!held) return; const [x, y] = at(e); if (!held.moved && Math.hypot(x - held.x0, y - held.y0) > 5 * v.k) { held.moved = true; canvas.style.cursor = 'grabbing'; } if (held.moved) pan(x - held.x, y - held.y); held.x = x; held.y = y; });
  const let_go = (e) => { const h = held; held = null; canvas.style.cursor = ''; if (h && !h.moved && e.type === 'pointerup') { const p = world(h.x, h.y); if (inside(p)) click(...p); } draw(); };
  canvas.addEventListener('pointerup', let_go); canvas.addEventListener('pointercancel', let_go);
  canvas.addEventListener('blur', () => { cross = null; draw(); });
  canvas.addEventListener('keydown', (e) => {                         // arrows move a cross, Enter points with it
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const d = (e.shiftKey ? 6 : 28) * v.k / v.s, go = (x, y) => { cross ??= marks.me && !marks.bare ? [marks.me.x, marks.me.y] : [v.cx, v.cy]; cross = [clamp(cross[0] + x, -HALF_M, HALF_M), clamp(cross[1] + y, -HALF_M, HALF_M)]; const m = 60 * v.k, px = X(cross[0]), py = Y(cross[1]); if (!fitted) pan(px < m ? m - px : px > v.w - m ? v.w - m - px : 0, py < m ? m - py : py > v.h - m ? v.h - m - py : 0); draw(); };
    const near = () => cross ? [X(cross[0]), Y(cross[1])] : [];
    const act = { ArrowLeft: () => go(-d, 0), ArrowRight: () => go(d, 0), ArrowUp: () => go(0, d), ArrowDown: () => go(0, -d), '+': () => zoom(1.4, ...near()), '=': () => zoom(1.4, ...near()), '-': () => zoom(1 / 1.4, ...near()), 0: fit, Enter: () => cross && click(...cross), ' ': () => cross && click(...cross) }[e.key];
    if (act) { e.preventDefault(); e.stopPropagation(); act(); }
  });

  // ---- drawing
  const pen = (colour, width, dash = [], cap = 'round') => { g.strokeStyle = colour; g.lineWidth = width * v.k; g.lineCap = cap; g.lineJoin = 'round'; g.setLineDash(dash.map((d) => d * v.k)); g.stroke(); g.setLineDash([]); };
  function trace(pts) { let on = false; g.beginPath(); for (const p of pts) { if (!p) { on = false; continue; } if (on) g.lineTo(X(p[0]), Y(p[1])); else g.moveTo(X(p[0]), Y(p[1])); on = true; } }
  const ring = (x, y, r, fill, line, w = 1.6) => { g.beginPath(); g.arc(X(x), Y(y), r * v.k, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } if (line) pen(line, w); };
  let boxes = [], edge = [0, 0];                                       // edge: no label hangs out over the sides of the world
  function words(text, x, y, { size = 11.5, weight = 500, colour = INK, centre = false, gap = 8, space = 0, must = false } = {}) {
    g.font = `${weight} ${size * v.k}px ${FONT}`; g.letterSpacing = `${space * v.k}px`; g.textBaseline = 'middle'; g.textAlign = 'left';
    const w = g.measureText(text).width, h = size * 1.25 * v.k, a = X(x), b = Y(y), d = gap * v.k, p = 2 * v.k;
    const spots = centre ? [[-w / 2, 0], [-w / 2, -h * 1.3], [-w / 2, h * 1.3], [-w / 2, -h * 2.6], [-w / 2, h * 2.6]] : [[d, 0], [-d - w, 0], [-w / 2, -d - h / 2], [-w / 2, d + h / 2], [d * 0.5, -d - h / 2], [-w - d * 0.5, -d - h / 2], [d * 0.5, d + h / 2], [-w - d * 0.5, d + h / 2]];
    const free = ([dx, dy]) => { const l = a + dx - p, t = b + dy - h / 2, r = l + w + 2 * p, u = t + h; return l > edge[0] && t > 0 && r < edge[1] && u < v.h && !boxes.some((q) => q[0] < r && q[2] > l && q[1] < u && q[3] > t); };
    const s = spots.find(free) ?? (must ? spots[0] : null); if (s) { const l = a + s[0], t = b + s[1]; boxes.push([l - p, t - h / 2, l + w + p, t + h / 2]); g.lineJoin = 'round'; g.strokeStyle = DARK; g.lineWidth = 3.4 * v.k; g.strokeText(text, l, t); g.fillStyle = colour; g.fillText(text, l, t); }
    g.letterSpacing = '0px'; return !!s;
  }
  const block = (x, y, r) => boxes.push([X(x) - r * v.k, Y(y) - r * v.k, X(x) + r * v.k, Y(y) + r * v.k]);
  function paint() {
    const { img, bare, me, trail, trip, spot, guess } = marks, k = v.k; boxes = []; edge = [Math.max(0, X(-HALF_M)), Math.min(v.w, X(HALF_M))];
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#0f1315'; g.fillRect(0, 0, v.w, v.h);
    if (img?.width) { const cell = SIZE_M / (img.width - 1), a = X(-HALF_M - cell / 2), b = Y(HALF_M + cell / 2), d = (SIZE_M + cell) * v.s; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(img, a, b, d, d); }
    else { g.font = `${13 * k}px ${FONT}`; g.fillStyle = '#96a3a7'; g.textAlign = 'center'; g.fillText('Drawing the map', v.ox, v.oy); g.textAlign = 'left'; }
    // tracks, cables and sites: they stand in the world, so the bare map has them too, without a name
    for (const r of land.W.geometry?.routes ?? []) { if (r.kind === 'rail') { trace(r.line); pen(DARK, 3, [], 'butt'); pen('#e9ece6', 1.1, [], 'butt'); } else if (r.kind === 'ropeway') { trace(r.line); pen(DARK, 2.6, [], 'butt'); pen(WARM, 1, [], 'butt'); pen(WARM, 3, [0.1, 7]); } }
    for (const t of L.trails ?? []) { trace(t.points); pen('rgba(15,19,21,0.55)', 2.6, [4, 3]); pen('#e8dcc2', 1.2, [4, 3]); }
    for (const m of L.marks ?? []) markSign(g, m.kind, X(m.x), Y(m.y), Math.min(1.4, Math.max(0.6, v.s / k * 5)) * k);   // waymarks stand in the world too
    for (const f of shapes) { const q = signSize(v.s / k) * k; g.save(); g.translate(X(f.x), Y(f.y)); g.scale(q, q); g.lineJoin = 'round'; const p = signs[f.id] ??= new Path2D(SYMBOLS[f.id] ?? 'M-6 6L0-7L6 6Z'); g.strokeStyle = DARK; g.lineWidth = 3.4; g.stroke(p); g.fillStyle = STONE; g.fill(p, 'evenodd'); g.restore(); if (!bare) block(f.x, f.y, 7.5 * q / k); }   // so do the formations, each with its own outline: what you see is what you look for here
    if (trail?.length > 1) { trace(trail); pen(DARK, 4.4, [0.1, 6]); pen('#ffe2bd', 2.6, [0.1, 6]); }
    if (trip?.line?.length > 1) { trace(trip.line); pen(DARK, 3.6); pen(COOL, 1.5); }
    if (trip?.way?.length > 1) { trace(trip.way); pen(DARK, 5, [0.1, 6]); pen(WARM, 3.2, [0.1, 6]); }
    for (const s of L.sites ?? []) { const a = X(s.x), b = Y(s.y), q = 3.4 * k; g.fillStyle = DARK; g.fillRect(a - q - 1.4 * k, b - q - 1.4 * k, 2 * q + 2.8 * k, 2 * q + 2.8 * k); g.fillStyle = INK; g.fillRect(a - q, b - q, 2 * q, 2 * q); block(s.x, s.y, 6); }
    if (!bare) {
      const signs = (L.regions ?? []).filter((r) => r.landmark), named = new Set((L.regions ?? []).map((r) => r.name));
      for (const { landmark: m } of signs) { const a = X(m.x), b = Y(m.y), q = 5 * k; g.beginPath(); g.moveTo(a, b - q); g.lineTo(a + q, b + q * 0.75); g.lineTo(a - q, b + q * 0.75); g.closePath(); pen(DARK, 3.4); g.fillStyle = WARM; g.fill(); block(m.x, m.y, 6); }
      if (me) block(me.x, me.y, 11); if (trip) { ring(trip.to.x, trip.to.y, 8, null, DARK, 4.4); ring(trip.to.x, trip.to.y, 8, null, COOL, 2); words(trip.to.name, trip.to.x, trip.to.y, { colour: COOL, weight: 600, gap: 13, must: true }); }
      for (const r of L.regions ?? []) { const c = r.landmark?.name === r.name ? [r.landmark.x, r.landmark.y] : centroid(r.polygon); words(r.name ?? r.id, clamp(c[0], -3500, 3500), clamp(c[1], -3800, 3800) + (r.landmark?.name === r.name ? 14 * k / v.s : 0), { size: 13, weight: 600, centre: true, space: 0.6, colour: '#fbfcf8' }); }
      for (const s of L.sites ?? []) if (trip?.to.name !== (s.name || s.id)) words(s.name || s.id, s.x, s.y);
      for (const { landmark: m } of signs) if (!named.has(m.name) && trip?.to.name !== m.name) words(m.name, m.x, m.y, { colour: '#ffd7a8' });
      for (const f of shapes) if (trip?.to.name !== f.name) words(f.name, f.x, f.y, { size: 11, colour: STONE, gap: 9 * signSize(v.s / k) });
      if (v.s / k > 0.09) for (const p of [...(L.places ?? []), ...(L.marks ?? []).filter((q) => q.name)]) if (trip?.to.name !== p.name) words(p.name, p.x, p.y, { size: 10.5, colour: '#cfd8d6', centre: !p.kind });
    }
    if (spot) { ring(spot.x, spot.y, 5, null, DARK, 5); ring(spot.x, spot.y, 5, null, '#fff', 2.2); }
    if (guess) {
      trace([[guess.gx, guess.gy], [guess.x, guess.y]]); pen(DARK, 4.6); pen('#fff', 1.8, [6, 5], 'butt');
      ring(guess.gx, guess.gy, 5.5, COOL, DARK, 2); ring(guess.x, guess.y, 6.5, WARM, DARK, 2);
      words('Your guess', guess.gx, guess.gy, { colour: COOL, weight: 600, gap: 11, must: true }); words('You are here', guess.x, guess.y, { colour: WARM, weight: 600, gap: 12, must: true });
    }
    if (me && !bare) {                                                 // where you stand, and the piece of country you look into
      const a = X(me.x), b = Y(me.y), t = (me.yaw - 90) * Math.PI / 180, f = 0.72, R = 58 * k, at = (r, q) => [a + Math.cos(t + q) * r * k, b + Math.sin(t + q) * r * k], w = g.createRadialGradient(a, b, 8 * k, a, b, R); w.addColorStop(0, 'rgba(255,255,255,0.75)'); w.addColorStop(1, 'rgba(255,255,255,0.12)');
      g.beginPath(); g.moveTo(a, b); g.arc(a, b, R, t - f, t + f); g.closePath(); g.fillStyle = w; g.fill(); pen('rgba(13,17,20,0.6)', 1.2);
      g.beginPath(); g.moveTo(...at(17, 0)); g.lineTo(...at(10, 2.45)); g.lineTo(...at(4.5, Math.PI)); g.lineTo(...at(10, -2.45)); g.closePath(); pen('#1b1410', 5); pen('#fff', 2.6); g.fillStyle = WARM; g.fill();
    }
    if (cross) { const a = X(cross[0]), b = Y(cross[1]), q = 13 * k; for (const [c, w] of [[DARK, 4], ['#fff', 1.6]]) { g.beginPath(); g.moveTo(a - q, b); g.lineTo(a - 4 * k, b); g.moveTo(a + 4 * k, b); g.lineTo(a + q, b); g.moveTo(a, b - q); g.lineTo(a, b - 4 * k); g.moveTo(a, b + 4 * k); g.lineTo(a, b + q); pen(c, w, [], 'butt'); } }
  }
  return { view: v, marks, draw, fit, zoom, px: (x, y) => [X(x) / v.k, Y(y) / v.k], paint, dispose() { seen.disconnect(); cancelAnimationFrame(queued); } };
}

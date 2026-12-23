// The map as a drawing: the same code paints the screen and map.png. Everything here only reads.
// view = { cx, cy: world point at the middle, s: pixels a metre, w, h: pixels, k: size of text and lines }
import { MARKS } from '../marks.js';
import { SYMBOLS } from '../formations/symbols.js';
import { HALF_M, RESOURCES, LIMITS } from '../constants.js';
import { siteCorners, siteFrame, centroid, banks, inPolygon } from '../geometry.js';
import { BIOMES } from '../colour.js';
import { windAt, dayCurve } from '../climate.js';

export const GEOLOGY = { forest: '#2f7d4a', alluvium: '#c8a35c', limestone: '#d8d2b8', volcanic: '#7c5a52', iron_hill: '#b04a2e', coal_measures: '#3a3f4a', old_seabed: '#9a78b4', dark_belt: '#3d5648',
  basin_beds: '#a07f45', salt_dome: '#eadfe6', red_soil: '#cf5f3a', limestone_granite_contact: '#8a78c8', dry_lake: '#efe6cf', quartz_veins: '#a9d3ea', black_sand: '#4a4b57', granite: '#a8a3a0', lava: '#3b3334', sandstone: '#d59a66', salt_flat: '#efe6da' };
export const KINDS = Object.keys(BIOMES);
export const words = (id) => { const s = String(id).replace(/_/g, ' '); return s[0]?.toUpperCase() + s.slice(1); };
const INK = '#161c20', PAPER = 'rgba(241,244,240,0.9)', WARM = '#c8641e', WATER = '#1f5f8a';
const FONT = 'system-ui, sans-serif';
export const X = (v, x) => (x - v.cx) * v.s + v.w / 2;
export const Y = (v, y) => v.h / 2 - (y - v.cy) * v.s;
export const itemEra = (kind, o) => kind === 'deposits' ? RESOURCES[o.resource]?.era ?? 1 : kind === 'regions' ? Math.min(...(o.eras?.length ? o.eras : [1])) : o.era ?? 1;

// ---- colour ramps for the temperature and slope overlays
export const TEMP_RAMP = [[-40, 60, 40, 110], [-30, 62, 78, 158], [-20, 84, 132, 196], [-10, 142, 188, 220], [0, 236, 240, 236], [8, 244, 214, 140], [16, 236, 160, 84], [26, 196, 78, 48]];
export const SLOPE_RAMP = [[0, 246, 246, 240], [2, 222, 232, 206], [10, 240, 214, 130], [25, 232, 146, 70], [34.75, 206, 84, 54], [35, 110, 34, 70], [70, 44, 14, 44]];
function ramp(stops, v) {
  let i = 1; while (i < stops.length - 1 && v > stops[i][0]) i++;
  const a = stops[i - 1], b = stops[i], t = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
  return [1, 2, 3].map((c) => a[c] + (b[c] - a[c]) * t);
}
const tables = new Map();              // a ramp's colours, 0.25 a step
function image(n, fill) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), im = g.createImageData(n, n);
  fill(im.data); g.putImageData(im, 0, 0); return c;
}
function rampImage(n, stops, value) {
  const lo = stops[0][0], last = (stops.at(-1)[0] - lo) * 4;
  if (!tables.has(stops)) tables.set(stops, Array.from({ length: last + 1 }, (_, i) => ramp(stops, lo + i / 4)));
  const rgb = tables.get(stops);
  return image(n, (d) => {
    for (let i = 0; i < n * n; i++) {
      const c = rgb[Math.min(last, Math.max(0, Math.round((value(i) - lo) * 4)))], j = i * 4;
      d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = 255;
    }
  });
}
// Pictures derived from the world, made when first needed and kept until the world changes.
const cache = new WeakMap();
const kept = (world) => cache.get(world) ?? cache.set(world, {}).get(world);
export const forgetPictures = (world) => cache.delete(world);
function relief(world) {              // plain grey relief under the overlays
  const { n, step, h } = world, q = n > 1009 ? 2 : 1, m = (n - 1) / q + 1;
  return kept(world).relief ??= image(m, (d) => {
    for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
      const R = r * q, C = c * q, a = h[R * n + Math.max(0, C - 1)], b = h[R * n + Math.min(n - 1, C + 1)], u = h[Math.max(0, R - 1) * n + C], v = h[Math.min(n - 1, R + 1) * n + C];
      const gx = (b - a) / (2 * step), gy = (u - v) / (2 * step), l = (gx * 0.55 - gy * 0.55 + 0.63) / Math.sqrt(1 + gx * gx + gy * gy), g = 120 + 190 * Math.min(0.7, Math.max(0, l)), i = (r * m + c) * 4;
      d[i] = d[i + 1] = d[i + 2] = g; d[i + 3] = 255;
    }
  });
}
// The ground a walker is on: frozen water counts at its surface
function walkedHeights({ h, waterKind, waterLevel, frozen }) { if (!frozen.some((v) => v)) return h; const o = h.slice(); for (let i = 0; i < o.length; i++) if (waterKind[i] && frozen[i] && waterLevel[i] > o[i]) o[i] = waterLevel[i]; return o; }
function slopeImage(world) {
  const { n, step } = world, h = walkedHeights(world), q = n > 1009 ? 2 : 1, m = Math.floor((n - 1) / q);
  return kept(world).slope ??= rampImage(m, SLOPE_RAMP, (i) => {
    const R = Math.floor(i / m) * q, C = (i % m) * q; let s = 0;
    for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) {   // the ground's own slope, as the checks measure it (quadSlope)
      const j = (R + a) * n + C + b, A = h[j], B = h[j + 1], E = h[j + n], F = h[j + n + 1], e = Math.max(Math.abs(B - A), Math.abs(F - E)), f = Math.max(Math.abs(E - A), Math.abs(F - B)); s = Math.max(s, Math.sqrt(e * e + f * f));
    }
    return Math.atan(s / step) * 57.29578;
  });
}
// Every kind of country in its own colour, water and ice on top
function kindsImage(world, kinds) {
  const { n, waterKind, frozen, ice } = world, q = n > 1009 ? 2 : 1, m = Math.floor((n - 1) / q) + 1, rgb = KINDS.map((id) => [1, 3, 5].map((i) => parseInt(BIOMES[id].map.slice(i, i + 2), 16)));
  return kept(world).kinds ??= image(m, (d) => {
    for (let i = 0; i < m * m; i++) { const j = Math.floor(i / m) * q * n + (i % m) * q, c = waterKind[j] ? (frozen[j] ? [214, 229, 238] : [47, 104, 148]) : ice[j] ? [244, 250, 253] : rgb[kinds[j]] ?? [128, 128, 128]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
  });
}
// The day only scales one swing (contract: mean + swing x dayCurve), so 05:00 and 14:00 give every hour.
export function tempImage(temp, hour) {
  if (temp.img && temp.hour === hour) return temp.img;
  const d = dayCurve(hour), lo = dayCurve(5), hi = dayCurve(14), t = (d - lo) / (hi - lo);
  temp.hour = hour;
  return temp.img = rampImage(temp.n, TEMP_RAMP, (i) => temp.cold[i] + (temp.warm[i] - temp.cold[i]) * t);
}

// ---- labels: placed best first, each only where it touches nothing already placed
class Labels {
  constructor(g, v) { this.g = g; this.v = v; this.boxes = []; this.list = []; }
  block(x, y, r, soft = false) { const b = [x - r, y - r, x + r, y + r]; b.soft = soft; this.boxes.push(b); }   // soft: a region's name may lie over it if there is no other room
  add(rank, text, x, y, o = {}) { if (text) this.list.push({ rank, text: String(text), x, y, size: 11, r: 0, colour: INK, weight: 500, ...o }); }
  free(b, hard = false) { return b[0] > 2 && b[1] > 2 && b[2] < this.v.w - 2 && b[3] < this.v.h - 2 && !this.boxes.some((a) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1] && !(hard && a.soft)); }
  // Places in sight inside a region where its name could stand, the ones nearest its middle first. A net of at most 60 by 60: zoomed in, a region is many screens wide
  inside(l, w, h) {
    const { v } = this, P = l.within, xs = P.map((p) => X(v, p[0])), ys = P.map((p) => Y(v, p[1])), out = [];
    const x0 = Math.max(w / 2, Math.min(...xs)), x1 = Math.min(v.w - w / 2, Math.max(...xs)), y0 = Math.max(h / 2, Math.min(...ys)), y1 = Math.min(v.h - h / 2, Math.max(...ys)), dx = Math.max(w * 0.12, (x1 - x0) / 60), dy = Math.max(h * 0.25, (y1 - y0) / 60);
    for (let y = y0; y < y1; y += dy) for (let x = x0; x < x1; x += dx) if ([[0, 0], [w * 0.42, 0], [-w * 0.42, 0]].every(([a, b]) => inPolygon(P, (x + a - v.w / 2) / v.s + v.cx, v.cy - (y + b - v.h / 2) / v.s))) out.push([x - w / 2, y - h / 2, false, Math.hypot(x - l.x, (y - l.y) * 1.5)]);
    return out.sort((a, b) => a[3] - b[3]);
  }
  flush() {
    const { g, v: { k } } = this; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const l of this.list.sort((a, b) => a.rank - b.rank)) {
      const size = l.size * k; g.font = `${l.italic ? 'italic ' : ''}${l.weight} ${size}px ${FONT}`; g.letterSpacing = `${(l.space ?? 0) * k}px`;
      const lines = l.text.split('\n'), w = Math.max(...lines.map((t) => g.measureText(t).width)), h = size * 1.2 * lines.length, p = 2 * k, gap = (l.gap ?? 3) * k, r = (l.rx ?? l.r) + gap, u = (l.ry ?? l.r) + gap;
      const spots = l.centre
        ? [[0, 0], [0, 1], [0, -1], [0, 2], [0, -2], [0.5, 0], [-0.5, 0], [0.5, 1.5], [-0.5, 1.5], [0.5, -1.5], [-0.5, -1.5], [0, 3.5], [0, -3.5]].map(([a, b]) => [l.x - w / 2 + a * w, l.y - h / 2 + b * h])
        : [[r, -h / 2], [-r - w, -h / 2], [-w / 2, -u - h], [-w / 2, u], ...(l.rx ? [] : [[r * 0.7, -r * 0.7 - h], [r * 0.7, r * 0.7], [-r * 0.7 - w, -r * 0.7 - h], [-r * 0.7 - w, r * 0.7]]), [r, -u - h * 1.6], [r, u + h * 0.6], [-r - w, -u - h * 1.6], [-r - w, u + h * 0.6]].map(([a, b]) => [l.x + a, l.y + b]);
      if (!l.centre && l.rank <= 30 && l.leader !== false) for (const q of [18, 32, 48]) for (const [a, b] of [[1, -0.7], [-1, -0.7], [1, 0.7], [-1, 0.7], [0, -1], [0, 1]]) spots.push([l.x + a * (r + q * k) - (a < 0 ? w : a ? 0 : w / 2), l.y + b * (u + q * k) - h / 2, true]);
      const box = ([x, y]) => [x - p, y - p, x + w + p, y + h + p], search = (list, hard) => list.find((q) => this.free(box(q), hard)), near = l.over ? spots.filter((q) => !q[2]) : null; let at = near ? search(near) ?? search(near, true) ?? search(spots) ?? search(spots, true) : search(spots);   // over: rather over a small waymark's sign, or at the end of a line, than no name
      if (!at && l.within) { const more = this.inside(l, w, h); at = search(more) ?? search(spots, true) ?? search(more, true); }
      if (!at) continue;
      if (at[2]) { const ex = Math.max(at[0], Math.min(at[0] + w, l.x)), ey = at[1] + h / 2; g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(ex, ey); pen(g, PAPER, 3 * k); pen(g, INK, k); }   // pushed away: a leader line
      this.boxes.push([at[0] - p, at[1] - p, at[0] + w + p, at[1] + h + p]);
      g.globalAlpha = l.alpha ?? 1; g.strokeStyle = PAPER; g.lineWidth = (l.rank < 10 ? 5 : 3.2) * k; g.fillStyle = l.colour;
      lines.forEach((t, i) => { const y = at[1] + size * 1.2 * (i + 0.5), x = at[0] + (l.centre ? (w - g.measureText(t).width) / 2 : 0); g.strokeText(t, x, y); g.fillText(t, x, y); });
    }
    g.globalAlpha = 1; g.letterSpacing = '0px';
  }
}

// ---- small drawing helpers
export function trace(g, v, pts, closed) { g.beginPath(); for (const p of pts) g.lineTo(X(v, p[0]), Y(v, p[1])); if (closed) g.closePath(); }
function pen(g, colour, width, dash = []) { g.strokeStyle = colour; g.lineWidth = width; g.setLineDash(dash); g.stroke(); g.setLineDash([]); }
function square(g, v, img, pad) {     // sample centres sit on the world's edge, so the picture is half a cell wider
  const x = X(v, -HALF_M - pad), y = Y(v, HALF_M + pad), d = (2 * HALF_M + 2 * pad) * v.s;
  g.drawImage(img, x, y, d, d);
}
export function middle(pts, f = 0.5) {
  let total = 0; const seg = pts.slice(1).map((p, i) => { const d = Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]); total += d; return d; });
  let s = total * f, i = 0; while (i < seg.length - 1 && s > seg[i]) s -= seg[i++];
  const t = seg[i] ? s / seg[i] : 0, a = pts[i], b = pts[i + 1] ?? a;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
// A trodden path: thin and broken, so it never looks like a track or a cable.
function trailLine(g, v, pts) { const k = v.k, w = Math.min(1.5, Math.max(0.7, v.s / k * 5)); trace(g, v, pts); g.lineJoin = 'round'; pen(g, 'rgba(244,239,226,0.75)', 2.8 * w * k); pen(g, '#6a5230', 1.3 * w * k, [4 * w * k, 3 * w * k]); }
function routeLine(g, v, r, pts, soft) {
  const { k } = v; trace(g, v, pts); g.lineJoin = 'round'; g.lineCap = 'butt';
  if (r.kind === 'rail') { pen(g, PAPER, 5.5 * k); pen(g, INK, 3.4 * k); pen(g, '#fff', 1.6 * k, [6 * k, 6 * k]); }
  else if (r.kind === 'ropeway') { pen(g, PAPER, 4 * k); pen(g, WARM, 1.6 * k); g.lineCap = 'round'; pen(g, WARM, 4.5 * k, [0.1, 9 * k]); }
  else if (r.kind === 'air') { pen(g, PAPER, 3.5 * k, [9 * k, 6 * k]); pen(g, '#4a4f86', 1.7 * k, [9 * k, 6 * k]); }
  else { pen(g, PAPER, 3.6 * k); pen(g, '#6b4a2a', 1.8 * k); }
  g.lineCap = 'butt';
}
export function depositDot(g, x, y, r, d, k) {
  g.beginPath(); g.arc(x, y, r + (d.kind === 'deep' ? 2.4 * k : 0), 0, 7); pen(g, PAPER, 3.6 * k);
  const big = r > 11 * k, a = g.globalAlpha; g.fillStyle = RESOURCES[d.resource]?.colour ?? '#f0f';   // up close: its true size, see-through, with a dot
  g.beginPath(); g.arc(x, y, r, 0, 7); g.globalAlpha = big ? a * 0.4 : a; g.fill(); g.globalAlpha = a; pen(g, INK, 1.3 * k);
  if (big) { g.beginPath(); g.arc(x, y, 5 * k, 0, 7); g.fill(); pen(g, INK, 1.3 * k); }
  if (d.kind === 'deep') { g.beginPath(); g.arc(x, y, r + 2.4 * k, 0, 7); pen(g, INK, 1 * k); }
}
function landmarkSign(g, x, y, r, k) {
  g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y + r * 0.8); g.lineTo(x - r, y + r * 0.8); g.closePath();
  g.lineJoin = 'round'; pen(g, PAPER, 3.5 * k); g.fillStyle = WARM; g.fill(); pen(g, INK, 1.1 * k);
}
function siteShape(g, v, s) {
  const { k } = v, c = siteCorners(s), px = Math.min(...s.flat_m) * v.s;
  trace(g, v, c, true); g.lineJoin = 'miter';
  if (s.id === 'runway') {
    g.fillStyle = '#2b3136'; g.fill(); pen(g, PAPER, 1.2 * k);
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    trace(g, v, [mid(c[0], c[3]), mid(c[1], c[2])]); pen(g, '#fff', 1.3 * k, [8 * k, 7 * k]);
  } else {
    g.fillStyle = 'rgba(245,246,242,0.55)'; g.fill(); pen(g, INK, 1.5 * k);
    if (px < 7 * k) { const x = X(v, s.x), y = Y(v, s.y), r = 4 * k; g.fillStyle = '#f5f6f2'; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.strokeStyle = INK; g.lineWidth = 1.5 * k; g.strokeRect(x - r, y - r, 2 * r, 2 * r); }
  }
}
const eraMark = (e) => e ? ` · ${e}` : '';

// D = { layout, world, img, contours, temp, reach }, S = { layers, hour, era, moving, now, dimItem? }
export function drawMap(g, v, D, S) {
  const { layout: L, world: W } = D, on = S.layers, { k } = v, labels = new Labels(g, v);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#0f1315'; g.fillRect(0, 0, v.w, v.h);
  if (!W) return;
  for (const b of S.reserved ?? []) labels.boxes.push(b);
  const inView = (x, y, m = 40 * k) => X(v, x) > -m && X(v, x) < v.w + m && Y(v, y) > -m && Y(v, y) < v.h + m;
  const pad = W.step / 2, usable = (kind, o) => S.era >= 8 || itemEra(kind, o) <= S.era, fade = (ok) => { g.globalAlpha = ok ? 1 : 0.28; };
  g.save(); g.beginPath(); g.rect(X(v, -HALF_M), Y(v, HALF_M), 2 * HALF_M * v.s, 2 * HALF_M * v.s); g.clip();
  g.imageSmoothingEnabled = v.s * W.step < 14; g.imageSmoothingQuality = 'high';

  // ground
  if (on.temperature || on.slope || (on.biomes && D.kinds)) {
    square(g, v, relief(W), pad); g.globalCompositeOperation = 'multiply';
    if (on.temperature && D.temp) { g.imageSmoothingEnabled = true; square(g, v, tempImage(D.temp, S.hour), HALF_M / (D.temp.n - 1)); } else if (on.slope) square(g, v, slopeImage(W), 0); else if (on.biomes) square(g, v, kindsImage(W, D.kinds), pad);
    g.globalCompositeOperation = 'source-over';
  } else square(g, v, D.img, pad);
  if (on.geology) for (const o of L.geology ?? []) {
    trace(g, v, o.polygon, true); g.fillStyle = GEOLOGY[o.kind] ?? '#888'; g.globalAlpha = 0.5; g.fill(); g.globalAlpha = 1; pen(g, INK, 0.8 * k, [2 * k, 3 * k]);
    const c = centroid(o.polygon); labels.add(75, words(o.kind), X(v, c[0]), Y(v, c[1]), { centre: true, italic: true, size: 10 });
  }
  if (on.contours && D.contours) contourLines(g, v, D.contours, labels);
  if (on.water) {
    g.lineJoin = g.lineCap = 'round';
    for (const o of W.geometry?.sea ?? []) { trace(g, v, o.polygon, true); pen(g, WATER, 1.2 * k); }
    for (const o of W.geometry?.rivers ?? []) {
      const wide = (o.points.at(-1)[3] ?? o.width ?? 8) * v.s;                                  // narrow at the spring, wide at the mouth
      if (wide > 3 * k) { trace(g, v, (kept(W).banks ??= new Map()).get(o.id) ?? kept(W).banks.set(o.id, banks(o.points, o.width ?? 8)).get(o.id), true); g.fillStyle = '#4d94bd'; g.fill(); pen(g, WATER, 1.2 * k); }
      else { trace(g, v, o.points); pen(g, WATER, Math.max(1.8 * k, wide)); }
      const p = middle(o.points); labels.add(42, o.name, X(v, p[0]), Y(v, p[1]), { italic: true, colour: '#154a70', r: 2 * k });
    }
    for (const o of W.geometry?.lakes ?? []) {
      trace(g, v, o.polygon, true);
      if (on.temperature || on.slope) { g.globalAlpha = 0.45; g.fillStyle = o.frozen ? '#e3f0f6' : '#2f75a3'; g.fill(); g.globalAlpha = 1; }   // the plain ground has its water painted, islands and all
      pen(g, WATER, 1.2 * k);
      const c = centroid(o.polygon); labels.add(40, o.name, X(v, c[0]), Y(v, c[1]), { centre: true, italic: true, colour: '#154a70', size: 12 });
    }
    for (const o of W.geometry?.glaciers ?? []) { trace(g, v, o.polygon, true); pen(g, '#5fa3c4', 1.2 * k, [5 * k, 3 * k]); const c = centroid(o.polygon); labels.add(41, o.name, X(v, c[0]), Y(v, c[1]), { centre: true, italic: true, colour: '#1d6488', size: 12 }); }
  }

  // what the field station sees: lit ground, with a line to every landmark whose top shows
  if (on.sight && D.sight) {
    if (D.sight.img) { g.imageSmoothingEnabled = true; square(g, v, D.sight.img, pad); }
    for (const q of D.sight.landmarks) { const m = L.regions?.find((r) => r.id === q.id)?.landmark; if (!m || !q.visible || !L.start) continue; trace(g, v, [[L.start.x, L.start.y], [m.x, m.y]]); pen(g, 'rgba(20,25,28,0.8)', 3.4 * k); pen(g, '#ffb066', 1.5 * k, [2 * k, 5 * k]); }
  }
  // ground out of reach at this era
  if (S.era < 8) {
    g.fillStyle = 'rgba(16,21,25,0.62)';
    if (D.reach) { g.imageSmoothingEnabled = true; square(g, v, D.reach, pad); }
    else for (const o of L.regions ?? []) if (!usable('regions', o)) { trace(g, v, o.polygon, true); g.fill(); }
  }
  if (on.grid) {
    const gap = v.s * 1000 > 700 * k ? 250 : v.s * 1000 > 260 * k ? 500 : 1000;
    g.strokeStyle = 'rgba(22,28,32,0.35)'; g.lineWidth = 0.8 * k; g.beginPath();
    for (let m = -4000; m <= 4000; m += gap) { g.moveTo(X(v, m), Y(v, HALF_M)); g.lineTo(X(v, m), Y(v, -HALF_M)); g.moveTo(X(v, -HALF_M), Y(v, m)); g.lineTo(X(v, HALF_M), Y(v, m)); }
    g.stroke();
  }
  if (on.regions) for (const o of L.regions ?? []) { fade(usable('regions', o)); trace(g, v, o.polygon, true); g.lineJoin = 'round'; pen(g, 'rgba(241,244,240,0.55)', 4 * k); pen(g, '#32424a', 1.5 * k, [9 * k, 4 * k, 2 * k, 4 * k]); g.globalAlpha = 1; }
  if (on.early && L.early_access) {
    const e = L.early_access, r = LIMITS.early_access_m / 2; trace(g, v, [[e.x - r, e.y - r], [e.x + r, e.y - r], [e.x + r, e.y + r], [e.x - r, e.y + r]], true); pen(g, PAPER, 4 * k); pen(g, WARM, 1.8 * k, [12 * k, 5 * k]);
    labels.add(44, 'Early Access, 3 × 3 km', X(v, e.x), Y(v, e.y + r), { colour: '#8f4310' });
  }
  if (on.trails) for (const t of L.trails ?? []) trailLine(g, v, t.points);
  if (on.wind) windArrows(g, v, D, S);
  if (on.routes) for (const r of W.geometry?.routes ?? L.routes ?? []) {
    const line = r.line ?? r.points, ok = usable('routes', r); fade(ok); routeLine(g, v, r, line); g.globalAlpha = 1;
    const p = middle(line, 0.55); if (ok) labels.add(50, r.name, X(v, p[0]), Y(v, p[1]), { r: 7 * k, size: 10.5, colour: '#33383c' });
  }
  if (on.sites) for (const s of L.sites ?? []) if (inView(s.x, s.y, 3000 * v.s)) {
    const ok = usable('sites', s), px = Math.max(5 * k, Math.min(...s.flat_m) * v.s / 2); fade(ok); siteShape(g, v, s); g.globalAlpha = 1;
    const f = siteFrame(s), end = Math.max(0, f.hl * v.s - px); for (let q = -end; q <= end; q += Math.max(px, 8 * k)) labels.block(X(v, s.x) + f.ux * q, Y(v, s.y) - f.uy * q, Math.min(px, 70 * k));
    if (ok) labels.add(20, s.name + eraMark(s.era), X(v, s.x), Y(v, s.y), { r: px, rx: Math.max(px, s.id === 'station' ? 8 * k : 0, (Math.abs(f.ux) * f.hl + Math.abs(f.vx) * f.hw) * v.s), ry: Math.max(px, s.id === 'station' ? 8 * k : 0, (Math.abs(f.uy) * f.hl + Math.abs(f.vy) * f.hw) * v.s), gap: 6, weight: 650, size: 11.5 });
  }
  if (on.deposits) for (const d of L.deposits ?? []) if (inView(d.x, d.y)) {
    const x = X(v, d.x), y = Y(v, d.y), ok = usable('deposits', d), r = Math.max(4.6 * k, (d.radius_m ?? 0) * v.s); fade(ok); depositDot(g, x, y, r, d, k); g.globalAlpha = 1; labels.block(x, y, Math.min(r, 40 * k));
    if (ok) labels.add(30 + (d.kind === 'deep' ? 1 : 0), RESOURCES[d.resource]?.name ?? d.resource, x, y, { r, size: 10.5 });
  }
  if (L.start && on.sites) for (const [o, name] of [[L.start, ''], ...(L.later_starts ?? []).map((q) => [q, `Later start\n${q.name ?? ''}`])]) {
    const x = X(v, o.x), y = Y(v, o.y); fade(o === L.start || S.era >= 8); g.beginPath(); g.arc(x, y, 5.5 * k, 0, 7); pen(g, PAPER, 4 * k); pen(g, o === L.start ? WARM : INK, 2 * k); g.beginPath(); g.arc(x, y, 1.8 * k, 0, 7); g.fillStyle = INK; g.fill();
    g.globalAlpha = 1; labels.block(x, y, 6 * k); if (name && S.era >= 8) labels.add(45, name, x, y, { r: 6 * k, size: 10.5 });
  }
  if (on.marks) for (const o of L.marks ?? []) if (inView(o.x, o.y)) {
    const x = X(v, o.x), y = Y(v, o.y), s = Math.min(1.5, Math.max(0.62, v.s / k * 5.2)); markSign(g, o.kind, x, y, s * k); labels.block(x, y, 6 * s * k, true);
    if (o.name) labels.add(33, o.name, x, y, { r: 8 * s * k, size: 10.5, colour: '#3a3127' });
  }
  if (on.formations) for (const o of L.formations ?? []) if (inView(o.x, o.y)) {
    const x = X(v, o.x), y = Y(v, o.y), s = Math.min(2.6, Math.max(1.05, v.s / k * 7)); formationSign(g, o.id, x, y, s * k); labels.block(x, y, 7 * s * k);
    labels.add(28, o.name, x, y, { r: 8 * s * k, size: 10.5, weight: 600, colour: '#4a3512', over: true });
  }
  if (on.landmarks) for (const o of L.regions ?? []) if (o.landmark && inView(o.landmark.x, o.landmark.y)) {
    const x = X(v, o.landmark.x), y = Y(v, o.landmark.y), ok = usable('regions', o); fade(ok); landmarkSign(g, x, y, 7 * k, k); g.globalAlpha = 1; labels.block(x, y, 7 * k);
    if (ok) labels.add(12, o.landmark.name, x, y, { r: 7 * k, weight: 600, size: 11.5, colour: '#8f4310' });
  }
  if (on.labels) for (const o of L.places ?? []) if (inView(o.x, o.y)) labels.add(35, o.name, X(v, o.x), Y(v, o.y), { centre: true, italic: true, size: 10.5, colour: '#3a4246' });
  if (on.regions || on.labels) for (const o of L.regions ?? []) {
    const c = centroid(o.polygon), ok = usable('regions', o);
    labels.add(5, `${(o.name ?? o.id).toUpperCase()}\nEra ${eras(o.eras)}`, X(v, c[0]), Y(v, c[1]), { centre: true, size: 13, weight: 650, space: 1.6, alpha: ok ? 1 : 0.6, within: o.polygon });
  }
  g.restore();
  g.strokeStyle = '#56646b'; g.lineWidth = k; g.strokeRect(X(v, -HALF_M), Y(v, HALF_M), 2 * HALF_M * v.s, 2 * HALF_M * v.s);
  if (on.labels) { g.save(); labels.flush(); g.restore(); }
}
// A waymark's own outline, dark with a light edge. s: pixels for each unit of its 16 x 14 box
const signs = {};
export function markSign(g, kind, x, y, s, ink = '#2a2420', edge = 'rgba(247,244,234,0.92)') {
  const p = signs[kind] ??= new Path2D(MARKS[kind]?.symbol ?? 'M-4 4L0-4L4 4Z'); g.save(); g.translate(x, y); g.scale(s, s); g.lineJoin = 'round'; g.strokeStyle = edge; g.lineWidth = 3.4; g.stroke(p); g.fillStyle = ink; g.fill(p); g.restore();
}
// A formation's own outline, from the front, as you see it there: light with a dark rim, so that it shows on snow and on black sand alike
const outlines = {};
export function formationSign(g, id, x, y, s, fill = '#ffe0a0', rim = '#14191c') {
  const p = outlines[id] ??= new Path2D(SYMBOLS[id] ?? 'M-6 6L-4-4L0-8L4-4L6 6Z'); g.save(); g.translate(x, y); g.scale(s, s); g.lineJoin = 'round'; g.strokeStyle = 'rgba(247,244,234,0.7)'; g.lineWidth = 4.6; g.stroke(p); g.strokeStyle = rim; g.lineWidth = 2.6; g.stroke(p); g.fillStyle = fill; g.fill(p); g.restore();
}
// The viewshed as a picture: hidden ground goes dark, seen ground keeps its colours.
export const sightImage = (seen, n) => image(n, (d) => { for (let i = 0; i < n * n; i++) if (!seen[i]) { const j = i * 4; d[j] = 14; d[j + 1] = 19; d[j + 2] = 26; d[j + 3] = 165; } });
export const eras = (e = []) => e.length < 2 ? String(e[0] ?? '–') : e.every((x, i) => !i || x === e[i - 1] + 1) ? `${e[0]}–${e.at(-1)}` : e.join(', ');

function contourLines(g, v, tiles, labels) {
  const { k } = v, side = 2 * HALF_M / 8, minor = v.s > 0.13 * k ** 0.5, soft = Math.min(1, Math.max(0.25, v.s / k * 5));
  g.save(); g.setTransform(v.s, 0, 0, -v.s, v.w / 2 - v.cx * v.s, v.h / 2 + v.cy * v.s); g.lineCap = 'round';
  tiles.forEach((t, i) => {
    const x = -HALF_M + (i % 8) * side, y = HALF_M - Math.floor(i / 8) * side;
    if (X(v, x + side) < 0 || X(v, x) > v.w || Y(v, y - side) < 0 || Y(v, y) > v.h) return;
    t.path ??= [t.minor, t.major].map((a) => { const p = new Path2D(); for (let j = 0; j < a.length; j += 4) { p.moveTo(a[j], a[j + 1]); p.lineTo(a[j + 2], a[j + 3]); } return p; });
    if (minor) { g.strokeStyle = `rgba(48,42,34,${0.34 * soft})`; g.lineWidth = 0.7 * k / v.s; g.stroke(t.path[0]); }
    g.strokeStyle = `rgba(40,34,28,${0.3 + 0.3 * soft})`; g.lineWidth = (minor ? 1.3 : 0.8) * k / v.s; g.stroke(t.path[1]);
    if (v.s > 0.16 * k) for (const m of t.marks) if (v.s > 0.3 * k || m.z % 200 === 0) labels.add(90, m.z, X(v, m.x), Y(v, m.y), { centre: true, size: 9, weight: 400, colour: '#4a4036' });
  });
  g.restore();
}
function windArrows(g, v, D, S) {
  const { k } = v, gap = 58 * k, W = D.world, t = S.moving ? (S.now / 1000) % 1000 : 0;
  g.lineCap = 'round';
  const x0 = -(((v.cx * v.s) % gap) + gap) % gap, y0 = (((v.cy * v.s) % gap) + gap) % gap;
  for (let py = y0 - gap; py < v.h + gap; py += gap) for (let px = x0 - gap; px < v.w + gap; px += gap) {
    const x = v.cx + (px - v.w / 2) / v.s, y = v.cy - (py - v.h / 2) / v.s;
    if (Math.abs(x) > HALF_M || Math.abs(y) > HALF_M) continue;
    const { from_deg, m_s } = windAt(D.layout, x, y, heightAt(W, x, y)), a = from_deg * Math.PI / 180, dx = -Math.sin(a), dy = Math.cos(a);
    const len = Math.min(gap * 0.8, (8 + m_s * 3.2) * k), shift = S.moving ? ((t * m_s * 0.12 + (px * 7 + py * 3) / gap * 0.13) % 1 + 1) % 1 : 0.5, off = S.moving ? (shift - 0.5) * gap * 0.7 : 0;
    const mx = px + dx * off, my = py + dy * off, ex = mx + dx * len / 2, ey = my + dy * len / 2, hd = 4 * k;
    g.globalAlpha = S.moving ? Math.sin(shift * Math.PI) : 1; g.beginPath(); g.moveTo(mx - dx * len / 2, my - dy * len / 2); g.lineTo(ex, ey);
    g.moveTo(ex - dx * hd - dy * hd * 0.7, ey - dy * hd + dx * hd * 0.7); g.lineTo(ex, ey); g.lineTo(ex - dx * hd + dy * hd * 0.7, ey - dy * hd - dx * hd * 0.7);
    pen(g, 'rgba(241,244,240,0.8)', 3.4 * k); pen(g, '#1c4a66', 1.5 * k);
  }
  g.globalAlpha = 1; g.lineCap = 'butt';
}
export function heightAt(W, x, y) {
  const c = Math.min(W.n - 1.001, Math.max(0, (x + HALF_M) / W.step)), r = Math.min(W.n - 1.001, Math.max(0, (HALF_M - y) / W.step)), i = Math.floor(r) * W.n + Math.floor(c), a = c % 1, b = r % 1;
  return (W.h[i] * (1 - a) + W.h[i + 1] * a) * (1 - b) + (W.h[i + W.n] * (1 - a) + W.h[i + W.n + 1] * a) * b;
}
// Scale bar, north arrow and the overlay's colour key, drawn at (x, y) = bottom left.
export function furniture(g, v, S, x = 14 * v.k, y = v.h - 14 * v.k, maxPx = 150 * v.k) {
  const { k } = v, nice = [5000, 2000, 1000, 500, 200, 100, 50, 20, 10].find((m) => m * v.s <= maxPx) ?? 10, w = nice * v.s;
  g.save(); g.fillStyle = 'rgba(241,244,240,0.9)'; g.fillRect(x - 6 * k, y - 30 * k, w + 46 * k, 36 * k);
  g.fillStyle = INK; for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f6f7f3' : INK; g.fillRect(x + w * i / 4, y - 6 * k, w / 4, 5 * k); } g.strokeStyle = INK; g.lineWidth = k; g.strokeRect(x, y - 6 * k, w, 5 * k);
  g.fillStyle = INK; g.font = `500 ${11 * k}px ${FONT}`; g.textBaseline = 'alphabetic'; g.fillText(nice >= 1000 ? `${nice / 1000} km` : `${nice} m`, x, y - 12 * k);
  const nx = x + w + 24 * k; g.beginPath(); g.moveTo(nx, y - 27 * k); g.lineTo(nx + 6 * k, y - 9 * k); g.lineTo(nx, y - 13 * k); g.lineTo(nx - 6 * k, y - 9 * k); g.closePath(); g.fill(); g.textAlign = 'center'; g.font = `650 ${10 * k}px ${FONT}`; g.fillText('N', nx, y + 1 * k); g.textAlign = 'left';
  const key = S.layers.temperature ? [TEMP_RAMP, [-30, -20, -10, 0, 10, 20], '°C'] : S.layers.slope ? [SLOPE_RAMP, [0, 10, 20, 35, 50], '°'] : null;
  if (key) rampKey(g, k, x, y - 74 * k, 190 * k, ...key);
  g.restore();
}
export function rampKey(g, k, x, y, w, stops, ticks, unit) {
  const lo = stops[0][0], hi = stops.at(-1)[0];
  g.fillStyle = 'rgba(241,244,240,0.9)'; g.fillRect(x - 6 * k, y - 4 * k, w + 28 * k, 34 * k);
  for (let i = 0; i < w; i++) { g.fillStyle = `rgb(${ramp(stops, lo + (hi - lo) * i / w).map(Math.round)})`; g.fillRect(x + i, y, 1.5, 11 * k); }
  g.fillStyle = INK; g.font = `400 ${10 * k}px ${FONT}`; g.textBaseline = 'alphabetic'; g.textAlign = 'center';
  ticks.forEach((t, i) => { const px = x + (t - lo) / (hi - lo) * w; g.fillRect(px - k / 2, y + 11 * k, k, 3 * k); g.fillText(`${t}`.replace('-', '−') + (i === ticks.length - 1 ? ` ${unit}` : ''), px, y + 25 * k); });
  g.textAlign = 'left';
}

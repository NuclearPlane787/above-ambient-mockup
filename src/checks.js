// The checks: is this world playable? Pure functions for Node, the page and its worker. Nothing here throws on a
// half-drawn layout: what is missing is reported as a failure.
import { SIZE_M, LIMITS, MIN_M, MAX_M, SEA_LEVEL_M, SPEEDS_M_S, RESOURCES, REQUIRED_SITES, REGION_MAIN_SITE } from './constants.js';
import { dist, inPolygon, polygonDistance, nearestOnLine, lineLength, resample, track, siteFrame, siteCorners, siteDistance } from './geometry.js';
import { WORLD_CHECKS } from './checks-world.js';

const WALK_CELL_M = 8, STATION_M = 4;
const RAIL_AT_STEELWORKS_M = 260, JUNCTION_M = 15, ROPEWAY_AT_RAIL_M = 120, SITE_MARGIN_M = 200;
const REGION_SLACK_M = 250, NEAR_WATER_M = 150, OPENING_MAX_M = 400, STRIP_HALF_M = 150, CURVE_HALF_M = 30, CORNER_HALF_M = 12, JOIN_RIVER_M = 20, JOIN_FALL_M = 3, TRAIN_NEAR_M = 500;
const m0 = (v) => `${Math.round(v)} m`, m1 = (v) => `${(+v).toFixed(1)} m`, pc = (v) => `${(v * 100).toFixed(2)}%`;
const at = (x, y) => `(${Math.round(x)}, ${Math.round(y)})`;
const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
const has = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
const good = (text, more) => ({ ok: true, text, ...more }), bad = (text, more) => ({ ok: false, text, ...more });

// ---- the grid ----
const half = (w) => (w.n - 1) * w.step / 2;
const onMap = (w, x, y) => Math.abs(x) <= half(w) && Math.abs(y) <= half(w);
const nearIdx = (w, x, y) => {
  const c = Math.round((x + half(w)) / w.step), r = Math.round((half(w) - y) / w.step), k = w.n - 1;
  return Math.max(0, Math.min(k, r)) * w.n + Math.max(0, Math.min(k, c));
};
// Ground height between the samples (bilinear). The bed where there is water.
export function groundAt(w, x, y) {
  const k = w.n - 1, fc = Math.max(0, Math.min(k, (x + half(w)) / w.step)), fr = Math.max(0, Math.min(k, (half(w) - y) / w.step));
  const c = Math.min(k - 1, Math.floor(fc)), r = Math.min(k - 1, Math.floor(fr)), u = fc - c, v = fr - r, i = r * w.n + c, h = w.h;
  return (h[i] * (1 - u) + h[i + 1] * u) * (1 - v) + (h[i + w.n] * (1 - u) + h[i + w.n + 1] * u) * v;
}
// What you see from above: the ground, or the water surface over it.
const surfaceAt = (w, x, y) => { const i = nearIdx(w, x, y), g = groundAt(w, x, y); return w.waterKind[i] ? Math.max(g, w.waterLevel[i]) : g; };
// Visit the samples in a box: f(index, x, y).
function eachIn(w, x0, y0, x1, y1, f) {
  const H = half(w), k = w.n - 1, s = w.step;
  const c0 = Math.max(0, Math.ceil((x0 + H) / s)), c1 = Math.min(k, Math.floor((x1 + H) / s));
  const r0 = Math.max(0, Math.ceil((H - y1) / s)), r1 = Math.min(k, Math.floor((H - y0) / s));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) f(r * w.n + c, c * s - H, H - r * s);
}

// ---- walking ----
// A square between four samples is walkable when its steepest slope (from the height steps along its sides) is within
// the limit and no corner stands in deep unfrozen water. On ice you walk at the water's level, not on the bed. Slope of the GROUND, whatever direction you cross it.
const tan = (deg) => Math.tan(deg * Math.PI / 180);
const deepAt = (w, i) => w.waterKind[i] && !w.frozen[i] && w.waterLevel[i] - w.h[i] > LIMITS.wade_depth_m;
function quadSlope(w, h, i) {
  const n = w.n, a = h[i], b = h[i + 1], c = h[i + n], d = h[i + n + 1];
  const e = Math.max(Math.abs(b - a), Math.abs(d - c)), f = Math.max(Math.abs(c - a), Math.abs(d - b));
  return Math.sqrt(e * e + f * f) / w.step;
}
const cache = new WeakMap(); // by height array: a generator makes a new one for each world
function cached(w) { let c = cache.get(w.h); if (!c) cache.set(w.h, c = { fields: [] }); return c; }

function walkGraph(w) {
  const store = cached(w); if (store.graph) return store.graph;
  const n = w.n, h = Float32Array.from(w.h), mask = new Uint8Array(n * n), lim2 = (tan(LIMITS.walk_max_slope_deg) * w.step) ** 2 * (1 + 1e-6);
  const deep = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) if (w.waterKind[i]) { if (w.frozen[i]) h[i] = Math.max(h[i], w.waterLevel[i]); else if (deepAt(w, i)) deep[i] = 1; }
  for (let r = 0; r < n - 1; r++) for (let i = r * n, end = i + n - 1; i < end; i++) {
    const a = h[i], b = h[i + 1], c = h[i + n], d = h[i + n + 1];
    const e = Math.max(Math.abs(b - a), Math.abs(d - c)), f = Math.max(Math.abs(c - a), Math.abs(d - b));
    if (e * e + f * f <= lim2 && !(deep[i] | deep[i + 1] | deep[i + n] | deep[i + n + 1])) mask[i] = 1;
  }
  // 16 moves on the walk grid (8 m, or the world's own step when coarser), each with the squares it crosses
  const k = Math.max(1, Math.round(WALK_CELL_M / w.step)), moves = [];
  for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
    const a = Math.abs(dc), b = Math.abs(dr);
    if (a !== 1 && b !== 1) continue;
    const quads = [], axis = !a || !b, N = 8 * k;
    for (let t = 0; t < N; t++) {
      const x = dc * k * (t + 0.5) / N, y = dr * k * (t + 0.5) / N, q = Math.floor(y) * n + Math.floor(x);
      if (!quads.includes(q)) quads.push(q);
    }
    // along a sample line you may use the square on either side
    moves.push({ dc, dr, len: Math.sqrt(a * a + b * b) * k * w.step, quads: Int32Array.from(quads), other: axis ? (a ? -n : -1) : 0 });
  }
  return store.graph = { n: Math.floor((n - 1) / k) + 1, fine: n, k, cell: k * w.step, half: half(w), step: w.step, h, mask, moves };
}
function canMove(g, i, mv) {
  const { mask } = g, { quads, other } = mv;
  if (other) { for (let q = 0; q < quads.length; q++) if (!mask[i + quads[q]] && !mask[i + quads[q] + other]) return false; }
  else for (let q = 0; q < quads.length; q++) if (!mask[i + quads[q]]) return false;
  return true;
}
// Is the straight line walkable? Visits every square it crosses.
function clearLine(g, ax, ay, bx, by) {
  const x0 = (ax + g.half) / g.step, y0 = (g.half - ay) / g.step, x1 = (bx + g.half) / g.step, y1 = (g.half - by) / g.step;
  const n = g.fine, dx = x1 - x0, dy = y1 - y0, sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1, e = 1e-9;
  let c = dx < 0 ? Math.ceil(x0 - e) - 1 : Math.floor(x0 + e), r = dy < 0 ? Math.ceil(y0 - e) - 1 : Math.floor(y0 + e);
  const ex = Math.abs(dx) < e, ey = Math.abs(dy) < e, free = (cc, rr) => cc >= 0 && rr >= 0 && cc < n - 1 && rr < n - 1 && g.mask[rr * n + cc] === 1;
  const onX = ex && Math.abs(x0 - Math.round(x0)) < e, onY = ey && Math.abs(y0 - Math.round(y0)) < e; // runs along a sample line
  const tx = ex ? Infinity : 1 / Math.abs(dx), ty = ey ? Infinity : 1 / Math.abs(dy);
  let mx = ex ? Infinity : ((sx > 0 ? c + 1 : c) - x0) / dx, my = ey ? Infinity : ((sy > 0 ? r + 1 : r) - y0) / dy;
  for (;;) {
    if (!free(c, r) && !(onX && free(c - 1, r)) && !(onY && free(c, r - 1))) return false;
    const m = Math.min(mx, my); if (m >= 1 - e) return true;
    if (mx <= m + e) { c += sx; mx += tx; }
    if (my <= m + e) { r += sy; my += ty; }
  }
}
// The walk nodes around a point that it can step to in a straight line: [[node, metres], ...].
function stepsTo(g, x, y) {
  const c = Math.floor((x + g.half) / g.cell), r = Math.floor((g.half - y) / g.cell), out = [];
  for (let j = r - 1; j <= r + 2; j++) for (let i = c - 1; i <= c + 2; i++) {
    if (i < 0 || j < 0 || i >= g.n || j >= g.n) continue;
    const nx = i * g.cell - g.half, ny = g.half - j * g.cell, d = dist(x, y, nx, ny);
    if (d < 1e-6 ? stand(g, x, y) : clearLine(g, x, y, nx, ny)) out.push([j * g.n + i, d]);
  }
  return out;
}
const stand = (g, x, y) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([a, b]) => clearLine(g, x, y, x + a * 0.01, y + b * 0.01));

// Shortest walks from a point to everywhere: Dijkstra with a ring of buckets one shortest move wide, so each bucket is
// final when it is opened and no heap is needed. opts.box = [x0,y0,x1,y1] keeps the walk inside; opts.until = [x,y] stops early.
export function walkField(world, x, y, opts = {}) {
  const g = walkGraph(world), store = cached(world), whole = !opts.box && !opts.until;
  if (!opts.box) { const f = store.fields.find((o) => o.x === x && o.y === y); if (f) return f; }
  const { n, k, cell, moves } = g, distance = new Float32Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1);
  const done = new Uint8Array(n * n), B = 8, ring = Array.from({ length: B }, () => []);
  let c0 = 0, r0 = 0, c1 = n - 1, r1 = n - 1, waiting = 0, last = Infinity;
  if (opts.box) {
    const [bx0, by0, bx1, by1] = opts.box;
    c0 = Math.max(0, Math.ceil((bx0 + g.half) / cell)); c1 = Math.min(c1, Math.floor((bx1 + g.half) / cell));
    r0 = Math.max(0, Math.ceil((g.half - by1) / cell)); r1 = Math.min(r1, Math.floor((g.half - by0) / cell));
  }
  const goals = opts.until ? stepsTo(g, opts.until[0], opts.until[1]).map((s) => s[0]) : [];
  for (const [i, d] of stepsTo(g, x, y)) { distance[i] = d; ring[Math.floor(d / cell) % B].push(i); waiting++; }
  for (let b = 0; waiting > 0 && b * cell <= last; b++) {
    const bucket = ring[b % B];
    while (bucket.length) {
      const i = bucket.pop(); waiting--;
      if (done[i]) continue; done[i] = 1;
      const d = distance[i], r = (i / n) | 0, c = i - r * n, fi = r * k * g.fine + c * k;
      for (let m = 0; m < 16; m++) {
        const mv = moves[m], cc = c + mv.dc, rr = r + mv.dr;
        if (cc < c0 || rr < r0 || cc > c1 || rr > r1) continue;
        const j = rr * n + cc, nd = d + mv.len;
        if (done[j] || nd >= distance[j] || !canMove(g, fi, mv)) continue;
        distance[j] = nd; prev[j] = i; ring[Math.floor(nd / cell) % B].push(j); waiting++;
      }
    }
    if (last === Infinity && goals.length && goals.some((i) => done[i])) last = (b + 6) * cell; // a little past the first goal
  }
  const f = { n, step: cell, dist: distance, prev, x, y, graph: g, box: opts.box ? [c0, r0, c1, r1] : null };
  if (whole) { store.fields.unshift(f); store.fields.length = Math.min(2, store.fields.length); }
  return f;
}
// The walk to a point, the shortest on the map, pulled straight wherever the ground allows. Null = no way.
// length_m = over the ground, up and down; plan_m = as measured on the map.
export function pathTo(field, x, y) {
  const g = field.graph, n = field.n;
  let best = null;
  for (const [i, d] of stepsTo(g, x, y)) { const t = field.dist[i] + d; if (t < Infinity && (!best || t < best.t)) best = { t, i }; }
  if (!best) return null;
  let line = [[x, y]];
  for (let i = best.i; i >= 0; i = field.prev[i]) line.push([(i % n) * g.cell - g.half, g.half - Math.floor(i / n) * g.cell]);
  line.push([field.x, field.y]); line.reverse();
  for (const gap of [24, 16]) line = straighten(g, line, gap);
  return { length_m: overGround(g, line), plan_m: lineLength(line), line };
}
// Length up and down over the ground (over the ice, where there is any), sample by sample.
function overGround(g, line) {
  const w = { n: g.fine, step: g.step, h: g.h }, p = resample(line, g.step); let L = 0, z = groundAt(w, p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) { const v = groundAt(w, p[i][0], p[i][1]), d = dist(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]); L += Math.sqrt(d * d + (v - z) * (v - z)); z = v; }
  return L;
}
function straighten(g, line, gap) {
  const p = resample(line, gap), d = new Float64Array(p.length).fill(Infinity), from = new Int32Array(p.length);
  d[0] = 0;
  for (let j = 1; j < p.length; j++) for (let i = j - 1; i >= 0; i -= j - i < 40 ? 1 : 10) { // every near point, every tenth far one
    const t = d[i] + dist(p[i][0], p[i][1], p[j][0], p[j][1]);
    if (t < d[j] - 1e-9 && (i === j - 1 || clearLine(g, p[i][0], p[i][1], p[j][0], p[j][1]))) { d[j] = t; from[j] = i; }
  }
  const out = []; for (let j = p.length - 1; j > 0; j = from[j]) out.push(p[j]);
  out.push(p[0]); return out.reverse();
}
// Nearest point to (x, y) that a walk did reach, and what stands in between.
function nearestReached(world, field, x, y) {
  const g = field.graph, n = field.n; let bi = -1, bd = Infinity;
  for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) if (field.dist[i] < Infinity) {
    const dx = c * g.cell - g.half - x, dy = g.half - r * g.cell - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = i; }
  }
  if (bi < 0) return null;
  const px = (bi % n) * g.cell - g.half, py = g.half - Math.floor(bi / n) * g.cell, d = Math.sqrt(bd);
  let why = '';
  for (let s = 0; s <= d + 1 && !why; s += g.step / 2) {
    const t = d ? Math.min(1, s / d) : 0, qx = px + (x - px) * t, qy = py + (y - py) * t;
    const c = Math.min(g.fine - 2, Math.max(0, Math.floor((qx + g.half) / g.step))), r = Math.min(g.fine - 2, Math.max(0, Math.floor((g.half - qy) / g.step))), i = r * g.fine + c;
    if (g.mask[i]) continue;
    const w = [i, i + 1, i + g.fine, i + g.fine + 1].find((q) => deepAt(world, q));
    why = w !== undefined ? `water ${m1(world.waterLevel[w] - world.h[w])} deep at ${at(qx, qy)}` : `a ${Math.round(Math.atan(quadSlope(world, g.h, i)) * 180 / Math.PI)}° slope at ${at(qx, qy)}`;
  }
  return { x: px, y: py, d, why };
}

// ---- rail ----
// Stations every 4 m or less along a line (plus any extra distances asked for), with ground and water under each.
function stations(w, line, extra = []) {
  const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + dist(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]));
  const L = cum[cum.length - 1], S = [];
  for (let i = 1; i < line.length; i++) { const q = Math.max(1, Math.ceil((cum[i] - cum[i - 1]) / STATION_M)); for (let j = 0; j < q; j++) S.push(cum[i - 1] + (cum[i] - cum[i - 1]) * j / q); }
  S.push(L, ...extra); S.sort((a, b) => a - b);
  const s = S.filter((v, i) => !i || v - S[i - 1] > 1e-6), pts = s.map((v) => pointAt(line, cum, v));
  const ground = pts.map((p) => groundAt(w, p[0], p[1]));
  // wet when any of the four samples around the point is: the track must already be up when it reaches the bank
  const half = (w.n - 1) * w.step / 2, water = pts.map((p) => {
    const c = Math.min(w.n - 2, Math.max(0, Math.floor((p[0] + half) / w.step))), r = Math.min(w.n - 2, Math.max(0, Math.floor((half - p[1]) / w.step))); let z = null;
    for (const i of [r * w.n + c, r * w.n + c + 1, (r + 1) * w.n + c, (r + 1) * w.n + c + 1]) if (w.waterKind[i] && (z === null || w.waterLevel[i] > z)) z = w.waterLevel[i];
    return z;
  });
  return { s, pts, ground, water, length: L, off: pts.find((p) => !onMap(w, p[0], p[1])) };
}
function pointAt(line, cum, s) {
  let a = 0, b = line.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (cum[m] <= s) a = m; else b = m; }
  const l = cum[b] - cum[a], t = l ? (s - cum[a]) / l : 0;
  return [line[a][0] + (line[b][0] - line[a][0]) * t, line[a][1] + (line[b][1] - line[a][1]) * t];
}
// Heights for one or more joined lines. A track within the grade exists exactly when no point's lowest allowed height,
// carried along at the grade, passes above another's highest. joins = [[line, station, line, station]]: equal heights.
// need = the smallest cut/fill with which a track exists. startZ fixes the height of the first station.
function solveHeights(sts, joins, grade, cut, startZ) {
  const off = [0]; for (const t of sts) off.push(off[off.length - 1] + t.s.length);
  const N = off[off.length - 1], flat = (f) => { const a = new Float64Array(N); sts.forEach((t, k) => t.s.forEach((_, i) => { a[off[k] + i] = f(t, i); })); return a; };
  const carry = (a, sign) => { // sign 1: greatest lower bound; -1: least upper bound
    const src = Int32Array.from(a, (_, i) => i), pull = (i, j, d) => { const v = a[j] - sign * d; if (sign * (v - a[i]) > 1e-9) { a[i] = v; src[i] = src[j]; return true; } return false; };
    for (let go = true; go;) {
      go = false;
      sts.forEach((t, k) => {
        const o = off[k], e = t.s.length;
        for (let i = 1; i < e; i++) if (pull(o + i, o + i - 1, grade * (t.s[i] - t.s[i - 1]))) go = joins.length > 0;
        for (let i = e - 2; i >= 0; i--) if (pull(o + i, o + i + 1, grade * (t.s[i + 1] - t.s[i]))) go = joins.length > 0;
      });
      for (const [k, i, l, j] of joins) { if (pull(off[k] + i, off[l] + j, 0)) go = true; if (pull(off[l] + j, off[k] + i, 0)) go = true; }
    }
    return src;
  };
  const D = flat((t, i) => t.water[i] === null ? t.ground[i] : -Infinity), U = flat((t, i) => t.water[i] === null ? t.ground[i] : Infinity);
  const W = flat((t, i) => t.water[i] === null ? -Infinity : t.water[i] + 1);
  const V = new Float64Array(N).fill(Infinity); // hard ceiling: only a fixed start has one
  if (startZ !== undefined) { W[0] = Math.max(W[0], startZ); V[0] = startZ; }
  const sD = carry(D, 1), sU = carry(U, -1), sW = carry(W, 1); if (startZ !== undefined) carry(V, -1);
  let need = 0, w = null;
  for (let i = 0; i < N; i++) {
    const a = (D[i] - U[i]) / 2, b = W[i] - U[i];
    if (a > need + 1e-9) { need = a; w = { high: sD[i], low: sU[i], bridge: false }; }
    if (b > need + 1e-9) { need = b; w = { high: sW[i], low: sU[i], bridge: true }; }
    if (D[i] - V[i] > need + 1e-9) { need = D[i] - V[i]; w = { high: sD[i], low: 0, bridge: false }; }
    if (W[i] - V[i] > 1e-6) { need = Math.max(need, 1000 + W[i] - V[i]); w = { high: sW[i], low: 0, bridge: true }; } // a bridge the start can't reach
  }
  const c = Math.max(cut, need + 1e-6), z = sts.map((t, k) => t.s.map((_, i) => {
    const q = off[k] + i, lo = Math.max(D[q] - c, W[q]), hi = Math.min(U[q] + c, V[q]), mid = D[q] > -Infinity ? (D[q] + U[q]) / 2 : W[q];
    return Math.max(lo, Math.min(hi, mid));
  }));
  const where = (q) => { let k = 0; while (q >= off[k + 1]) k++; const i = q - off[k], t = sts[k]; return { line: k, s: t.s[i], x: t.pts[i][0], y: t.pts[i][1], ground: t.water[i] ?? t.ground[i], z: z[k][i] }; };
  const worst = w && { bridge: w.bridge, high: where(w.high), low: where(w.low) };
  return { ok: need <= cut + 1e-6, need, z, worst };
}
export function railProfile(world, line, opts = {}) {
  const grade = opts.grade ?? LIMITS.rail_max_grade, cut = opts.cut ?? LIMITS.rail_cut_fill_m;
  if (!line || line.length < 2) return { ok: false, s: [], z: [], pts: [], ground: [], water: [], length_m: 0, need_m: 0, worst: null, off_map: null, bridge_m: 0, max_cut_m: 0, max_fill_m: 0 };
  const t = opts.stations ?? stations(world, line), r = solveHeights([t], [], grade, cut, opts.start_z);
  let up = 0, down = 0, bridge = 0;
  t.s.forEach((s, i) => { if (t.water[i] === null) { const d = r.z[0][i] - t.ground[i]; up = Math.max(up, d); down = Math.max(down, -d); } else if (i) bridge += s - t.s[i - 1]; });
  return { ok: r.ok && !t.off && t.ground.every(Number.isFinite), s: t.s, z: r.z[0], pts: t.pts, ground: t.ground, water: t.water, length_m: t.length, need_m: r.need, worst: r.worst, off_map: t.off ?? null, bridge_m: bridge, max_cut_m: down, max_fill_m: up };
}
// Tightest curve: the circle through a line point and the points about 30 m, then 12 m, before and after it. The short
// span catches a hard corner of 5 to 13 degrees, which 30 m reads as a wide curve. from, to = the stretch to look at.
export function tightestCurve(line, from = 0, to = Infinity) {
  const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + dist(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]));
  const L = cum[cum.length - 1], best = { radius: Infinity, x: 0, y: 0, s: 0 };
  const pick = (s, i, dir) => { // the line's own point when one is near, since only those lie on the true arc
    let j = i; while (j + dir >= 0 && j + dir < line.length && Math.abs(cum[j + dir] - s) <= Math.abs(cum[j] - s)) j += dir;
    return j !== i && Math.abs(cum[j] - s) <= 10 ? line[j] : pointAt(line, cum, s);
  };
  for (const span of [CURVE_HALF_M, CORNER_HALF_M]) for (let i = 1; i < line.length - 1; i++) {
    if (cum[i] < from || cum[i] > to) continue;
    const h = Math.min(span, cum[i], L - cum[i]); if (h < 2) continue;
    const p = pick(cum[i] - h, i, -1), q = line[i], r = pick(cum[i] + h, i, 1);
    const a = dist(p[0], p[1], q[0], q[1]), b = dist(q[0], q[1], r[0], r[1]), c = dist(p[0], p[1], r[0], r[1]);
    const area2 = Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])), back = (q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]) < 0;
    const R = back ? c / 2 : area2 > 1e-9 ? a * b * c / (2 * area2) : Infinity; // back = it doubles back on itself
    if (R < best.radius) Object.assign(best, { radius: R, x: q[0], y: q[1], s: cum[i] });
  }
  return best;
}
const sums = (line) => { const c = [0]; for (let i = 1; i < line.length; i++) c.push(c[i - 1] + dist(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1])); return c; };
// The way a train from the steelworks runs onto a branch: the parent line up to the join, then the branch.
function throughJunction(r) {
  const head = (o, s) => { // the parent, with its own way in, up to s along it
    const out = o.parent ? head(o.parent, o.joinS) : []; let sum = 0;
    for (let i = 0; i < o.line.length; i++) { if (i) sum += dist(o.line[i - 1][0], o.line[i - 1][1], o.line[i][0], o.line[i][1]); if (sum >= s - 0.5) break; out.push(o.line[i]); }
    return out;
  };
  const q = nearestOnLine(r.parent.line, r.line[0][0], r.line[0][1]), dx = q.x - r.line[0][0], dy = q.y - r.line[0][1], snap = q.d <= 1 ? 1 : 0; // a metre off is rounding, not a kink
  const before = head(r.parent, r.joinS), path = [...before, ...r.line.map((p) => [p[0] + dx * snap, p[1] + dy * snap])];
  const s0 = lineLength([...before, path[before.length]]), c = tightestCurve(path, s0 - CURVE_HALF_M, s0 + CURVE_HALF_M);
  // for the message: how far the start is off the parent, and the turn between the 12 m before and after the join
  const J = [q.x, q.y], a = pointAt([...before, J], sums([...before, J]), lineLength([...before, J]) - CORNER_HALF_M), b = pointAt(r.line, sums(r.line), CORNER_HALF_M);
  const ux = J[0] - a[0], uy = J[1] - a[1], vx = b[0] - r.line[0][0], vy = b[1] - r.line[0][1];
  return { ...c, off: q.d, turn: Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180 / Math.PI };
}
const servesRegion = (route, id) => [].concat(route.serves ?? []).includes(id);
const routeLine = (world, r) => {
  const pts = list(r.points).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])); if (pts.length < 2) return null;
  const made = list(world?.geometry?.routes).find((g) => g.id === r.id)?.line;
  return made?.length > 1 ? made : r.kind === 'rail' ? track(pts, r.radius ?? 220) : pts.map((p) => [p[0], p[1]]);
};
// Rail routes as a tree from the steelworks: each has a parent line and the distance along it where it joins.
export function railNetwork(layout, world) {
  const steel = list(layout?.sites).find((s) => s.id === 'steelworks'), rails = [];
  for (const route of list(layout?.routes)) if (route.kind === 'rail') { const line = routeLine(world, route); rails.push({ route, name: route.name || route.id || 'rail', line, length: line ? lineLength(line) : 0, linked: false, parent: null, joinS: 0, from: 0 }); }
  const usable = rails.filter((r) => r.line);
  for (const r of usable) if (has(steel) && dist(r.line[0][0], r.line[0][1], steel.x, steel.y) <= RAIL_AT_STEELWORKS_M) r.linked = true;
  for (let go = true; go;) {
    go = false;
    for (const r of usable) if (!r.linked) {
      let hit = null;
      for (const p of usable) if (p !== r && p.linked) { const q = along(p.line, r.line[0][0], r.line[0][1]); if (q.d <= JUNCTION_M && (!hit || q.d < hit.d)) hit = { ...q, p }; }
      if (hit) { r.linked = go = true; r.parent = hit.p; r.joinS = hit.s; r.from = hit.p.from + hit.s; }
    }
  }
  return rails;
}
// Nearest point of a line, with its distance along it.
function along(line, x, y) { const q = nearestOnLine(line, x, y); let s = dist(line[q.i][0], line[q.i][1], q.x, q.y); for (let i = 1; i <= q.i; i++) s += dist(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]); return { d: q.d, s, x: q.x, y: q.y }; }

function heightText(r, names, grade, cut) {
  const { high: a, low: b, bridge } = r.worst, d = names[a.line] === names[b.line] ? Math.abs(a.s - b.s) : null;
  const end = (e, what) => `${names.length > 1 ? names[e.line] + ' ' : ''}s ${m0(e.s)} ${at(e.x, e.y)} ${what} ${m1(e.ground)}, track ${m1(e.z)}`;
  return `needs ${m1(r.need ?? r.need_m)} of cut/fill, limit ${m1(cut)}. High: ${end(a, bridge ? 'water' : 'ground')}; low: ${end(b, 'ground')}` +
    (d === null ? '' : `. ${m1(a.ground - b.ground)} in ${m0(d)}, ${pc(grade)} climbs ${m1(d * grade)}`);
}

// ---- the checks ----
const siteById = (layout, id) => list(layout.sites).find((s) => s.id === id);
const sizeOf = (s, id) => (Array.isArray(s.flat_m) && s.flat_m.length === 2 ? s : { ...s, flat_m: REQUIRED_SITES[id ?? s.id]?.flat_m ?? [0, 0] });
const firstEra = (r) => { const v = [].concat(r?.eras ?? r?.era ?? []).flatMap((e) => typeof e === 'number' ? [e] : (String(e).match(/\d+/g) ?? []).map(Number)); return v.length ? Math.min(...v) : Infinity; };

function reachOf(world, field, targets, name, era) {
  const [lo, hi] = LIMITS.reach_m[era], end = `limit ${lo ? `${lo} to ${hi}` : hi} m`, walks = [];
  for (const t of targets) { const p = pathTo(field, t.x, t.y); if (p) walks.push({ t, ...p }); }
  if (walks.length) {
    // the farthest limit holds for the ground walked, the nearest for the distance on the map
    const w = walks.reduce((a, b) => (b.length_m < a.length_m ? b : a)), c = walks.reduce((a, b) => (b.plan_m < a.plan_m ? b : a)), L = w.length_m, item = { x: w.t.x, y: w.t.y, value: L, plan_m: w.plan_m, limit: hi, min: lo, line: w.line };
    if (L > hi) return bad(`${name}: ${m0(L)} from the field station, ${end}: ${m0(L - hi)} too far, at ${at(w.t.x, w.t.y)}, ${m0(w.plan_m)} on the map, ${m0(dist(field.x, field.y, w.t.x, w.t.y))} in a straight line`, item);
    if (c.plan_m < lo) return bad(`${name}: ${m0(c.plan_m)} on the map from the field station, ${end}: ${m0(lo - c.plan_m)} too near, at ${at(c.t.x, c.t.y)}`, { ...item, x: c.t.x, y: c.t.y, value: c.plan_m, plan_m: c.plan_m, limit: lo, line: c.line });
    return good(`${name}: ${m0(L)} from the field station, ${end}`, item);
  }
  const t = targets.reduce((a, b) => (dist(b.x, b.y, field.x, field.y) < dist(a.x, a.y, field.x, field.y) ? b : a)), q = nearestReached(world, field, t.x, t.y);
  return bad(`${name}: no walk to ${at(t.x, t.y)}. ` + (q ? `Nearest point reached ${at(q.x, q.y)}, ${m0(q.d)} short${q.why ? `, stopped by ${q.why}` : ''}` : 'The walk gets nowhere from the start'), { x: t.x, y: t.y, limit: hi, ...(q && { line: [[q.x, q.y], [t.x, t.y]] }) });
}
function checkReach(layout, world, ctx) {
  if (!has(layout.start)) return [bad('No start point')];
  const { x, y } = layout.start;
  if (!onMap(world, x, y)) return [bad(`The start ${at(x, y)} is off the map`, { x, y })];
  const field = ctx.field = walkField(world, x, y), items = [];
  if (!stepsTo(field.graph, x, y).length) items.push(bad(`The start ${at(x, y)} stands on ground too steep or water too deep to walk`, { x, y }));
  for (const [id, r] of Object.entries(RESOURCES)) {
    const found = list(layout.deposits).filter((d) => d.resource === id && has(d));
    items.push(found.length ? reachOf(world, field, found, r.name, r.era) : bad(`${r.name}: no deposit on the map`));
  }
  for (const [id, r] of Object.entries(REQUIRED_SITES)) {
    const s = siteById(layout, id); items.push(has(s) ? reachOf(world, field, [s], s.name || r.name, r.era) : bad(`${r.name}: site "${id}" is missing`));
  }
  return items;
}
function checkOrder(layout) {
  const items = [], region = (id) => list(layout.regions).find((r) => r.id === id);
  for (const [id, r] of Object.entries(RESOURCES)) {
    const found = list(layout.deposits).filter((d) => d.resource === id);
    if (!found.length) { items.push(bad(`${r.name}: no deposit, needed in Era ${r.era}`)); continue; }
    const best = found.reduce((a, b) => (firstEra(region(b.region)) < firstEra(region(a.region)) ? b : a)), g = region(best.region), e = firstEra(g), item = { x: best.x, y: best.y, value: e, limit: r.era };
    items.push(!g ? bad(`${r.name}: its region "${best.region}" doesn't exist`, item) : e <= r.era ? good(`${r.name} (Era ${r.era}): in ${g.name || g.id}, open from Era ${e}`, item)
      : bad(`${r.name} is needed in Era ${r.era}, but its earliest region, ${g.name || g.id}, opens in Era ${e}`, item));
  }
  for (const d of list(layout.deposits)) {
    const g = region(d.region); if (!g || !has(d)) continue;
    const off = list(g.polygon).length > 2 ? polygonDistance(g.polygon, d.x, d.y) : Infinity;
    if (off > REGION_SLACK_M) items.push(bad(`${d.id}: ${at(d.x, d.y)} is ${off < Infinity ? `${m0(off)} outside` : 'in a region with no outline,'} ${g.name || g.id}, limit ${REGION_SLACK_M} m`, { x: d.x, y: d.y, value: off, limit: REGION_SLACK_M }));
  }
  for (const s of list(layout.sites)) { const g = region(s.region), e = firstEra(g); if (g && has(s) && Number.isFinite(s.era) && e > s.era) items.push(bad(`${s.name || s.id} is an Era ${s.era} site, but its region, ${g.name || g.id}, opens in Era ${e}`, { x: s.x, y: s.y, value: e, limit: s.era })); }
  return items;
}
function checkFlat(layout, world) {
  const items = [];
  for (const [id, r] of Object.entries(REQUIRED_SITES)) if (!has(siteById(layout, id))) items.push(bad(`${r.name}: site "${id}" is missing`));
  for (const raw of list(layout.sites)) {
    if (!has(raw)) continue;
    const s = sizeOf(raw), f = siteFrame(s), need = REQUIRED_SITES[s.id]?.flat_m, name = s.name || s.id, limit = s.id === 'runway' ? LIMITS.runway_max_slope : LIMITS.site_max_slope;
    if (need && (s.flat_m[0] < need[0] || s.flat_m[1] < need[1])) items.push(bad(`${name}: ${s.flat_m.join(' x ')} m, needs ${need.join(' x ')} m`, { x: s.x, y: s.y }));
    const corners = siteCorners(s), out = corners.find((c) => !onMap(world, c[0], c[1]));
    if (out) { items.push(bad(`${name}: its corner ${at(...out)} is off the map`, { x: out[0], y: out[1] })); continue; }
    const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]), n = world.n, inside = new Set(), worst = { v: 0, x: s.x, y: s.y }; let wet = null, count = 0, hole = null, holes = 0;
    eachIn(world, Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1, (i, x, y) => {
      if (siteDistance(s, x, y, f) > 1e-6) return;
      inside.add(i); count++; if (!Number.isFinite(world.h[i])) { holes++; hole ??= { x, y }; } if (world.waterKind[i] && !wet) wet = { x, y };
      for (const [j, d] of [[i - 1, 1], [i - n, 1], [i - n - 1, Math.SQRT2], [i - n + 1, Math.SQRT2]]) if (inside.has(j)) { // rows run north to south, so these came first
        const v = Math.abs(world.h[i] - world.h[j]) / (d * world.step); if (v > worst.v) Object.assign(worst, { v, x, y });
      }
    });
    const item = { x: worst.x, y: worst.y, value: worst.v, limit };
    if (wet) items.push(bad(`${name}: water inside the flat at ${at(wet.x, wet.y)}`, wet));
    if (holes) { items.push(bad(`${name}: ${holes} samples have no height, first at ${at(hole.x, hole.y)}`, { ...hole, value: holes, limit: 0 })); continue; }
    items.push(worst.v < limit ? good(`${name}: steepest ${pc(worst.v)}, limit ${pc(limit)} (${count} samples)`, item) : bad(`${name}: ${pc(worst.v)} at ${at(worst.x, worst.y)}, limit ${pc(limit)}`, item));
  }
  return items;
}
function checkRail(layout, world, ctx) {
  const items = [], rails = ctx.rails = railNetwork(layout, world), grade = LIMITS.rail_max_grade, cut = LIMITS.rail_cut_fill_m, steel = siteById(layout, 'steelworks');
  if (!has(steel)) items.push(bad('No steelworks site for the railway to start from'));
  if (!rails.length) items.push(bad('No rail routes drawn'));
  const joined = rails.filter((r) => r.linked);
  for (const r of joined) r.st = stations(world, r.line, joined.filter((b) => b.parent === r).map((b) => b.joinS));
  ctx.profiles = [];
  for (const r of rails) {
    if (!r.line) { items.push(bad(`${r.name}: fewer than two points`)); continue; }
    const p = r.profile = railProfile(world, r.line, { stations: r.st }), a = r.line[0], z = r.line[r.line.length - 1];
    ctx.profiles.push({ id: r.route.id, name: r.name, s: p.s, z: p.z, ground: p.ground, water: p.water, pts: p.pts, ok: p.ok });
    if (!r.linked) {
      const others = joined.map((o) => ({ o, q: along(o.line, a[0], a[1]) })).sort((u, v) => u.q.d - v.q.d)[0];
      const flip = has(steel) && dist(z[0], z[1], steel.x, steel.y) <= RAIL_AT_STEELWORKS_M || joined.some((o) => nearestOnLine(o.line, z[0], z[1]).d <= JUNCTION_M);
      items.push(bad(`${r.name}: starts at ${at(...a)}, joined to nothing: ${has(steel) ? `${m0(dist(a[0], a[1], steel.x, steel.y))} from the steelworks (limit ${RAIL_AT_STEELWORKS_M} m)` : 'no steelworks'}${others ? `, ${m0(others.q.d)} from ${others.o.name} at ${at(others.q.x, others.q.y)} (limit ${JUNCTION_M} m)` : ''}${flip ? '. Its other END is joined: reverse its points' : ''}`, { x: a[0], y: a[1] }));
    }
    if (p.off_map) items.push(bad(`${r.name}: leaves the map at ${at(...p.off_map)}`, { x: p.off_map[0], y: p.off_map[1] }));
    const say = { x: a[0], y: a[1], value: p.need_m, limit: cut, line: r.line };
    items.push(p.need_m <= cut + 1e-6 ? good(`${r.name}: ${m0(p.length_m)} long${r.parent ? `, ${m0(r.from + p.length_m)} from the steelworks` : ''}, within ${pc(grade)}, least cut/fill ${m1(p.need_m)} of ${m1(cut)}, bridges ${m0(p.bridge_m)}`, say)
      : bad(`${r.name}: ${heightText(p, [r.name], grade, cut)}`, { ...say, x: p.worst.high.x, y: p.worst.high.y, line: r.line.length > 1 ? slice(p, p.worst.high.s, p.worst.low.s) : r.line }));
    const c = tightestCurve(r.line), min = LIMITS.rail_min_radius_m, ci = { x: c.x, y: c.y, value: c.radius, limit: min };
    items.push(c.radius >= min * 0.98 ? good(`${r.name}: tightest curve ${c.radius < 1e4 ? m0(c.radius) : 'straight'}, limit ${m0(min)}`, c.radius < Infinity ? ci : {}) : bad(`${r.name}: curve of ${m0(c.radius)} at s ${m0(c.s)} ${at(c.x, c.y)}, limit ${m0(min)}`, ci));
  }
  for (const r of joined) if (r.parent) {
    const c = throughJunction(r), min = LIMITS.rail_min_radius_m, a = r.line[0], item = { x: a[0], y: a[1], value: c.radius, limit: min };
    items.push(c.radius >= min * 0.98 ? good(`${r.name}: runs smoothly out of ${r.parent.name}, tightest curve there ${c.radius < 1e4 ? m0(c.radius) : 'straight'}, limit ${m0(min)}`, item)
      : bad(`${r.name}: ${m0(c.radius)} radius where it leaves ${r.parent.name} at ${at(...a)}, limit ${m0(min)}. It turns ${Math.round(c.turn)}°${c.off > 1 ? ` and starts ${m1(c.off)} beside the line` : ''}; it must leave on the line, in the direction a train from the steelworks is going`, item));
  }
  // one set of heights for the whole network, equal at the junctions
  if (joined.some((r) => r.parent)) {
    const joins = joined.filter((r) => r.parent).map((r) => { const s = r.parent.st.s; let j = 0; for (let i = 1; i < s.length; i++) if (Math.abs(s[i] - r.joinS) < Math.abs(s[j] - r.joinS)) j = i; return [joined.indexOf(r), 0, joined.indexOf(r.parent), j]; });
    const net = solveHeights(joined.map((r) => r.st), joins, grade, cut), own = Math.max(...joined.map((r) => r.profile.need_m));
    joined.forEach((r, k) => { const p = ctx.profiles.find((q) => q.id === r.route.id); if (p) p.z = net.z[k]; });
    if (net.ok) items.push(good(`Junctions: one height each fits all ${joined.length} lines, least cut/fill ${m1(net.need)}`, { value: net.need, limit: cut }));
    else if (net.need > own + 0.01) items.push(bad(`Junctions: the joined lines can't share heights: ${heightText(net, joined.map((r) => r.name), grade, cut)}`, { x: net.worst.high.x, y: net.worst.high.y, value: net.need, limit: cut }));
  }
  // every later region has its railhead
  for (const [id, siteId] of Object.entries(REGION_MAIN_SITE)) {
    const era = REQUIRED_SITES[siteId].era; if (era < 4) continue;
    const region = list(layout.regions).find((r) => r.id === id), name = region?.name || id, site = siteById(layout, siteId);
    if (!region) items.push(bad(`Region "${id}" is missing`));
    if (!has(site)) { items.push(bad(`${name}: no ${siteId} site to bring the railway to`)); continue; }
    const near = Math.max(...sizeOf(site).flat_m) / 2 + SITE_MARGIN_M, tries = [], w = { x: site.x, y: site.y };
    const endGap = (line) => { const e = line[line.length - 1]; return { e, d: dist(e[0], e[1], site.x, site.y) }; };
    for (const r of rails) if (r.line && servesRegion(r.route, id)) {
      const { e, d } = endGap(r.line), total = r.from + r.length;
      if (!r.linked) tries.push(bad(`${name}: ${r.name} isn't joined to the steelworks`, w));
      else if (d > near) tries.push(bad(`${name}: ${r.name} ends ${m0(d)} from ${site.name || siteId}, limit ${m0(near)}`, { x: e[0], y: e[1], value: d, limit: near }));
      else tries.push(good(`${name}: by rail, ${m0(total)} from the steelworks, ends ${m0(d)} from ${site.name || siteId}`, { x: e[0], y: e[1], value: total }));
    }
    for (const r of list(layout.routes)) if (r.kind === 'ropeway' && servesRegion(r, id)) {
      const rn = r.name || r.id, line = routeLine(world, r); if (!line) { tries.push(bad(`${name}: ${rn} has fewer than two points`, w)); continue; }
      const a = line[0], { e, d } = endGap(line), L = lineLength(line), hit = joined.map((o) => ({ o, q: along(o.line, a[0], a[1]) })).sort((u, v) => u.q.d - v.q.d)[0], why = [];
      if (!LIMITS.ropeway_regions.includes(id)) why.push(`a ropeway may only serve ${LIMITS.ropeway_regions.join(' and ')}`);
      if (!hit) why.push('no railway to start from'); else if (hit.q.d > ROPEWAY_AT_RAIL_M) why.push(`starts at ${at(...a)}, ${m0(hit.q.d)} from ${hit.o.name}, limit ${ROPEWAY_AT_RAIL_M} m`);
      if (d > near) why.push(`ends ${m0(d)} from ${site.name || siteId}, limit ${m0(near)}`);
      if (L > LIMITS.ropeway_max_m) why.push(`${m0(L)} long, limit ${m0(LIMITS.ropeway_max_m)}`);
      tries.push(why.length ? bad(`${name}: ${rn} ${why.join('; ')}`, { x: a[0], y: a[1], value: L, limit: LIMITS.ropeway_max_m, line })
        : good(`${name}: ${m0(hit.o.from + hit.q.s)} by rail from the steelworks, then ${m0(L)} by ropeway`, { x: a[0], y: a[1], value: hit.o.from + hit.q.s + L, limit: LIMITS.ropeway_max_m, line }));
    }
    const pass = tries.find((t) => t.ok); items.push(...(pass ? [pass] : tries.length ? tries : [bad(`${name}: no rail${LIMITS.ropeway_regions.includes(id) ? ' or ropeway' : ''} route with serves "${id}"`, w)]));
  }
  return items;
}
const slice = (p, a, b) => p.pts.filter((_, i) => p.s[i] >= Math.min(a, b) - 1e-6 && p.s[i] <= Math.max(a, b) + 1e-6);

function checkSink(layout, world) {
  const s0 = siteById(layout, 'power'); if (!has(s0)) return [bad('Power site: site "power" is missing')];
  const s = sizeOf(s0), f = siteFrame(s), deep = LIMITS.deep_water_m, best = { d: Infinity }; let most = 0;
  eachIn(world, -Infinity, -Infinity, Infinity, Infinity, (i, x, y) => {
    if (!world.waterKind[i] || world.frozen[i]) return; const w = world.waterLevel[i] - world.h[i]; if (w > most) most = w; if (w < deep) return;
    const d = siteDistance(s, x, y, f); if (d < best.d) Object.assign(best, { d, x, y, w });
  });
  if (best.d === Infinity) return [bad(`No unfrozen water ${m0(deep)} deep anywhere; the deepest is ${m1(most)}`, { x: s.x, y: s.y })];
  const text = `${s.name || 'Power site'}: ${m0(best.d)} from its edge to open water ${m1(best.w)} deep at ${at(best.x, best.y)}, limit ${m0(LIMITS.cold_sink_m)}`, item = { x: best.x, y: best.y, value: best.d, limit: LIMITS.cold_sink_m, line: [[s.x, s.y], [best.x, best.y]] };
  return [best.d <= LIMITS.cold_sink_m ? good(text, item) : bad(text, item)];
}
function checkAirfield(layout, world) {
  const r0 = siteById(layout, 'runway'), steel = siteById(layout, 'steelworks'), items = [];
  if (!has(r0)) return [bad('Runway: site "runway" is missing')];
  const s = sizeOf(r0), f = siteFrame(s), min = LIMITS.airfield_from_steelworks_m;
  if (!has(steel)) items.push(bad('No steelworks site to measure from'));
  else {
    const d = siteDistance(s, steel.x, steel.y, f), cl = (v, h) => Math.max(-h, Math.min(h, v)), dx = steel.x - s.x, dy = steel.y - s.y;
    const u = cl(dx * f.ux + dy * f.uy, f.hl), v = cl(dx * f.vx + dy * f.vy, f.hw), p = [s.x + f.ux * u + f.vx * v, s.y + f.uy * u + f.vy * v];
    items.push((d >= min ? good : bad)(`Runway: nearest point ${at(...p)} is ${m0(d)} from the steelworks, at least ${m0(min)}${d < min ? `: ${m0(min - d)} too near` : ''}`, { x: p[0], y: p[1], value: d, limit: min }));
  }
  for (const dir of [1, -1]) {
    const ex = s.x + f.ux * f.hl * dir, ey = s.y + f.uy * f.hl * dir, len = LIMITS.approach_length_m, tx = ex + f.ux * dir * len, ty = ey + f.uy * dir * len;
    const g = groundAt(world, ex, ey), z = Number.isFinite(s.z) ? Math.min(s.z, g) : g, w = { over: -Infinity }; let over = 0;
    const name = `Approach over the ${(f.uy * dir > 0.38 ? 'north' : f.uy * dir < -0.38 ? 'south' : '') + (f.ux * dir > 0.38 ? 'east' : f.ux * dir < -0.38 ? 'west' : '')} end`;
    eachIn(world, Math.min(ex, tx) - STRIP_HALF_M, Math.min(ey, ty) - STRIP_HALF_M, Math.max(ex, tx) + STRIP_HALF_M, Math.max(ey, ty) + STRIP_HALF_M, (i, x, y) => {
      const a = ((x - ex) * f.ux + (y - ey) * f.uy) * dir, b = Math.abs((x - ex) * f.vx + (y - ey) * f.vy); if (a <= 0 || a > len || b > STRIP_HALF_M) return;
      const h = world.waterKind[i] ? Math.max(world.h[i], world.waterLevel[i]) : world.h[i], o = h - z - a * LIMITS.approach_slope;
      if (o > 0) over++; if (o > w.over) Object.assign(w, { over: o, a, x, y, h });
    });
    const line = [[ex, ey], [tx, ty]];
    if (w.over === -Infinity) items.push(good(`${name}: the map ends at the runway`, { x: ex, y: ey, line }));
    else items.push((w.over <= 1e-6 ? good : bad)(w.over <= 1e-6 ? `${name}: clear, closest ${m1(-w.over)} below the slope at ${at(w.x, w.y)}` : `${name}: ground ${m1(w.h)} at ${at(w.x, w.y)}, ${m0(w.a)} out, is ${m1(w.over)} above the 1-in-33 slope (${over} samples over)`, { x: w.x, y: w.y, value: w.over, limit: 0, line }));
  }
  return items;
}
function checkEarly(layout, world, ctx) {
  const sq = layout.early_access; if (!has(sq)) return [bad('No Early Access square')];
  const H = LIMITS.early_access_m / 2, items = [], outBy = (x, y) => Math.max(Math.abs(x - sq.x), Math.abs(y - sq.y)) - H, corner = (p) => outBy(p[0], p[1]);
  const start = layout.start; if (!has(start)) return [bad('No start point')];
  if (outBy(start.x, start.y) > 0) return [bad(`The start is ${m0(outBy(start.x, start.y))} outside the Early Access square`, { x: start.x, y: start.y })];
  const field = walkField(world, start.x, start.y, { box: [sq.x - H, sq.y - H, sq.x + H, sq.y + H] }), g = field.graph, wrong = [];
  const reached = (p, f = field) => stepsTo(g, p.x, p.y).some(([i]) => f.dist[i] < Infinity); let count = 0;
  const cant = (p) => (ctx.field && !reached(p, ctx.field) ? "can't be walked to at all (see the reach check)" : "can't be walked to without leaving the square");
  for (const [id, r] of Object.entries(RESOURCES)) if (r.era <= 3) {
    count++; const all = list(layout.deposits).filter((d) => d.resource === id && has(d)).sort((a, b) => outBy(a.x, a.y) - outBy(b.x, b.y)), d = all[0];
    if (!d) wrong.push(bad(`${r.name}: no deposit`));
    else if (outBy(d.x, d.y) > 0) wrong.push(bad(`${r.name} at ${at(d.x, d.y)} is ${m0(outBy(d.x, d.y))} outside the square`, { x: d.x, y: d.y, value: outBy(d.x, d.y), limit: 0 }));
    else if (!all.some((q) => outBy(q.x, q.y) <= 0 && reached(q))) wrong.push(bad(`${r.name} at ${at(d.x, d.y)} ${cant(d)}`, { x: d.x, y: d.y }));
  }
  for (const [id, r] of Object.entries(REQUIRED_SITES)) if (r.era <= 3) {
    count++; const s = siteById(layout, id); if (!has(s)) { wrong.push(bad(`${r.name}: site "${id}" is missing`)); continue; }
    const c = siteCorners(sizeOf(s)).reduce((a, b) => (corner(b) > corner(a) ? b : a));
    if (corner(c) > 0) wrong.push(bad(`${s.name || r.name}: its corner ${at(...c)} is ${m0(corner(c))} outside the square`, { x: c[0], y: c[1], value: corner(c), limit: 0 }));
    else if (!reached(s)) wrong.push(bad(`${s.name || r.name} ${cant(s)}`, { x: s.x, y: s.y }));
  }
  items.push(...(wrong.length ? wrong : [good(`All ${count} resources and sites of Eras 1 to 3 are inside the square`, { x: sq.x, y: sq.y })]));
  // Walk the square's edge once round: 1 = the walk leaves here, 2 = water (part of a gap in the ridges), 0 = closed.
  const [c0, r0, c1, r1] = field.box, edge = [];
  for (let c = c0; c < c1; c++) edge.push([c, r0]); for (let r = r0; r < r1; r++) edge.push([c1, r]);
  for (let c = c1; c > c0; c--) edge.push([c, r1]); for (let r = r1; r > r0; r--) edge.push([c0, r]);
  const kind = edge.map(([c, r]) => {
    const i = (r * g.fine + c) * g.k;
    if (field.dist[r * g.n + c] < Infinity && g.moves.some((m) => { const a = c + m.dc, b = r + m.dr; return a >= 0 && b >= 0 && a < g.n && b < g.n && (a < c0 || a > c1 || b < r0 || b > r1) && canMove(g, i, m); })) return 1;
    return deepAt(world, i) ? 2 : 0;
  });
  const E = edge.length, runs = [], first = kind.findIndex((v) => !v);
  if (first < 0) { items.push(bad('The square is open all the way round: no ridges close it', { x: sq.x, y: sq.y })); return items; }
  for (let q = 1, run = null; q <= E; q++) { const i = (first + q) % E; if (kind[i]) (run ??= []).push(i); else if (run) { while (run.length && kind[run[0]] === 2) run.shift(); while (run.length && kind[run[run.length - 1]] === 2) run.pop(); if (run.length) runs.push(run); run = null; } }
  const xy = (i) => [edge[i][0] * g.cell - g.half, g.half - edge[i][1] * g.cell];
  const describe = (run) => { const line = run.map(xy), [x, y] = line[line.length >> 1]; return { x, y, line, value: run.length * g.cell }; };
  if (!runs.length) items.push(bad('No way out: the walk from the start never leaves the square', { x: start.x, y: start.y }));
  else if (runs.length > 1) for (const run of runs) { const o = describe(run); items.push(bad(`One of ${runs.length} openings (one is allowed): ${m0(o.value)} wide, from ${at(...o.line[0])} to ${at(...o.line[o.line.length - 1])}`, { ...o, limit: 1 })); }
  else { const o = describe(runs[0]), text = `One way out, ${m0(o.value)} wide at ${at(o.x, o.y)}, limit ${m0(OPENING_MAX_M)}`; items.push((o.value <= OPENING_MAX_M ? good : bad)(text, { ...o, limit: OPENING_MAX_M })); }
  return items;
}
function checkDeposits(layout, world) {
  const items = [];
  for (const [id, r] of Object.entries(RESOURCES)) if (!list(layout.deposits).some((d) => d.resource === id)) items.push(bad(`${r.name}: no deposit on the map`));
  for (const d of list(layout.deposits)) {
    const r = RESOURCES[d.resource], w = { x: d.x, y: d.y }; if (!r) { items.push(bad(`${d.id}: unknown resource "${d.resource}"`, w)); continue; }
    const name = `${r.name} (${d.id})`; if (!has(d) || !onMap(world, d.x, d.y)) { items.push(bad(`${name}: not on the map`)); continue; }
    const why = [], here = list(layout.geology).filter((g) => list(g.polygon).length > 2 && inPolygon(g.polygon, d.x, d.y)).map((g) => g.kind);
    if (!here.some((k) => r.geology.includes(k))) {
      const near = list(layout.geology).filter((g) => r.geology.includes(g.kind) && list(g.polygon).length > 2).map((g) => ({ g, q: nearestOnLine(g.polygon, d.x, d.y, true) })).sort((a, b) => a.q.d - b.q.d)[0];
      why.push(`stands on ${here.join(', ') || 'unmarked ground'}, needs ${r.geology.join(' or ')}${near ? ` (nearest ${m0(near.q.d)} away at ${at(near.q.x, near.q.y)})` : ' (none drawn)'}`);
    }
    const di = nearIdx(world, d.x, d.y), under = world.waterKind[di] ? world.waterLevel[di] - groundAt(world, d.x, d.y) : 0;
    if (under > LIMITS.wade_depth_m) why.push(`under ${m1(under)} of water, limit ${m1(LIMITS.wade_depth_m)}`);
    let wet = Infinity;
    if (r.near_water) {
      eachIn(world, d.x - 600, d.y - 600, d.x + 600, d.y + 600, (i, x, y) => { if (world.waterKind[i]) wet = Math.min(wet, dist(x, y, d.x, d.y)); });
      if (wet > NEAR_WATER_M) why.push(`${wet < Infinity ? m0(wet) : 'over 600 m'} from water, limit ${NEAR_WATER_M} m`);
    }
    items.push(why.length ? bad(`${name} at ${at(d.x, d.y)}: ${why.join('; ')}`, w) : good(`${name}: on ${here.find((k) => r.geology.includes(k))}${r.near_water ? `, ${m0(wet)} from water` : ''}`, w));
  }
  const later = list(layout.later_starts), n = later.length;
  items.push((n === 1 || n === 2 ? good : bad)(`${n} later starting point${n === 1 ? '' : 's'} marked, 1 or 2 wanted`, has(later[0]) ? { x: later[0].x, y: later[0].y, value: n } : { value: n }));
  for (const p of later) if (!has(p) || !onMap(world, p.x, p.y) || deepAt(world, nearIdx(world, p.x, p.y))) items.push(bad(`Later start ${p.name || ''}: not on dry ground on the map`, has(p) ? { x: p.x, y: p.y } : {}));
  return items;
}
function checkRivers(layout, world) {
  const items = [], geo = world.geometry ?? {}, rivers = list(geo.rivers).filter((r) => list(r.points).length > 1), ends = new Map();
  for (const r of list(layout.rivers)) if (!rivers.some((g) => g.id === r.id)) items.push(bad(`${r.name || r.id}: drawn, but the world has no such river`));
  if (!rivers.length && !items.length) return [bad('No rivers on the map')];
  const stillAt = (x, y, slack) => {
    const hit = [...list(geo.lakes).map((l) => ({ name: l.name || l.id, level: l.surface, p: l.polygon })), ...list(geo.sea).map((l) => ({ name: 'the sea', level: 0, p: l.polygon }))].find((l) => list(l.p).length > 2 && polygonDistance(l.p, x, y) <= slack);
    if (hit) return hit; const i = nearIdx(world, x, y), k = world.waterKind[i];
    return k === 3 || k === 1 ? { name: k === 3 ? 'the sea' : 'a lake', level: world.waterLevel[i] } : null;
  };
  // the river this one runs into: near its line, and level with it or a little above
  const joins = (r, e) => rivers.find((o) => {
    if (o === r) return false; const q = nearestOnLine(o.points, e[0], e[1]), a = o.points[q.i], b = o.points[q.i + 1], fall = e[2] - (a[2] + (b[2] - a[2]) * q.t);
    return q.d <= JOIN_RIVER_M && fall >= -0.01 && fall <= JOIN_FALL_M;
  });
  for (const r of rivers) {
    const p = r.points, e = p[p.length - 1], name = r.name || r.id, slack = Math.max(r.width || 0, 2 * world.step); let rise = 0, ri = 0, dry = 0, di = 0;
    for (let i = 1, low = p[0][2]; i < p.length; i++) { if (p[i][2] - low > rise) { rise = p[i][2] - low; ri = i; } low = Math.min(low, p[i][2]); }
    if (world.step <= 4) for (let i = 0; i < p.length; i++) { const o = groundAt(world, p[i][0], p[i][1]) - p[i][2]; if (o > dry) { dry = o; di = i; } }
    if (rise > 0.01) items.push(bad(`${name}: its surface rises ${rise.toFixed(2)} m downstream at ${at(p[ri][0], p[ri][1])}`, { x: p[ri][0], y: p[ri][1], value: rise, limit: 0 }));
    if (dry > 1) items.push(bad(`${name}: the ground stands ${m1(dry)} above its surface at ${at(p[di][0], p[di][1])}`, { x: p[di][0], y: p[di][1], value: dry, limit: 0 }));
    const into = stillAt(e[0], e[1], slack);
    if (into && into.level > e[2] + 0.5) items.push(bad(`${name}: ends at ${m1(e[2])}, below the surface of ${into.name} (${m1(into.level)})`, { x: e[0], y: e[1] }));
    ends.set(r.id, { r, name, e, into, ok: rise <= 0.01 && dry <= 1, drop: p[0][2] - e[2], next: into ? null : joins(r, e) });
  }
  for (const v of ends.values()) { // a side stream may end in a river that itself ends in a lake or the sea
    let t = v; for (let k = 0; t && !t.into && k < 20; k++) t = t.next && ends.get(t.next.id);
    const w = { x: v.e[0], y: v.e[1] };
    if (!t?.into) items.push(bad(`${v.name}: ends at ${at(...v.e)}, surface ${m1(v.e[2])}, not in a lake or the sea, nor within ${JOIN_RIVER_M} m of a river that gets there and 0 to ${JOIN_FALL_M} m above it`, w));
    else if (v.ok) items.push(good(`${v.name}: falls ${m1(v.drop)} into ${v.into ? v.into.name : `${v.next.name || v.next.id}, then ${t.into.name}`}`, w));
  }
  return items;
}
// Dry ground stays above the sea, and nothing is cut off at the ends of the height range.
function checkLevels(layout, world) {
  const low = { n: 0, v: SEA_LEVEL_M }, floor = { n: 0 }, top = { n: 0 };
  eachIn(world, -Infinity, -Infinity, Infinity, Infinity, (i, x, y) => {
    const h = world.h[i];
    if (!world.waterKind[i] && h < SEA_LEVEL_M) { low.n++; if (h < low.v) { low.v = h; low.x = x; low.y = y; } }
    const end = h <= MIN_M ? floor : h >= MAX_M ? top : null; if (end && !end.n++) { end.x = x; end.y = y; }
  });
  const items = [low.n ? bad(`${low.n} dry samples lie below sea level, the lowest ${low.v.toFixed(2)} m at ${at(low.x, low.y)}`, { x: low.x, y: low.y, value: low.v, limit: SEA_LEVEL_M }) : good('No dry ground below sea level')];
  for (const [e, v, word] of [[floor, MIN_M, 'lowest'], [top, MAX_M, 'highest']]) if (e.n) items.push(bad(`${e.n} samples are cut off at ${v} m, the ${word} the map can hold, first at ${at(e.x, e.y)}`, { x: e.x, y: e.y, value: e.n, limit: 0 }));
  if (!floor.n && !top.n) items.push(good(`No ground cut off at ${MIN_M} or ${MAX_M} m`));
  return items;
}
// Samples without a usable height. Any at all fails every check, since comparisons with them mean nothing.
function noHeights(world) {
  let n = 0, w = null;
  if (world?.h) eachIn(world, -Infinity, -Infinity, Infinity, Infinity, (i, x, y) => { if (!Number.isFinite(world.h[i]) || world.waterKind[i] && !Number.isFinite(world.waterLevel[i])) { n++; w ??= { x, y }; } });
  return n ? bad(`The world has ${n} samples without a height, first at ${at(w.x, w.y)}`, { ...w, value: n, limit: 0 }) : null;
}

const CHECKS = [['reach', 'Everything in walking reach', checkReach], ['order', 'Nothing needed before its region', checkOrder], ['flat', 'Sites are flat', checkFlat], ['rail', 'Rail to every later region', checkRail],
  ['sink', 'Cold sink by the power site', checkSink], ['airfield', 'Airfield distance and approaches', checkAirfield], ['early', 'Early Access is closed, with one pass', checkEarly], ['deposits', 'Deposits where they belong', checkDeposits], ['rivers', 'Rivers run downhill, land above the sea', (l, w) => [...checkRivers(l, w), ...checkLevels(l, w)]]];
// These nine ask whether the world can be played. The seven in checks-world.js ask whether it is a good one, so they want a whole
// map, not a piece of one. They borrow their walking from here, since they can't import the file that imports them.
export const WALK_TOOLS = { walkField, pathTo, groundAt, canMove };
const whole = (w) => !!w?.h && (w.n - 1) * w.step >= SIZE_M;
// slow: false leaves out the one check that takes a second or two (no hub), as the planner's quick coarse pass does.
export function runChecks(layout, world, { slow = (world?.step ?? 99) <= 4 } = {}) {
  layout ??= {}; const ctx = { ...WALK_TOOLS, slow }, checks = [], broken = noHeights(world), now = () => (globalThis.performance ? performance.now() : 0);
  for (const [id, title, run] of whole(world) ? [...CHECKS, ...WORLD_CHECKS] : CHECKS) {
    const t = now(); let items;
    try { items = run(layout, world, ctx); } catch (e) { items = [bad(`This check couldn't run on the layout as it is: ${e.message}`)]; }
    if (broken) items = [broken, ...items];
    const fails = items.filter((i) => !i.ok).length, ok = !fails && items.length > 0;
    checks.push({ id, title, ok, summary: ok ? (items.length === 1 ? items[0].text : `${items.length} of ${items.length} pass`) : `${fails} of ${items.length} fail`, items, ms: now() - t });
  }
  return { ok: checks.every((c) => c.ok), approximate: (world?.step ?? 99) > 4, checks, reach: ctx.field?.dist, reach_n: ctx.field?.n, reach_step: ctx.field?.step, profiles: ctx.profiles ?? [] };
}

// ---- the planner's tools ----
const xy = (p) => (Array.isArray(p) ? p : [p.x, p.y]);
// Shortest way along the railway between two points near it.
function trainWay(rails, a, b) {
  const board = (p) => rails.filter((r) => r.linked).map((r) => ({ r, ...along(r.line, p[0], p[1]) })).filter((q) => q.d <= TRAIN_NEAR_M).sort((u, v) => u.d - v.d)[0];
  const p = board(a), q = board(b); if (!p || !q) return null;
  const chain = (o) => { const out = []; for (let r = o.r, s = o.s, sum = 0; r; sum += s, s = r.joinS, r = r.parent) out.push({ r, s, sum }); return out; };
  const A = chain(p), B = chain(q);
  for (const u of A) { const v = B.find((o) => o.r === u.r); if (v) return { length_m: u.sum + v.sum + Math.abs(u.s - v.s), access_m: p.d + q.d }; }
  const u = A[A.length - 1], v = B[B.length - 1]; // two lines that both start at the steelworks
  return { length_m: u.sum + u.s + v.sum + v.s + dist(...u.r.line[0], ...v.r.line[0]), access_m: p.d + q.d };
}
// Lengths and times between two points ([x, y] or {x, y}). A transport that can't make the trip is null.
export function measure(layout, world, a, b) {
  a = xy(a); b = xy(b);
  const straight = dist(a[0], a[1], b[0], b[1]), walk = pathTo(walkField(world, a[0], a[1], { until: b }), b[0], b[1]), rail = trainWay(railNetwork(layout, world), a, b);
  const go = (kind, length_m, more) => (length_m === undefined ? null : { length_m, time_s: length_m / SPEEDS_M_S[kind], ...more });
  return { straight_m: straight, walk_m: walk?.length_m ?? null, walk_plan_m: walk?.plan_m ?? null, walk_line: walk?.line ?? null, transports: { walk: go('walk', walk?.length_m), sprint: go('sprint', walk?.length_m), belt: go('belt', straight), ropeway: go('ropeway', straight), train: rail && go('train', rail.length_m, { access_m: rail.access_m }), aircraft: go('aircraft', straight) } };
}
// Can an eye above (x, y) see the top of something targetHeight metres tall at (tx, ty)? -> { visible, clearance_m, distance_m, x, y }:
// (x, y) is where the ground comes closest to the sight line, clearance_m how far below it (negative = blocks it).
export function lineOfSight(world, x, y, eye = 1.7, tx, ty, targetHeight = 0) {
  const z0 = surfaceAt(world, x, y) + eye, z1 = surfaceAt(world, tx, ty) + targetHeight, d = dist(x, y, tx, ty), out = { visible: true, clearance_m: Infinity, distance_m: d, x: tx, y: ty }; let blind = false;
  for (let s = world.step; s < d - world.step / 2; s += world.step / 2) {
    const t = s / d, px = x + (tx - x) * t, py = y + (ty - y) * t, c = z0 + (z1 - z0) * t - surfaceAt(world, px, py);
    if (Number.isNaN(c)) blind = true;
    if (c < out.clearance_m) Object.assign(out, { clearance_m: c, x: px, y: py });
  }
  out.visible = out.clearance_m >= 0 && Number.isFinite(z0 + z1) && !blind; return out;
}
// What the era slider shows: everything usable by that era, with its distance from the start on foot, straight, and by train
// (from the steelworks, Era 4 on).
export function reachByEra(layout, world, era) {
  const start = layout?.start, field = has(start) && onMap(world, start.x, start.y) ? walkField(world, start.x, start.y) : null, rails = era >= 4 ? railNetwork(layout, world) : [], steel = siteById(layout ?? {}, 'steelworks');
  const far = (o, e, name) => {
    const walk = field && pathTo(field, o.x, o.y), [lo, hi] = LIMITS.reach_m[e] ?? [0, Infinity], L = walk?.length_m ?? null, t = e >= 4 && has(steel) ? trainWay(rails, [steel.x, steel.y], [o.x, o.y]) : null;
    return { id: o.id, name, era: e, x: o.x, y: o.y, walk_m: L, walk_plan_m: walk?.plan_m ?? null, straight_m: field ? dist(start.x, start.y, o.x, o.y) : null, train_m: t?.length_m ?? null, in_reach: L !== null && walk.plan_m >= lo && L <= hi };
  };
  return {
    era,
    deposits: list(layout?.deposits).filter((d) => has(d) && RESOURCES[d.resource]?.era <= era).map((d) => ({ ...far(d, RESOURCES[d.resource].era, RESOURCES[d.resource].name), resource: d.resource })),
    sites: list(layout?.sites).filter((s) => has(s) && (s.era ?? REQUIRED_SITES[s.id]?.era) <= era).map((s) => far(s, s.era ?? REQUIRED_SITES[s.id].era, s.name || s.id)),
    routes: list(layout?.routes).filter((r) => (r.era ?? 1) <= era).map((r) => { const line = routeLine(world, r), L = line ? lineLength(line) : 0, v = { rail: 'train', ropeway: 'ropeway', air: 'aircraft', belt: 'belt' }[r.kind]; return { id: r.id, name: r.name || r.id, kind: r.kind, era: r.era ?? 1, length_m: L, time_s: v ? L / SPEEDS_M_S[v] : null }; }),
  };
}

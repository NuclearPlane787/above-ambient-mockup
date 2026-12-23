// layout (large shapes drawn by hand) -> heights, water and ice. The order: solve a smooth sheet through every drawn
// line, let water carve it, refine twice, then cut the sharp things (cliffs, river beds, ice fronts, flat sites).
import { SIZE_M, HALF_M, MIN_M, MAX_M, LIMITS } from '../constants.js';
import { spline, nearestOnLine, inPolygon, siteFrame, siteDistance, siteCorners, track, dist, lineLength } from '../geometry.js';
import { noise2, fbm, ridged, hashText } from './noise.js';
import { fillPolygon, stampLine, distanceInside } from './raster.js';
import { erode } from './erode.js';
import { applySculpt } from './sculpt.js';
import { walls, paths, landforms, textures } from './landforms.js';
import { shapeLand } from '../formations/land.js';

const smooth = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
export const quantise = (h) => Math.round((h - MIN_M) / (MAX_M - MIN_M) * 65535) / 65535 * (MAX_M - MIN_M) + MIN_M;

// A drawn line made natural: a smooth curve, then sideways wander of at most `amp` metres that dies out at the ends.
function natural(pts, amp, seed, closed = false, step = 16) {
  const p = spline(pts, step, closed); if (!amp) return p;
  const out = [], n = p.length; let s = 0;
  const total = lineLength(p);
  for (let i = 0; i < n; i++) {
    const a = p[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const l = dist(a[0], a[1], b[0], b[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    if (i) s += dist(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]);
    // noise in space, not along the line: a closed outline meets itself
    const w = 0.6 * noise2(p[i][0] / 420, p[i][1] / 420, seed) + 0.3 * noise2(p[i][0] / 170, p[i][1] / 170, seed + 1) + 0.16 * noise2(p[i][0] / 70, p[i][1] / 70, seed + 2);
    const fade = closed ? 1 : Math.min(1, s / 150, (total - s) / 150), q = p[i].slice();
    q[0] += nx * w * amp * fade * 1.4; q[1] += ny * w * amp * fade * 1.4; out.push(q);
  }
  return out;
}

// A river widens on its way, from `spring` metres to `width`, with pools and narrows: its points become [x, y, surface, width].
function widen(r, line, seed) {
  const w1 = r.width ?? 10, w0 = r.spring ?? w1 * 0.45, own = r.points.every((p) => p.length > 3), total = lineLength(line) || 1; let s = 0;
  return line.map((p, i) => { if (i) s += dist(line[i - 1][0], line[i - 1][1], p[0], p[1]); const w = own ? p[3] : w0 + (w1 - w0) * (s / total); return [p[0], p[1], p[2], w * (1 + 0.2 * noise2(p[0] / 95, p[1] / 95, seed + 5)) * (1 + 0.75 * smooth(1.7 * noise2(p[0] / 310, p[1] / 310, seed + 6) - 0.25))]; });
}
// A river is down at the level of the lake or sea it ends in before it gets there, and opens out on the last stretch: no step and no dam at its mouth.
function mouth(P, waters) {
  const end = P[P.length - 1], W = waters.find((w) => inPolygon(w.polygon, end[0], end[1])); if (!W) return P;
  const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + dist(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]));
  let k = P.length - 1; while (k > 0 && inPolygon(W.polygon, P[k][0], P[k][1])) k--;
  const lv = W.surface, s0 = S[k] - 35; let j = 0; while (j < P.length - 1 && S[j] < s0) j++; const over = Math.max(0, P[j][2] - lv);
  return P.map((p, i) => [p[0], p[1], S[i] >= s0 ? lv : Math.max(lv, p[2] - over * smooth((S[i] - s0 + 320) / 320)), p[3] * (1 + 1.1 * smooth((S[i] - s0 + 120) / 175) + 1.7 * smooth((S[i] - S[k] + 55) / 80) ** 2)]);   // like a trumpet: the banks turn into the shore
}
// And it leaves a lake at the lake's own level: it falls only once it is out of it.
function outlet(P, lakes) {
  const W = lakes.find((w) => inPolygon(w.polygon, P[0][0], P[0][1])); if (!W) return P;
  let k = 0; while (k < P.length - 1 && inPolygon(W.polygon, P[k][0], P[k][1])) k++;
  const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + dist(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1])); const s0 = S[k] + 8, gap = Math.max(0, W.surface - P[k][2]);
  return P.map((p, i) => [p[0], p[1], S[i] <= s0 ? W.surface : p[2] + gap * (1 - smooth((S[i] - s0) / 160)), p[3]]);
}

export function buildGeometry(L) {
  const seed = (L.seed || 1) * 1000, sd = (o) => seed + (hashText(o.id || 'x') % 9973);
  const g = {
    ridges: (L.ridges || []).filter((r) => r.points?.length > 1).map((r) => ({ ...r, line: natural(r.points, r.wander ?? (r.crag ? 85 : 45), sd(r)) })),
    rivers: (L.rivers || []).filter((r) => r.points?.length > 1).map((r) => ({ ...r, points: widen(r, natural(r.points, r.wander ?? 35, sd(r)), sd(r)) })),
    lakes: (L.lakes || []).filter((r) => r.polygon?.length > 2).map((r) => ({ ...r, surface: Number.isFinite(r.surface) ? r.surface : 0, polygon: natural(r.polygon, r.wander ?? 25, sd(r), true) })),
    sea: (L.sea || []).filter((r) => r.polygon?.length > 2).map((r) => ({ ...r, polygon: natural(r.polygon, r.wander ?? 45, sd(r), true) })),
    glaciers: (L.glaciers || []).filter((r) => r.polygon?.length > 2 && r.points?.length > 1).map((r) => ({ ...r, polygon: natural(r.polygon, r.wander ?? 30, sd(r), true), line: spline(r.points, 16) })),
    routes: (L.routes || []).filter((r) => r.points?.length > 1).map((r) => ({ ...r, line: r.kind === 'rail' ? track(r.points, r.radius ?? 220) : r.points.map((p) => [p[0], p[1]]) })),
  };
  for (const r of g.rivers) r.points = mouth(outlet(r.points, g.lakes), [...g.lakes, ...g.sea.map((q) => ({ polygon: q.polygon, surface: 0 }))]);
  // A valley can run `along` a railway: a natural terrace exactly under the track, its points only giving heights.
  g.valleys = (L.valleys || []).filter((r) => r.points?.length > 1).map((v) => {
    const t = v.along && g.routes.find((r) => r.id === v.along); if (!t) return { ...v, line: natural(v.points, v.wander ?? 0, sd(v)) };
    const at = t.line.map((p) => [p[0], p[1], 0]), S = [0]; for (let i = 1; i < at.length; i++) S.push(S[i - 1] + dist(at[i - 1][0], at[i - 1][1], at[i][0], at[i][1]));
    const K = v.points.map((p) => { const q = nearestOnLine(at, p[0], p[1]); return [S[q.i] + q.t * (S[Math.min(S.length - 1, q.i + 1)] - S[q.i]), p[2]]; }).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < at.length; i++) { let k = 0; while (k < K.length - 2 && S[i] > K[k + 1][0]) k++; const [a, za] = K[k], [b, zb] = K[k + 1], u = b > a ? Math.max(0, Math.min(1, (S[i] - a) / (b - a))) : 0; at[i][2] = za + (zb - za) * u; }
    return { ...v, line: at };
  });
  // Cliffs: either their own line, or `follow` the outline of a lake or sea between their first and last points.
  g.cliffs = (L.cliffs || []).filter((c) => c.points?.length > 1).map((c) => {
    if (!c.follow) return { ...c, line: natural(c.points, c.wander ?? 25, sd(c)) };
    const w = [...g.sea, ...g.lakes].find((q) => q.id === c.follow); if (!w) return { ...c, line: natural(c.points, 0, 1) };
    const poly = w.polygon, n = poly.length, at = c.points.map((p) => nearestOnLine(poly, p[0], p[1], true).i);
    const mid = Math.floor(at.length / 2);
    // walk the outline the way that meets the control points in order
    const fwd = (a, b) => (b - a + n) % n;
    const forward = at.length > 2 ? fwd(at[0], at[mid]) <= fwd(at[0], at[at.length - 1]) : fwd(at[0], at[1]) <= n / 2;
    const line = [];
    for (let k = 0; k + 1 < at.length; k++) {
      const m = forward ? fwd(at[k], at[k + 1]) : fwd(at[k + 1], at[k]);
      for (let j = 0; j < Math.max(1, m); j++) {
        const t = j / Math.max(1, m), p = poly[((forward ? at[k] + j : at[k] - j) + n) % n], a = c.points[k], b = c.points[k + 1];
        line.push([p[0], p[1], a[2] + (b[2] - a[2]) * smooth(t), (a[3] ?? 0) + ((b[3] ?? 0) - (a[3] ?? 0)) * t]);
      }
    }
    if (line.length < 2) return { ...c, line: natural(c.points, 0, 1) };
    const m = line.length >> 1, a = line[Math.max(0, m - 1)], b = line[Math.min(line.length - 1, m + 1)], l = dist(a[0], a[1], b[0], b[1]) || 1;
    if (inPolygon(poly, line[m][0] - (b[1] - a[1]) / l * 20, line[m][1] + (b[0] - a[0]) / l * 20)) line.reverse();
    return { ...c, line };
  });
  return g;
}

function up2(src, n) {                                    // n -> 2n-1, four-point interpolation
  const m = 2 * n - 1, t = new Float32Array(m * n), out = new Float32Array(m * m);
  const mid = (a, b, c, d) => (9 * (b + c) - a - d) / 16;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c; t[r * m + 2 * c] = src[i];
    if (c < n - 1) t[r * m + 2 * c + 1] = mid(src[c ? i - 1 : i], src[i], src[i + 1], src[c < n - 2 ? i + 2 : i + 1]);
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < m; c++) {
    const i = r * m + c; out[2 * r * m + c] = t[i];
    if (r < n - 1) out[(2 * r + 1) * m + c] = mid(t[r ? i - m : i], t[i], t[i + m], t[r < n - 2 ? i + 2 * m : i + m]);
  }
  return out;
}
function blur(a, n, times) {
  const b = new Float32Array(a.length);
  for (let k = 0; k < times; k++) {
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const i = r * n + c; b[i] = (a[c ? i - 1 : i] + 2 * a[i] + a[c < n - 1 ? i + 1 : i]) / 4; }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const i = r * n + c; a[i] = (b[r ? i - n : i] + 2 * b[i] + b[r < n - 1 ? i + n : i]) / 4; }
  }
}

// Signed distance to an outline (inside positive) as { mask, d }, exact near the edge.
function inside(poly, n, step) {
  const mask = new Uint8Array(n * n); fillPolygon(poly, n, step, (i) => { mask[i] = 1; });
  const d = distanceInside(mask, n, step);
  stampLine(poly.map((p) => [p[0], p[1], 0, 0]), Math.max(step * 3, 16), n, step, (i, q) => { d[i] = mask[i] ? q : -q; }, true);
  return { mask, d };
}
// The same with true distances outside too (negative), for glaciers' sides.
function signed(poly, n, step) {
  const m = inside(poly, n, step), out = distanceInside(m.mask.map((v) => 1 - v), n, step);
  for (let i = 0; i < n * n; i++) if (!m.mask[i] && out[i] > step * 2) m.d[i] = -out[i];
  return m;
}
// Beds start at the drawn outline and fall away evenly; the shore rises at the same rate on the other side (SHORE), so a smooth
// surface through the samples meets the water exactly on the outline, not in 4 m steps.
const SHORE = 0.2;
const seaBed = (e, depth) => -SHORE * Math.min(e, 4) - depth * (e / (e + 160)) * (e < 40 ? 0.35 + 0.65 * e / 40 : 1);
const areaLine = (a, seed) => a.wander ? natural(a.polygon, a.wander, seed + hashText(a.id || 'x') % 9973, true) : a.polygon;   // an area's outline wanders if it asks for it
const lakeBed = (e, depth) => -SHORE * Math.min(e, 5) - depth * smooth((e - 2) / Math.max(60, depth * 3));

// Everything that fixes the ground, at one grid size: pin (1 fixed, 2 fixed only while solving), val, drain, and the soft areas.
function constraints(L, g, n, step) {
  const N = n * n, pin = new Uint8Array(N), val = new Float32Array(N), drain = new Uint8Array(N), lam = new Float32Array(N), target = new Float32Array(N), rough = new Float32Array(N).fill(1), carve = new Float32Array(N).fill(1);
  const seed = (L.seed || 1) * 1000, half = step * 0.75;
  for (const a of L.areas || []) {
    if (!(a.polygon?.length > 2)) continue;
    const [tx, ty] = a.tilt || [0, 0], outline = areaLine(a, seed), cx = a.polygon.reduce((s, p) => s + p[0], 0) / a.polygon.length, cy = a.polygon.reduce((s, p) => s + p[1], 0) / a.polygon.length, so = a.soft ?? 250;
    fillPolygon(outline, n, step, (i, x, y) => {
      if (a.h != null) { lam[i] = 1 / (so * so); target[i] = a.h + (x - cx) * tx + (y - cy) * ty; }
      if (a.rough != null) rough[i] = a.rough; if (a.carve != null) carve[i] = a.carve;
    });
  }
  const set = (i, v, p) => { pin[i] = p; val[i] = v; };
  for (const r of g.ridges) {
    const s = hashText(r.id), jag = r.jag ?? 40;
    stampLine(r.line, half, n, step, (i, d, z, x, y) => set(i, z + jag * (0.7 * noise2(x / 330, y / 330, seed + s) + 0.3 * noise2(x / 130, y / 130, seed + s + 1)), 2));
  }
  for (const v of g.valleys) stampLine(v.line, Math.max(half, v.floor ?? 40), n, step, (i, d, z) => set(i, z + d * 0.02, v.loose ? 2 : 1));
  // a loose valley is only a hint: water may shape it, but gently, so it stays walkable
  for (const v of g.valleys) if (v.loose) stampLine(v.line, 110, n, step, (i) => { if (carve[i] > 0.12) carve[i] = 0.12; });
  for (const c of g.cliffs) stampLine(c.line, step * 1.5, n, step, (i, d, top, x, y, side, foot) => { if (top - foot > 2) set(i, side > 0 ? top : foot, 1); });
  const over = new Uint8Array(g.glaciers.length ? N : 0);
  for (const G of g.glaciers) {
    const M = signed(G.polygon, n, step), m = M.mask, end = G.line[G.line.length - 1], reach = G.snout ?? 420, K = G.line.filter((p, i) => i % 3 === 0 || i === G.line.length - 1);
    for (let i = 0; i < N; i++) if (m[i] || (M.d[i] > -260 && !over[i])) {
      // the ice surface: heights along the middle line, blended so no seam shows, lower towards the sides
      const x = (i % n) * step - HALF_M, y = HALF_M - ((i / n) | 0) * step; let t = 0, z = 0, near = 1e12;
      for (const p of K) { const d2 = (x - p[0]) * (x - p[0]) + (y - p[1]) * (y - p[1]), w = 1 / ((d2 + 6400) * (d2 + 6400) * (d2 + 6400)); t += w; z += w * p[2]; if (d2 < near) near = d2; }
      if (!m[i]) {
        // a shoulder of rock beside the ice, except round the snout: no stream may dig the glacier out of its bed
        if ((x - end[0]) * (x - end[0]) + (y - end[1]) * (y - end[1]) < reach * reach * 1.7) continue;
        if (carve[i] > 0.04) carve[i] = 0.04;
        if (M.d[i] > -100 && !pin[i]) set(i, z / t - (G.front ?? 30) * 0.4 - Math.sqrt(near + 40000) * (G.crown ?? 0.05) - M.d[i] * 0.12, 2);
        continue;
      }
      if (pin[i] === 1 && over[i]) continue;                           // the first glacier named keeps the ground where two meet
      over[i] = 1; set(i, z / t - (G.front ?? 30) - Math.sqrt(near + 40000) * (G.crown ?? 0.05), 1);
    }
  }
  for (const r of g.rivers) stampLine(r.points, Math.max(half, r.floor ?? 40), n, step, (i, d, z, x, y, side, w) => {
    if (d <= Math.max(half, w / 2)) { set(i, z, 1); drain[i] = 1; } else if (!drain[i]) set(i, z + 0.5 + d * 0.02, 1);
  });
  const water = [];
  for (const [w, sea] of [...g.lakes.map((l) => [l, false]), ...g.sea.map((s) => [s, true])]) {
    const m = (sea ? signed : inside)(w.polygon, n, step), lv = sea ? 0 : w.surface, bed = sea ? seaBed : lakeBed; water.push({ w, sea, ...m, lv });
    for (let i = 0; i < N; i++) {
      if (m.mask[i]) { set(i, lv + bed(m.d[i], w.depth ?? 30), 1); drain[i] = 1; }
      else if (m.d[i] < 0 && m.d[i] > -step && pin[i] !== 1) set(i, lv + 1, 1);
    }
  }
  for (const s of L.sites || []) {
    if (s.z == null) continue;
    const f = siteFrame(s), m = Math.max(s.margin ?? 12, step * 0.5), co = siteCorners(s);
    fillPolygon(co.map((p) => { const d = dist(p[0], p[1], s.x, s.y); return [s.x + (p[0] - s.x) * (1 + m * 1.4 / d), s.y + (p[1] - s.y) * (1 + m * 1.4 / d)]; }), n, step,
      (i, x, y) => { if (!drain[i] && siteDistance(s, x, y, f) <= m) set(i, s.z, 1); });
  }
  return { pin, val, drain, lam, target, rough, carve, water };
}

function relax(h, C, n, step, sweeps) {                    // Laplace with pins and soft targets, red-black SOR
  const { pin, val, lam, target } = C, w = 1.88, s2 = step * step;
  for (let i = 0; i < h.length; i++) if (pin[i]) h[i] = val[i];
  for (let k = 0; k < sweeps; k++) for (let col = 0; col < 2; col++) for (let r = 0; r < n; r++) for (let c = (r + col) & 1; c < n; c += 2) {
    const i = r * n + c; if (pin[i]) continue;
    const a = h[c ? i - 1 : i + 1] + h[c < n - 1 ? i + 1 : i - 1] + h[r ? i - n : i + n] + h[r < n - 1 ? i + n : i - n], l = lam[i] * s2;
    h[i] += w * ((a + l * target[i]) / (4 + l) - h[i]);
  }
}

function addFeatures(h, L, n, step, when) {
  const seed = (L.seed || 1) * 1000;
  for (const f of L.features || []) {
    const early = f.kind === 'cone' || f.kind === 'dome' || f.kind === 'pit'; if (early !== (when === 'early')) continue;
    const s = seed + hashText(f.id || f.kind), R = f.r * 1.5, RX = R * Math.max(1, f.stretch ?? 1);
    const c0 = Math.max(0, Math.ceil((f.x - RX + HALF_M) / step)), c1 = Math.min(n - 1, Math.floor((f.x + RX + HALF_M) / step)), r0 = Math.max(0, Math.ceil((HALF_M - f.y - R) / step)), r1 = Math.min(n - 1, Math.floor((HALF_M - f.y + R) / step));
    if (c0 > c1 || r0 > r1) continue;
    const base = f.base ?? h[Math.min(n - 1, Math.max(0, Math.round((HALF_M - f.y) / step))) * n + Math.min(n - 1, Math.max(0, Math.round((f.x + HALF_M) / step)))];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * n + c, x = c * step - HALF_M, y = HALF_M - r * step;
      const sx = (x - f.x) / (f.stretch ?? 1), d = Math.sqrt(sx * sx + (y - f.y) * (y - f.y)), wob = 1 + (f.wobble ?? 0.18) * fbm((x * 0.8 + y * 0.6) / (f.r * 0.8), (y * 0.8 - x * 0.6) / (f.r * 0.8), s, 3), t = d / (f.r * wob);
      if (f.kind === 'cone') {
        const u = t < 1 ? 1 - t : 0; let v = f.height * (0.45 * u + 0.55 * u * u);
        const rc = (f.crater ?? 0) / f.r;
        if (rc && t < rc) { const uc = 1 - rc; v = f.height * (0.45 * uc + 0.55 * uc * uc) - (f.crater_depth ?? 40) * smooth((rc - t) / rc * 1.6); }
        if (u > 0) h[i] = Math.max(h[i], base + v);
      } else if (f.kind === 'dome') { const u = t < 1 ? 1 - t * t : 0; h[i] += f.height * u * u; }
      else if (f.kind === 'pit') { h[i] -= f.height * smooth((1 - t) * 2.5); }
      else if (f.kind === 'mesa') {
        // stepped walls: a cliff, a ledge, a cliff, then a skirt of scree
        const e = (1 - t) * f.r, edge = f.edge ?? 14, k = 0.62 * smooth(e / edge) + 0.38 * smooth((e + edge * 3) / edge) , sk = t < 1.33 ? smooth((1.33 - t) / 0.33) : 0;
        const lean = f.tilt ? Math.min(1.3, Math.max(0.05, 1 + ((x - f.x) * f.tilt[0] + (y - f.y) * f.tilt[1]) / f.r)) : 1;
        const top = base + f.height * lean + 5 * fbm(x / 120, y / 120, s + 5, 2) + (f.bumps ? f.bumps * lean * fbm(x / 190, y / 190, s + 6, 3) : 0);
        h[i] = Math.max(h[i], h[i] + (top - h[i]) * Math.max(k, sk * 0.3));
      } else if (f.kind === 'spire') {
        const u = t < 1 ? 1 - t : 0; if (u > 0) h[i] = Math.max(h[i], base + f.height * Math.min(1, Math.sqrt(u) * 0.75 + u * 0.4) * (0.9 + 0.1 * noise2(x / 14, y / 14, s)));
      }
    }
  }
}

export function generate(L, { step = 4 } = {}) {
  const g = buildGeometry(L), seed = (L.seed || 1) * 1000, ero = L.erosion || {};
  // 1. the smooth sheet, coarse to fine
  let s = Math.max(step, 16), n, h = null, C;
  for (let q = 128; q >= s; q /= 2) {
    n = SIZE_M / q + 1; C = constraints(L, g, n, q);
    if (!h) { h = new Float32Array(n * n); let m = 0, k = 0; for (let i = 0; i < h.length; i++) if (C.pin[i]) { m += C.val[i]; k++; } h.fill(k ? m / k : 100); } else h = up2(h, (n + 1) / 2);
    relax(h, C, n, q, q === 128 ? 260 : q === 64 ? 160 : q === 32 ? 70 : 40);
  }
  addFeatures(h, L, n, s, 'early');
  // 2. water carves it. Rough ground gets noise first, so streams have somewhere to start.
  blur(C.rough, n, Math.round(64 / s)); blur(C.carve, n, Math.round(64 / s));
  const base = new Float32Array(h);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c; if (C.pin[i] === 1) continue;
    const x = c * s - HALF_M, y = HALF_M - r * s, gx = h[c < n - 1 ? i + 1 : i] - h[c ? i - 1 : i], gy = h[r ? i - n : i] - h[r < n - 1 ? i + n : i];
    const sl = Math.sqrt(gx * gx + gy * gy) / (2 * s);
    base[i] += C.rough[i] * (4 + 190 * Math.min(sl, 0.6)) * (0.8 * fbm(x / 520, y / 520, seed + 3, 4) + 0.7 * (ridged(x / 700, y / 700, seed + 5, 3) - 0.5));
  }
  const strength = new Float32Array(n * n); for (let i = 0; i < strength.length; i++) strength[i] = (0.1 + 0.9 * C.rough[i]) * C.carve[i];
  if (ero.patchy) for (let i = 0; i < strength.length; i++) {
    const x = (i % n) * s - HALF_M, y = HALF_M - ((i / n) | 0) * s; strength[i] *= 1 - ero.patchy * smooth(0.5 + 1.1 * fbm(x / 620, y / 620, seed + 7, 2));
    if (C.pin[i] === 1) continue; const c = i % n, r = (i / n) | 0, gx = h[c < n - 1 ? i + 1 : i] - h[c ? i - 1 : i], gy = h[r ? i - n : i] - h[r < n - 1 ? i + n : i], sl = Math.sqrt(gx * gx + gy * gy) / (2 * s);
    base[i] += ero.patchy * C.rough[i] * Math.min(sl, 0.9) * 85 * (ridged(x / 260, y / 260, seed + 8, 2) - 0.5);
  }
  h.set(base);
  const hard16 = hardness(n, s, seed, L, g);
  const only1 = (p) => p.map((v) => v === 1 ? 1 : 0);
  erode(h, base, only1(C.pin), C.drain, strength, n, { iterations: ero.iterations ?? (s > 16 ? 22 : 32), k: ero.k ?? 0.03, pull: ero.pull ?? 0.1, hard: hard16, spring: 2600 / (s * s), step: s, creep: ero.creep ?? 0.12, spread: ero.spread });
  // 3. refine
  let rough = C.rough, carve = C.carve;
  while (s > step) {
    s /= 2; h = up2(h, n); rough = up2(rough, n); carve = up2(carve, n); n = 2 * n - 1; C = constraints(L, g, n, s);
    for (let i = 0; i < h.length; i++) if (C.pin[i] === 1) h[i] = C.val[i];
    if (s === 8) {
      const b = new Float32Array(h);
      for (let r = 1; r < n - 1; r++) for (let c = 1; c < n - 1; c++) {
        const i = r * n + c; if (C.pin[i] === 1) continue;
        const gx = h[i + 1] - h[i - 1], gy = h[i - n] - h[i + n], sl = Math.sqrt(gx * gx + gy * gy) / 16, x = c * 8 - HALF_M, y = HALF_M - r * 8;
        b[i] += rough[i] * Math.min(sl, 0.8) * 26 * (ridged(x / 150, y / 150, seed + 41, 3) - 0.45);
      }
      const st = new Float32Array(n * n); for (let i = 0; i < st.length; i++) st[i] = (0.05 + 0.95 * rough[i]) * carve[i];
      h.set(b); erode(h, b, only1(C.pin), C.drain, st, n, { iterations: 4, k: 0.035, pull: 0.25, hard: hardness(n, 8, seed, L, g).map((v) => v * 1.15), spring: 40, step: 8, creep: 0.1, spread: ero.spread });
      strata(h, L, C, n, s, seed);
    }
  }
  // 4. fine texture and the sharp things
  const N = n * n, src = new Float32Array(h);
  if (step <= 8) for (let r = 1; r < n - 1; r++) for (let c = 1; c < n - 1; c++) {
    const i = r * n + c; if (C.drain[i]) continue;
    const gx = src[i + 1] - src[i - 1], gy = src[i - n] - src[i + n], sl = Math.min(1, Math.sqrt(gx * gx + gy * gy) / (2 * s)), x = c * s - HALF_M, y = HALF_M - r * s;
    h[i] += (0.25 + 5 * sl * sl + 2 * sl * rough[i]) * fbm(x / 46, y / 46, seed + 71, 3);
  }
  applySculpt(h, n, s, L);
  crags(h, g, C, n, s, seed);
  sharpen(h, L, g, C, n, s, seed);
  textures(h, L, C, n, s);
  walls(h, g, n, s, seed);
  addFeatures(h, L, n, s, 'late');
  landforms(h, L, n, s);
  // A wall that nobody shall step over has an edge on its crest: `edge` metres of bare rock, too steep to climb on either side, broken but without a gap. It follows the crest as the generator bent it, not the points it was drawn with
  for (const r of [...g.ridges, ...L.edges || []]) if (r.edge) stampLine((r.line ?? r.points).map((p) => [p[0], p[1], 0, 0]), 13, n, s, (i, d, z, x, y) => { if (C.pin[i] !== 1) h[i] += r.edge * (0.86 + 0.5 * noise2(x / 34, y / 34, seed + 71) + 0.25 * noise2(x / 11, y / 11, seed + 72)) * (1 - smooth((d - 1.5) / 9.5)); });
  paths(h, g, C, n, s, seed);
  const waterKind = new Uint8Array(N), waterLevel = new Float32Array(N), frozen = new Uint8Array(N), ice = new Uint8Array(N);
  const thick = g.glaciers.length ? new Float32Array(N) : null;
  for (const G of g.glaciers) {
    const m = signed(G.polygon, n, s), front = G.front ?? 30, end = G.line[G.line.length - 1], reach = G.snout ?? 420;
    for (let i = 0; i < N; i++) if (m.d[i] > -110 && !C.drain[i]) {
      const x = (i % n) * s - HALF_M, y = HALF_M - ((i / n) | 0) * s, e = m.d[i], dx = x - end[0], dy = y - end[1];
      const f = 1 - smooth((Math.sqrt(dx * dx + dy * dy) - reach) / reach);   // 1 at the snout, 0 up the valley
      if (m.mask[i]) {
        if (C.pin[i] === 1 && h[i] > C.val[i] + front + 6) continue;                          // a horn of rock through the ice
        const e2 = e + 14 * noise2(x / 70, y / 70, seed + 93) * f, wall = 0.55 * smooth(e2 / 18) + 0.45 * smooth(e / 160);
        // crevasses: open cracks near the edges and where the ice goes over a step
        const cr = ridged(x / 90, y / 34, seed + 91, 2), t = front * (f * wall + (1 - f) * smooth(e / 170)) - (G.crevasse ?? 7) * smooth((cr - 0.72) * 6) * (e < 260 ? 1 : 0.35) * smooth(e / 40);
        if (!ice[i] || t > thick[i]) thick[i] = t; ice[i] = 1;
      } else if (C.pin[i] !== 1) {
        // the moraine it has pushed up along its sides
        const u = 1 - Math.abs(e + 48) / 48; if (u > 0) h[i] += (G.moraine ?? 16) * smooth(u) * (1 - 0.7 * f) * (0.75 + 0.5 * noise2(x / 110, y / 110, seed + 94));
      }
    }
  }
  if (thick) for (let i = 0; i < N; i++) if (ice[i]) h[i] += thick[i];
  // ground beside a steep stream doesn't fall away under it, or the stream would run along a dam
  for (const r of g.rivers) stampLine(r.points, 240, n, s, (i, d, z) => { const lo = z + 0.5 - Math.max(0, d - 60) * 0.42; if (!ice[i] && h[i] < lo && !C.pin[i]) h[i] = lo; });
  const wet = new Uint8Array(N); for (const W of C.water) for (let i = 0; i < N; i++) if (W.mask[i]) wet[i] = 1;
  for (const r of g.rivers) {
    const bank = r.bank ?? 0.6, span = Math.max(40, (r.floor ?? 40) * 0.6), reach = r.points.reduce((m, p) => Math.max(m, p[3]), 0) / 2 + span;
    stampLine(r.points, reach, n, s, (i, d, z, x, y, side, w) => {
      const hw = w / 2, e = d - hw;
      if (d <= Math.max(hw, s * 0.71)) {
        if (waterKind[i] === 2 && waterLevel[i] <= z) return;
        waterKind[i] = 2; waterLevel[i] = z; frozen[i] = r.frozen ? 1 : 0; ice[i] = 0; const t = Math.min(1, d / Math.max(hw, 1)); h[i] = z - 0.08 - (r.depth ?? 2) * (0.55 + 0.45 * Math.min(1, hw / 5)) * (1 - t * t);
      } else if (!waterKind[i] && !wet[i]) {                             // no banks inside the lake or sea it runs into
        const hi = z + 0.28 * Math.min(e, 3) + Math.max(0, e - 3) * bank, lo = z + 0.28 * Math.min(e, 2);
        if (h[i] > hi) h[i] = hi + (h[i] - hi) * smooth(e / span); else if (h[i] < lo) h[i] = lo + (h[i] - lo) * smooth(e / span);
      }
    });
  }
  for (const W of C.water) for (let i = 0; i < N; i++) {
    const lv = W.lv;
    if (W.mask[i]) {
      const bed = lv + (W.sea ? seaBed : lakeBed)(W.d[i], W.w.depth ?? 30);
      if (h[i] > lv + 1 && src[i] < h[i] - 3) continue;                // a stack or island standing in the water
      h[i] = Math.min(h[i], bed, lv - 0.03); waterKind[i] = W.sea ? 3 : 1; waterLevel[i] = lv; frozen[i] = W.w.frozen ? 1 : 0; ice[i] = 0;
    } else if (W.d[i] < 0 && !waterKind[i] && !ice[i]) {              // the shore: even at the water's edge, its own shape again 15 m up
      const e = -W.d[i], shore = lv + SHORE * e; const least = lv + Math.min(0.4, SHORE * e) + (W.sea ? 1.3 * smooth((e - 16) / 60) : 0); if (h[i] < least && e > 2) h[i] = least;   // by the sea the land climbs behind the beach: in a trough there the swell would stand
      h[i] = shore + (h[i] - shore) * smooth((e - 3) / 12);
    }
  }
  // the foot of an ice wall is ice too, not a comb of ice and rock
  for (let r = 3; r < n - 3; r++) for (let c = 3; c < n - 3; c++) { const i = r * n + c; if (ice[i] || waterKind[i]) continue; for (const j of [i - 2, i + 2, i - 2 * n, i + 2 * n, i - 3, i + 3, i - 3 * n, i + 3 * n]) if (ice[j] === 1 && h[j] > h[i] + 9) { ice[i] = 2; break; } }
  for (let i = 0; i < N; i++) if (ice[i]) ice[i] = 1;
  for (const S of L.sites || []) {
    if (S.z == null) continue;
    const f = siteFrame(S), m = S.margin ?? 12, F = S.feather ?? 70, z = Math.fround(quantise(S.z)), R = Math.sqrt(f.hl * f.hl + f.hw * f.hw) + m + F;
    const c0 = Math.max(0, Math.floor((S.x - R + HALF_M) / s)), c1 = Math.min(n - 1, Math.ceil((S.x + R + HALF_M) / s)), r0 = Math.max(0, Math.floor((HALF_M - S.y - R) / s)), r1 = Math.min(n - 1, Math.ceil((HALF_M - S.y + R) / s));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * n + c, x = c * s - HALF_M, y = HALF_M - r * s, d = siteDistance(S, x, y, f);
      if (d > m + F || (waterKind[i] && d > 0)) continue;
      if (d <= m) { h[i] = z; waterKind[i] = 0; ice[i] = 0; } else { const t = smooth((d - m) / F * (1 + 0.25 * noise2(x / 60, y / 60, seed + 7))); h[i] = z + (h[i] - z) * t; }
    }
  }
  shapeLand(L, h, n, s, { waterKind, geometry: g });                       // the formations that are part of the land; last, so that they can keep off water, sites and railways
  // dry land by the sea stays above it: a sea level plane in an engine must not flood it
  for (let i = 0; i < N; i++) if (!waterKind[i] && h[i] < 0.03) h[i] = 0.03;
  for (let i = 0; i < N; i++) { const v = h[i]; h[i] = quantise(v < MIN_M ? MIN_M : v > MAX_M ? MAX_M : v); if (!waterKind[i]) waterLevel[i] = 0; }
  return { n, step: s, h, waterKind, waterLevel, frozen, ice, geometry: { rivers: g.rivers, lakes: g.lakes, sea: g.sea, glaciers: g.glaciers, routes: g.routes, ridges: g.ridges, cliffs: g.cliffs } };
}

// How steep each place can stand (a tangent): mostly scree that can be walked, with bands of hard rock.
function hardness(n, step, seed, L, g) {
  const o = new Float32Array(n * n), lo = L.erosion?.scree ?? 0.5, hi = L.erosion?.rock ?? 1.15;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const x = c * step - HALF_M, y = HALF_M - r * step; o[r * n + c] = lo + (hi - lo) * smooth((ridged(x / 520, y / 520, seed + 101, 3) - 0.52) * 4.5); }
  // an area can cap it: `scree` is the steepest its open slopes stand
  for (const a of L.areas || []) if (a.scree && a.polygon?.length > 2) fillPolygon(a.polygon, n, step, (i) => { if (o[i] > a.scree) o[i] = a.scree; });
  // or hold it up: `stand` is how steep its ground can stand everywhere
  // (its edge wavers and fades out over some 200 m, or it would show as a ruler line in the rock)
  for (const a of L.areas || []) if (a.stand && a.polygon?.length > 2) {
    const M = signed(areaLine(a, (L.seed || 1) * 1000), n, step);
    for (let i = 0; i < o.length; i++) {
      if (M.d[i] < -230 || o[i] >= a.stand) continue; const x = (i % n) * step - HALF_M, y = HALF_M - ((i / n) | 0) * step;
      const w = M.d[i] > 230 ? 1 : smooth(0.5 + (M.d[i] + 95 * noise2(x / 210, y / 210, seed + 111) + 35 * noise2(x / 70, y / 70, seed + 112)) / 200); o[i] += (a.stand - o[i]) * w;
    }
  }
  for (const v of g?.valleys || []) if (v.loose) stampLine(v.line, 100, n, step, (i) => { if (o[i] > 0.48) o[i] = 0.48; });
  return o;
}
function strata(h, L, C, n, step, seed) {                  // hard and soft layers: steps in the slope
  for (const a of L.areas || []) if (a.strata) {
    const m = inside(a.polygon, n, step), T = a.strata;
    for (let i = 0; i < h.length; i++) if (m.mask[i] && C.pin[i] !== 1) {
      const x = (i % n) * step - HALF_M, y = HALF_M - ((i / n) | 0) * step, v = (h[i] + 14 * noise2(x / 500, y / 500, seed + 61)) / T, fl = Math.floor(v), t = v - fl;
      h[i] += ((fl + smooth(smooth(t))) - v) * T * 0.5 * smooth(m.d[i] / 120);
    }
  }
}
// A wall of bare rock along a ridge's crest (ridge.crag metres high): too steep to walk, so a ridge closes a valley.
function crags(h, g, C, n, step, seed) {
  for (const r of g.ridges) if (r.crag) {
    const H = r.crag, w = H * 1.7;
    stampLine(r.line.map((p) => [p[0], p[1], 0, 0]), w, n, step, (i, d, z, x, y) => {
      if (C.pin[i] === 1) return;
      // high towers and low saddles, never lower than 0.8 x crag
      const top = H * (0.8 + 1.1 * Math.max(0, fbm(x / 210, y / 210, seed + 95, 3) + 0.15) + 0.12 * noise2(x / 34, y / 34, seed + 96)), v = top * (1 - d / (top * 0.78)); if (v > 0) h[i] += v;
    });
  }
}
function sharpen(h, L, g, C, n, step, seed) {              // cliffs back to near vertical, with buttresses and gullies
  for (const c of g.cliffs) { if (c.wall) continue; const tall = c.line.some((p) => p[2] - p[3] > 120), w = tall ? 60 : 26; stampLine(c.line, w, n, step, (i, d, top, x, y, side, foot) => {
    if (top - foot < 2) return;
    const sd = d * side + 8 * noise2(x / 60, y / 60, seed + 81) + 3 * noise2(x / 26, y / 26, seed + 82) - 4, q = step * 3.2, wall = (z) => smooth(z / q * 0.5 + 0.5);
    const ledge = 0.42 + 0.22 * noise2(x / 240, y / 240, seed + 83), gap = 15 + 12 * noise2(x / 150, y / 150, seed + 84), t = tall ? ledge * wall(sd + gap) + (1 - ledge) * wall(sd - gap) : wall(sd);
    const v = foot + (top - foot) * t; h[i] = h[i] + (v - h[i]) * smooth((w - d) / 9);
  }); }
}

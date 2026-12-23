// Lakes, rivers and the sea, each as its own smooth surface. Every surface is a little wider than its outline and the ground
// cuts it; the shader also reads the ground's own heights (land.top, through the same B-spline as land.js), so the edge, the
// colour and the fade come from the true depth, near or far. No surface writes depth: they lie over each other at river
// mouths and blend there, so nothing can flicker. The first half of this file is plain geometry and runs in Node.
import * as THREE from '../../vendor/three.module.js';
import { HALF_M } from '../constants.js';
import { inPolygon, nearestOnLine, dist } from '../geometry.js';
import { hash, noise2 } from '../gen/noise.js';
import { stonesOf } from './rocks.js';
import { LIGHT_GLSL } from './light.js';

export const SHORE_M = 8, BANK_M = 5, ROW_M = 4;                       // how much wider than its outline a lake is, a river on each side; one row of a river every 4 m
const FADE_M = 14, REACH_M = 45, SEA_R = 30000, MOUTH_M = { sea: 95, lake: 45 };                        // a river melts into what it joins over 14 m; ends are looked for within 45 m
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, ease = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

// ---- outlines
// A closed outline moved m metres outwards. In bends tighter than m the moved corners would cross over: those are left out.
export function growOutline(poly, m) {
  const p = poly.filter((a, i) => { const b = poly[(i + 1) % poly.length]; return dist(a[0], a[1], b[0], b[1]) > 0.01; }), n = p.length, out = []; let area = 0;
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], l = dist(a[0], a[1], b[0], b[1]), k = dist(b[0], b[1], c[0], c[1]);
    const x = s * ((b[1] - a[1]) / l + (c[1] - b[1]) / k), y = -s * ((b[0] - a[0]) / l + (c[0] - b[0]) / k), q = 2 * m / Math.max(1.6, x * x + y * y);   // both sides' normals: their sum is the way out
    out.push([b[0] + x * q, b[1] + y * q]);
  }
  return out.filter((q) => !inPolygon(p, q[0], q[1]) && nearestOnLine(p, q[0], q[1], true).d > 0.8 * m);
}
// How far inside an outline a point is, in metres (negative outside)
export const depthInside = (poly, x, y) => { const d = nearestOnLine(poly, x, y, true).d; return inPolygon(poly, x, y) ? d : -d; };

// ---- rivers
const widthAt = (r, k) => r.points[k][3] ?? r.width;
// The water a river's end meets: { kind, level(x, y), inside(x, y) in metres, frozen, of } or null. near: how far outside still counts.
function meets(world, self, x, y, near) {
  let best = null, top = -near;
  for (const l of world.lakes ?? []) { const d = depthInside(l.polygon, x, y); if (d > top) { top = d; best = { kind: 'lake', of: l, frozen: !!l.frozen, level: () => l.surface, inside: (a, b) => depthInside(l.polygon, a, b) }; } }
  for (const s of world.sea ?? []) { const d = depthInside(s.polygon, x, y); if (d > top) { top = d; best = { kind: 'sea', of: s, frozen: false, level: () => 0, inside: (a, b) => depthInside(s.polygon, a, b) }; } }
  if (best) return best;
  for (const r of world.rivers ?? []) if (r !== self) {
    const at = (a, b) => { const q = nearestOnLine(r.points, a, b), k = Math.min(r.points.length - 1, q.i + 1); return { d: widthAt(r, q.i) / 2 - q.d, z: r.points[q.i][2] + (r.points[k][2] - r.points[q.i][2]) * q.t, i: q.i }; }, q = at(x, y);
    if (q.d > top) { top = q.d; best = { kind: 'river', of: r, frozen: !!r.frozen, level: (a, b) => at(a, b).z, inside: (a, b) => at(a, b).d, run: r.points, i: q.i }; }
  }
  return best;
}
// Heights and widths between drawn points: a curve that never overshoots them (Fritsch and Carlson)
function tangents(v, S) {
  const n = v.length, d = [], m = new Array(n).fill(0); for (let i = 0; i + 1 < n; i++) d.push((v[i + 1] - v[i]) / (S[i + 1] - S[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i + 1 < n; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  return m;
}
const hermite = (a, b, ma, mb, l, t) => { const q = t * t, c = q * t; return a * (2 * c - 3 * q + 1) + b * (3 * q - 2 * c) + l * (ma * (c - 2 * q + t) + mb * (c - q)); };
const speed = (fall) => clamp(0.45 + 8 * Math.sqrt(Math.max(0, fall)), 0.45, 7);                 // metres a second, from how steeply it falls

// One river as rows across it: { x, y, z, dx, dy the way it runs, s metres and t seconds from its spring, hw half the water's
// width, left and right how far the sheet reaches, fall in metres a metre, show 0..1 }. world: { lakes, sea, rivers } of the
// geometry. base(x, y): the ground, so a stream that comes in above a lake runs down its bed to it; it can be left out.
export function riverRows(r, world = {}, base = null) {
  let P = r.points.map((p, k) => [p[0], p[1], p[2], widthAt(r, k)]); P = P.filter((p, i) => !i || dist(p[0], p[1], P[i - 1][0], P[i - 1][1]) > 0.5); if (P.length < 2) return [];
  const first = P[0], last = P[P.length - 1], head = meets(world, r, first[0], first[1], REACH_M), tail = meets(world, r, last[0], last[1], REACH_M), out = [];
  const from = head && head.kind === 'lake' && Math.abs(head.level() - first[2]) < 3 ? head : null;
  // reach into the water at both ends, far enough to melt into it
  const beyond = (p, q, m) => { const l = dist(p[0], p[1], q[0], q[1]) || 1; return [p[0] + (p[0] - q[0]) / l * m, p[1] + (p[1] - q[1]) / l * m]; };
  const into = (e, p, q) => { const d = e.inside(p[0], p[1]); if (d > 0) return beyond(p, q, FADE_M + 6); const o = nearestOnLine(e.of.polygon, p[0], p[1], true); return beyond([o.x, o.y], p, FADE_M + 6); };
  if (from) { const e = into(from, first, P[1]); P.unshift([e[0], e[1], from.level(), first[3]]); }
  else { const e = beyond(first, P[1], first[3] / 2 + BANK_M); P.unshift([e[0], e[1], first[2], first[3]]); }                     // the pool round the spring
  if (tail && tail.kind !== 'river') { const e = into(tail, last, P[P.length - 2]); P.push([e[0], e[1], tail.level(), last[3]]); }
  else if (tail) {                                                                                                               // into a bigger river: bend halfway to its course
    const L = tail.run, a = L[tail.i], b = L[Math.min(L.length - 1, tail.i + 1)], l = dist(a[0], a[1], b[0], b[1]) || 1, o = P[P.length - 2], k = dist(o[0], o[1], last[0], last[1]) || 1, x = (b[0] - a[0]) / l + (last[0] - o[0]) / k, y = (b[1] - a[1]) / l + (last[1] - o[1]) / k, m = 14 / (Math.sqrt(x * x + y * y) || 1);
    P.push([last[0] + x * m, last[1] + y * m, Math.min(last[2], tail.level(last[0] + x * m, last[1] + y * m)), last[3]]);
  }
  const n = P.length, S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + dist(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]));
  const col = (c) => P.map((p) => p[c]), slope = (v) => v.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); return (v[b] - v[a]) / (S[b] - S[a]); });
  const X = col(0), Y = col(1), Z = col(2), W = col(3), mx = slope(X), my = slope(Y), mz = tangents(Z, S), mw = tangents(W, S);
  const level = (i, t, z) => { const o = Z[i] + (Z[i + 1] - Z[i]) * t; return o + clamp(z - o, -0.25, 0.25); };                   // rounded where the fall changes, but never far from the drawn surface
  for (let i = 0; i + 1 < n; i++) {
    const l = S[i + 1] - S[i], q = Math.max(1, Math.round(l / ROW_M));
    for (let j = 0; j < q + (i === n - 2 ? 1 : 0); j++) { const t = j / q, g = (v, m) => hermite(v[i], v[i + 1], m[i], m[i + 1], l, t); out.push({ x: g(X, mx), y: g(Y, my), z: level(i, t, g(Z, mz)), hw: g(W, mw) / 2, dx: 0, dy: 0, s: 0, t: 0, left: 0, right: 0, fall: 0, show: 1 }); }
  }
  if (tail?.kind === 'river') { let k = out.length - 1, most = -1e9; for (let i = out.length - 1; i >= Math.max(2, out.length - 14); i--) { const d = tail.inside(out[i].x, out[i].y); if (d > most) { most = d; k = i; } } out.length = k + 1; }   // no farther than the middle of the bigger river
  const N = out.length; for (let i = 1; i < N; i++) out[i].s = out[i - 1].s + dist(out[i].x, out[i].y, out[i - 1].x, out[i - 1].y);
  for (let i = 0; i < N; i++) { const a = out[Math.max(0, i - 1)], b = out[Math.min(N - 1, i + 1)], l = dist(a.x, a.y, b.x, b.y) || 1; out[i].dx = (b.x - a.x) / l; out[i].dy = (b.y - a.y) / l; out[i].own = out[i].z; }
  // where it leaves a lake it starts at the lake's level; where it runs into water it follows its bed down to that level
  if (from) { let past = false; for (const o of out) { const d = from.inside(o.x, o.y), lv = from.level(); if (!past && d > 0) { o.z = from.frozen ? Math.min(o.z, lv) : lv; o.show = from.frozen ? 1 : ease(1 - (d - 2) / FADE_M); } else { past = true; } } }
  let start = 0; if (from?.frozen) while (start < N - 2 && from.inside(out[start + 1].x, out[start + 1].y) > 6) start++;         // under the ice nobody sees it
  if (tail) {
    let k = N - 1; while (k > 0 && tail.inside(out[k - 1].x, out[k - 1].y) > 0) k--;                                             // the first row inside
    const a = Math.max(1, k - 8), deep = base ? clamp(out[a].z - base(out[a].x, out[a].y), 0.3, 1.5) : 1; let below = -1e9;
    // Down its bed to the level of the water it joins. From the end upwards: behind a bar in its bed the water stands as high as over the bar.
    for (let i = N - 1; i >= a; i--) {
      const o = out[i], lv = tail.level(o.x, o.y), d = tail.inside(o.x, o.y); let z = base ? Math.max(lv, Math.min(o.z, base(o.x, o.y) + deep)) : d > 0 ? lv + Math.max(0, o.z - lv) * ease(1 - d / 8) : Math.max(lv, o.z);
      if (tail.kind === 'river' ? d > 2 : i > N - 4) z = lv; o.z = below = Math.max(z, below);
    }
  }
  let rows = out.slice(start); const M0 = rows.length;
  if (from && !from.frozen) for (let i = 1; i < M0; i++) { const o = rows[i], b = rows[i - 1], z = b.z - 0.5 * (o.s - b.s); if (o.z >= z) { if (from.inside(o.x, o.y) < 0) break; } else o.z = z; }   // out of a lake it slides, never drops like a wall
  for (let pass = 0; pass < 2; pass++) { let before = rows[0].z; for (let i = 1; i + 1 < M0; i++) { const o = rows[i], z = o.z; if (Math.abs(o.z - o.own) > 0.02) o.z = (before + 2 * z + rows[i + 1].z) / 4; before = z; } }
  // Over a bar in its bed the water still stands a hand deep, as far as a quarter of a metre above its drawn surface allows
  if (base) for (let i = M0 - 1, below = -1e9; i >= 0; i--) { const o = rows[i], end = (tail && tail.inside(o.x, o.y) > -4) || (from && from.inside(o.x, o.y) > 0); o.z = below = Math.max(o.z, below, end ? -1e9 : Math.min(base(o.x, o.y) + 0.16, o.own + 0.25, from ? from.level() : 1e9)); }
  // A waterfall's sheet hangs in front of the rock: on a face that steep, a step sideways is many metres of height. Never higher than its lip.
  if (base) for (let i = M0 - 1, k; i > 0; i = k) {
    const steep = (j) => { const a = rows[Math.max(0, j - 2)], b = rows[Math.min(M0 - 1, j + 2)]; return (a.own - b.own) / Math.max(1, b.s - a.s); };
    for (k = i; k > 0 && steep(k) > 0.6; k--);
    if (k === i) { k--; continue; } const lip = rows[k].z; let below = rows[Math.min(M0 - 1, i + 1)].z;
    for (let j = i; j > k; j--) { const o = rows[j], f = steep(j); o.z = below = Math.min(lip, Math.max(o.z, below, base(o.x, o.y) + 0.4 * Math.sqrt(1 + f * f))); }
  }
  if (tail) {                                                                                                                  // level with it: melt into it, and stop
    let since = -1, k = M0; while (k > 1 && tail.inside(rows[k - 1].x, rows[k - 1].y) > (tail.kind === 'river' ? 0 : -6)) k--;
    for (let i = k; i < M0; i++) { const o = rows[i]; if (since < 0 && o.z - tail.level(o.x, o.y) < 0.06) since = o.s; const u = since < 0 || tail.kind === 'river' ? 0 : (o.s - since) / FADE_M; o.show = i === M0 - 1 ? 0 : ease(1 - u); if (o.show <= 0) { rows = rows.slice(0, i + 1); break; } }
  }
  const M = rows.length;
  // On its last stretch a river takes on the colour of the water it joins, and loses its foam (sea: 1 where it is all sea, -1 all lake), or it would stick out into it like a tongue
  for (const e of [tail, from]) if (e && e.kind !== 'river' && !e.frozen) {
    let at = e === tail ? M - 1 : 0; if (e === tail) while (at > 0 && e.inside(rows[at - 1].x, rows[at - 1].y) > -6) at--; else while (at < M - 1 && e.inside(rows[at + 1].x, rows[at + 1].y) > 0) at++;
    for (const o of rows) { const d = e === tail ? rows[at].s - o.s : o.s - rows[at].s, k = ease(1.08 - d / MOUTH_M[e.kind]); if (k > Math.abs(o.sea ?? 0)) o.sea = e.kind === 'sea' ? k : -k; }
  }
  // The sheet's two sides. On the inside of a bend it stops short of the bend's middle, so rows never cross.
  const room = [new Float64Array(M).fill(1e9), new Float64Array(M).fill(1e9)];                   // left, right
  for (let i = 0; i + 1 < M; i++) { const a = rows[i], b = rows[i + 1], turn = a.dx * b.dy - a.dy * b.dx; if (Math.abs(turn) < 1e-6) continue; const R = 0.8 * (b.s - a.s) / Math.abs(turn), side = turn > 0 ? room[0] : room[1]; if (R < side[i]) side[i] = R; if (R < side[i + 1]) side[i + 1] = R; }
  for (const q of room) { for (let i = 1; i < M; i++) q[i] = Math.min(q[i], q[i - 1] + 0.5 * (rows[i].s - rows[i - 1].s)); for (let i = M - 2; i >= 0; i--) q[i] = Math.min(q[i], q[i + 1] + 0.5 * (rows[i + 1].s - rows[i].s)); }
  let t = 0;
  for (let i = 0; i < M; i++) {
    const o = rows[i], a = rows[Math.max(0, i - 2)], b = rows[Math.min(M - 1, i + 2)]; o.fall = Math.max(0, (a.z - b.z) / Math.max(1, b.s - a.s));
    if (i) t += (o.s - rows[i - 1].s) / speed((o.fall + rows[i - 1].fall) / 2); o.t = t; o.left = Math.min(o.hw + BANK_M, room[0][i]); o.right = Math.min(o.hw + BANK_M, room[1][i]);
  }
  for (let pass = 0, again = true; again && pass < 12; pass++) {                                 // and where two rows still cross, both give way
    again = false; for (let i = 1; i < M; i++) { const a = rows[i - 1], b = rows[i], x = b.x - a.x, y = b.y - a.y, cross = (p, q) => { const X = x + b.dy * q - a.dy * p, Y = y - b.dx * q + a.dx * p; return X * a.dx + Y * a.dy <= 0.02 || X * b.dx + Y * b.dy <= 0.02; }; if (cross(a.right, b.right)) { a.right *= 0.75; b.right *= 0.75; again = true; } if (cross(-a.left, -b.left)) { a.left *= 0.75; b.left *= 0.75; again = true; } }
  }
  rows.head = from; rows.tail = tail;
  return rows;
}
// Meltwater is milky: streams with "ice" in their name or a spring near a glacier; lakes and rivers fed by one get half of it. -> Map of lake or river to 0..1
export function milkOf(world) {
  const M = new Map(), rivers = world.rivers ?? [];
  for (const r of rivers) { const p = r.points[0]; M.set(r, /(^|[^a-z])ice([^a-z]|$)/i.test(`${r.id ?? ''} ${r.name ?? ''}`.replace(/_/g, ' ')) || (world.glaciers ?? []).some((g) => depthInside(g.polygon, p[0], p[1]) > -300) ? 1 : 0); }
  for (let pass = 0; pass < 3; pass++) for (const r of rivers) {
    const a = r.points[0], b = r.points[r.points.length - 1], up = meets(world, r, a[0], a[1], REACH_M), down = meets(world, r, b[0], b[1], REACH_M);
    if (down && down.kind !== 'sea') M.set(down.of, Math.max(M.get(down.of) ?? 0, 0.5 * M.get(r)));
    if (up && up.kind === 'lake') M.set(r, Math.max(M.get(r), M.get(up.of) ?? 0));
  }
  return M;
}
const ACROSS = [-1, -0.55, 0, 0.55, 1];
// All rivers in one mesh's arrays (three.js axes)
export function riverMesh(list) {                                     // list: [{ rows, milk, frozen }]
  let n = 0, m = 0; for (const { rows } of list) { n += rows.length * 5; m += Math.max(0, rows.length - 1) * 24; }
  const position = new Float32Array(n * 3), flow = new Float32Array(n * 4), way = new Float32Array(n * 4), mouth = new Float32Array(n), index = new Uint32Array(m); let v = 0, k = 0;
  for (const { rows, milk = 0 } of list) {
    const tail = rows.tail?.kind === 'river' ? rows.tail : null;
    for (let i = 0; i < rows.length; i++) {
      const o = rows[i];
      for (let j = 0; j < 5; j++, v++) {
        const a = ACROSS[j] < 0 ? ACROSS[j] * o.left : ACROSS[j] * o.right, x = o.x + o.dy * a, y = o.y - o.dx * a; let z = o.z, show = o.show;
        if (tail && i > rows.length - 30) { const d = tail.inside(x, y); if (d > -1) { z += (Math.min(z, tail.level(x, y)) - z) * ease((d + 1) / 3); show *= ease(1 - (d - 1) / 6); } }   // its side touches the bigger river first
        position[v * 3] = x; position[v * 3 + 1] = z; position[v * 3 + 2] = -y; flow[v * 4] = o.t; flow[v * 4 + 1] = a; flow[v * 4 + 2] = o.hw; flow[v * 4 + 3] = o.fall; way[v * 4] = o.dx; way[v * 4 + 1] = -o.dy; way[v * 4 + 2] = show; way[v * 4 + 3] = milk; mouth[v] = o.sea ?? 0;
        if (i && j) { index[k++] = v - 6; index[k++] = v - 5; index[k++] = v - 1; index[k++] = v - 5; index[k++] = v; index[k++] = v - 1; }
      }
    }
  }
  return { position, flow, way, mouth, index };
}

// ---- tiles made in code
const N = 256, TAU = Math.PI * 2, SEED = 7100, SIZE = [4.9, 17.3, 67, 1.6, 41];                // SIZE: how many metres one tile of waves covers, for each of the five sets
// Small waves running along x, as a tile that joins up with itself: slope along x, slope along y, both squared and added, height.
// In the smaller sizes the slopes average out (far water is calm) while the squares remember how rough it was (the sun's path stays wide).
export function rippleTile(size = N) {
  const d = new Float32Array(size * size * 4), sx = new Float32Array(size), cx = new Float32Array(size), sy = new Float32Array(size), cy = new Float32Array(size), W = 40; let sum = 0, tall = 0;
  for (let k = 0; k < W; k++) {
    const q = 3 * Math.pow(13, (k + hash(k, 0, SEED)) / W), a = (hash(k, 1, SEED) + hash(k, 2, SEED) - 1) * 1.3, i = Math.round(q * Math.cos(a)) || 1, j = Math.round(q * Math.sin(a)), l = Math.sqrt(i * i + j * j), amp = Math.pow(l, -0.3), ph = hash(k, 3, SEED) * TAU;
    for (let c = 0; c < size; c++) { const u = TAU * i * c / size + ph, v = TAU * j * c / size; sx[c] = Math.sin(u); cx[c] = Math.cos(u); sy[c] = Math.sin(v); cy[c] = Math.cos(v); }
    for (let r = 0, o = 0; r < size; r++) for (let c = 0; c < size; c++, o += 4) { const C = amp * (cx[c] * cy[r] - sx[c] * sy[r]); d[o] += C * i / l; d[o + 1] += C * j / l; d[o + 3] += amp / l * (sx[c] * cy[r] + cx[c] * sy[r]); }
  }
  for (let o = 0; o < d.length; o += 4) tall += d[o + 3] * d[o + 3]; tall = 1 / Math.sqrt(tall / (size * size));
  for (let o = 0; o < d.length; o += 4) { const h = d[o + 3] *= tall, k = 1 + 0.35 * clamp(h, -2, 2); d[o] *= k; d[o + 1] *= k; sum += d[o] * d[o] + d[o + 1] * d[o + 1]; }   // crests sharper than troughs
  sum = 1 / Math.sqrt(sum / (size * size)); for (let o = 0; o < d.length; o += 4) { d[o] *= sum; d[o + 1] *= sum; d[o + 2] = d[o] * d[o] + d[o + 1] * d[o + 1]; }
  const levels = [{ data: d, width: size, height: size }];
  for (let n = size / 2, s = d; n >= 1; n /= 2) { const e = new Float32Array(n * n * 4), m = n * 2; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) for (let q = 0; q < 4; q++) e[(r * n + c) * 4 + q] = (s[(2 * r * m + 2 * c) * 4 + q] + s[(2 * r * m + 2 * c + 1) * 4 + q] + s[((2 * r + 1) * m + 2 * c) * 4 + q] + s[((2 * r + 1) * m + 2 * c + 1) * 4 + q]) / 4; levels.push({ data: e, width: n, height: n }); s = e; }
  return levels;
}
// Foam: r the lace that bubbles make (bright between round holes), g soft patches; both 0..1 and joined up with themselves
export function frothTile(size = N) {
  const d = new Uint8Array(size * size * 4), lace = (x, y, P, s) => { const u = x * P, v = y * P, a = Math.floor(u), b = Math.floor(v); let f = 9, g = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = (a + i + P) % P, q = (b + j + P) % P, X = a + i + hash(p, q, s) - u, Y = b + j + hash(p, q, s + 1) - v, e = Math.sqrt(X * X + Y * Y); if (e < f) { g = f; f = e; } else if (e < g) g = e; } return 1 - ease((g - f) / 0.55); };
  const soft = (x, y, P, s) => { const u = x * P, v = y * P, a = Math.floor(u), b = Math.floor(v), U = ease(u - a), V = ease(v - b), h = (i, j) => hash((a + i) % P, (b + j) % P, s); return (h(0, 0) * (1 - U) + h(1, 0) * U) * (1 - V) + (h(0, 1) * (1 - U) + h(1, 1) * U) * V; };
  const drawn = (x, y, P, Q, s) => { const u = x * P, v = y * Q, a = Math.floor(u), b = Math.floor(v), U = ease(u - a), V = ease(v - b), h = (i, j) => hash((a + i) % P, (b + j) % Q, s); return (h(0, 0) * (1 - U) + h(1, 0) * U) * (1 - V) + (h(0, 1) * (1 - U) + h(1, 1) * U) * V; };
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    const x = c / size, y = r / size, o = (r * size + c) * 4, p = 0.5 * soft(x, y, 4, SEED + 20) + 0.3 * soft(x, y, 9, SEED + 21) + 0.2 * soft(x, y, 19, SEED + 22);
    d[o] = 255 * clamp(0.6 * lace(x, y, 9, SEED + 10) + 0.4 * lace(x, y, 23, SEED + 12), 0, 1); d[o + 1] = 255 * clamp((p - 0.5) * 1.9 + 0.5, 0, 1); d[o + 2] = 255 * lace(x, y, 6, SEED + 14);
    const t = 0.34 * drawn(x, y, 3, 11, SEED + 30) + 0.30 * drawn(x, y, 5, 23, SEED + 31) + 0.22 * drawn(x, y, 9, 47, SEED + 32) + 0.14 * drawn(x, y, 19, 97, SEED + 33); d[o + 3] = 255 * clamp((t - 0.5) * 2.1 + 0.5, 0, 1);
  }
  return d;
}

// The whole land at 16 m a texel, for the mirror in a lake: its colour in linear light with trees and snow, and its height; with every
// smaller size, whose heights lean to the highest of the four, so no peak is lost.
// How steeply you must look up from a place at the water to see over every hill, towards eight sides (north is -z: side 0 is east, 2 is
// south): 64 m a texel, the sides next to each other. Most lines a mirror sends up pass over everything, and with this it knows at once.
export const SIDES = 8, RIM_MOST = 1.6; const clampI = (i, n) => i < 0 ? 0 : i >= n ? n - 1 : i;
export function rims(levels, land, world) {
  const n = levels[2].width, low = new Float32Array(n * n).fill(1e9), own = new Float32Array(n * n), out = new Uint8Array(n * SIDES * n), way = Array.from({ length: SIDES * 4 }, (_, k) => [Math.cos(k * Math.PI / 16), Math.sin(k * Math.PI / 16)]);
  const steps = []; for (let t = 30; t < 2700; t *= 1.38) { const l = Math.min(levels.length - 1, Math.max(0, Math.round(Math.log2(0.36 * t / 16)))); steps.push([t, levels[l], 16 << l]); }
  for (let r = 0; r < n * 4; r++) for (let c = 0; c < n * 4; c++) { const i = (4 * r + 2) * land.n + 4 * c + 2; if (world.waterKind[i]) { const k = (r >> 2) * n + (c >> 2); low[k] = Math.min(low[k], world.waterLevel[i]); } }   // the lowest water in each square
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { let m = low[r * n + c]; if (m > 1e8) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) m = Math.min(m, low[clampI(r + j, n) * n + clampI(c + i, n)]); own[r * n + c] = m; }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const x = c * 64 + 32, z = r * 64 + 32, base = own[r * n + c]; if (base > 1e8) continue; let old = 0; const q = new Float32Array(SIDES * 4);
    for (let k = 0; k < SIDES * 4; k++) { let most = 0; for (const [t, m, size] of steps) { const i = Math.floor((x + way[k][0] * t) / size), j = Math.floor((z + way[k][1] * t) / size); if (i < 0 || j < 0 || i >= m.width || j >= m.height) break; const h = (m.data[(j * m.width + i) * 4 + 3] - base) / (0.86 * t); if (h > most) most = h; } q[k] = most; }
    for (let k = 0; k < SIDES; k++) { old = 0; for (let d = -2; d <= 2; d++) old = Math.max(old, q[(k * 4 + d + SIDES * 4) % (SIDES * 4)]); out[(r * SIDES + k) * n + c] = Math.min(255, Math.ceil(old * 1.12 / RIM_MOST * 255) + 3); }
  }
  return { data: out, width: n * SIDES, height: n };
}
export function farLand(land, world, cover = null) {
  const S = (land.n - 1) / 4, d = new Float32Array(S * S * 4), side = new Float32Array(S * S), lin = (v) => Math.pow(v / 255, 2.2), tree = [0.022, 0.036, 0.022], white = [0.78, 0.82, 0.88], rock = [0.2, 0.18, 0.16], levels = [];
  for (let r = 0, o = 0; r < S; r++) for (let c = 0; c < S; c++, o += 4) {
    const i = (4 * r + 2) * land.n + 4 * c + 2, k = i * 4, h = land.top[i], wet = world.waterKind[i] && !world.frozen[i], snow = cover ? (world.ice[i] ? 1 : cover.albedo[k + 3] / 255) : ease((h - 300) / 500), trees = cover ? 0.75 * cover.mix[k + 2] / 255 : 0, wood = ease(trees / 0.3);   // wood: a few trees already hide from the side what lies behind them
    const e = r && c && r < S - 1 && c < S - 1 ? Math.max(Math.abs(land.top[i + 2] - land.top[i - 2]), Math.abs(land.top[i + 2 * land.n] - land.top[i - 2 * land.n])) / 16 : 0, bare = ease((e - 0.55) / 0.5); if (bare > 0) stonesOf(land)(land.kind(16 * c + 8 - HALF_M, HALF_M - 16 * r - 8), 16 * c + 8 - HALF_M, HALF_M - 16 * r - 8, rock);   // a cliff shows its rock, not the grass on top
    for (let q = 0; q < 3; q++) { let v = cover ? lin(cover.albedo[k + q]) : 0.12; v += (rock[q] * 0.8 - v) * bare; v += (tree[q] - v) * Math.max(trees, 0.8 * wood); v += (white[q] - v) * snow * (1 - 0.7 * bare); d[o + q] = wet ? [0.03, 0.05, 0.06][q] : v; } side[o >> 2] = wet ? 0.002 : 0.006 + 0.3 * wood + Math.pow(Math.min(2, e), 1.5);   // how much of it is seen from the side: the smaller pictures weigh by that, so a cliff doesn't take the colour of the sunlit meadow at its foot
    d[o + 3] = wet ? world.waterLevel[i] - 0.5 : h + 9 * wood;          // open water counts as flat: a deep bed beside an island would pull the island under in the smaller sizes
  }
  levels.push({ data: d, width: S, height: S }); levels.side = side;
  for (let n = S >> 1, w = S, s = d, z = side; n >= 1; w = n, n >>= 1) { const e = new Float32Array(n * n * 4), y = new Float32Array(n * n); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const a = (2 * r * w + 2 * c) * 4, b = a + 4, f = a + w * 4, g = f + 4, o = (r * n + c) * 4; const A = z[a >> 2], B = z[b >> 2], F = z[f >> 2], G = z[g >> 2], all = A + B + F + G; y[o >> 2] = all / 4; for (let q = 0; q < 3; q++) e[o + q] = (s[a + q] * A + s[b + q] * B + s[f + q] * F + s[g + q] * G) / all; e[o + 3] = 0.6 * Math.max(s[a + 3], s[b + 3], s[f + 3], s[g + 3]) + 0.1 * (s[a + 3] + s[b + 3] + s[f + 3] + s[g + 3]); } levels.push({ data: e, width: n, height: n }); s = e; z = y; }
  return levels;
}

// Over open water, how many metres it is at least to the nearest land, 16 m a texel as in farLand: so far a mirrored line of sight can jump at once. 0 on land
export function offshore(land, world) {
  const S = (land.n - 1) / 4, d = new Float32Array(S * S), D = 16 * Math.SQRT2; for (let r = 0; r < S; r++) for (let c = 0; c < S; c++) { const i = (4 * r + 2) * land.n + 4 * c + 2; d[r * S + c] = world.waterKind[i] && !world.frozen[i] ? 2000 : 0; }
  const near = (i, r, c, a, b, l) => { if (r + a >= 0 && r + a < S && c + b >= 0 && c + b < S) d[i] = Math.min(d[i], d[i + a * S + b] + l); };
  for (let r = 0; r < S; r++) for (let c = 0; c < S; c++) { const i = r * S + c; near(i, r, c, 0, -1, 16); near(i, r, c, -1, -1, D); near(i, r, c, -1, 0, 16); near(i, r, c, -1, 1, D); }
  for (let r = S - 1; r >= 0; r--) for (let c = S - 1; c >= 0; c--) { const i = r * S + c; near(i, r, c, 0, 1, 16); near(i, r, c, 1, 1, D); near(i, r, c, 1, 0, 16); near(i, r, c, 1, -1, D); }
  return d.map((v) => Math.max(0, 0.92 * v - 20));                       // those two sweeps go round corners, and the shore may lie anywhere in its square
}

// Hollows below sea level that the sea doesn't reach: the sheet of the sea lies in them too, but no breakers run there. 8 m a texel, 255 there
export function ponds(land, size = 1008) {
  const n = land.n, top = land.top, seen = new Uint8Array(n * n), todo = new Int32Array(n * n); let k = 0; const go = (i) => { if (!seen[i] && top[i] < -0.1) { seen[i] = 1; todo[k++] = i; } };
  for (let i = 0; i < n; i++) { go(i); go((n - 1) * n + i); go(i * n); go(i * n + n - 1); }
  while (k) { const i = todo[--k], c = i % n; if (c > 0) go(i - 1); if (c < n - 1) go(i + 1); if (i >= n) go(i - n); if (i < n * (n - 1)) go(i + n); }
  const out = new Uint8Array(size * size); for (let r = 3; r < n - 3; r++) for (let c = 3; c < n - 3; c++) { const i = r * n + c; if (top[i] < 0.35 && !seen[i] && !(seen[i - 3] || seen[i + 3] || seen[i - 3 * n] || seen[i + 3 * n])) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const x = (c >> 1) + a, y = (r >> 1) + b; if (x >= 0 && y >= 0 && x < size && y < size) out[y * size + x] = 255; } }
  return out;
}

// ---- what stands in the shallows: stones in the rivers and along the lakes, reeds along the lakes. The same ones every time, from the
// place alone. stones: [x, y, foot, width, height, turn, r, g, b, snow, the water's level, where to the stream runs (x, y), metres a second];
// reeds: [x, y, foot, height, turn, shade, the water's level]. trails: where one of them fords the water no stone lies that could stop anybody
export const STOPS_M = 0.5, FORD_M = 1.4;                               // a stone that stands higher above the bed than this is in the way (body.js steps over 0.4 m); this far beside a trail there is none
export function shallows(land, geo, runs, trails = []) {
  const stones = [], reeds = [], tint = [0, 0, 0], ways = trails.filter((t) => t.points?.length > 1).map((t) => { const X = t.points.map((p) => p[0]), Y = t.points.map((p) => p[1]); return { line: t.points, half: (t.width_m || 1) / 2 + FORD_M, box: [Math.min(...X) - 4, Math.max(...X) + 4, Math.min(...Y) - 4, Math.max(...Y) + 4] }; }); let seed = SEED + 40;
  const ford = (x, y, w) => ways.some((t) => x > t.box[0] && x < t.box[1] && y > t.box[2] && y < t.box[3] && nearestOnLine(t.line, x, y).d < t.half + w);
  const stone = (x, y, level, size, a, dx = 0, dy = 0, pace = 0) => {
    const bed = land.base(x, y), deep = level - bed; if (deep < -0.12 || deep > 0.8) return; const k = land.kind(x, y), l = 0.75 + 0.4 * hash(a, 5, seed), high = Math.max(deep, 0) + size * (0.25 + 0.3 * hash(a, 6, seed)); stonesOf(land)(k, x, y, tint);
    const wide = Math.max(high * 0.75, size * (0.55 + 0.35 * hash(a, 7, seed))); if (high > 0.9 * STOPS_M && ford(x, y, wide)) return;
    stones.push([x, y, bed - 0.12, wide, high + 0.12, hash(a, 8, seed) * TAU, tint[0] * l, tint[1] * l, tint[2] * l, k.snow, level, dx, dy, pace]);
  };
  for (const r of runs) {
    seed++; if (r.frozen) continue;
    r.rows.forEach((w, i) => { if (w.show < 0.95) return; const some = 0.16 + 0.55 * ease((w.fall - 0.03) / 0.12);
      for (let k = 0; k < 3; k++) { const a = i * 3 + k; if (hash(a, 0, seed) > some) continue; const over = w.hw * (0.25 + 0.72 * Math.sqrt(hash(a, 1, seed))) * (hash(a, 2, seed) < 0.5 ? -1 : 1), on = (hash(a, 3, seed) - 0.5) * ROW_M; stone(w.x + w.dy * over + w.dx * on, w.y - w.dx * over + w.dy * on, w.z - w.fall * on, 0.28 + 0.75 * hash(a, 4, seed) ** 2 + 0.4 * ease(w.fall / 0.15), a, w.dx, w.dy, speed(w.fall)); } });
  }
  for (const l of geo.lakes ?? []) {
    seed++; if (l.frozen) continue; const p = l.polygon; let m = 0, area = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const inward = area > 0 ? 1 : -1;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], long = dist(a[0], a[1], b[0], b[1]) || 1, ux = (b[0] - a[0]) / long, uy = (b[1] - a[1]) / long, nx = -uy * inward, ny = ux * inward;
      for (let t = 0; t < long; t += 0.8, m++) {
        const x = a[0] + ux * t, y = a[1] + uy * t, dry = land.base(x, y) - l.surface, tilt = Math.max(0.08, dry - (land.base(x + nx * 2, y + ny * 2) - l.surface)) / 2, at = (deep, k) => { const d = clamp((dry + deep) / tilt, -3, 9); return [x + nx * d + (hash(m, 10 + k, seed) - 0.5), y + ny * d + (hash(m, 20 + k, seed) - 0.5)]; };
        if (noise2(x / 21, y / 21, seed) > 0.08 && hash(m, 0, seed) < 0.3) { const q = at(hash(m, 1, seed) * 0.5 - 0.1, 0); stone(q[0], q[1], l.surface, 0.25 + 0.95 * hash(m, 2, seed) ** 2, m); }
        const bush = noise2(x / 47 + 9, y / 47, seed) + 0.45 * noise2(x / 13, y / 13, seed + 3); if (bush < 0.02) continue;
        for (let k = 0; k < 2; k++) { if (hash(m, 30 + k, seed) > 0.35 + 1.4 * bush) continue; const deep = 0.02 + (0.25 + 0.75 * Math.min(1, 2 * bush)) * 0.75 * hash(m, 40 + k, seed), q = at(deep, 1 + k), bed = land.base(q[0], q[1]), kind = land.kind(q[0], q[1]); if (l.surface - bed < -0.06 || l.surface - bed > 0.95 || kind.snow > 0.6) continue; reeds.push([q[0], q[1], bed - 0.05, 1.15 + 0.95 * hash(m, 50 + k, seed) + Math.max(0, l.surface - bed), hash(m, 60 + k, seed) * TAU, hash(m, 70 + k, seed), l.surface]); }
      }
    }
  }
  return { stones, reeds };
}
// A boulder: a round body with flat cuts. 80 triangles
function boulder() {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], l = Math.hypot(...v); let r = 1; for (let k = 0; k < 11; k++) { const z = hash(k, 1, SEED + 60) * 2 - 1, a = hash(k, 2, SEED + 60) * TAU, w = Math.sqrt(1 - z * z), d = (v[0] * w * Math.cos(a) + v[1] * z + v[2] * w * Math.sin(a)) / l; if (d > 0.01) r = Math.min(r, (0.62 + 0.3 * hash(k, 3, SEED + 60)) / d); } p.setXYZ(i, v[0] / l * r, v[1] / l * r, v[2] / l * r); }
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g;
}
const TOP = (() => { const p = boulder().attributes.position; let m = 0; for (let i = 0; i < p.count; i++) m = Math.max(m, p.getY(i)); return 0.42 + 0.62 * m; })();   // the top of a drawn stone, as a share of its height (see STONE_V and pick)
// The stones that stop a walker, as solids(x, y, reach, list): the boxes body.js knows, { x, y, z0, z1, hx, hy, heading }, made as scatter.solids makes them:
// each turns a corner to the place, 5 degrees off, so that he slides past, and the boxes in the list are used again. Exactly the stones that are drawn.
export function solidsOf(stones) {
  const tall = stones.filter((s) => s[4] * TOP - 0.12 > STOPS_M).map((s) => ({ x: s[0], y: s[1], z0: s[2] - 1, z1: s[2] + s[4] * TOP, half: 0.6 * s[3] * (0.85 + 0.15 * ((s[5] * 3.7) % 1)) }));
  return (x, y, reach, list = []) => { let m = 0; for (const s of tall) if (Math.abs(s.x - x) <= reach && Math.abs(s.y - y) <= reach) { const b = list[m] ?? (list[m] = {}); m++; b.x = s.x; b.y = s.y; b.z0 = s.z0; b.z1 = s.z1; b.hx = b.hy = s.half; b.heading = Math.atan2(x - s.x, y - s.y) * 57.29578 + 50; } list.length = m; return list; };
}
// The same without anything to draw, for the scripted walker
export const waterSolids = (land, geo, trails = []) => solidsOf(shallows(land, geo, (geo.rivers ?? []).map((r) => ({ rows: riverRows(r, geo, land.base), frozen: !!r.frozen })).filter((r) => r.rows.length > 1), trails).stones);
// Reeds as a picture, 128 x 128: a stalk's shade in r, how much of the dry seed head it is in g, and where there is one in a; every smaller size keeps as much of it
export function reedTile(size = 128) {
  const d = new Uint8Array(size * size * 4); for (let o = 0; o < d.length; o += 4) d[o] = 150;
  const dot = (x, y, w, shade, head) => { for (let c = Math.floor(x - w - 1); c <= x + w + 1; c++) { const a = clamp(w + 0.5 - Math.abs(c + 0.5 - x), 0, 1); if (c < 0 || c >= size || a <= 0) continue; const o = (y * size + c) * 4; if (a * 255 >= d[o + 3]) { d[o] = shade; d[o + 1] = head; } d[o + 3] = Math.max(d[o + 3], a * 255); } };
  for (let k = 0; k < 25; k++) { const h = (i) => hash(k, i, SEED + 70), x = size * (0.06 + 0.88 * h(0)), top = size * (0.52 + 0.46 * h(1)), lean = (h(2) - 0.5) * size * 0.2, shade = 105 + 130 * h(3), plume = h(4) < 0.55; for (let y = 0; y < top; y++) { const t = y / top, head = plume && t > 0.8 ? Math.sin((t - 0.8) / 0.2 * Math.PI) : 0; dot(x + lean * t * t, y, 0.85 * (1 - 0.55 * t) + 1.9 * head, shade, 255 * Math.min(1, head * 1.6)); }
    for (let q = 0; q < 2; q++) { const from = top * (0.2 + 0.4 * h(5 + q)), side = h(7 + q) < 0.5 ? -1 : 1, long = size * (0.16 + 0.16 * h(9 + q)); for (let i = 0; i < long; i++) { const t = i / long, y = Math.round(from + i * (1 - 0.6 * t)); if (y < size) dot(x + lean * (y / top) ** 2 + side * long * 0.55 * t * t, y, 1.1 * (1 - t), shade * 0.92, 0); } } }
  return d;
}

// ---- shaders
const STONE_V = `attribute vec4 at, look, wet; varying vec3 vWp; varying vec4 vLook; varying float vLevel;
void main() { float c = cos(look.w), s = sin(look.w); vec3 p = position * vec3(at.w, wet.x, at.w * (0.7 + 0.3 * fract(look.w * 3.7))); p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z) + vec3(at.x, at.y, at.z); vWp = p; vLook = vec4(look.rgb, wet.y); vLevel = wet.z; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (distance(at.xyz, cameraPosition) > 330.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
const STONE_F = `varying vec3 vWp; varying vec4 vLook; varying float vLevel; uniform sampler2D uFroth; ${LIGHT_GLSL}
void main() { vec3 n = normalize(cross(dFdx(vWp), dFdy(vWp))); if (dot(n, cameraPosition - vWp) < 0.0) n = -n; float up = vWp.y - vLevel, g = texture2D(uFroth, vWp.xz / 1.7 + 0.21 * vWp.y).g, f = texture2D(uFroth, vWp.zx / 0.46 + 0.4 * vWp.y).r;
  float damp = 1.0 - smoothstep(0.03, 0.13, up + 0.06 * (g - 0.5)); vec3 c = vLook.rgb * (0.72 + 0.36 * g + 0.14 * f); c *= mix(1.0, 0.42, damp); c = mix(c, vec3(0.80, 0.84, 0.89), smoothstep(0.35, 0.7, vLook.a) * smoothstep(0.45, 0.75, n.y + 0.25 * (g - 0.5)) * (1.0 - damp));
  vec3 v = normalize(cameraPosition - vWp); c = aaLit(c, n, vWp, 0.75 + 0.25 * smoothstep(-0.1, 0.4, up)) + damp * smoothstep(-0.05, 0.02, up) * (0.02 + 0.14 * pow(1.0 - max(dot(n, v), 0.0), 5.0)) * aaSky(reflect(-v, n)); gl_FragColor = aaOut(aaHaze(c, vWp)); }`;
const REED_V = `attribute vec4 at, look; varying vec2 vUv; varying vec3 vWp, vN; varying vec4 vLook; uniform vec4 uWind; uniform float uTime;
void main() { float c = cos(look.x), s = sin(look.x), w = 0.75 * at.w; vec3 q = vec3(c * position.x - s * position.z, position.y, s * position.x + c * position.z), wp = vec3(at.x + q.x * w, at.y + q.y * at.w, at.z + q.z * w);
  float t = position.y * position.y, sway = 0.035 * uWind.z * (0.5 + 0.5 * sin(1.7 * uTime + 0.35 * (at.x + at.z) + 6.0 * look.y)); wp.xz += uWind.xy * min(sway, 0.5) * 0.3 * t * at.w; vUv = uv; vWp = wp; vN = vec3(c * normal.x - s * normal.z, 0.0, s * normal.x + c * normal.z); vLook = vec4(look.y, look.z, position.y, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`;
const REED_F = `varying vec2 vUv; varying vec3 vWp, vN; varying vec4 vLook; uniform sampler2D uReed; ${LIGHT_GLSL}
void main() { vec4 t = texture2D(uReed, vUv); float far = distance(vWp, cameraPosition), a = clamp((t.a - 0.42) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0); a = mix(a, min(1.0, 1.5 * t.a), smoothstep(40.0, 160.0, far)); if (a < 0.04) discard;
  vec3 c = mix(vec3(0.16, 0.135, 0.055), vec3(0.46, 0.35, 0.16), smoothstep(0.05, 0.8, vLook.z)) * (0.55 + 0.75 * t.r) * (0.8 + 0.4 * vLook.x); c = mix(c, vec3(0.30, 0.215, 0.135), t.g * 0.85); c *= mix(0.45, 1.0, smoothstep(vLook.y - 0.05, vLook.y + 0.25, vWp.y));   // dark and wet at the foot
  vec3 v = normalize(cameraPosition - vWp), n = normalize(vN * (dot(vN, v) < 0.0 ? -1.0 : 1.0) + vec3(0.0, 0.9, 0.0)); float through = 0.45 * pow(max(dot(-v, uSunDir), 0.0), 3.0);
  c = aaLit(c, n, vWp, 0.55 + 0.45 * vLook.z) + c * uSunCol * through * aaSun(vWp); gl_FragColor = vec4(aaOut(aaHaze(c, vWp)).rgb, a); }`;
// Behind a stone the current closes again: froth close behind it, and where the stream runs fast two short threads that spread and come apart. On slow water
// there are none: from afar two such lines look ruled
const WAKE_V = `attribute vec4 at, look, run; varying vec2 vAt; varying vec3 vWp; varying vec4 vRun;
void main() { float l = run.w; vec2 along = run.xy, side = vec2(-along.y, along.x); vec3 p = vec3(at.x, at.y, at.z); float on = position.x * l - 0.6 * at.w, fall = pow(max(run.z - 0.45, 0.0) / 8.0, 2.0); p.xz += along * on + side * position.z * at.w * 1.9; p.y -= fall * on;   /* it lies on the water, which falls the steeper the faster it runs: see speed() */ vAt = position.xz; vWp = p; vRun = vec4(run.z, l, at.w, look.x); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (distance(p, cameraPosition) > 110.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
const WAKE_F = `varying vec2 vAt; varying vec3 vWp; varying vec4 vRun; uniform sampler2D uFroth; uniform highp sampler2D uTop; ${LIGHT_GLSL}
void main() { float x = vAt.x, y = vAt.y * 1.9, open = 0.62 + 0.55 * x, t = uTime * vRun.x; vec2 p = vec2(x * vRun.y, y * vRun.z); y += 2.2 * x * (texture2D(uFroth, vec2((p.x - 0.4 * t) / 6.0 + vRun.w, 0.3 + p.y / 19.0)).g - 0.5);   /* they wander, or they would look like two chains */
  float a = texture2D(uFroth, vec2((p.x - 0.5 * t) / 2.3 + vRun.w, p.y / 1.5)).a, b = texture2D(uFroth, vec2(p.x - 0.7 * t, p.y) / 0.9 + vRun.w).r, arm = exp(-pow((abs(y) - open) / (0.12 + 0.5 * x), 2.0)), boil = (1.0 - smoothstep(0.0, 0.32, x)) * (1.0 - smoothstep(0.4, 1.0, abs(y)));
  float amount = max(0.55 * arm * smoothstep(0.7, 1.8, vRun.x), 0.8 * boil) * (1.0 - smoothstep(0.1, 0.55, x)) * smoothstep(0.0, 0.05, x), f = smoothstep(1.0 - 0.75 * amount, 1.5 - 0.75 * amount, 0.55 * a + 0.45 * b) * min(1.0, 2.0 * amount) * (1.0 - smoothstep(65.0, 110.0, distance(vWp, cameraPosition))); if (f < 0.01) discard;
  gl_FragColor = vec4(aaOut(aaHaze(aaLit(vec3(0.78, 0.82, 0.84), vec3(0.0, 1.0, 0.0), vWp, 1.0), vWp)).rgb, 1.0) * f * 0.85; }`;
const VERTEX = `
varying vec3 vWp; varying float vLevel;   // vLevel: the water's true level; the sheet itself lies a little higher near you, to draw the wet rim on the shore
uniform float uLift, uSwash;
#ifdef RIVER
attribute vec4 flow, way; attribute float mouth;
varying vec4 vFlow, vWay; varying float vSea;
#endif
void main() {
  vec4 p = modelMatrix * vec4(position, 1.0); float d = distance(p.xyz, cameraPosition), lift = uLift, lean = 0.0; vLevel = p.y;
#ifndef FROZEN
  p.y += uSwash * (1.0 - smoothstep(60.0, 240.0, d));     // near you the sheet lies at the height the waves run up to
#endif
#ifdef SEA
  lift = 3.0 * smoothstep(120.0, 3000.0, d) + 0.6 * smoothstep(80.0, 260.0, d);   /* and so the stones along the shore can be drawn a little above the water */
#endif
#ifdef RIVER
  vFlow = flow; vWay = way; vSea = mouth; lean = flow.w * dot(way.xy, cameraPosition.xz - p.xz);
  lift = (1.6 * smoothstep(20.0, 600.0, d) + 0.0011 * d) * (1.0 + 2.0 * flow.w) * smoothstep(28.0, 60.0, -(viewMatrix * p).z);   // none where the far picture begins: its near plane would cut a gap
#endif
#ifdef FROZEN
  p.y += 0.03;
#endif
  vWp = p.xyz; gl_Position = projectionMatrix * viewMatrix * p;
  // Far hills and banks are drawn more coarsely than this surface and would bite into it, so far away it counts as lying
  // 'lift' metres higher: the depth of the point that much higher on the same line of sight. Its true edge comes from the shader.
  // lean: how much higher you stand over a river's falling surface than over a level one.
  float e = lift / max(cameraPosition.y - p.y + lean, lift * 5.0 + 0.001); gl_Position.z += projectionMatrix[3][2] * e / (1.0 - e);
}`;
const FRAGMENT = `
varying vec3 vWp; varying float vLevel;
uniform highp sampler2D uTop;
uniform sampler2D uRipple, uFroth, uFar, uHigh, uClouds, uPond;   // uFar: the whole land small, its colour; uHigh: its height; uClouds: sky.js's small picture of the clouds
uniform vec4 uL0, uL1, uL2, uL3, uL4; // five sets of waves: the way each runs (x, z), and how far it has come
uniform float uRough, uCut, uSwash;   // how steep the waves are; the near picture draws only to uCut
uniform vec4 uStacks[4];                // the rocks that stand in the sea: x, z, how wide
uniform vec3 uDeep, uFade, uPale, uMilkDeep, uMilkFade;   // the light deep water sends back; what each metre of depth takes away
#ifdef RIVER
varying vec4 vFlow, vWay; varying float vSea; // seconds from the spring, metres to the right, half the width, fall; the way it runs, how much shows, milk; how much it is sea (1) or lake (-1) already
uniform vec3 uSeaDeep, uSeaFade, uLakeDeep, uLakeFade;
#endif
${LIGHT_GLSL}
float at(ivec2 i) { return texelFetch(uTop, clamp(i, ivec2(0), ivec2(2016)), 0).r; }
// the ground under a point: height, and slope to the east and south. land.js has the same sums.
vec3 bed(vec2 p, float level) {
  vec2 f = (clamp(p, -4032.0, 4032.0) + 4032.0) / 4.0, c = floor(f + 0.5), u = f - c; ivec2 i = ivec2(c); float m = at(i);
#ifndef RIVER
  if (level - m > 10.0) return vec3(m, 0.0, 0.0);        // deep: the bed can't be seen
#endif
  vec3 a = vec3(0.5 * (0.5 - u.x) * (0.5 - u.x), 0.75 - u.x * u.x, 0.5 * (0.5 + u.x) * (0.5 + u.x)), b = vec3(0.5 * (0.5 - u.y) * (0.5 - u.y), 0.75 - u.y * u.y, 0.5 * (0.5 + u.y) * (0.5 + u.y));
  vec3 da = vec3(u.x - 0.5, -2.0 * u.x, u.x + 0.5), db = vec3(u.y - 0.5, -2.0 * u.y, u.y + 0.5);
  vec3 r0 = vec3(at(i + ivec2(-1, -1)), at(i + ivec2(0, -1)), at(i + ivec2(1, -1))), r1 = vec3(at(i + ivec2(-1, 0)), m, at(i + ivec2(1, 0))), r2 = vec3(at(i + ivec2(-1, 1)), at(i + ivec2(0, 1)), at(i + ivec2(1, 1)));
  vec3 q = vec3(dot(a, r0), dot(a, r1), dot(a, r2));
  return vec3(dot(q, b), dot(vec3(dot(da, r0), dot(da, r1), dot(da, r2)), b) / 4.0, dot(q, db) / 4.0);
}
vec2 slope = vec2(0.0); float lost = 0.0, crest = 0.0;                 // the waves' slope here, and the roughness too fine to see
vec2 gX, gY; float far;                                   // how the place changes from one pixel to the next, and how far away it is
void waves(vec4 L, float size, float amp) {
  if (far > size * 15.0) { lost += amp * amp; return; }  // far away only its roughness is left, so no tile repeats to the horizon: that is 1 on average, and nothing is read
  vec2 e = vec2(-L.y, L.x); vec4 t = textureGrad(uRipple, vec2(dot(vWp.xz, L.xy), dot(vWp.xz, e)) / size + L.zw, vec2(dot(gX, L.xy), dot(gX, e)) / size, vec2(dot(gY, L.xy), dot(gY, e)) / size);
  t.xy *= 1.0 - smoothstep(size * 4.0, size * 15.0, far);
  slope += amp * (t.x * L.xy + t.y * e); crest += (size < 6.0 ? 0.7 : 0.25) * t.a; lost += amp * amp * max(t.z - dot(t.xy, t.xy), 0.0);
}
void swell(vec2 centre, float len, float steep, float bend) {   // long waves that come in towards the land from every side, their crests bent and never long
  vec2 q = vWp.xz - centre; float r = length(q), k = 6.2832 / len, ph = r * k + uTime * sqrt(9.8 * k) + bend, f = 1.0 - smoothstep(0.08, 0.3, fwidth(r) / len);
  slope += q / r * steep * cos(ph) * f; lost += 0.5 * steep * steep * (1.0 - f);
}
// What a mirror shows: a spread of directions, up and down the line of sight (ripples tilt it that way far more than sideways). land() goes along
// that line over the small land in growing steps; what stands higher than everything nearer covers the part of the spread between the two, in
// its own colour, and what is left over is sky. up - s to up + s: the spread, as slopes. Below the horizon there is only water again: that
// part of the spread is shared out over the rest. rgb lit and hazed, a: how much of the view is land.
vec4 mini(vec2 p, float lod) { return textureLod(uFar, (p + 4032.0) / 8064.0, lod); }                // lit, times how much it counts seen from the side; a: how much
vec2 high(vec2 p, float lod) { return textureLod(uHigh, (p + 4032.0) / 8064.0, lod).rg; }              // height; over open water, metres to the nearest land
uniform float uPeak;                                          // as high as the highest tree on the highest hill
uniform sampler2D uRim;                                       // rims(): how steeply every place must look up to see over its hills
float rim(vec2 p, vec2 way) { float a = mod(atan(way.y, way.x) * 1.2732395 + 8.0, 8.0), k = floor(a); vec2 q = clamp((p + 4032.0) / 8064.0, 0.004, 0.996); return 1.6 * max(textureLod(uRim, vec2((q.x + k) / 8.0, q.y), 0.0).r, textureLod(uRim, vec2((q.x + mod(k + 1.0, 8.0)) / 8.0, q.y), 0.0).r); }
vec4 land(vec3 r, float s, vec3 sky) {
  float k = length(r.xz), up = r.y / k; vec2 way = r.xz / k; float most = rim(vWp.xz, way); if (up - s > most) return vec4(0.0);
  vec2 edge = (4030.0 * sign(way) - vWp.xz) / (abs(way) + 1e-4) * sign(way); float end = min(min(edge.x, edge.y), 3000.0), lo = max(up - s, 0.0), hi = up + s;
  float none = smoothstep(up - s, hi, 0.0), seen = none, top = 0.0, q0 = 0.0, t0 = 0.0, t = max(FIRST, high(vWp.xz, 0.0).g), mean = 0.0; vec3 tint = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    if (t0 >= end || lo * t0 > uPeak || seen > 0.965 || top > most) break; t = min(t, end); float lod = max(0.0, log2(t * 0.0085)); vec2 g = high(vWp.xz + way * t, lod); float q = (g.r - vWp.y) / t;
    if (q > top) {
      float c = smoothstep(up - s, hi, q), w = c - seen;
      if (w > 0.05) {                                       // (less than that waits for the next step) the colour is from where the middle of what is newly seen lies: one look halfway, and an even slope on either side of it. The coarse hills are a little too wide, so it comes from a little further on
        float e = 0.5 * (max(top, lo) + min(q, hi)), a = q0, b = q, ta = t0, tb = t;
#ifdef LAKE
        float tm = 0.5 * (t0 + t), qm = (high(vWp.xz + way * tm, lod).r - vWp.y) / tm; if (qm > q) { q = b = qm; c = smoothstep(up - s, hi, q); w = c - seen; }   // the ridge lies in between
        if (qm > e) { b = qm; tb = tm; } else { a = qm; ta = tm; }
#endif
        float at = mix(ta, tb, clamp((e - a) / max(b - a, 1e-4), 0.0, 1.0)); vec4 m = mini(vWp.xz + way * (at + 7.0 * exp2(lod)), max(0.0, lod - 0.3)); tint += w / max(m.a, 0.001) * m.rgb; mean += w * at; seen = c; }
      top = q;
    }
    q0 = q; t0 = t; float left = float(STEPS - 1 - i), need = clamp(exp2(log2(end / t) / max(left, 1.0)) - 1.0, 0.0, 0.7) * t;   /* need: the step with which the last look falls on the end of the land. Along a shore the small ones ran out before the cliff behind it, and its mirror image stopped at a hard line */
    t += mix(max(max(g.g + 0.03 * t, 20.0 + (0.1 + 0.03 * float(i)) * t), left < 4.5 ? need : 0.0), max(need, GROW * t), smoothstep(-0.001, 0.008, q));   /* over water in smaller steps, or as far as there is water for sure: it would jump an island */
  }
  float got = seen - none, all = smoothstep(up - s, hi, top) - none; if (got < 0.01) return vec4(0.0); t = mean / got; vec2 p = vWp.xz + way * t;   // all: with what was too little to look up, or a bright line would run through the hills there
  return vec4(mix(0.88 * tint / got, sky, aaHazeAmount(vec3(p.x, vWp.y + max(up, 0.01) * t, p.y))), all * smoothstep(0.05, 0.14, all) / (1.0 - none));
}
vec3 heaven(vec3 r, vec3 sky, float rough) { vec4 k = textureLod(uClouds, 0.5 + 0.5 * r.xz / (1.0 + max(r.y, 0.0)), 1.0 + 14.0 * min(rough, 0.2)); return sky * (1.0 - k.a) + k.rgb; }
void main() {
  float vz = -(viewMatrix * vec4(vWp, 1.0)).z, row = max(fwidth(vz), 0.001);
  vec3 v = cameraPosition - vWp; far = length(v); v /= far; gX = dFdx(vWp.xz); gY = dFdy(vWp.xz);
  float level = vLevel;
  vec3 b = bed(vWp.xz, level); float depth = level - b.x;
  // The far picture has drawn the water past uCut already, but the near ground is drawn half a metre farther and has wiped it out again
  // where the bed you see through it is that near. In the row of pixels where the two meet each draws its share, so no line shows.
  float behind = vz * (1.0 + max(vWp.y - b.x, 0.0) / (max(v.y - dot(b.yz, v.xz), 0.02) * far)), part = clamp(max(uCut - vz, uCut + 0.5 - behind) / row + 0.5, 0.0, 1.0); if (part <= 0.0) discard;
  // The bed you see through the water lies farther out than the bed right below, and where it slopes away from you, deeper. Without this
  // a shelf ends in a hard line, there where your line of sight just clears its edge.
  float slant = 1.0;
#ifndef RIVER
  slant = clamp(v.y / max(v.y - 1.5 * dot(b.yz, v.xz), 0.005), 1.0, 8.0);
#endif
  vec2 o = abs(vWp.xz) - 4032.0; float off = max(o.x, o.y); if (off > 0.0) depth = max(depth, 0.5 + 0.05 * off);
  float soft = fwidth(depth), show = 1.0, foam = 0.0, D = depth, wet = 1.0, milk = 0.0, dim = 1.0, pale = 0.0, bar = 0.0, above = 0.0, riffle = 0.0;
  vec4 patches = texture2D(uFroth, vWp.xz / 310.0 + uTime * vec2(0.005, -0.003));   // gusts wandering over the water
#ifdef SEA
  float tilt = max(length(b.yz), 0.03), run = depth / tilt, px = soft / tilt, along = texture2D(uFroth, vWp.xz / 150.0).g * 2.4, beat = uTime / 8.5 + along, w = fract(0.55 * pow(max(depth, 0.0), 0.75) + beat), up = fract(beat);   // crests follow lines of equal depth, one every 8.5 seconds
  D = depth + 0.8 * uSwash * smoothstep(0.0, 0.2, up) * (1.0 - smoothstep(0.2, 0.95, up)) * exp(-max(run, 0.0) / 5.0);
  wet = smoothstep(-1.05 * uSwash, -0.2 * uSwash, depth) * (1.0 - smoothstep(0.25, 0.9, soft)); above = smoothstep(0.03, 0.12, v.y) * smoothstep(90.0, 260.0, far);
  vec4 lane = depth < 14.0 ? textureLod(uFroth, vWp.xz / 83.0, log2(3.1 * max(length(gX), 0.4 * length(gY)))) : vec4(0.5); float broadside = clamp(3.2 * px, 5.0, 40.0) * (0.45 + 1.1 * lane.g), some = smoothstep(0.36, 0.62, 0.55 * lane.g + 0.45 * patches.g + 0.07 * sin(6.2832 * beat));   // from the air: how wide the strip of stones and foam is here, and whether there is foam
  if (above > 0.0) bar = above * (1.0 - smoothstep(0.35, 0.8, tilt)) * smoothstep(-0.6, -0.25, depth) * (1.0 - smoothstep(0.12, 0.42, run / broadside + 0.3 * (lane.r - 0.5))) * (0.55 + 0.45 * smoothstep(0.3, 0.6, lane.g));
  if (wet <= 0.0 && depth <= 0.0 && bar <= 0.0) discard;
  float calm = mix(0.6, 1.2, patches.g), open = smoothstep(1.0, 24.0, depth);
  waves(uL3, TINY, uRough * 0.42 * calm); waves(uL0, SMALL, uRough * 0.5 * calm); waves(uL1, MIDDLE, uRough * 0.58 * calm); waves(uL2, LONG, uRough * 0.36); waves(uL4, BROAD, uRough * 0.36);
  float g1 = smoothstep(0.35, 0.7, patches.a), g2 = smoothstep(0.35, 0.7, 1.0 - patches.g), g3 = smoothstep(0.35, 0.75, patches.g); open *= 1.0 - 0.45 * above;   // they come in groups
  swell(vec2(0.0), 64.0, 0.05 * open * g1, 3.0 * patches.g); swell(vec2(900.0, 700.0), 43.0, 0.04 * open * g2, -2.5 * patches.g); swell(vec2(-800.0, -500.0), 27.0, 0.034 * open * g3, 2.0 * patches.g);
  pale = 1.0 - smoothstep(0.5, 9.0, depth);
  if (depth < 8.0 && far < 3500.0) {
    vec4 fr = textureGrad(uFroth, vWp.xz / 2.7 + uTime * vec2(0.011, 0.007) + 0.35 * slope, gX / 2.7, gY / 2.7), fs = textureGrad(uFroth, vWp.zx / 8.1 + 0.3 - 0.2 * slope, gX.yx / 8.1, gY.yx / 8.1);
    float lace = 0.62 * fr.r + 0.38 * fs.r, breaking = 1.0 - smoothstep(1.4, 4.4, depth), roll = smoothstep(0.0, 0.05, w) * (1.0 - smoothstep(0.05, 0.6, w));
    float amount = max(breaking * roll * (0.42 + 0.9 * fs.g), 0.85 * (1.0 - smoothstep(0.0, 0.16, D)) * (1.0 - 0.5 * up));
    amount = max(amount, (1.0 - smoothstep(3.0, 13.0, run)) * (0.18 + 0.62 * fs.g) * (0.75 + 0.25 * sin(6.2832 * beat)));   // what the last breakers left lies about between them
    amount = max(amount, 0.75 * (1.0 - smoothstep(0.4, 2.4, run)) * smoothstep(0.5, 1.2, tilt) * (0.6 + 0.4 * sin(6.2832 * beat)));   // and slap against rocks
    foam = smoothstep(1.0 - amount, 1.45 - amount, lace) * (0.62 + 0.38 * textureGrad(uFroth, vWp.zx / 0.83, gX.yx / 0.83, gY.yx / 0.83).r) * smoothstep(0.0, 0.012, D);
    float off1 = run / broadside + 0.25 * (lane.r - 0.5), band = smoothstep(0.1, 0.4, off1) * (1.0 - smoothstep(0.45, 1.0, off1)) * smoothstep(0.0, 0.1, D) * some * (0.55 + 0.6 * lane.r);   // from far off the breakers are a white edge that comes and goes
    foam = mix(foam, 0.85 * band, smoothstep(0.2, 0.8, px)) * (1.0 - smoothstep(0.2, 0.6, texture2D(uPond, (vWp.xz + 4032.0) / 8064.0).r));   // no surf in a hollow behind the shore
  }
#endif
#ifdef SEA
  if (far < 4000.0) for (int i = 0; i < 4; i++) {           // surf at the foot of the stacks, which stand in deep water
    float d = length(vWp.xz - uStacks[i].xy) - uStacks[i].z; if (d < 26.0 && uStacks[i].z > 0.0) {
      vec4 s = textureGrad(uFroth, vWp.xz / 21.0 + 0.01 * uTime, gX / 21.0, gY / 21.0), t = textureGrad(uFroth, vWp.zx / 5.3 - 0.013 * uTime, gX.yx / 5.3, gY.yx / 5.3); float swash = 0.5 + 0.5 * sin(6.2832 * beat + 5.0 * s.g), m = (1.0 - smoothstep(1.0, 7.0 + 13.0 * s.g + 3.0 * swash, d)) * (0.6 + 0.4 * swash);
      foam = max(foam, smoothstep(0.85 - 0.75 * m, 1.35 - 0.75 * m, 0.55 * t.r + 0.45 * s.g + 0.25)); } }
#endif
#ifdef LAKE
  wet = smoothstep(-1.05 * uSwash, -0.25 * uSwash, depth) * (1.0 - smoothstep(0.25, 0.9, soft)); if (wet <= 0.0 && depth <= 0.0) discard;
  D = depth + 0.028 * sin(0.9 * uTime + 15.0 * texture2D(uFroth, vWp.xz / 60.0).g) * (1.0 - smoothstep(0.1, 0.5, depth)); pale = 1.0 - smoothstep(0.1, 2.2, depth);   // small waves lap at the shore
  float calm = mix(0.35, 1.25, smoothstep(0.25, 0.75, patches.g)) * smoothstep(-0.15, 1.6, depth);
  waves(uL3, TINY, uRough * 0.36 * calm); waves(uL0, SMALL, uRough * 0.58 * calm); waves(uL1, MIDDLE, uRough * 0.58 * calm); waves(uL2, LONG, uRough * 0.4 * calm);
#endif
#ifdef RIVER
  float age = vFlow.x - uTime, fall = vFlow.w, steep = clamp(fall * 1.3, 0.0, 0.42), over = abs(vFlow.y); show = smoothstep(0.0, 1.0, 1.5 * vWay.z - 0.5 * min(1.0, over * over / (vFlow.z * vFlow.z + 0.01))) * (1.0 - smoothstep(vFlow.z + 2.2, vFlow.z + 3.8, over));   /* into a lake or the sea it runs out as a tongue */ float sea = abs(vSea), own = 1.0 - sea; milk = vWay.w * own; vec2 right = vec2(-vWay.y, vWay.x);
#ifndef FROZEN
  wet = smoothstep(-1.05 * uSwash, -0.25 * uSwash, depth) * (1.0 - smoothstep(0.25, 0.9, soft)); 
  // The trough in the map is even; a river isn't. A slow pattern along its course makes pools and shallows, riffles where it falls, and for whoever
  // looks down on it from far away bars of gravel, now on one side and now on the other, so that the water is wide here and narrow there.
  vec2 course = vec2(vFlow.x / 240.0, vFlow.x / 97.0); float pool = texture2D(uFroth, vec2(course.y, 0.53 + 0.02 * vFlow.y / 5.0)).g;
  above = smoothstep(0.05, 0.17, v.y) * smoothstep(70.0, 190.0, far); riffle = smoothstep(0.42, 0.72, 1.0 - pool) * smoothstep(0.01, 0.04, fall) * own;
  if (above > 0.0) {
    float fine = log2(256.0 * max(length(gX), 0.4 * length(gY))); vec4 broad = textureLod(uFroth, vWp.xz / 9.0, fine - 3.17), n1 = textureLod(uFroth, vec2(course.x, 0.31), fine - 7.9), n2 = textureLod(uFroth, vec2(course.x + 0.37, 0.81), fine - 7.9);
    float side = vFlow.y / max(vFlow.z, 0.5) + 0.3 * (broad.g - 0.5) + 0.5 * (textureLod(uFroth, vWp.zx / 37.0, fine - 5.2).g - 0.5), e = 0.05 + 0.5 * fwidth(side), turn = n1.g - 0.5 + 0.35 * (n2.g - 0.5);
    bar = above * smoothstep(-e, e, side * sign(turn) - 1.2 + 1.15 * smoothstep(0.06, 0.4, abs(turn))) * smoothstep(-0.02, 0.05, depth);
    float dry = smoothstep(0.38, 0.64, (vFlow.y > 0.0 ? n2.g : 1.0 - n2.g) + 0.6 * (broad.g - 0.5)); bar = max(bar, above * (0.4 + 0.6 * dry) * smoothstep(-0.3 - 0.8 * dry, -0.1 - 0.5 * dry, depth + 0.3 * (broad.g - 0.5)) * (1.0 - smoothstep(0.02, 0.22, depth)));   // and dry gravel lies along the water, broad on one bank and next to none across from it: an even dark rim on both would look like a kerb
  }
  bar *= smoothstep(0.5, 1.0, own);   /* gone before the river is half sea: gravel one can see through is no gravel */ if ((wet <= 0.0 && depth <= 0.0 && bar <= 0.0) || show <= 0.0) discard;
  D = depth * mix(0.45 + 1.1 * pool, 1.0, sea); pale = 1.0 - smoothstep(0.05, mix(0.75, 9.0, sea), D);
  // long smooth tongues with rippled water between them; all of it drifts down with the current
  vec4 slow = texture2D(uFroth, vec2(age / 47.0, vFlow.y / 13.0)), quick = texture2D(uFroth, vec2(age / 19.0 + 0.3, vFlow.y / 6.5)); float tongue = smoothstep(0.36, 0.64, 0.6 * slow.g + 0.4 * quick.g), amp = (mix(0.012, 0.055, tongue) + steep) * smoothstep(-0.05, 0.4, depth);
  vec2 fX = dFdx(vFlow.xy), fY = dFdy(vFlow.xy), s4 = vec2(1.0 / 0.9, 1.0 / 1.3);
  vec4 r1 = texture2D(uRipple, vec2(age / 3.1, vFlow.y / 3.6)), r2 = texture2D(uRipple, vec2(age / 7.3 + 0.4, vFlow.y / 9.0 + 0.2)), r3 = texture2D(uRipple, vWp.xz / 7.7), r4 = vec4(0.0);
  if (far < 30.0) r4 = textureGrad(uRipple, vec2(age, vFlow.y) * s4, fX * s4, fY * s4) * (1.0 - smoothstep(8.0, 30.0, far));
  vec2 q = 0.62 * r1.xy + 0.55 * r2.xy; slope = amp * (q.x * vWay.xy + q.y * right) + 0.45 * amp * r3.xy + 0.4 * amp * (r4.x * vWay.xy + r4.y * right);
  lost = amp * amp * (0.38 * max(r1.z - dot(r1.xy, r1.xy), 0.0) + 0.3 * max(r2.z - dot(r2.xy, r2.xy), 0.0) + 0.2 * max(r3.z - dot(r3.xy, r3.xy), 0.0));
  lost = mix(lost, (vSea > 0.0 ? 2.9 : 0.67) * uRough * uRough, sea); slope -= fall * vWay.xy; crest = 0.8 * r4.a + 0.5 * r1.a;
  // Foam: threads drawn out by the current. On calm water a thin line winds along each bank and a few drift down the middle; where it falls
  // there is more and more of it, and in a steep beck it hangs behind the stones and drifts slower than the stream.
  if (far < 500.0 && (riffle > 0.02 || fall > 0.05)) {
    vec2 sa = vec2(1.0 / 5.3, 1.0 / 5.1), sb = vec2(1.0 / 1.7, 1.0 / 2.9); float wind = 1.5 * (quick.g - 0.5) + 2.2 * (slow.g - 0.5), bend = textureLod(uFroth, vec2(age / 31.0, 0.37), 0.0).g - 0.5, bank = (over - vFlow.z * (0.84 + 0.26 * bend)) / 0.55;
    vec4 f1 = textureGrad(uFroth, vec2(age, vFlow.y + wind) * sa, fX * sa, fY * sa), f2 = textureGrad(uFroth, vec2(age, vFlow.y + wind) * sb + 0.3, fX * sb, fY * sb);
    float thread = 0.5 * f1.a + 0.3 * f2.a + 0.2 * f2.r, amount = 0.36 * riffle * smoothstep(8.0, 45.0, far) * max(exp(-bank * bank) * smoothstep(0.3, 0.65, quick.g), 0.6 * smoothstep(0.5, 0.75, slow.g)) + 0.14 * smoothstep(0.012, 0.08, fall);   /* on calm water next to none: one thin line there looks like a scratch, and near by any does */
    foam = smoothstep(1.0 - amount, 1.32 - amount, thread) * (0.4 + 0.6 * f2.r) * 0.75 * smoothstep(0.08, 0.3, amount) * smoothstep(0.02, 0.12, depth) * (1.0 - smoothstep(260.0, 500.0, far));
  }
  float rapid = max(smoothstep(0.05, 0.2, fall), 0.62 * above * riffle), drop = smoothstep(0.42, 0.75, fall);
  if (rapid > 0.03) {
  vec2 sa = vec2(1.0 / 2.6, 1.0 / 2.9), sb = vec2(1.0 / 4.7, 1.0 / 1.9), sc = vec2(1.0 / 1.9, 1.0 / 2.6), sd = vec2(1.0 / 0.8, 1.0 / 1.5), se = vec2(1.0 / 3.3, 1.0 / 5.2), ride = vec2(vFlow.x - 0.3 * uTime, vFlow.y);
  vec4 f1 = vec4(0.0), f2 = vec4(0.0); if (drop > 0.0) { f1 = textureGrad(uFroth, vec2(age, vFlow.y) * sa, fX * sa, fY * sa); f2 = textureGrad(uFroth, vec2(age, vFlow.y) * sb + vec2(0.0, 0.5), fX * sb, fY * sb); }
  vec4 g1 = textureGrad(uFroth, ride * sc, fX * sc, fY * sc), g2 = textureGrad(uFroth, ride * sd + 0.4, fX * sd, fY * sd);
  float stand = smoothstep(0.30, 0.62, textureGrad(uFroth, vFlow.xy * se + 0.3, fX * se, fY * se).g), body = 0.5 * g1.a + 0.3 * g2.a + 0.2 * g2.r; float fine = log2(256.0 * max(length(gX), 0.4 * length(gY)));
  if (above > 0.0) stand = mix(stand, smoothstep(0.42, 0.68, 0.6 * textureLod(uFroth, vec2(vFlow.x / 83.0, vFlow.y / 31.0) + 0.3, fine - 5.5).g + 0.4 * textureLod(uFroth, vWp.xz / 41.0, fine - 5.3).g), above); milk = max(milk, 0.6 * rapid * (0.3 + 0.7 * stand));   // stand: the pools and steps, which stay where they are
  float streaks = mix(body, mix(f1.a, f2.a, 0.4) * 0.75 + 0.25 * f1.r, drop), white = mix(rapid * (0.34 + 0.62 * stand), 0.92, drop); dim = 1.0 - 0.45 * drop * (1.0 - smoothstep(0.25, 0.8, f2.a * 0.7 + f1.g * 0.3)); D = depth = mix(depth, max(depth, 0.7), drop);
  if (above > 0.0) { float s = 0.45 * textureLod(uFroth, vec2(age / 67.0, vFlow.y / 23.0), fine - 5.2).a + 0.3 * textureLod(uFroth, vWp.xz / 17.0, fine - 4.1).g + 0.25 * textureLod(uFroth, vWp.zx / 7.1 + 0.02 * age, fine - 2.8).r; streaks = mix(streaks, s, above * (1.0 - drop)); }   // from the air the lace is far too small, and what one sees of it would only show that it repeats
  foam = max(foam, smoothstep(1.0 - white, 1.5 - white, streaks) * (1.0 - 0.3 * above * (1.0 - drop))); show *= mix(1.0, 1.0 - smoothstep(vFlow.z - 0.4, vFlow.z + 0.9, abs(vFlow.y) + 2.6 * (f2.r - 0.4)), drop);
  }
  foam *= 1.0 - sea * (1.0 - smoothstep(0.1, 0.3, fall));
#endif
#endif
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y)), l = uSunDir; float rough = sqrt(lost + 0.0006), nv = max(dot(n, v), 0.03);
  float sun = aaSun(vWp) * smoothstep(-0.02, 0.05, l.y);
#ifdef FROZEN
  // the same ice as the ground draws on a frozen lake: dark and clear, white cracks, snow blown across it and lying along its banks
  float side = smoothstep(-0.02, 0.06, depth) * show; if (side <= 0.0) discard;
  vec4 c1 = texture2D(uFroth, vWp.xz / 31.0), c2 = texture2D(uFroth, vWp.zx / 9.0 + 0.3), c3 = texture2D(uFroth, vWp.xz / 97.0 + 0.6), c4 = texture2D(uFroth, vWp.zx / 2.3);
  float drift = smoothstep(0.52, 0.56, 0.42 * c3.g + 0.32 * c1.g + 0.17 * c2.g + 0.09 * c4.g + 0.22 * (1.0 - smoothstep(0.0, 0.5, depth))), line = max(0.9 * smoothstep(0.982, 1.0, c1.b), 0.6 * smoothstep(0.975, 1.0, c2.b)), fr = (0.03 + 0.6 * pow(1.0 - max(v.y, 0.0), 5.0)) * (1.0 - drift);
  vec3 ice = mix(mix(mix(vec3(0.035, 0.085, 0.115), vec3(0.13, 0.24, 0.29), 0.15 + 0.6 * c1.g), vec3(0.6, 0.7, 0.76), line * 0.75), vec3(0.76, 0.82, 0.88), drift);
  vec3 ic = aaLit(ice * (1.0 - fr), vec3(0.0, 1.0, 0.0), vWp, 1.0) + fr * aaSky(vec3(-v.x, max(v.y, 0.05), -v.z));
  gl_FragColor = vec4(aaOut(aaHaze(ic, vWp)).rgb * side, side); return;
#endif
  // how much it mirrors: rough water at a low angle mirrors less, which gives the sea its dark horizon (Bruneton 2010)
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(rough, 1.5));
#ifndef SEA
  F *= mix(0.45, 1.0, smoothstep(0.0, 0.2, depth));        // a film of water over stones is no mirror yet
#endif
  // What it mirrors: with the waves' tilt for the sky, with a small share of it for the land, whose edges would otherwise break into shards.
  // The waves that don't show there smear it instead.
  vec3 r = reflect(-v, normalize(vec3(-0.6 * slope.x, 1.0, -0.6 * slope.y))); r.y = abs(r.y) + 0.35 * rough; r = normalize(r); vec3 sky = aaSky(r), mirror = heaven(r, sky, rough);
  if (F > 0.046) {                                         // looking down into it you hardly see a mirror: no need to search
    // Ripples you can make out tilt the line of sight, and the image breaks into level dashes; those too fine to see spread it.
#ifdef SEA
    float near = off < -1.0 ? 1.0 - smoothstep(1800.0, 2600.0, far) : 0.0, share = 0.3;
#else
    float near = 1.0, share = mix(0.5, 0.24, smoothstep(12.0, 110.0, far));
#endif
    float smear = 0.012 + 1.8 * share * rough;
    if (near > 0.0) { vec3 k = reflect(-v, normalize(vec3(-share * slope.x, 1.0, -share * slope.y))); k.y = max(k.y, -0.3 * k.y); vec4 l = land(normalize(k), smear, sky); mirror = mix(mirror, l.rgb, l.a * near * smoothstep(0.046, 0.09, F)); }
  }
  // The sun or the moon in the waves: g, how many of the small waves are tilted just right (Cox and Munk). They shine one by one, as sparks:
  // many in the middle of the path, few along its edges, over a faint sheen.
  vec3 h = normalize(v + l); vec2 z = -h.xz / max(h.y, 0.05) - slope;
#ifdef SEA
  float s2 = lost + 0.006;
#else
  float s2 = lost + 0.004;
#endif
  float P = exp(-dot(z, z) / (2.0 * s2)) / (6.2832 * s2), hy = max(h.y, 0.3), g = 3.1416 * sun * (0.02 + 0.98 * pow(1.0 - max(dot(h, v), 0.0), 5.0)) * P / (4.0 * hy * hy * hy * hy * max(v.y, 0.12)); g = g / (1.2 + g);
  vec3 glint = vec3(0.0);
  if (g > 0.004) {                                         // the small waves of a spark's own size: from a tile whose finest ripples are always a few pixels wide here
    float k = log2(max(length(gX) * 70.0, 0.7)), k0 = exp2(floor(k)), mixed = k - floor(k); vec2 at = vWp.xz / k0 + 0.35 * uTime / sqrt(k0) * vec2(0.8, 0.6);
    vec2 fine = mix(textureLod(uRipple, at, 0.0).xy + textureLod(uRipple, at.yx * 1.31 - 0.2 * uTime / sqrt(k0), 0.0).yx, textureLod(uRipple, 0.5 * at, 0.0).xy + textureLod(uRipple, 0.655 * at.yx - 0.1 * uTime / sqrt(k0), 0.0).yx, mixed), miss = z - sqrt(s2) * fine; float w = s2 * (0.05 + 0.5 * g * g);
    float haze = smoothstep(30.0, 260.0, far); w *= 1.0 + 2.2 * haze;                                  // near you sparks; far off so many share a pixel that they are a soft, grainy light
    glint = uSunCol * (mix(1.1, 0.27, haze) * exp(-dot(miss, miss) / (2.0 * w)) * smoothstep(0.004, 0.05, g) + mix(0.16, 0.46, haze) * g * g) * exp(-far / 9000.0);
  }
  // the water itself: what light it sends back, and how much of the bed still shows
  vec3 body = uDeep, fade = uFade, thin = uPale;
#ifdef RIVER
  body = mix(body, vSea > 0.0 ? uSeaDeep : uLakeDeep, abs(vSea)); fade = mix(fade, vSea > 0.0 ? uSeaFade : uLakeFade, abs(vSea)); thin = mix(thin, vec3(0.045, 0.082, 0.074), abs(vSea));
#endif
  vec3 deep = mix(mix(body, thin, 0.75 * pale), uMilkDeep, milk), T = exp(-mix(fade, uMilkFade, milk) * max(D, 0.0) * slant), light = uSkyCol + uSunCol * max(l.y, 0.0) * sun;
  float clear = dot(T, vec3(0.3, 0.5, 0.2)), a = 1.0 - (1.0 - F) * clear;
  vec3 c = F * mirror + (1.0 - F) * deep * light * (1.0 - T) + glint; a = max(a, min(1.0, dot(glint, vec3(0.3, 0.5, 0.2)))); c /= max(a, 0.02);
  if (foam > 0.0) c = mix(c, aaLit(vec3(0.8, 0.84, 0.86) * dim, normalize(vec3(-slope.x * 0.5, 1.0, -slope.y * 0.5)), vWp, 1.0), foam); a = max(a, foam * 0.96);
  // the sun through the ripples, dancing on a shallow bed
  float dance = 0.0; if (far < 45.0 && D < 6.0) { float net = min(textureGrad(uFroth, vWp.xz / 2.1 + 0.3 * slope + vec2(0.031, 0.019) * uTime, gX / 2.1, gY / 2.1).b, textureGrad(uFroth, vWp.zx / 1.8 - vec2(0.026, 0.035) * uTime, gX.yx / 1.8, gY.yx / 1.8).b); dance = net * net * net * smoothstep(0.03, 0.25, D) * clear * clear * sun * max(l.y, 0.0) * (1.0 - smoothstep(8.0, 45.0, far)) * (1.0 - milk); }
  // The shore above it is dark and wet, further from afar than one can see. On the sea it begins softly, over the first 14 cm of depth. On still and
  // running water its skin begins at once. (No bright line along it: any looks drawn with chalk.)
#ifdef SEA
  float edge = smoothstep(0.0, max(0.14, soft), D), film = 0.42 * wet * (1.0 - smoothstep(0.06, 0.2, soft));
#else
  float edge = smoothstep(0.0, max(0.022, 1.3 * soft), depth), film = 0.16 * wet * (1.0 - smoothstep(0.05, 0.16, soft));   // thin: ground.js darkens this bank as well, and both in full make a band of smoke
#endif
  if (edge < 1.0) { c = mix(vec3(0.004) + (0.02 + 0.5 * pow(1.0 - max(v.y, 0.0), 5.0)) * aaSky(vec3(-v.x, max(v.y, 0.05), -v.z)), c, edge); a = mix(film, a, edge); }
  if (bar > 0.0) {                                         // gravel and wet stones
    vec4 s = textureGrad(uFroth, vWp.xz / 23.0 + 0.4, gX / 23.0, gY / 23.0); vec3 stones = aaLit(vec3(0.225, 0.205, 0.17) * (0.45 + 0.75 * s.g + 0.35 * textureGrad(uFroth, vWp.zx / 4.7, gX.yx / 4.7, gY.yx / 4.7).r), vec3(0.0, 1.0, 0.0), vWp, 1.0);
    c = mix(c, stones, bar); a = mix(a, 1.0, bar); }
  c = aaHaze(c, vWp);
#ifdef SEA
  c = mix(c, aaSky(vec3(-v.x, 0.02, -v.z)), smoothstep(13000.0, 26000.0, far));
#endif
  a *= show; gl_FragColor = vec4(aaOut(c).rgb * a + vec3(0.13, 0.14, 0.11) * uSunCol * dance * edge * show * (1.0 - a) * 0.6, a) * (part / max(1.0 - a * (1.0 - part), 0.001));
}`;

// The small land in the light of the hour, for the mirror: drawn again now and then, so that a mirrored line of sight reads each colour once
const LIT_F = `uniform highp sampler2D uBare, uHigh; ${LIGHT_GLSL}
float at(ivec2 i) { return texelFetch(uHigh, clamp(i, ivec2(0), textureSize(uHigh, 0) - 1), 0).r; }
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(uBare, i, 0); vec3 p = vec3(gl_FragCoord.x * 16.0 - 4032.0, at(i), gl_FragCoord.y * 16.0 - 4032.0);
  vec3 n = vec3(at(i - ivec2(1, 0)) - at(i + ivec2(1, 0)), 32.0, at(i - ivec2(0, 1)) - at(i + ivec2(0, 1))); n.xz *= 1.0 + 3.0 * smoothstep(16.0, 58.0, length(n.xz)); n = normalize(n);   // the small land has made slopes of the cliffs: stand them up again
  float sun = 1.0; if (uShadeOn > 0.5) sun = smoothstep(-14.0, 14.0, p.y - textureLod(uShade, (p.xz + 4032.0) / 8064.0, 0.0).r);
  gl_FragColor = vec4(c.rgb * (uSunCol * max(dot(n, uSunDir), 0.0) * sun + aaSoft(n)) * c.a, c.a);
}`;

// ---- the part
export function create(ctx) {
  const { land, light, world, state, renderer } = ctx, geo = world.geometry ?? {}, group = new THREE.Group(), trash = [], keep = (o) => { trash.push(o); return o; };
  const top = keep(ctx.heightsTexture ??= Object.assign(new THREE.DataTexture(land.top, land.n, land.n, THREE.RedFormat, THREE.FloatType), { needsUpdate: true }));   // the same copy as ground.js: whoever comes first makes it
  const pond = keep(new THREE.DataTexture(geo.sea?.length ? ponds(land) : new Uint8Array(1), geo.sea?.length ? 1008 : 1, geo.sea?.length ? 1008 : 1, THREE.RedFormat)); pond.magFilter = pond.minFilter = THREE.LinearFilter; pond.unpackAlignment = 1; pond.needsUpdate = true;
  const half = (list) => list.map((m) => { const data = new Uint16Array(m.data.length); for (let i = 0; i < data.length; i++) data[i] = THREE.DataUtils.toHalfFloat(m.data[i]); return { width: m.width, height: m.height, data }; }), levels = half(rippleTile()), lands = farLand(land, world, ctx.cover), hills = half(lands), rimmed = rims(lands, land, world), sharp = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
  const ripple = keep(new THREE.DataTexture(levels[0].data, N, N, THREE.RGBAFormat, THREE.HalfFloatType)), froth = keep(new THREE.DataTexture(frothTile(), N, N)); ripple.mipmaps = levels; froth.generateMipmaps = true;
  const S = lands[0].width, bare = keep(new THREE.DataTexture(Uint16Array.from(hills[0].data, (v, i) => i % 4 === 3 ? THREE.DataUtils.toHalfFloat(lands.side[i >> 2]) : v), S, S, THREE.RGBAFormat, THREE.HalfFloatType)); bare.needsUpdate = true;
  const sheets = [offshore(land, world)]; for (let n = S >> 1, w = S; n >= 1; w = n, n >>= 1) { const s = sheets.at(-1), e = new Float32Array(n * n); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const i = 2 * r * w + 2 * c; e[r * n + c] = Math.min(s[i], s[i + 1], s[i + w], s[i + w + 1]); } sheets.push(e); }
  const only = hills.map((m, k) => ({ width: m.width, height: m.height, data: Uint16Array.from({ length: m.width * m.height * 2 }, (_, i) => i & 1 ? THREE.DataUtils.toHalfFloat(sheets[k][i >> 1]) : m.data[i * 2 + 3]) })), tall = keep(new THREE.DataTexture(only[0].data, S, S, THREE.RGFormat, THREE.HalfFloatType)); tall.mipmaps = only; tall.magFilter = THREE.LinearFilter; tall.minFilter = THREE.LinearMipmapLinearFilter; tall.unpackAlignment = 1; tall.needsUpdate = true;   // read many times for every mirrored line of sight: two numbers are quicker
  for (const t of [ripple, froth]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = t === froth ? Math.min(4, sharp) : sharp; t.needsUpdate = true; }
  const lit = keep(new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })), room = new THREE.Scene(), flat = new THREE.Camera(), sheet = keep(new THREE.BufferGeometry()); sheet.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const around = keep(new THREE.DataTexture(rimmed.data, rimmed.width, rimmed.height, THREE.RedFormat)); around.magFilter = around.minFilter = THREE.LinearFilter; around.unpackAlignment = 1; around.needsUpdate = true;
  const u = (value) => ({ value }), rgb = (r, g, b) => u(new THREE.Vector3(r, g, b)), L = [u(new THREE.Vector4(1, 0, 0, 0)), u(new THREE.Vector4(1, 0, 0.3, 0.6)), u(new THREE.Vector4(1, 0, 0.7, 0.2)), u(new THREE.Vector4(1, 0, 0.1, 0.4)), u(new THREE.Vector4(1, 0, 0.5, 0.8))];
  const LAKE = [[0.021, 0.036, 0.034], [1.0, 0.62, 0.7]], BROOK = [[0.021, 0.049, 0.043], [4.6, 2.9, 3.5]], SEA = [[0.007, 0.0175, 0.0225], [0.95, 0.55, 0.5]], MILK = [[0.15, 0.215, 0.215], [7.5, 6.2, 5.8]], blend = (a, b, m) => a.map((q, i) => q + (b[i] - q) * m);
  const all = { ...light.U, uTop: u(top), uRipple: u(ripple), uFroth: u(froth), uFar: u(lit.texture), uHigh: u(tall), uRim: u(around), uPeak: u(land.top.reduce((m, h) => Math.max(m, h), 0) + 12), uL0: L[0], uL1: L[1], uL2: L[2], uL3: L[3], uL4: L[4], uCut: u(1e9), uPond: u(pond), uStacks: u([0, 1, 2, 3].map((i) => { const f = (ctx.layout?.features ?? []).filter((q) => q.kind === 'stack' && (q.base ?? 0) < 5)[i]; return f ? new THREE.Vector4(f.x, -f.y, f.r * 0.94, 0) : new THREE.Vector4(0, 0, -1, 0); })), uClouds: ctx.parts?.sky?.mirror ?? u(keep(Object.assign(new THREE.DataTexture(new Uint8Array(4), 1, 1), { needsUpdate: true }))), uMilkDeep: rgb(...MILK[0]), uMilkFade: rgb(...MILK[1]), uSeaDeep: rgb(...SEA[0]), uSeaFade: rgb(...SEA[1]), uLakeDeep: rgb(...LAKE[0]), uLakeFade: rgb(...LAKE[1]) };
  { const m = new THREE.Mesh(sheet, keep(new THREE.ShaderMaterial({ name: 'land for the mirror', uniforms: { ...light.U, uBare: u(bare), uHigh: u(tall) }, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: LIT_F, blending: THREE.NoBlending, depthTest: false, depthWrite: false }))); m.frustumCulled = false; room.add(m); }
  const lakeRough = u(0.07), seaRough = u(0.14), PALE = { SEA: [0.045, 0.082, 0.074], LAKE: [0.045, 0.082, 0.074], RIVER: [0.075, 0.112, 0.09] }, SWASH = { SEA: 0.3, LAKE: 0.2, RIVER: 0.07 };   // SWASH: how high above its level each wets the shore
  const paint = (kind, [deep, fade], rough, extra = {}) => keep(new THREE.ShaderMaterial({ name: `water ${kind.toLowerCase()}`, transparent: true, depthWrite: false, premultipliedAlpha: true, defines: { [kind]: 1, SMALL: SIZE[0].toFixed(1), MIDDLE: SIZE[1].toFixed(1), LONG: SIZE[2].toFixed(1), TINY: SIZE[3].toFixed(1), BROAD: SIZE[4].toFixed(1), FIRST: kind === 'RIVER' ? '20.0' : '10.0', GROW: { LAKE: '0.27', RIVER: '0.5', SEA: '0.36' }[kind], STEPS: { LAKE: 13, RIVER: 8, SEA: 8 }[kind], ...extra }, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...all, uDeep: rgb(...deep), uFade: rgb(...fade), uPale: rgb(...PALE[kind]), uRough: rough, uLift: u(0), uSwash: u(SWASH[kind]) } }));
  // walk.js draws far things, then near things. Clear water drawn in both would be twice as dark in the strip they share.
  const add = (geometry, material, order) => { const m = new THREE.Mesh(keep(geometry), material); m.renderOrder = order; m.matrixAutoUpdate = false; m.onBeforeRender = (r, s, camera) => { all.uCut.value = camera.far < 1000 ? camera.far - 0.5 : 1e9; }; group.add(m); return m; };
  const milk = milkOf(geo), lakes = [];
  let sea = null;
  if (geo.sea?.length) {
    const R = [3, 8, 16, 28, 45, 70, 105, 150, 210, 290, 400, 560, 800, 1150, 1700, 2500, 3800, 6000, 9500, 15000, 22000, SEA_R], Q = 72, pos = [0, 0, 0], idx = [];
    R.forEach((r, i) => { for (let k = 0; k < Q; k++) { const a = TAU * k / Q; pos.push(r * Math.cos(a), 0, r * Math.sin(a)); const p = 1 + i * Q + k, q = 1 + i * Q + (k + 1) % Q; if (!i) idx.push(0, q, p); else idx.push(p - Q, q - Q, p, q - Q, q, p); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); sea = add(g, paint('SEA', SEA, seaRough), -3); sea.frustumCulled = false;
  }
  for (const l of geo.lakes ?? []) {
    if (l.frozen) continue; const o = growOutline(l.polygon, SHORE_M), m = milk.get(l) ?? 0, pos = new Float32Array(o.length * 3), box = [1e9, -1e9, 1e9, -1e9]; if (o.length < 3) continue;
    o.forEach((p, i) => { pos[i * 3] = p[0]; pos[i * 3 + 1] = l.surface; pos[i * 3 + 2] = -p[1]; box[0] = Math.min(box[0], p[0]); box[1] = Math.max(box[1], p[0]); box[2] = Math.min(box[2], p[1]); box[3] = Math.max(box[3], p[1]); });
    const g = new THREE.BufferGeometry(), idx = THREE.ShapeUtils.triangulateShape(o.map((p) => new THREE.Vector2(p[0], p[1])), []).flatMap(([a, b, c]) => (o[b][0] - o[a][0]) * (o[c][1] - o[a][1]) - (o[b][1] - o[a][1]) * (o[c][0] - o[a][0]) > 0 ? [a, b, c] : [a, c, b]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeBoundingSphere(); const mat = paint('LAKE', [blend(LAKE[0], MILK[0], 0.45 * m), blend(LAKE[1], MILK[1], 0.6 * m)], lakeRough); add(g, mat, -2); lakes.push({ box, lift: mat.uniforms.uLift });
  }
  const runs = (geo.rivers ?? []).map((r) => ({ rows: riverRows(r, geo, land.base), milk: milk.get(r) ?? 0, frozen: !!r.frozen })).filter((r) => r.rows.length > 1);
  if (geo.sea?.length) for (const { rows } of runs) if (rows.tail?.kind === 'sea') {   // no surf in a river's mouth: over the flat bed there the breakers are scribbles
    const P = pond.image.data, e = rows.at(-1), way = rows.slice(-30).map((o) => [o.x, o.y, o.hw + 20]); for (let q = 1; q < 6; q++) way.push([e.x + e.dx * 9 * q, e.y + e.dy * 9 * q, e.hw + 20 - 2 * q]);
    for (const [x, y, R] of way) for (let j = Math.floor((HALF_M - y - R) / 8); j <= (HALF_M - y + R) / 8; j++) for (let i = Math.floor((x + HALF_M - R) / 8); i <= (x + HALF_M + R) / 8; i++) if (i >= 0 && j >= 0 && i < 1008 && j < 1008) P[j * 1008 + i] = Math.max(P[j * 1008 + i], 255 * ease((R - dist(i * 8 + 4 - HALF_M, HALF_M - j * 8 - 4, x, y)) / 12));
  }
  for (const frozen of [false, true]) {
    const some = runs.filter((r) => r.frozen === frozen); if (!some.length) continue; const m = riverMesh(some), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.position, 3)); g.setAttribute('flow', new THREE.BufferAttribute(m.flow, 4)); g.setAttribute('way', new THREE.BufferAttribute(m.way, 4)); g.setAttribute('mouth', new THREE.BufferAttribute(m.mouth, 1)); g.setIndex(new THREE.BufferAttribute(m.index, 1));
    add(g, paint('RIVER', BROOK, lakeRough, frozen ? { FROZEN: 1 } : {}), -1).frustumCulled = false;
  }
  // Stones, reeds and the foam behind the stones. Only what stands near you is handed to the graphics card: chosen anew every 15 metres
  const some = shallows(land, geo, runs, ctx.layout?.trails), solids = solidsOf(some.stones), fill = (g, name, size, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a.array; };
  const picked = (base, n) => { const g = keep(new THREE.InstancedBufferGeometry()); g.setAttribute('position', base.attributes.position); if (base.index) g.setIndex(base.index); for (const k of ['uv', 'normal']) if (base.attributes[k]) g.setAttribute(k, base.attributes[k]); g.instanceCount = 0; return g; };
  const put = (g, material, order = 0) => { const m = new THREE.Mesh(g, keep(material)); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = order; m.visible = false; group.add(m); return m; };
  const STONES = 700, REEDS = 3600, WAKES = 160, rocks = picked(boulder()), sAt = fill(rocks, 'at', 4, STONES), sLook = fill(rocks, 'look', 4, STONES), sWet = fill(rocks, 'wet', 4, STONES), cross = new THREE.BufferGeometry(), trail = new THREE.BufferGeometry();
  cross.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5], 3)); cross.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 1, 1, 1], 2)); cross.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 3)); cross.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  trail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 1, 0, -1, 1, 0, 1, 0, 0, 1], 3)); trail.setIndex([0, 2, 1, 0, 3, 2]);
  const tufts = picked(cross), rAt = fill(tufts, 'at', 4, REEDS), rLook = fill(tufts, 'look', 4, REEDS), wakes = picked(trail), wAt = fill(wakes, 'at', 4, WAKES), wLook = fill(wakes, 'look', 4, WAKES), wRun = fill(wakes, 'run', 4, WAKES);
  const reed = keep(new THREE.DataTexture(reedTile(), 128, 128)); reed.magFilter = THREE.LinearFilter; reed.minFilter = THREE.LinearMipmapLinearFilter; reed.generateMipmaps = true; reed.anisotropy = sharp; reed.needsUpdate = true;
  const rockMesh = put(rocks, new THREE.ShaderMaterial({ name: 'water stones', uniforms: { ...light.U, uFroth: u(froth) }, vertexShader: STONE_V, fragmentShader: STONE_F })), reedMesh = put(tufts, new THREE.ShaderMaterial({ name: 'water reeds', uniforms: { ...light.U, uReed: u(reed) }, vertexShader: REED_V, fragmentShader: REED_F, side: THREE.DoubleSide, alphaToCoverage: true }));
  const wakeMesh = put(wakes, new THREE.ShaderMaterial({ name: 'water wakes', uniforms: { ...light.U, uFroth: u(froth) }, vertexShader: WAKE_V, fragmentShader: WAKE_F, transparent: true, premultipliedAlpha: true, depthWrite: false }), 1);
  function pick(x, y) {
    let n = 0, w = 0, r = 0; const near = (a, m) => { const dx = a[0] - x, dy = a[1] - y; return dx * dx + dy * dy < m * m; };
    for (const a of some.stones) { if (n >= STONES || !near(a, 345)) continue; const i = n++ * 4; sAt[i] = a[0]; sAt[i + 1] = a[2] + a[4] * 0.42; sAt[i + 2] = -a[1]; sAt[i + 3] = a[3]; sLook[i] = a[6]; sLook[i + 1] = a[7]; sLook[i + 2] = a[8]; sLook[i + 3] = a[5]; sWet[i] = a[4] * 0.62; sWet[i + 1] = a[9]; sWet[i + 2] = a[10];
      if (a[13] && w < WAKES && near(a, 165)) { const j = w++ * 4; wAt[j] = a[0]; wAt[j + 1] = a[10] + SWASH.RIVER + 0.012; wAt[j + 2] = -a[1]; wAt[j + 3] = a[3]; wLook[j] = a[5]; wRun[j] = a[11]; wRun[j + 1] = -a[12]; wRun[j + 2] = a[13]; wRun[j + 3] = 1.2 + 1.5 * a[13] + 1.4 * a[3]; } }
    for (const a of some.reeds) { if (r >= REEDS) break; if (!near(a, 1500)) continue; const i = r++ * 4; rAt[i] = a[0]; rAt[i + 1] = a[2]; rAt[i + 2] = -a[1]; rAt[i + 3] = a[3]; rLook[i] = a[4]; rLook[i + 1] = a[5]; rLook[i + 2] = a[6]; }
    for (const [g, m, k] of [[rocks, rockMesh, n], [tufts, reedMesh, r], [wakes, wakeMesh, w]]) { g.instanceCount = k; m.visible = k > 0; for (const id of ['at', 'look', 'wet', 'run']) if (g.attributes[id]) { g.attributes[id].clearUpdateRanges(); g.attributes[id].addUpdateRange(0, k * 4); g.attributes[id].needsUpdate = true; } }
  }
  let px = 1e9, py = 1e9, turns = 0, lastLit = 1e9;
  // The waves run with the wind. When it turns, they turn round the place where you stand, so nothing ever jumps.
  const TURN = [0.5, -0.35, 0.1, -0.15, 0.85], PACE = [0.7, 1.5, 3.2, 0.42, 2.5]; let angle = null, sx = 1e9, sy = 1e9;
  function update(s) {
    const w = light.U.uWind.value, aim = Math.atan2(w.y, w.x), x = s.x, z = -s.y, old = angle, dt = s.dt || 0;
    if (angle === null) angle = aim; else { let d = (aim - angle) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; angle += clamp(d, -0.03 * dt, 0.03 * dt); }
    for (let i = 0; i < 5; i++) {
      const q = L[i].value; if (angle === old) { const t = q.z - PACE[i] * dt / SIZE[i]; q.z = t - Math.floor(t); continue; }
      const a = angle + TURN[i], c = Math.cos(a), n = Math.sin(a), m = SIZE[i]; let p = q.z, r = q.w;
      if (old !== null) { p += (x * (q.x - c) + z * (q.y - n)) / m; r += (x * (n - q.y) + z * (q.x - c)) / m; }
      p -= PACE[i] * dt / m; q.set(c, n, p - Math.floor(p), r - Math.floor(r));
    }
    const steep = Math.sqrt(0.003 + 0.0045 * Math.min(18, w.z * (0.8 + 0.5 * w.w))), k = Math.min(1, old === null ? 1 : dt / 4); lakeRough.value += (0.55 * steep - lakeRough.value) * k; seaRough.value += (steep - seaRough.value) * k;
    if (Math.abs(s.x - px) + Math.abs(s.y - py) > 15) { px = s.x; py = s.y; pick(px, py); }
    if (sea) { sea.matrix.makeTranslation(x, 0, z); sea.matrixWorldNeedsUpdate = true; }
    if (Math.abs(s.x - sx) < 1 && Math.abs(s.y - sy) < 1) return; sx = s.x; sy = s.y;   // how far each lake is changes slowly
    for (const l of lakes) { const b = l.box, dx = Math.max(b[0] - s.x, 0, s.x - b[1]), dy = Math.max(b[2] - s.y, 0, s.y - b[3]), d = Math.sqrt(dx * dx + dy * dy); l.lift.value = 1.5 * ease((d - 60) / 900) + 0.0008 * Math.max(0, d - 60); }
  }
  // The small lit land that the water mirrors is drawn last, when weather and eye have set the light of this picture
  function late(s) {
    const now = (s.days ?? 0) * 24 + (s.hour ?? 0); if (typeof renderer?.setRenderTarget !== 'function' || (turns++ % 15 && Math.abs(now - lastLit) <= 0.05)) return;
    lastLit = now; const was = renderer.getRenderTarget(); renderer.setRenderTarget(lit); renderer.render(room, flat); renderer.setRenderTarget(was);
  }
  update(state);
  return { object: group, solids, update, late, settled: () => true, dispose() { for (const o of trash) o.dispose(); trash.length = 0; } };
}

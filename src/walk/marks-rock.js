// Rocks to steer by: ten things geology makes, each its own silhouette. Pure sums, no DOM, no three.js: the same seed gives
// the same rock in Node, in the page and in the worker (the last lines: marks.js lets this file build shapes off the main thread).
// How: a rock is a function that says how far a point is from its surface (negative inside), put together from flat-faced
// chunks. contour() turns that into a mesh that keeps flat faces flat and edges sharp, reduce() takes the triangles out where
// they say least. The far shape is the near one with fewer triangles, so the outline is the same.
// Axes are three.js's: x east, y up, z south, the foot at 0, the front faces north (-z). Metres; colours linear.
import { hash } from '../gen/noise.js';

export const NEAR_TRIS = 8800, FAR_TRIS = 480;
const PI2 = Math.PI * 2, RAD = Math.PI / 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, st = (a, b, v) => { const t = (v - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], times = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
// what the shader draws up close (marks.js): the numbers are its own
export const LOOK = { granite: 0, bedded: 1, dark: 2, ice: 3, quartz: 4, wood: 5, plain: 6, leaf: 7, snow: 8 };

// ---- chance and noise ----
export function dice(seed) { let k = 0; const rnd = () => hash(++k, 77, seed), span = (a, b) => a + (b - a) * rnd(); return { rnd, span, side: () => (rnd() < 0.5 ? -1 : 1), spot: () => [span(0, 900), span(0, 900), span(0, 900)] }; }
const LAT = (() => { const t = new Float32Array(32768); for (let i = 0; i < 32768; i++) t[i] = hash(i & 1023, i >> 10, 4711) * 2 - 1; return t; })();
function n3(x, y, z) {                                               // -1..1, smooth, one bump a unit
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let u = x - ix, v = y - iy, w = z - iz; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const a = ix & 31, d = (ix + 1) & 31, b = (iy & 31) << 5, e = ((iy + 1) & 31) << 5, c = (iz & 31) << 10, f = ((iz + 1) & 31) << 10, A = LAT[a | b | c], B = LAT[d | b | c], C = LAT[a | e | c], D = LAT[d | e | c], E = LAT[a | b | f], F = LAT[d | b | f], G = LAT[a | e | f], H = LAT[d | e | f];
  const p = A + (B - A) * u, q = C + (D - C) * u, r = E + (F - E) * u, s = G + (H - G) * u, m = p + (q - p) * v; return m + (r + (s - r) * v - m) * w;
}

// ---- solids: (x, y, z) => metres to the surface, negative inside ----
const smax = (a, b, k) => { const h = k - Math.abs(a - b); return (a > b ? a : b) + (h > 0 ? h * h / (4 * k) : 0); }, smin = (a, b, k) => -smax(-a, -b, k);
const union = (...F) => (x, y, z) => { let d = Infinity; for (let i = 0; i < F.length; i++) { const e = F[i](x, y, z); if (e < d) d = e; } return d; };
const turned = (yaw, pitch, roll) => {                               // three axes: turned clockwise seen from above, then tipped forward, then to the side
  const a = -yaw * RAD, b = pitch * RAD, c = roll * RAD, sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), sc = Math.sin(c), cc = Math.cos(c), R = ([x, y, z]) => { const x1 = x * cc - y * sc, y1 = x * sc + y * cc, y2 = y1 * cb - z * sb, z2 = y1 * sb + z * cb; return [x1 * ca + z2 * sa, y2, -x1 * sa + z2 * ca]; }; return R;
};
// A chunk: a box with its faces a little askew and its edges and corners knocked off by flat planes. bite: how deep, against its
// thinnest side. worn: how round its edges are, in m. foot: it stands in the ground, so it widens downwards and nothing is knocked off
// from below: nobody sees its underside. more: [nx, ny, nz, d], further planes in its own axes
function chunk(q, { at, half, yaw = 0, pitch = 0, roll = 0, skew = 0.07, chips = 10, bite = 0.3, worn = 0, foot = false, more = [] }) {
  const R = turned(yaw, pitch, roll), [a, b, c] = half, P = [], put = (n, d) => { const l = Math.hypot(...n), m = R([n[0] / l, n[1] / l, n[2] / l]); P.push(m[0], m[1], m[2], d / l); }, thin = Math.min(a, b, c), j = () => q.span(-skew, skew), in_ = () => { const v = j(); return foot ? Math.abs(v) + 0.08 : v; };
  put([1, in_(), j()], a); put([-1, in_(), j()], a); put([j(), 1, j()], b); put([j(), -1, j()], b); put([j(), in_(), 1], c); put([j(), in_(), -1], c);
  for (let i = 0; i < chips; i++) {
    const s = [q.side(), q.side(), q.side()]; if (i % 5 < 3) s[i % 3] = 0; if (foot) s[1] = Math.abs(s[1]); const n = s.map((v, k) => v * q.span(0.45, 1) * (k === 1 ? 1.15 : 1)), l = Math.hypot(...n), top = (Math.abs(n[0]) * a + Math.abs(n[1]) * b + Math.abs(n[2]) * c) / l; put(n, (top - thin * bite * q.span(0.35, 1.25)) * l);
  }
  for (const [x, y, z, d] of more) put([x, y, z], d);
  const [cx, cy, cz] = at, N = P.length, W = new Float64Array(P), reach = Math.hypot(a, b, c) * (1 + skew), near2 = (reach * 1.4 + 0.5) ** 2;
  return (x, y, z) => {
    const dx = x - cx, dy = y - cy, dz = z - cz, r2 = dx * dx + dy * dy + dz * dz; if (r2 > near2) return Math.sqrt(r2) - reach; let m = W[0] * dx + W[1] * dy + W[2] * dz - W[3];
    if (worn > 0) for (let i = 4; i < N; i += 4) { const d = W[i] * dx + W[i + 1] * dy + W[i + 2] * dz - W[i + 3], h = worn - Math.abs(d - m); m = (d > m ? d : m) + (h > 0 ? h * h / (4 * worn) : 0); } else for (let i = 4; i < N; i += 4) { const d = W[i] * dx + W[i + 1] * dy + W[i + 2] * dz - W[i + 3]; if (d > m) m = d; }
    return m;
  };
}
// Weather: slow swells, and flat chips of about `size` m, each tipped its own way, with a step to the next
function rough(q, f, { swell = 0, wide = 3, chip = 0, size = 1 }) {
  const o = q.spot(), k = 1 / wide, g = 1 / size, seed = 1 + Math.floor(q.rnd() * 1e6), most = swell * 1.4 + chip * 1.3;
  return (x, y, z) => {
    let d = f(x, y, z); if (d > most * 2 + 0.05 || d < -most * 2 - 0.05) return d;
    if (swell) d += swell * (0.7 * n3(x * k + o[0], y * k + o[1], z * k + o[2]) + 0.35 * n3(x * k * 2.7 + o[1], y * k * 2.7 + o[2], z * k * 2.7 + o[0]));
    if (chip) {
      const px = x * g + 0.35 * n3(x * k + o[2], y * k + o[0], z * k), py = y * g * 1.25, pz = z * g, ix = Math.floor(px - 0.5), iy = Math.floor(py - 0.5), iz = Math.floor(pz - 0.5); let best = 9, bx = 0, by = 0, bz = 0, id = 0;
      for (let i = 0; i < 8; i++) { const a = ix + (i & 1), b = iy + ((i >> 1) & 1), c = iz + (i >> 2), h = LAT[(a * 7 + b * 131 + c * 1277 + seed) & 32767], l = LAT[(a * 337 + b * 17 + c * 91 + seed * 3) & 32767], m = LAT[(a * 53 + b * 709 + c * 5 + seed * 7) & 32767], ex = px - a - 0.5 - 0.3 * h, ey = py - b - 0.5 - 0.3 * l, ez = pz - c - 0.5 - 0.3 * m, e = ex * ex + ey * ey + ez * ez; if (e < best) { best = e; bx = ex; by = ey; bz = ez; id = (a * 193 + b * 389 + c * 769 + seed) & 32767; } }
      d += chip * (1.35 * (LAT[id] * bx + LAT[(id + 911) & 32767] * by + LAT[(id + 1823) & 32767] * bz) + 0.22 * LAT[(id + 2741) & 32767]);
    }
    return d;
  };
}

// ---- from a solid to triangles ----
// One point in every cell the surface runs through, where the faces in that cell meet; four of them around each crossed edge
export function contour(f, [x0, y0, z0, x1, y1, z1], cell) {
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1, sy = nx, sz = nx * ny, V = new Float32Array(sz * nz), B = 4, safe = 4.2 * cell;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {        // most of the box is far from the surface: one look for 4 x 4 x 4 points
    const d = f(x0 + (i + 1.5) * cell, y0 + (j + 1.5) * cell, z0 + (k + 1.5) * cell), skip = Math.abs(d) > safe, K = Math.min(nz, k + B), J = Math.min(ny, j + B), I = Math.min(nx, i + B);
    for (let c = k; c < K; c++) for (let b = j; b < J; b++) for (let a = i, o = c * sz + b * sy + i; a < I; a++, o++) V[o] = skip ? d : f(x0 + a * cell, y0 + b * cell, z0 + c * cell);
  }
  const at = new Int32Array(V.length).fill(-1), S = [], cells = [], quads = [], step = [1, sy, sz], e = cell * 0.03, P = [0, 0, 0];
  const cellOf = (o) => { let id = at[o]; if (id < 0) { id = at[o] = cells.length; cells.push(o); for (let i = 0; i < 13; i++) S.push(0); } return id; };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1, o = k * sz + j * sy + 1; i < nx - 1; i++, o++) for (let ax = 0; ax < 3; ax++) {
    const a = V[o], b = V[o + step[ax]]; if (a < 0 === b < 0) continue;
    P[0] = x0 + i * cell; P[1] = y0 + j * cell; P[2] = z0 + k * cell; const base = P[ax]; let t = a / (a - b), lo = 0, hi = 1, fl = a, fh = b;
    for (let r = 0; r < 2; r++) { P[ax] = base + t * cell; const v = f(P[0], P[1], P[2]); if (v < 0 === a < 0) { lo = t; fl = v; } else { hi = t; fh = v; } t = lo + (hi - lo) * clamp(fl / (fl - fh), 0.05, 0.95); } P[ax] = base + t * cell;
    const [x, y, z] = P, v0 = f(x, y, z); let gx = f(x + e, y, z) - v0, gy = f(x, y + e, z) - v0, gz = f(x, y, z + e) - v0; const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; gx /= l; gy /= l; gz /= l;
    const u = step[(ax + 1) % 3], w = step[(ax + 2) % 3], Q = [cellOf(o - u - w), cellOf(o - w), cellOf(o), cellOf(o - u)], D = gx * x + gy * y + gz * z;
    for (const id of Q) { const s = id * 13; S[s] += gx * gx; S[s + 1] += gx * gy; S[s + 2] += gx * gz; S[s + 3] += gy * gy; S[s + 4] += gy * gz; S[s + 5] += gz * gz; S[s + 6] += gx * D; S[s + 7] += gy * D; S[s + 8] += gz * D; S[s + 9] += x; S[s + 10] += y; S[s + 11] += z; S[s + 12]++; }
    quads.push(a < 0 ? Q : [Q[3], Q[2], Q[1], Q[0]], [gx, gy, gz]);
  }
  const pos = new Float64Array(cells.length * 3), out = [];
  cells.forEach((o, id) => {                                          // the point nearest to all the faces, held a little towards their middle
    const s = id * 13, n = S[s + 12], mx = S[s + 9] / n, my = S[s + 10] / n, mz = S[s + 11] / n, L = 0.04 * n, p = solve(S[s] + L, S[s + 1], S[s + 2], S[s + 3] + L, S[s + 4], S[s + 5] + L, S[s + 6] + L * mx, S[s + 7] + L * my, S[s + 8] + L * mz) ?? [mx, my, mz];
    const k = Math.floor(o / sz), j = Math.floor((o - k * sz) / sy), i = o - k * sz - j * sy; pos[id * 3] = clamp(p[0], x0 + (i - 0.1) * cell, x0 + (i + 1.1) * cell); pos[id * 3 + 1] = clamp(p[1], y0 + (j - 0.1) * cell, y0 + (j + 1.1) * cell); pos[id * 3 + 2] = clamp(p[2], z0 + (k - 0.1) * cell, z0 + (k + 1.1) * cell);
  });
  const face = (a, b, c, n) => { a *= 3; b *= 3; c *= 3; const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; return (x * n[0] + y * n[1] + z * n[2]) / (Math.sqrt(x * x + y * y + z * z) || 1); };
  for (let i = 0; i < quads.length; i += 2) { const [a, b, c, d] = quads[i], n = quads[i + 1]; if (Math.min(face(a, b, c, n), face(a, c, d, n)) >= Math.min(face(a, b, d, n), face(b, c, d, n))) out.push(a, b, c, a, c, d); else out.push(a, b, d, b, c, d); }
  return { pos, tri: out };
}
function solve(a, b, c, d, e, f, x, y, z) {                           // a symmetric 3 x 3: [a b c; b d e; c e f] p = [x y z]
  const A = d * f - e * e, B = c * e - b * f, C = b * e - c * d, D = a * A + b * B + c * C; if (Math.abs(D) < 1e-14) return null;
  return [(A * x + B * y + C * z) / D, (B * x + (a * f - c * c) * y + (b * c - a * e) * z) / D, (C * x + (b * c - a * e) * y + (a * d - b * b) * z) / D];
}
// Fewer triangles: again and again the edge that matters least shrinks to the one point that lies best on all the faces round it
export function reduce({ pos, tri }, most) {
  const nv = pos.length / 3, nt = tri.length / 3; if (nt <= most) return { pos, tri }; const T = Int32Array.from(tri), P = Float64Array.from(pos), Q = new Float64Array(nv * 10), live = new Uint8Array(nt).fill(1), age = new Int32Array(nv), of = Array.from({ length: nv }, () => []), mark = new Int32Array(nv); let left = nt, tick = 0;
  const cross = (a, b, c, o) => { a *= 3; b *= 3; c *= 3; const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; o[0] = uy * vz - uz * vy; o[1] = uz * vx - ux * vz; o[2] = ux * vy - uy * vx; return o; }, n = [0, 0, 0], m = [0, 0, 0];
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2]; cross(a, b, c, n); const l = Math.hypot(...n), A = l / 2, x = n[0] / (l || 1), y = n[1] / (l || 1), z = n[2] / (l || 1), d = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]), h = A * 0.004;
    for (const v of [a, b, c]) { of[v].push(t); const q = v * 10, X = P[v * 3], Y = P[v * 3 + 1], Z = P[v * 3 + 2]; Q[q] += A * x * x + h; Q[q + 1] += A * x * y; Q[q + 2] += A * x * z; Q[q + 3] += A * x * d - h * X; Q[q + 4] += A * y * y + h; Q[q + 5] += A * y * z; Q[q + 6] += A * y * d - h * Y; Q[q + 7] += A * z * z + h; Q[q + 8] += A * z * d - h * Z; Q[q + 9] += A * d * d + h * (X * X + Y * Y + Z * Z); }
  }
  const cost = [], ea = [], eb = [], sa = [], sb = [], to = [], heap = [], q = new Float64Array(10);
  const up = (k) => { const id = heap[k]; while (k) { const p = (k - 1) >> 1; if (cost[heap[p]] <= cost[id]) break; heap[k] = heap[p]; k = p; } heap[k] = id; };
  const take = () => { const t = heap[0], id = heap.pop(), N = heap.length; if (N) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= N) break; if (c + 1 < N && cost[heap[c + 1]] < cost[heap[c]]) c++; if (cost[heap[c]] >= cost[id]) break; heap[k] = heap[c]; k = c; } heap[k] = id; } return t; };
  const offer = (a, b) => {
    for (let i = 0; i < 10; i++) q[i] = Q[a * 10 + i] + Q[b * 10 + i]; const p = solve(q[0], q[1], q[2], q[4], q[5], q[7], -q[3], -q[6], -q[8]) ?? [(P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2], [x, y, z] = p;
    cost.push(q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9]); ea.push(a); eb.push(b); sa.push(age[a]); sb.push(age[b]); to.push(p); heap.push(cost.length - 1); up(heap.length - 1);
  };
  for (let t = 0; t < nt; t++) for (let i = 0; i < 3; i++) { const a = T[t * 3 + i], b = T[t * 3 + (i + 1) % 3]; if (a < b) offer(a, b); }
  const turns = (v, w, p) => { for (const t of of[v]) { if (!live[t]) continue; const i = T[t * 3] === v ? 0 : T[t * 3 + 1] === v ? 1 : 2, b = T[t * 3 + (i + 1) % 3], c = T[t * 3 + (i + 2) % 3]; if (b === w || c === w) continue; cross(v, b, c, n); const X = P[v * 3], Y = P[v * 3 + 1], Z = P[v * 3 + 2]; P[v * 3] = p[0]; P[v * 3 + 1] = p[1]; P[v * 3 + 2] = p[2]; cross(v, b, c, m); P[v * 3] = X; P[v * 3 + 1] = Y; P[v * 3 + 2] = Z; const l = Math.hypot(...n), r = Math.hypot(...m); if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0.35 * l * r || r < 1e-9) return true; } return false; };
  while (left > most && heap.length) {
    const id = take(), a = ea[id], b = eb[id], p = to[id]; if (sa[id] !== age[a] || sb[id] !== age[b]) continue;
    tick++; let shared = 0; for (const t of of[a]) if (live[t]) for (let i = 0; i < 3; i++) mark[T[t * 3 + i]] = tick; const seen = -tick; for (const t of of[b]) if (live[t]) for (let i = 0; i < 3; i++) { const v = T[t * 3 + i]; if (v !== a && v !== b && mark[v] === tick) { mark[v] = seen; shared++; } }
    if (shared > 2 || turns(a, b, p) || turns(b, a, p)) continue;     // it would pinch the mesh, or turn a face over
    P[a * 3] = p[0]; P[a * 3 + 1] = p[1]; P[a * 3 + 2] = p[2]; for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i]; age[a]++; age[b] = -1;
    const list = of[a].filter((t) => live[t]); for (const t of of[b]) { if (!live[t]) continue; let has = false; for (let i = 0; i < 3; i++) if (T[t * 3 + i] === a) has = true; if (has) { live[t] = 0; left--; continue; } for (let i = 0; i < 3; i++) if (T[t * 3 + i] === b) T[t * 3 + i] = a; list.push(t); } of[a] = list.filter((t) => live[t]); of[b] = [];
    tick++; for (const t of of[a]) for (let i = 0; i < 3; i++) { const v = T[t * 3 + i]; if (v !== a && mark[v] !== tick) { mark[v] = tick; offer(a, v); } }
  }
  const out = []; for (let t = 0; t < nt; t++) if (live[t]) out.push(T[t * 3], T[t * 3 + 1], T[t * 3 + 2]); return { pos: P, tri: out };
}
// The raised rim of a chip can end in a thin horn: a corner that stands further out from the middle of its neighbours than they lie apart. Pressed in
function blunt({ pos, tri }) {
  for (let turn = 0; turn < 2; turn++) {
    const of = new Map(); for (let t = 0; t < tri.length; t += 3) for (let i = 0; i < 3; i++) { const v = tri[t + i]; let n = of.get(v); if (!n) of.set(v, n = new Set()); n.add(tri[t + (i + 1) % 3]); n.add(tri[t + (i + 2) % 3]); }
    for (const [v, near] of of) { let x = 0, y = 0, z = 0, wide = 0; const n = near.size; for (const u of near) { x += pos[u * 3] / n; y += pos[u * 3 + 1] / n; z += pos[u * 3 + 2] / n; } for (const u of near) wide += Math.hypot(pos[u * 3] - x, pos[u * 3 + 1] - y, pos[u * 3 + 2] - z) / n; const X = pos[v * 3], Y = pos[v * 3 + 1], Z = pos[v * 3 + 2], out = Math.hypot(X - x, Y - y, Z - z); if (Y < 0.1 || out < 0.1 || out < 0.85 * wide) continue; const k = 1 - 0.5 * wide / out; pos[v * 3] = mix(X, x, k); pos[v * 3 + 1] = mix(Y, y, k); pos[v * 3 + 2] = mix(Z, z, k); }
  }
  return { pos, tri };
}
// The finished mesh: k: scale; paint(x, y, z) -> [r, g, b, look, bands]. Faces that meet at less than `crease` degrees are smooth into
// each other, the others keep an edge. soft: small ledges and splinters are lit like the side they are on, felt out this many metres
// round about: the shadow they lie in is too fine to be drawn, and they'd shine out of a dark face. more: four numbers a corner for marks.js: look, how much sky it sees, bands, metres above the foot
function finish(mesh, f, paint, { k = 1, floor, crease = 38, soft = 0, stretch = [1, 1, 1] }) {
  const { pos, tri } = mesh, nt = tri.length / 3, N = new Float64Array(nt * 3), A = new Float64Array(nt), keep = [], of = new Map(), limit = Math.cos(crease * RAD);
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [tri[t * 3] * 3, tri[t * 3 + 1] * 3, tri[t * 3 + 2] * 3]; if (Math.max(pos[a + 1], pos[b + 1], pos[c + 1]) < floor + 0.12) continue;   // its underside, deep in the ground
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z); if (l < 1e-9) continue;
    N[t * 3] = x / l; N[t * 3 + 1] = y / l; N[t * 3 + 2] = z / l; A[t] = l; keep.push(t); for (let i = 0; i < 3; i++) { const v = tri[t * 3 + i]; if (!of.has(v)) of.set(v, []); of.get(v).push(t); }
  }
  if (soft) {
    let mean = 0; for (const t of keep) mean += A[t] / keep.length; const e = soft; for (const t of keep) if (A[t] < 3 * mean) {
      let x = 0, y = 0, z = 0; for (let i = 0; i < 3; i++) { const v = tri[t * 3 + i] * 3; x += pos[v] / 3; y += pos[v + 1] / 3; z += pos[v + 2] / 3; }
      const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1, w = st(0.92, 0.6, (N[t * 3] * gx + N[t * 3 + 1] * gy + N[t * 3 + 2] * gz) / l) * st(3, 1.2, A[t] / mean); if (!(w > 0)) continue;
      x = mix(N[t * 3], gx / l, w); y = mix(N[t * 3 + 1], gy / l, w); z = mix(N[t * 3 + 2], gz / l, w); const r = Math.sqrt(x * x + y * y + z * z) || 1; N[t * 3] = x / r; N[t * 3 + 1] = y / r; N[t * 3 + 2] = z / r;
    }
  }
  const P = [], M = [], C = [], X = [], I = [], made = new Map();
  for (const t of keep) for (let i = 0; i < 3; i++) {
    const v = tri[t * 3 + i], x0 = N[t * 3], y0 = N[t * 3 + 1], z0 = N[t * 3 + 2]; let x = 0, y = 0, z = 0; for (const u of of.get(v)) if (N[u * 3] * x0 + N[u * 3 + 1] * y0 + N[u * 3 + 2] * z0 > limit) { x += N[u * 3] * A[u]; y += N[u * 3 + 1] * A[u]; z += N[u * 3 + 2] * A[u]; }
    const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l; const key = `${v},${Math.round(x * 40)},${Math.round(y * 40)},${Math.round(z * 40)}`; let id = made.get(key);
    if (id === undefined) {
      id = P.length / 3; made.set(key, id); const px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2]; P.push(px * k * stretch[0], py * k * stretch[1], pz * k * stretch[2]); M.push(x, y, z); let shut = 0; for (const [h, w] of [[0.2, 0.3], [0.55, 0.3], [1.3, 0.25], [2.8, 0.15]]) { const X0 = px + x * h, Y0 = py + y * h, Z0 = pz + z * h, d = Math.min(f(X0, Y0, Z0), Math.max(Y0, 0) + (Y0 < 0 ? 0 : 0.05)); shut += w * clamp((h * 0.9 - d) / h, 0, 1); }
      const c = paint(px, py, pz, x, y, z), g = mix(0.92, 1.08, hash(v, 5, 31)); C.push(clamp(c[0] * g, 0, 1), clamp(c[1] * g, 0, 1), clamp(c[2] * g, 0, 1)); X.push(c[3] ?? 0, clamp(1 - shut, 0.06, 1), c[4] ?? 0, py * k);
    }
    I.push(id);
  }
  return { position: new Float32Array(P), normal: new Float32Array(M), color: new Float32Array(C), more: new Float32Array(X), index: P.length / 3 > 65535 ? new Uint32Array(I) : new Uint16Array(I) };
}
// Boxes for a walker: the solid cut at the height of his body into rows, each row a box, like rows into one. part: { x, z, yaw, u, v }: a
// place to look at, turned, so far each way
function boxesOf(f, parts, k, H, floor) {
  const out = [], S = 0.42, at = (p, u, v, y) => { const s = Math.sin(p.yaw * RAD), c = Math.cos(p.yaw * RAD); return f(p.x + u * c - v * s, y, p.z + u * s + v * c); }, body = (p, u, v) => Math.min(at(p, u, v, 0.3), at(p, u, v, 0.9), at(p, u, v, 1.6)), top = (p, u, v) => { for (let y = H * 1.1; y > 0; y -= 0.25) if (at(p, u, v, y) < 0) return y; return 0; };
  for (const p of parts) {
    let open = []; const rows = Math.max(3, Math.round(2 * p.v / (p.v < 1.3 ? 0.24 : 0.62))), dv = 2 * p.v / rows, end = (r) => { out.push(r); };
    for (let j = 0; j < rows; j++) {
      const v = -p.v + (j + 0.5) * dv, runs = []; let was = body(p, -p.u, v), from = was < 0 ? -p.u : null; for (let u = -p.u + S; u <= p.u + S; u += S) { const d = body(p, u, v); if (was >= 0 && d < 0) from = u - S * d / (d - was); if (was < 0 && d >= 0 && from !== null) { runs.push([from, u - S * d / (d - was)]); from = null; } was = d; } if (from !== null) runs.push([from, p.u + S]);
      const next = []; for (const [a, b] of runs) { if (b - a < 0.12) continue; const t = Math.max(top(p, (a + b) / 2, v), top(p, a * 0.75 + b * 0.25, v), top(p, a * 0.25 + b * 0.75, v)), r = open.find((o) => !o.done && Math.abs(o.a - a) < 0.28 && Math.abs(o.b - b) < 0.28 && Math.abs(o.t - t) < 1.2); if (r) { r.done = true; const n = r.n + 1; next.push({ part: p, a: (r.a * r.n + a) / n, b: (r.b * r.n + b) / n, v0: r.v0, v1: v + dv / 2, t: Math.max(r.t, t), n }); } else next.push({ part: p, a, b, v0: v - dv / 2, v1: v + dv / 2, t, n: 1 }); }
      for (const o of open) if (!o.done) end(o); open = next;
    }
    open.forEach(end);
  }
  return out.map((o) => { const p = o.part, s = Math.sin(p.yaw * RAD), c = Math.cos(p.yaw * RAD), u = (o.a + o.b) / 2, v = (o.v0 + o.v1) / 2; return { x: (p.x + u * c - v * s) * k, y: -(p.z + u * s + v * c) * k, hx: (o.b - o.a) / 2 * k, hy: (o.v1 - o.v0) / 2 * k, yaw: p.yaw, z0: floor * k, z1: Math.max(0.2, o.t * k) }; });
}

// ---- the ten ----
const GREY = [0.27, 0.25, 0.235], FRESH = [0.4, 0.355, 0.31], LIME = [0.5, 0.47, 0.4], SAND = [0.46, 0.235, 0.12], CREAM = [0.62, 0.5, 0.34], RUST = [0.36, 0.13, 0.07], CAP = [0.1, 0.082, 0.072], BLACK = [0.05, 0.047, 0.05], SLATE = [0.085, 0.082, 0.088], SCAR = [0.16, 0.06, 0.035], WHITE = [0.74, 0.7, 0.69], ICE = [0.34, 0.46, 0.54];
const stones = (q, n, rx, rz, size, more) => Array.from({ length: n }, (_, i) => { const a = q.rnd() * PI2, r = q.span(0.8, 1), s = size * q.span(0.6, 1.2); return chunk(q, { at: [Math.cos(a) * rx * r, s * 0.35, Math.sin(a) * rz * r], half: [s * q.span(0.8, 1.2), s * 0.75, s], yaw: q.span(0, 180), pitch: q.span(-20, 20), roll: q.span(-20, 20), chips: 9, bite: 0.5, worn: 0.03, ...more?.(i) }); });
// Each: (H, q) => { f, box: how far it reaches [x-, x+, z-, z+], paint, parts, deep, thin: its thinnest piece in m }
const FORM = {
  erratic(H, q) {
    const sunk = 0.18 * H, h = H + sunk, W = H * q.span(1.15, 1.35), D = H * q.span(0.95, 1.12), yaw = q.span(-35, 35), roll = q.side() * q.span(3, 8);
    const main = rough(q, chunk(q, { at: [0, h * 0.5 - sunk, 0], half: [W / 2, h / 2, D / 2], yaw, roll, pitch: q.span(-5, 5), skew: 0.12, chips: 15, bite: 0.55, worn: 0.035 * H, foot: true }), { swell: 0.022 * H, wide: 0.45 * H, chip: 0.022 * H, size: 0.27 * H });
    const f = union(main, ...stones(q, 4, W * 0.62, D * 0.64, 0.09 * H));
    return { f, box: [-W * 0.85, W * 0.85, -W * 0.8, W * 0.8], paint: () => [...GREY, LOOK.granite, 0], parts: [{ x: 0, z: 0, yaw, u: W * 0.66, v: D * 0.66 }], thin: 0.12 * H, soft: 0.5 };
  },
  split_rock(H, q) {
    const W = H * q.span(1.3, 1.5), D = H * q.span(0.95, 1.15), gap = q.span(1.22, 1.46), a1 = q.span(2, 4) * RAD, a2 = q.span(4, 7) * RAD, drop = H * q.span(0.03, 0.07);
    const whole = rough(q, chunk(q, { at: [0, H * 0.4, 0], half: [W / 2, H * 0.61, D / 2], yaw: q.span(-12, 12), skew: 0.1, chips: 17, bite: 0.6, worn: 0.07 * H, foot: true }), { swell: 0.025 * H, wide: 0.5 * H, chip: 0.018 * H, size: 0.26 * H });
    const half = (s, a, low) => { const c = Math.cos(a), t = Math.sin(a); return (x, y, z) => { const X = (x - s * gap / 2) * s, Y = y + low, u = X * c - Y * t, v = X * t + Y * c; return smax(whole(u * s, v, z), -u + 0.02 * n3(z * 0.9, v * 0.9, s * 7), 0.09); }; };
    const L = half(-1, a1, 0), R = half(1, a2, drop), f = union(L, R, ...stones(q, 3, W * 0.5 + gap / 2, D * 0.5, 0.08 * H).map((g) => (x, y, z) => Math.max(g(x, y, z), 0.95 * gap - Math.abs(x))));
    return { f, box: [-W * 0.8 - gap, W * 0.8 + gap, -D * 0.8 - 1, D * 0.8 + 1], paint: (x, y, z, nx) => [...(Math.abs(x) < gap / 2 + 0.25 + y * 0.13 && Math.abs(nx) > 0.75 ? FRESH : GREY), LOOK.granite, 0], parts: [{ x: 0, z: 0, yaw: 0, u: W * 0.72 + gap, v: D * 0.66 }], thin: 0.12 * H, soft: 0.5 };
  },
  tor(H, q) {
    const F = [], yaw = q.span(-20, 20);
    // one pile: beds of very different thickness, here and there split into two blocks side by side
    const pile = (x, z, top, w, d, n, thinner = 0.3) => { let y = -0.8, T = Array.from({ length: n }, (_, i) => q.span(0.55, 1.6) * (1.2 - 0.35 * i / n)); const sum = T.reduce((a, b) => a + b, 0); T = T.map((t) => t / sum * (top + 0.8)); T.forEach((t, i) => {
      const k = 1 - thinner * (i / Math.max(1, n - 1)) + q.span(-0.12, 0.12), worn = Math.min(0.55, 0.26 * t), cx = x + q.span(-0.04, 0.04) * H, cz = z + q.span(-0.04, 0.04) * H, turn = yaw + q.span(-7, 7), cut = i < n - 1 && q.rnd() < 0.45 ? q.span(0.36, 0.64) : 0, c = Math.cos(turn * RAD), e = Math.sin(turn * RAD);
      for (const [o, share] of cut ? [[cut / 2 - 0.5, cut], [cut / 2, 1 - cut]] : [[0, 1]]) F.push(chunk(q, { at: [cx + o * w * k * c, y + t / 2, cz + o * w * k * e], half: [w * k * share / 2 + worn * 0.06, t / 2 + worn * 0.12, d * k * q.span(0.88, 1.08) / 2], yaw: turn, roll: q.span(-2, 2), pitch: q.span(-2, 2), skew: 0.06, chips: 10, bite: 0.36, worn })); y += t; }); return y; };
    const s = q.side(), cap = H * q.span(0.13, 0.165), top = pile(-s * 0.05 * H, 0, H - cap, H * 0.56, H * 0.44, H > 10 ? 5 : 4, 0.36); pile(s * 0.4 * H, q.span(-0.05, 0.05) * H, H * q.span(0.55, 0.68), H * 0.36, H * 0.38, 4, 0.2); pile(-s * 0.47 * H, q.span(-0.08, 0.08) * H, H * q.span(0.26, 0.38), H * 0.36, H * 0.34, 2, 0.1);
    F.push(chunk(q, { at: [-s * 0.1 * H, top + cap * 0.44, 0], half: [H * 0.215, cap * 0.5, H * 0.15], yaw: yaw + q.span(15, 40), roll: s * q.span(4, 8), chips: 11, bite: 0.5, worn: 0.2 * cap }));   // the one that seems about to fall
    const f = rough(q, union(...F, ...stones(q, 4, 0.58 * H, 0.23 * H, 0.06 * H, () => ({ worn: 0.2 }))), { swell: 0.016 * H, wide: 0.2 * H, chip: 0.01 * H, size: 0.12 * H });
    return { f, box: [-H * 0.86, H * 0.86, -H * 0.8, H * 0.8], paint: () => [...GREY, LOOK.granite, 0], parts: [{ x: 0, z: 0, yaw, u: H * 0.74, v: H * 0.33 }], thin: 0.12 * H, crease: 46, soft: 0.4 };
  },
  hoodoo(H, q) {
    const n = q.rnd() < 0.25 ? 1 : q.rnd() < 0.6 ? 2 : 3, s = q.side(), spots = [[0, 0, 1], [s * 0.3, q.span(-0.08, 0.08), q.span(0.6, 0.74)], [-s * 0.27, q.span(-0.12, 0.12), q.span(0.38, 0.5)]].slice(0, n), beds = q.span(0, 500), o = q.spot(), F = [], caps = [];
    for (const [px, pz, part] of spots) {
      const h = H * part, x0 = px * H, z0 = pz * H, R = H * 0.066 * (0.55 + 0.45 * part) + 0.12, ct = h * q.span(0.115, 0.145) + 0.2, top = h - ct * 0.8, lx = q.span(-0.035, 0.035), lz = q.span(-0.035, 0.035), spin = q.rnd() * 9;
      F.push((x, y, z) => {
        const t = clamp(y / top, -0.2, 1), X = x - x0 - lx * y, Z = z - z0 - lz * y, r = Math.sqrt(X * X + Z * Z), far = r - R * 4.2; if (far > 1.2) return far; const g = 1 / (r + 0.01), bed = n3(y * 1.15 + beds, 3.3, 1.7) * 0.6 + n3(y * 3.1 + beds, 7.3, 2.7) * 0.4;                // the same hard and soft layers through all of them
        const w = R * (0.92 + 1.5 * (1 - t) ** 2.4 + 0.3 * bed * (0.5 + 0.8 * n3(X * g + 5, y * 0.4 + spin, Z * g)) + 0.5 * n3(X * g * 1.3 + spin, y * 0.22, Z * g * 1.3 + o[0]) + 0.3 * n3(X * g * 3.4 + spin, y * 0.12, Z * g * 3.4 + o[1]) * (1.2 - t) + 0.16 * st(0.86, 1, t)); return smax((r - w) * 0.75, y - top, 0.1);
      });
      caps.push(rough(q, chunk(q, { at: [x0 + lx * h + q.span(-0.2, 0.2) * R, h - ct / 2, z0 + lz * h], half: [R * q.span(1.9, 2.4), ct / 2, R * q.span(1.5, 1.9)], yaw: q.span(0, 180), roll: q.span(-8, 8), pitch: q.span(-6, 6), skew: 0.16, chips: 14, bite: 0.8, worn: 0.05 }), { chip: 0.05 * ct, size: 0.7, swell: 0.03 * ct, wide: 1 }));
    }
    const stems = union(...F), heads = union(...caps), f = union(stems, heads), w = n > 1 ? 0.55 : 0.34;
    return { f, box: [-H * w, H * w, -H * 0.38, H * 0.38], paint: (x, y, z) => { if (heads(x, y, z) < stems(x, y, z) + 0.02) return [...CAP, LOOK.granite, 0]; const b = n3(y * 0.75 + beds, 9.1, 4.2), c = n3(y * 2.1 + beds, 2.1, 6.2); return [...mix3(mix3(SAND, CREAM, st(-0.15, 0.45, b) * 0.72), RUST, st(0.12, 0.55, c) * 0.5), LOOK.bedded, 0.7]; }, parts: spots.map(([a, b, p]) => ({ x: a * H, z: b * H, yaw: 0, u: H * 0.2 * p + 0.8, v: H * 0.2 * p + 0.8 })), thin: H * 0.1 };
  },
  arch(H, q) {
    const W = H * q.span(1.28, 1.42), T = Math.max(3.6, H * q.span(0.25, 0.3)), s = q.side(), a = Math.max(3.55, H * q.span(0.265, 0.3)), oh = Math.max(7, H * q.span(0.58, 0.64)), ox = s * H * 0.07, cy = oh * 0.52, bow = q.span(-0.05, 0.05);
    // its outline from the front, from foot to foot: a heavy leg, a long back, a slender leg
    const line = [[-0.7, -0.15], [-0.655, 0.42], [-0.54, 0.78], [-0.27, 1], [0.12, 1.01], [0.4, 0.88], [0.575, 0.6], [0.64, -0.15]].map(([x, y], i) => [s * x * H * (W / H / 1.35) * q.span(0.97, 1.03), i % 7 ? y * H * q.span(0.975, 1.02) : y * H]), mid = H * 0.45, planes = line.slice(1).map((b, i) => { const a = line[i], n = [-(b[1] - a[1]) * s, (b[0] - a[0]) * s, 0]; return [n[0], n[1], q.span(-0.03, 0.03) * H * 0.3, n[0] * a[0] + n[1] * (a[1] - mid)]; });
    const wall = chunk(q, { at: [0, mid, 0], half: [W * 0.7, H * 0.62, T * 0.5], skew: 0.02, chips: 0, worn: 0.45, more: [...planes, [0.1, 0.1, 1, T * 0.5], [-0.1, 0.13, -1, T * 0.5], [0.3, 0.38, 1, T * 0.5 + H * 0.15], [-0.34, 0.32, 1, T * 0.5 + H * 0.16], [0.36, 0.34, -1, T * 0.5 + H * 0.17], [-0.28, 0.4, -1, T * 0.5 + H * 0.14]] });
    const hole = (x, y, z) => { const r = a + 0.05 * z * z + (y < cy ? (cy - y) * 0.03 : 0), X = x - ox - bow * y; if (y < cy) return r - Math.abs(X); const h = oh - cy + 0.03 * z * z, u = X / r, v = (y - cy) / h; return (1 - Math.sqrt(u * u + v * v)) * Math.min(r, h); };
    const beds = q.span(0, 500), eaten = (x, y, z) => { let d = smax(wall(x, y, z), hole(x, y, z), 0.7); if (Math.abs(d) < 1.2) { const Y = y + 0.05 * x + 0.35 * n3(x * 0.12, 1.1, z * 0.12); d += 0.24 * n3(Y * 0.62 + beds, 1.5, 8.5) + 0.12 * n3(Y * 1.7 + beds, 5.5, 2.5); } return d; };
    const rocks = [0, 1, 2, 3, 4].map((i) => { const e = i % 2 ? 1 : -1, z = (i < 3 ? 1 : -1) * T * q.span(0.62, 0.95), x = ox + e * (a + q.span(1.6, 3.2)), r = H * q.span(0.045, 0.08); return chunk(q, { at: [x, r * 0.4, z], half: [r * 1.3, r, r], yaw: q.span(0, 90), roll: q.span(-15, 15), chips: 9, bite: 0.5, worn: 0.05 }); });
    const f = union(rough(q, eaten, { swell: 0.02 * H, wide: 0.3 * H, chip: 0.011 * H, size: 0.11 * H }), ...rocks), lime = q.rnd() < 0.5;
    return { f, box: [-W * 0.62, W * 0.62, -T * 1.45, T * 1.45], paint: (x, y, z) => [...mix3(lime ? LIME : SAND, lime ? CREAM : CREAM, 0.35 + 0.4 * n3(y * 0.5 + beds, 6.1, 3.3)), LOOK.bedded, 0.55], parts: [{ x: 0, z: 0, yaw: 0, u: W * 0.6, v: T * 1.2 }], thin: 0.8, lintel: { x: ox, hx: a, hy: T / 2, z0: oh + 0.4, z1: H * 0.85 } };
  },
  basalt(H, q) {
    const s = clamp(H * 0.115, 0.8, 1.2), R = s / 2, dir = -PI2 / 4 + q.side() * q.span(0.5, 1.15), C = [], rx = H * 0.5, rz = H * 0.38, spin = q.rnd() * PI2, cs = Math.cos(spin), sn = Math.sin(spin), hex = (u, v) => { const a = Math.abs(u), b = Math.abs(v); return Math.max(a, 0.5 * a + 0.8660254 * b) - R; };
    let peak = 0; for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) { const u = (i + (j & 1) * 0.5) * s, v = j * s * 0.8660254, x = u * cs - v * sn, z = u * sn + v * cs, e = Math.hypot(x / rx, z / rz); if (e > 1 + q.span(-0.12, 0.1)) continue; const t = 0.5 + 0.5 * (x / rx * Math.cos(dir) + z / rz * Math.sin(dir)), h = H * clamp(1.08 - 1.02 * t ** 1.25 - 0.34 * e ** 5 + q.span(-0.13, 0.1) * (0.35 + t), 0.07, 1); C.push({ u: u + q.span(-0.05, 0.05) * s, v: v + q.span(-0.05, 0.05) * s, x, z, h, nx: q.span(-0.22, 0.22), nz: q.span(-0.22, 0.22) }); if (h > peak) peak = h; }
    for (const c of C) c.h *= H / peak; const lx = q.span(-0.05, 0.05), lz = q.span(-0.05, 0.05), N = C.length, U = Float64Array.from(C.flatMap((c) => [c.u, c.v, c.h, c.nx, c.nz]));
    const stand = (x, y, z) => { const X = x - lx * y, Z = z - lz * y, u = X * cs + Z * sn, v = -X * sn + Z * cs; let d = 1e9; for (let i = 0; i < N * 5; i += 5) { const a = u - U[i], b = v - U[i + 1], r = a * a + b * b; if (r > 6.5 * s * s) { const m = Math.sqrt(r) - s * 0.6; if (m < d) d = m; continue; } const e = Math.max(hex(a, b), (y - U[i + 2] + a * U[i + 3] + b * U[i + 4]) * 0.96); if (e < d) d = e; } return d; };
    const lying = Array.from({ length: 5 }, (_, i) => { const a = dir + (i - 2) * 0.62 + q.span(-0.15, 0.15), r = q.span(1.02, 1.3), l = H * q.span(0.09, 0.17), x0 = Math.cos(a) * (rx * r + 0.4), z0 = Math.sin(a) * (rz * r + 0.6), A = turned(q.span(0, 180), q.span(-7, 7), 0), X = A([1, 0, 0]), Y = A([0, 1, 0]), Z = A([0, 0, 1]), y0 = R * 0.62; return (x, y, z) => { const dx = x - x0, dy = y - y0, dz = z - z0, r2 = dx * dx + dy * dy + dz * dz; if (r2 > (l + 2) ** 2) return Math.sqrt(r2) - l - s; return Math.max(hex(dx * Y[0] + dy * Y[1] + dz * Y[2], dx * X[0] + dy * X[1] + dz * X[2]), Math.abs(dx * Z[0] + dy * Z[1] + dz * Z[2]) - l); }; });
    const which = (x, y, z) => { const X = x - lx * y, Z = z - lz * y, u = X * cs + Z * sn, v = -X * sn + Z * cs; let best = 0, m = 1e9; for (let i = 0; i < N * 5; i += 5) { const d = Math.max(hex(u - U[i], v - U[i + 1]), y - U[i + 2]); if (d < m) { m = d; best = i / 5; } } return best; };
    return { f: union(stand, ...lying), box: [-H * 0.78, H * 0.78, -H * 0.72, H * 0.72], paint: (x, y, z, nx, ny, nz) => { const i = which(x - nx * 0.2, y - ny * 0.2, z - nz * 0.2), t = hash(i, 3, 88), g = 0.66 + 0.75 * hash(i, 4, 88); return [SLATE[0] * g * (0.94 + 0.14 * t), SLATE[1] * g, SLATE[2] * g * (1.08 - 0.14 * t), LOOK.dark, 0.1 + 0.9 * t]; }, parts: [{ x: 0, z: 0, yaw: 0, u: H * 0.76, v: H * 0.68 }], thin: s * 0.75, crease: 25 };
  },
  fins(H, q) {
    const n = q.rnd() < 0.3 ? 3 : q.rnd() < 0.6 ? 4 : 5, pitch = H * q.span(0.31, 0.37), lean = q.side() * q.span(4, 9), yaw = q.side() * q.span(36, 47), tall = [0.66, 1, 0.82, 0.5, 0.7].slice(0, n), F = [], parts = [], flip = q.side();
    tall.forEach((k, i) => {
      const h = H * k * q.span(0.95, 1), L = H * q.span(0.5, 0.62) * (0.55 + 0.45 * k), th = H * q.span(0.07, 0.095) + 0.1, x = flip * (i - (n - 1) / 2) * pitch, z = q.span(-0.07, 0.07) * H, y = yaw + q.span(-6, 6), d = 1, e = q.rnd() < 0.8 ? 1 : -1;
      F.push(chunk(q, { at: [x, (h - d) / 2, z], half: [L / 2, (h + d) / 2, th / 2], yaw: y, roll: lean * 0.4, pitch: lean + q.span(-2, 2), skew: 0.02, chips: 6, bite: 0.6, worn: 0.03, more: [[e, 0.3, 0, L * 0.44], [-e, 0.09, 0, L * 0.47], [e * 0.62, 1, 0, (h + d) * 0.475], [e * 1.7, 1, 0, (h + d) * 0.56], [-e * 0.5, 1, 0, (h + d) * 0.53], [0.06, 0.05, 1, th * 0.5], [-0.05, 0.05, -1, th * 0.5]] })); parts.push({ x, z, yaw: y, u: L * 0.62, v: th * 0.6 + 0.45 });
    });
    const beds = q.span(0, 500), slabs = union(...F), f = union(rough(q, (x, y, z) => { const d = slabs(x, y, z); return Math.abs(d) < 0.6 ? d + 0.05 * n3(y * 1.3 + beds, 1.5, 8.5) : d; }, { swell: 0.008 * H, wide: 0.3 * H, chip: 0.009 * H, size: 0.14 * H }), ...stones(q, 4, (n - 1) / 2 * pitch + 0.1 * H, 0.2 * H, 0.055 * H)), w = (n - 1) / 2 * pitch + H * 0.4;
    return { f, box: [-w, w, -H * 0.66, H * 0.66], paint: (x, y) => [...mix3(LIME, CREAM, 0.25 + 0.25 * n3(y * 0.8 + beds, 6.1, 3.3)), LOOK.bedded, 0.45], parts, thin: H * 0.075 };
  },
  glacier_table(H, q) {
    const t = H * q.span(0.26, 0.32), R = H * q.span(0.2, 0.25), yaw = q.span(-40, 40), lean = q.span(-0.12, 0.12), W = H * q.span(0.78, 0.92), D = H * q.span(0.6, 0.7), mid = (H - t) * 0.62, o = q.spot();
    const slab = rough(q, chunk(q, { at: [H * 0.06, H - t / 2, -0.03 * H], half: [W, t / 2, D], yaw, pitch: q.span(4, 8), roll: q.span(-3, 3), skew: 0.05, chips: 13, bite: 0.72, worn: 0.03 }), { swell: 0.012 * H, wide: 0.4 * H, chip: 0.018 * H, size: 0.2 * H });
    const stem = (x0, y, z) => { const x = x0 - lean * (y - mid), g = 1 / (Math.hypot(x, z) + 0.05), e = (y - mid) / (y > mid ? H * 0.4 : H * 0.42), r = R * (1 + (y > mid ? 0.3 : 0.42) * e * e + 0.24 * n3(x * g * 1.1 + o[0], y * 0.35, z * g * 1.1 + o[1]) + 0.1 * n3(x * g * 3 + o[0], y * 0.2, z * g * 3)) + 0.07 * H / 3.5 * n3(x * 0.7 + o[1], y * 3.1, z * 0.7); return smax((Math.hypot(x * 0.88, z) - r) * 0.7, y - (H - t * 0.45), 0.05); };
    return { f: union(slab, stem), box: [-W * 1.4, W * 1.4, -W * 1.3, W * 1.3], paint: (x, y, z) => (slab(x, y, z) < stem(x, y, z) ? [...GREY, LOOK.granite, 0] : [...ICE, LOOK.ice, 0]), parts: [{ x: 0, z: 0, yaw: 0, u: R * 2.1, v: R * 2.1 }], thin: R * 1.1, slab: { x: H * 0.06, y: 0.03 * H, hx: W * 0.98, hy: D * 0.98, yaw, z0: H - t * 1.35, z1: H } };
  },
  lava_bomb(H, q) {
    const tip = q.span(44, 54) * RAD, way = q.span(-0.5, 0.5), L = H * 1.2, R = H * 0.33, ux = Math.cos(tip) * Math.cos(way), uy = Math.sin(tip), uz = Math.cos(tip) * Math.sin(way), vl = Math.hypot(ux, uz), vx = -uz / vl, vz = ux / vl, wx = uy * vz, wy = uz * vx - ux * vz, wz = -uy * vx, y0 = 0.16 * H, turn = q.side() * q.span(2.4, 3.2), p0 = q.rnd() * PI2, o = q.spot();
    const bomb = (x, y, z) => { const dx = x, dy = y - y0, dz = z, t = (dx * ux + dy * uy + dz * uz) / L, a = dx * vx + dz * vz, b = dx * wx + dy * wy + dz * wz, r = Math.sqrt(a * a + b * b), k = 1 - t * t, g = Math.atan2(b, a) + turn * t + p0, w = k > 0 ? (R * k ** 1.3 + 0.08 * H * Math.sqrt(k)) * (1 + 0.25 * Math.cos(3 * g) + 0.07 * Math.cos(5 * g + 1)) : 0; return Math.max((r - w) * 0.75, (Math.abs(t) - 1) * L); };
    const crust = rough(q, bomb, { swell: 0.012 * H, wide: 0.3 * H, chip: 0.026 * H, size: 0.17 * H });
    return { f: union(crust, ...stones(q, 8, 0.62 * H, 0.52 * H, 0.055 * H, () => ({ worn: 0.1 }))), box: [-H * 1.05, H * 1.05, -H * 1.05, H * 1.05], paint: (x, y, z) => { const r = st(0.1, 0.5, n3(x * 0.9 + o[2], y * 0.9, z * 0.9)); return [...mix3(BLACK, SCAR, r * 0.5), LOOK.dark, 0]; }, parts: [{ x: 0, z: 0, yaw: Math.atan2(uz, ux) / RAD, u: H * 0.95, v: H * 0.45 }], thin: 0.12 * H };
  },
  quartz(H, q) {
    const n = 9 + Math.floor(q.rnd() * 3), L = H * q.span(1.7, 2), lean = q.side() * q.span(8, 15), F = [], main = 0.35 + 0.3 * q.rnd();
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, k = clamp(1 - 1.7 * Math.abs(t - main), 0.26, 1) * (Math.abs(t - main) < 0.5 / n ? 1 : q.span(0.55, 0.92)), h = H * k, x = (t - 0.5) * L, w = L / n * q.span(0.75, 1.15), d = H * q.span(0.07, 0.115), s = q.side(), D = 1;
      F.push(chunk(q, { at: [x, (h - D) / 2, q.span(-0.04, 0.04) * H], half: [w, (h + D) / 2, d], yaw: q.span(-16, 16), roll: lean + q.span(-9, 9) + (t - main) * -20, pitch: q.span(-7, 7), skew: 0.06, chips: 7, bite: 0.6, more: [[s, 0.5, 0.15, w * 0.9 + h * 0.1], [-s, 0.24, -0.2, w * 0.95 + h * 0.04], [0.15, 0.32, 1, d + h * 0.1], [-0.1, 0.26, -1, d + h * 0.07], [s * 1.1, 1, 0.3, (h + D) * 0.5]] }));
    }
    const f = union(rough(q, union(...F), { chip: 0.02 * H, size: 0.15 * H }), ...stones(q, 6, L * 0.48, 0.24 * H, 0.055 * H, () => ({ worn: 0 }))), o = q.spot();
    return { f, box: [-L * 0.68, L * 0.68, -H * 0.85, H * 0.85], paint: (x, y, z) => [...mix3(WHITE, [0.5, 0.3, 0.16], 0.55 * st(0.16 * H, 0, y) * st(-0.3, 0.4, n3(x * 0.7 + o[0], y * 0.7, z * 0.7)) + 0.12 * st(0.2, 0.6, n3(x * 0.5, y * 0.5 + o[1], z * 0.5))), LOOK.quartz, 0], parts: [{ x: 0, z: 0, yaw: 0, u: L * 0.62, v: H * 0.3 }], thin: 0.11 * H, crease: 18 };
  },
};

// (size_m, seed) => { near, far, boxes }. near and far are made when they are first asked for: the far one takes about a tenth of the time
export const SHAPES = Object.fromEntries(Object.entries(FORM).map(([kind, form]) => [kind, (size_m, seed) => {
  const q = dice(seed), r = form(size_m, q), H = size_m, deep = 1.3, floor = -deep, [ax, bx, az, bz] = r.box, box = [ax - 0.8, floor - 0.8, az - 0.8, bx + 0.8, H * 1.25 + 0.8, bz + 0.8], f = (x, y, z) => { const d = r.f(x, y, z), e = floor - y; return d > e ? d : e; }, crease = r.crease ?? 38;
  const w = bx - ax, d = bz - az, area = 2 * (w * H + d * H) + w * d, coarse = Math.min(Math.sqrt(area / 1500), r.thin * 0.55); let mid = null, near = null, far = null, boxes = null, k = 1;
  const extent = (m) => { const e = [0, 0, 0, 0, 0]; for (const i of new Set(m.tri)) { const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2]; if (y < 0) continue; if (x < e[0]) e[0] = x; if (x > e[1]) e[1] = x; if (z < e[2]) e[2] = z; if (z > e[3]) e[3] = z; if (y > e[4]) e[4] = y; } return e; };
  const first = () => { if (!mid) { mid = contour(f, box, coarse); mid.size = extent(mid); k = H / mid.size[4]; } return mid; };
  return {
    get near() { if (!near) { first(); const cell = coarse * Math.sqrt(mid.tri.length / 3 / 21000), cut = reduce(contour(f, box, Math.min(coarse, cell)), NEAR_TRIS), fine = r.soft ? blunt(cut) : cut; near = finish(fine, f, r.paint, { k: H / extent(fine)[4], floor, crease, soft: r.soft }); } return near; },
    get far() { if (!far) { first(); const m = reduce(mid, FAR_TRIS), e = extent(m), s = mid.size, stretch = [(s[1] - s[0]) / (e[1] - e[0]), s[4] / e[4], (s[3] - s[2]) / (e[3] - e[2])].map((v) => clamp(v, 0.95, 1.08)); far = finish(m, f, r.paint, { k, floor, crease: Math.min(crease, 32), soft: r.soft, stretch }); } return far; },
    get boxes() { if (!boxes) { first(); boxes = boxesOf(r.f, r.parts, k, H, floor); const l = r.lintel, t = r.slab; if (l) boxes.push({ x: l.x * k, y: 0, hx: l.hx * k, hy: l.hy * k, yaw: 0, z0: l.z0 * k, z1: l.z1 * k }); if (t) boxes.push({ x: t.x * k, y: t.y * k, hx: t.hx * k, hy: t.hy * k, yaw: t.yaw, z0: t.z0 * k, z1: t.z1 * k }); } return boxes; },
    solid: (x, y, z) => { first(); return r.f(x / k, y / k, z / k) * k; },   // metres to its surface, for the tests
  };
}]));

// ---- a shape put on its place, ready to draw: marks.js asks for it, here or in the worker ----
// job: { kind, size, seed, near, x, y, z, yaw, patch: { r, n, h }, rock, soil, share }. patch: how far the land lies above the foot, n x n
// values over r m each way in the shape's own axes. Rock leans with the land at its foot and stands straight higher up; the other
// shapes follow the land by themselves. rock, soil: linear colours of the bedrock and of the ground around; share: how much of the rock's it takes.
export function lieOf({ r, n, h }) {
  const at = (x, y) => { const a = clamp((x + r) / (2 * r) * (n - 1), 0, n - 1.001), b = clamp((y + r) / (2 * r) * (n - 1), 0, n - 1.001), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, o = j * n + i; return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + n] * (1 - u) + h[o + n + 1] * u) * v; }; return at;   // x east, y north, in the shape's axes
}
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
// Snow banked against a boulder: a collar that leaves its side knee-high and runs out on the ground, longer to one side, where the wind drops it
const BANK = 40, ROWS = 5;
function bank(solid, lie, H, seed) {
  const R = [], P = [], N = [], I = [], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); }, lee = hash(seed, 9, 5) * PI2, at = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
  for (let i = 0; i < BANK; i++) { const [x, z] = at(1, i / BANK * PI2); let r = H * 1.1; while (r > 0.2 && solid(x * r, 0.3, z * r) > 0) r -= 0.08; R.push(r); }
  const out = R.map((r, i) => Math.max(r, (R[(i + 1) % BANK] + R[(i + BANK - 1) % BANK]) / 2));
  for (let i = 0; i < BANK; i++) { const a = i / BANK * PI2, l = 0.5 + 0.5 * Math.cos(a - lee), h = (0.3 + 0.4 * l * l + 0.12 * n3(Math.cos(a) * 2.2, seed % 97, Math.sin(a) * 2.2)) * Math.min(1, H / 5), w = 0.9 + 0.28 * H * l * l + 0.3 * n3(Math.cos(a) * 1.7, seed % 89, Math.sin(a) * 1.7); for (const [r, y] of [[-0.4, h * 1.12], [0.05, h], [0.25 * w, h * 0.58], [0.58 * w, h * 0.2], [w, -0.06]]) { const [x, z] = at(out[i] + r, a); P.push([x, lie(x, -z) + y, z, y]); } }
  for (let i = 0; i < BANK; i++) for (let j = 0; j < ROWS; j++) { const p = P[((i + 1) % BANK) * ROWS + j], q = P[((i + BANK - 1) % BANK) * ROWS + j], a = P[i * ROWS + Math.min(ROWS - 1, j + 1)], b = P[i * ROWS + Math.max(0, j - 1)], u = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], v = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], l = Math.hypot(...n) * (n[1] < 0 ? -1 : 1) || 1, [x, , z] = P[i * ROWS + j], flat = unit([lie(x - 0.3, -z) - lie(x + 0.3, -z), 0.6, lie(x, 0.3 - z) - lie(x, -z - 0.3)]), run = [0, 0, 0.15, 0.6, 1][j]; N.push(unit(flat.map((v, q) => mix(n[q] / l, v, run))));   /* it runs out with the land's own tilt, or its rim would be a line in the snow */ if (j < ROWS - 1) { const k = i * ROWS + j, m = ((i + 1) % BANK) * ROWS + j; I.push(k, m, k + 1, k + 1, m, m + 1); } }
  return { P, N, I };
}
export function build(job, living = {}) {
  const own = SHAPES[job.kind], lie = lieOf(job.patch), H = job.size, soil = job.soil ?? [0.2, 0.18, 0.14], earth = job.earth ?? soil, shape = own ? own(H, job.seed) : living[job.kind](H, job.seed, lie), m = job.near ? shape.near : shape.far, n = m.position.length / 3, P = m.position, N = m.normal, C = m.color, X = m.more, look = LOOK[job.look] ?? LOOK.plain;
  const psi = job.yaw * RAD, c = Math.cos(psi), s = Math.sin(psi), position = new Float32Array(n * 3), aN = new Int8Array(n * 4), aC = new Uint8Array(n * 4), aU = new Float32Array(n * 2), hold = (y) => 1 - st(0.12 * H, 0.65 * H, y), e = 0.3; let tint = [1, 1, 1], leafy = 1;
  if (own && job.rock) {                                              // the local rock's colour, but never the same light or dark as the ground it stands on
    const mean = [0, 0, 0]; let k = 0; for (let i = 0; i < n; i++) if (X[i * 4] !== LOOK.ice) { k++; for (let q = 0; q < 3; q++) mean[q] += C[i * 3 + q]; } for (let q = 0; q < 3; q++) mean[q] /= k || 1;
    let to = mix3(mean, job.rock, job.share); const g = Math.max(0.01, lum(soil)), far = 1.5; if (lum(to) >= g ? lum(to) < g * far : lum(to) > g / far) { const up = lum(to) >= g ? g * far < 0.66 : g < 0.13; to = times(to, (up ? g * far : g / far) / lum(to)); } tint = to.map((v, q) => clamp(v / mean[q], 0.15, 6));
  }
  if (!own && job.near && X) {                                        // the clumps behind loose leaves: nearly as light as the same tree far away, or they are dark lumps in it
    const green = (a) => { let sum = 0, k = 0; if (a.more) for (let i = 0; i < a.more.length / 4; i++) if (a.more[i * 4] === LOOK.leaf) { sum += lum([a.color[i * 3], a.color[i * 3 + 1], a.color[i * 3 + 2]]); k++; } return k ? sum / k : 0; }, was = green(m); if (was) { const to = green(shape.far); if (to) leafy = clamp(0.8 * to / was, 1, 4); }
  }
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], Y = y, up = y; const l = lie(x, -z);
    if (own) { const w = hold(y); if (w > 0) { Y += l * w; nx -= (lie(x + e, -z) - lie(x - e, -z)) / (2 * e) * w * ny; nz -= (lie(x, -z - e) - lie(x, -z + e)) / (2 * e) * w * ny; const q = Math.sqrt(nx * nx + ny * ny + nz * nz); nx /= q; ny /= q; nz /= q; } } else up = y - l;
    position[i * 3] = job.x + x * c - z * s; position[i * 3 + 1] = job.z + Y; position[i * 3 + 2] = -job.y + x * s + z * c; aN[i * 4] = (nx * c - nz * s) * 127; aN[i * 4 + 1] = ny * 127; aN[i * 4 + 2] = (nx * s + nz * c) * 127; aN[i * 4 + 3] = (X ? X[i * 4 + 1] : 1) * 127;
    const kind = X ? X[i * 4] : look, t = own && kind !== LOOK.ice, k = kind === LOOK.leaf ? leafy : 1, foot = own ? 0.55 * st(0.7, 0, up) : 0; for (let q = 0; q < 3; q++) aC[i * 4 + q] = 255 * Math.sqrt(clamp(mix(C[i * 3 + q] * (t ? tint[q] : k), earth[q] * 0.8, foot), 0, 1)); aC[i * 4 + 3] = (X ? X[i * 4 + 2] : 0) * 255; aU[i * 2] = up; aU[i * 2 + 1] = kind;   // earth and dust on its foot
  }
  if (own && job.near && job.bank > 0.7 && job.kind === 'erratic') {
    const b = bank(shape.solid, lie, H, job.seed), k = b.P.length, grown = (a, w) => { const v = new a.constructor((n + k) * w); v.set(a); return v; }, g = { position: grown(position, 3), aN: grown(aN, 4), aC: grown(aC, 4), aU: grown(aU, 2), index: new m.index.constructor(m.index.length + b.I.length) };
    b.P.forEach(([x, y, z, up], i) => { const [nx, ny, nz] = b.N[i], o = n + i; g.position.set([job.x + x * c - z * s, job.z + y, -job.y + x * s + z * c], o * 3); g.aN.set([(nx * c - nz * s) * 127, ny * 127, (nx * s + nz * c) * 127, (i % ROWS < 2 ? 0.8 : 1) * 127], o * 4); g.aC.set([...earth.map((v) => 255 * Math.sqrt(clamp(v, 0, 1))), 0], o * 4); g.aU.set([up, LOOK.snow], o * 2); });
    g.index.set(m.index); g.index.set(b.I.map((i) => i + n), m.index.length); return { mesh: g, boxes: null, extra: !!shape.extra };
  }
  const boxes = job.near ? null : shape.boxes.map((b) => { const l = lie(b.x, b.y); return { x: job.x + b.x * c + b.y * s, y: job.y - b.x * s + b.y * c, hx: b.hx, hy: b.hy, heading: 90 + (b.yaw ?? 0) + job.yaw, z0: job.z + b.z0 + (own ? Math.min(0, l) : 0), z1: job.z + b.z1 + (own ? l * hold(b.z1) : 0) }; });
  return { mesh: { position, aN, aC, aU, index: m.index.slice() }, boxes, extra: !!shape.extra };
}
export { union, smin, smax, chunk, rough, turned, n3, finish, blunt };   // the formations are made with the same tools (src/formations/kit.js)
// This file as a worker: marks.js starts it with the name "marks" and sends one job at a time
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope && globalThis.name === 'marks') {
  const living = import('./marks-living.js').then((m) => m.SHAPES, () => ({}));
  globalThis.onmessage = async ({ data: job }) => { try { const r = build(job, await living); globalThis.postMessage({ id: job.id, near: job.near, ...r }, Object.values(r.mesh).map((a) => a.buffer)); } catch (e) { globalThis.postMessage({ id: job.id, near: job.near, error: String(e?.message ?? e) }); } };
}

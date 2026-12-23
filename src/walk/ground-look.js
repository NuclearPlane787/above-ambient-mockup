// What the ground is made of, close up. Patterns painted once in code (stones, grass, needles, cracks, and a face for each kind
// of rock), each a square tile that joins up with itself, and the tables that say which country and which rock wears which.
// Pure sums: no DOM, no three.js. Everything comes from hash(), so it's the same tile on every machine.
import { hash } from '../gen/noise.js';
import { toHalf } from './shade.js';
import { BIOMES, GEOLOGY, TREES } from '../colour.js';

export const N = 512, LAYERS = ['snow', 'gravel', 'grass', 'heath', 'litter', 'sand', 'cracks', 'lava', 'soil', 'rock', 'ice', 'shingle', 'cinder', 'flow', 'cliff', 'granite', 'limestone', 'karst', 'schist', 'columns', 'grain', 'serac', 'beds'];
// For each pattern: the tile's side in m, how much it varies in brightness, how rough it is, how much of it shows from further off
export const MAT = { snow: [6.4, 0.06, 0.2, 0.7], gravel: [2.3, 0.4, 0.62, 0.45], grass: [1.7, 0.5, 0.5, 0.75], heath: [3.1, 0.5, 0.7, 0.4], litter: [2.1, 0.55, 0.34, 0.8], sand: [1.7, 0.11, 0.3, 0.5], cracks: [3.6, 0.15, 0.4, 0.6], lava: [5.6, 0.55, 0.95, 0.5], soil: [2.9, 0.3, 0.34, 0.6], rock: [3, 0.3, 0.8, 0.8], ice: [13, 0.2, 0.05, 0.6], shingle: [1.35, 0.4, 0.62, 0.4],
  cinder: [4.3, 0.62, 0.9, 0.5], flow: [90, 0.5, 0.8, 0.5], cliff: [47, 0.5, 0.9, 0.5],      // flow: a mountainside. From cliff on: rock, each read at three sizes, 190, 47 and 11 m
  granite: [47, 0.5, 0.9, 0.5], limestone: [47, 0.5, 1, 0.5], karst: [11, 0.5, 0.9, 0.5], schist: [47, 0.5, 0.9, 0.5], columns: [47, 0.5, 1, 0.5], grain: [0.7, 0.5, 0.5, 0.5], serac: [60, 0.5, 1, 0.5], beds: [193, 0.5, 1, 0.5] };

const st = (a, b, v) => { const t = (v - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); }, mod = (a, n) => ((a % n) + n) % n, make = () => new Float32Array(N * N);
// Smooth bumps, px by py of them over the tile, added to `out`
function noise(px, py, seed, amp, out) {
  const lat = new Float32Array(px * py), i0 = new Int32Array(N), i1 = new Int32Array(N), u = new Float32Array(N);
  for (let j = 0; j < py; j++) for (let i = 0; i < px; i++) lat[j * px + i] = hash(i, j, seed);
  for (let x = 0; x < N; x++) { const f = x / N * px, i = Math.floor(f); i0[x] = i; i1[x] = (i + 1) % px; u[x] = st(0, 1, f - i); }
  for (let y = 0; y < N; y++) {
    const f = y / N * py, j = Math.floor(f), v = st(0, 1, f - j), a = j * px, b = ((j + 1) % py) * px, o = y * N;
    for (let x = 0; x < N; x++) { const p = lat[a + i0[x]], q = lat[a + i1[x]], r = lat[b + i0[x]], s = lat[b + i1[x]], t = p + (q - p) * u[x]; out[o + x] += amp * (t + (r + (s - r) * u[x] - t) * v); }
  }
  return out;
}
function fbm(px, py, octaves, seed, gain = 0.5) {                     // 0..1
  const out = make(); let a = 1, t = 0;
  for (let i = 0; i < octaves && (px << i) <= N && (py << i) <= N; i++) { noise(px << i, py << i, seed * 31 + i, a, out); t += a; a *= gain; }
  for (let i = 0; i < out.length; i++) out[i] /= t; return out;
}
// The same pattern read from a place that wanders with u and v: straight lines come out bent, forked and broken off
function bent(src, u, v, ax, ay) {
  const out = make();
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const X = mod(x + ax * (u[i] - 0.5), N), Y = mod(y + ay * (v[i] - 0.5), N), c = X | 0, r = Y | 0, p = X - c, q = Y - r, C = (c + 1) & (N - 1), D = ((r + 1) & (N - 1)) * N, o = r * N;
    out[i] = (src[o + c] * (1 - p) + src[o + C] * p) * (1 - q) + (src[D + c] * (1 - p) + src[D + C] * p) * q;
  }
  return out;
}
// Scattered points, p by p of them: how far the nearest is (a), the next one (b), which they are (id, id2), and where the first lies from here
function cells(p, seed, jitter = 1, wx = null, wy = null, warp = 0, py = p) {
  const X = new Float32Array(p * py), Y = new Float32Array(p * py), a = make(), b = make(), id = make(), id2 = make(), dx = make(), dy = make();
  for (let j = 0; j < py; j++) for (let i = 0; i < p; i++) { X[j * p + i] = 0.5 + (hash(i, j, seed) - 0.5) * jitter; Y[j * p + i] = 0.5 + (hash(i, j, seed + 1) - 0.5) * jitter; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = y * N + x, fx = x / N * p + (wx ? (wx[o] - 0.5) * warp : 0), fy = y / N * py + (wy ? (wy[o] - 0.5) * warp : 0), i = Math.floor(fx), j = Math.floor(fy); let d1 = 99, d2 = 99, k = 0, k2 = 0, ox = 0, oy = 0;
    for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const c = ((j + v + 2 * py) % py) * p + (i + u + 2 * p) % p, ex = i + u + X[c] - fx, ey = j + v + Y[c] - fy, d = ex * ex + ey * ey; if (d < d1) { d2 = d1; k2 = k; d1 = d; k = c; ox = ex; oy = ey; } else if (d < d2) { d2 = d; k2 = c; } }
    a[o] = Math.sqrt(d1); b[o] = Math.sqrt(d2); id[o] = k; id2[o] = k2; dx[o] = ox; dy[o] = oy;
  }
  return { a, b, id, id2, dx, dy, p, r: (i, s) => hash(id[i], s, seed + 2), r2: (i, s) => hash(id2[i], s, seed + 2) };
}
// A surface broken into flat faces that meet at sharp edges, without steps: the highest of many small tilted planes at every point. px by py of them, tilt: how steep.
function facets(px, py, seed, tilt, wx, wy, warp) {
  const Q = new Float32Array(px * py * 5), z = make(), id = make(); for (let j = 0; j < py; j++) for (let i = 0; i < px; i++) Q.set([0.5 + 0.9 * (hash(i, j, seed) - 0.5), 0.5 + 0.9 * (hash(i, j, seed + 1) - 0.5), 0.5 * hash(i, j, seed + 2), 2 * tilt * (hash(i, j, seed + 3) - 0.5), 2 * tilt * (hash(i, j, seed + 4) - 0.5)], (j * px + i) * 5);
  for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
    const fx = x / N * px + (wx[o] - 0.5) * warp, fy = y / N * py + (wy[o] - 0.5) * warp, i = Math.floor(fx), j = Math.floor(fy); let best = -99, k = 0;
    for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const c = (((j + v) % py + py) % py) * px + ((i + u) % px + px) % px, a = fx - i - u - Q[c * 5], b = fy - j - v - Q[c * 5 + 1], h = Q[c * 5 + 2] + Q[c * 5 + 3] * a + Q[c * 5 + 4] * b - 0.75 * (a * a + b * b); if (h > best) { best = h; k = c; } }
    z[o] = best; id[o] = k;
  }
  return { z, r: (i, s) => hash(id[i], s, seed + 5) };
}
// One blade, needle or twig laid down: later ones lie on top of earlier ones
function stroke(tone, high, x, y, dir, len, wide, bend, t0, t1, h0, h1, soft = false) {
  for (let s = 0; s < len; s += 0.7) {
    const q = s / len, d = dir + bend * q, c = Math.cos(d), z = Math.sin(d), w = Math.max(0.5, wide * (1 - 0.75 * q)); x += c * 0.7; y += z * 0.7;
    for (let o = -w; o <= w; o += 0.8) { const i = mod(Math.round(y + c * o), N) * N + mod(Math.round(x - z * o), N), e = 1 - o * o / (w * w + 0.3); if (soft) { tone[i] = Math.max(tone[i], (t0 + (t1 - t0) * q) * Math.max(0, e)); continue; } tone[i] = t0 + (t1 - t0) * q + 0.08 * e; high[i] = h0 + (h1 - h0) * q + 0.12 * e; }
  }
}
function level(f) {                                                   // spread the values evenly over 0..1, so "below 0.3" means 30% of the ground
  let lo = Infinity, hi = -Infinity; for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const B = 2048, c = new Float32Array(B + 1), k = (B - 1) / (hi - lo || 1); for (const v of f) c[((v - lo) * k | 0) + 1]++;
  for (let i = 1; i <= B; i++) c[i] += c[i - 1]; const out = make(); for (let i = 0; i < f.length; i++) { const q = (f[i] - lo) * k, j = q | 0; out[i] = (c[j] + (c[j + 1] - c[j]) * (q - j)) / f.length; }
  return out;
}

// A rock face's beds from the bottom up, uneven in height; each says how far it stands out, how light it is and how many upright cracks it has
const BEDS = (() => { const B = []; let y = 0; for (let k = 0; y < 1; k++) { const d = (9 + 118 * hash(k, 1, 156) ** 2) / N; B.push({ y, out: hash(k, 2, 156), tone: hash(k, 3, 156), cracks: 3 + Math.floor(13 * hash(k, 4, 156)), k }); y += d; } for (const b of B) b.y *= N / y; const at = new Uint8Array(N); let i = 0; for (let r = 0; r < N; r++) { while (i + 1 < B.length && B[i + 1].y <= r) i++; at[r] = i; } return { B, at }; })();

const PAINT = {
  snow(t, h) {                                                        // soft hollows and swells, and here and there one drift with a steeper lee side: no two of them parallel
    const u = fbm(4, 4, 4, 14), v = fbm(4, 4, 4, 15), a = bent(fbm(3, 4, 4, 11), u, v, 120, 120), b = bent(fbm(3, 4, 2, 12), v, u, 130, 110), where = fbm(4, 4, 3, 16), g = fbm(128, 128, 2, 13);
    for (let i = 0; i < h.length; i++) { const q = mod(2.6 * b[i], 1), lee = q < 0.66 ? st(0, 0.66, q) : 1 - st(0.66, 1, q); h[i] = 0.8 * a[i] + 0.1 * lee * st(0.48, 0.66, where[i]) + 0.012 * g[i]; t[i] = 0.5 * h[i] + 0.16 * g[i]; }
  },
  gravel(t, h) {                                                      // broken stones of three sizes lying apart in grit, each with its own lean and a few flat faces
    const f = fbm(6, 6, 6, 24), f2 = fbm(5, 5, 6, 26, 0.6), g = fbm(90, 90, 2, 25), A = cells(9, 21, 1, f, f2, 0.7), B = cells(22, 22, 1, f2, f, 0.9), C = cells(54, 23), FA = facets(21, 21, 27, 1.1, f, f2, 1), FB = facets(47, 47, 33, 1, f2, f, 1);
    for (let i = 0; i < h.length; i++) {
      const lean = (c) => (c.r(i, 4) - 0.5) * c.dx[i] + (c.r(i, 5) - 0.5) * c.dy[i], big = A.r(i, 1) > 0.7 ? st(0.03, 0.26, A.b[i] - A.a[i]) * (0.5 + 0.3 * A.r(i, 2) + 0.7 * lean(A) + 0.55 * FA.z[i]) : 0, mid = B.r(i, 1) > 0.56 ? st(0.04, 0.32, B.b[i] - B.a[i]) * (0.32 + 0.16 * B.r(i, 2) + 0.4 * lean(B) + 0.24 * FB.z[i]) : 0, small = C.r(i, 1) > 0.6 ? st(0.05, 0.4, C.b[i] - C.a[i]) * 0.2 : 0;
      const top = Math.max(big, mid, small); h[i] = top + 0.12 * f[i] + 0.03 * g[i];
      t[i] = (!top ? 0.42 : top === big ? 0.24 + 0.5 * A.r(i, 3) + 0.16 * FA.r(i, 1) : top === mid ? 0.18 + 0.55 * B.r(i, 3) + 0.12 * FB.r(i, 1) : 0.2 + 0.4 * C.r(i, 2)) * (top ? 0.6 + 0.4 * st(0, 0.16, top) : 1) + 0.24 * f[i] + 0.22 * g[i];
    }
  },
  grass(t, h) {                                                       // tufts seen from above, blades leaning outwards, bare earth between
    const f = fbm(9, 9, 5, 31); for (let i = 0; i < h.length; i++) { h[i] = 0.16 * f[i]; t[i] = 0.06 + 0.22 * f[i]; }
    for (let k = 0; k < 9500; k++) {
      const r = (s) => hash(k, s, 32), c = Math.floor(r(1) * 52), a = r(2) * 6.2832, d = 26 * Math.sqrt(r(3)), loose = r(4) < 0.3, x = loose ? r(5) * N : hash(c, 1, 33) * N + Math.cos(a) * d, y = loose ? r(6) * N : hash(c, 2, 33) * N + Math.sin(a) * d, b = 0.2 + 0.55 * r(7);
      stroke(t, h, x, y, a + (r(8) - 0.5) * 1.5, 16 + 34 * r(9), 1.1 + 0.8 * r(10), (r(11) - 0.5) * 1.4, b * 0.35, b + 0.25, 0.3 + 0.15 * r(12), 0.45 + 0.4 * r(13));
    }
  },
  heath(t, h) {                                                       // low bushes: ragged cushions of twigs, dark where they part
    const f = fbm(10, 10, 5, 44), f2 = fbm(10, 10, 5, 45), A = cells(8, 41, 1, f, f2, 1.7), B = cells(19, 42, 1, f2, f, 1.5), c = make();
    for (let i = 0; i < h.length; i++) { const a = A.r(i, 1) > 0.22 ? st(0.78, 0.12, A.a[i] + 0.5 * (f[i] - 0.5)) * (0.7 + 0.3 * A.r(i, 2)) : 0, b = st(0.8, 0.2, B.a[i]) * 0.55; c[i] = Math.max(a, b); h[i] = 0.62 * c[i] + 0.12 * f2[i]; t[i] = 0.1 + 0.3 * c[i] + 0.2 * f2[i]; }
    for (let k = 0; k < 12500; k++) { const r = (s) => hash(k, s, 46), x = r(1) * N, y = r(2) * N, l = c[mod(Math.round(y), N) * N + mod(Math.round(x), N)]; if (l < 0.18 && r(3) > 0.2) continue; const b = 0.12 + 0.55 * r(4) * (0.4 + 0.6 * l) + 0.12 * l; stroke(t, h, x, y, r(5) * 6.2832, 5 + 12 * r(6), 0.9, (r(7) - 0.5) * 1.6, b, b + 0.22, 0.62 * l + 0.1 * r(8), 0.62 * l + 0.16 + 0.14 * r(9)); }
  },
  litter(t, h) {                                                      // needles every way over dark earth, a few twigs
    const f = fbm(7, 7, 6, 51); for (let i = 0; i < h.length; i++) { h[i] = 0.4 * f[i]; t[i] = 0.12 + 0.3 * f[i]; }
    for (let k = 0; k < 15000; k++) { const r = (s) => hash(k, s, 52), x = r(1) * N, y = r(2) * N, l = f[mod(Math.round(y), N) * N + mod(Math.round(x), N)]; if (l < 0.36) continue; const b = 0.25 + 0.6 * r(3); stroke(t, h, x, y, r(4) * 6.2832, 8 + 9 * r(5), 0.6, (r(6) - 0.5) * 0.7, b, b + 0.1, 0.3 * l + 0.25, 0.3 * l + 0.3 + 0.2 * r(7)); }
    for (let k = 0; k < 46; k++) { const r = (s) => hash(k, s, 53); stroke(t, h, r(1) * N, r(2) * N, r(3) * 6.2832, 30 + 90 * r(4), 1.6 + 1.6 * r(5), (r(6) - 0.5) * 0.9, 0.1, 0.3, 0.7, 0.6); }
  },
  sand(t, h) {                                                        // ripples: short ones, in patches, that bend, fork and run out; smooth sand between
    const w = fbm(4, 4, 4, 61), w2 = fbm(5, 5, 4, 64), g = fbm(128, 128, 2, 62), f = fbm(4, 4, 5, 63), where = fbm(4, 5, 4, 65);
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const q = mod(9 * y / N + 3 * x / N + 3.4 * w[i] + 1.1 * w2[i], 1), p = q < 0.68 ? st(0, 0.68, q) : 1 - st(0.68, 1, q), m = st(0.48, 0.64, where[i]); h[i] = 0.3 * p * m + 0.55 * f[i] + 0.05 * g[i]; t[i] = 0.1 * p * m + 0.35 * f[i] + 0.5 * g[i]; }
  },
  cracks(t, h) {                                                      // dried mud and salt: flat plates, the cracks sunk between them, crumbs along the edges, a finer net in some
    const f = fbm(10, 10, 5, 73), f2 = fbm(11, 11, 5, 75), A = cells(6, 71, 0.95, f, f2, 0.55), B = cells(17, 72, 0.98, f2, f, 0.9), g = fbm(100, 100, 2, 74);
    for (let i = 0; i < h.length; i++) {
      const e = A.b[i] - A.a[i], e2 = B.b[i] - B.a[i], wide = 0.03 + 0.05 * f[i], c = st(wide * 0.4, wide, e), fine = A.r(i, 1) > 0.4 ? 1 - st(0.02, 0.09, e2) : 0, curl = st(0.3, 0.05, e) * (0.3 + 0.7 * A.r(i, 4));
      h[i] = c * (0.6 + 0.1 * A.r(i, 2) + 0.07 * curl) - 0.05 * fine * c + 0.14 * f[i] + 0.03 * g[i]; t[i] = 0.55 * c + 0.05 * curl * c - 0.13 * fine * c + 0.2 * A.r(i, 3) + 0.05 * B.r(i, 3) + 0.3 * f[i] + 0.16 * g[i];
    }
  },
  lava(t, h) {                                                        // ropey: each lobe wrinkled into arcs where it was pushed from behind
    const A = cells(4, 81), w = fbm(5, 5, 5, 82), g = fbm(70, 70, 3, 83);
    for (let i = 0; i < h.length; i++) {
      const a = A.r(i, 1) * 6.2832, d = Math.hypot(A.dx[i] + 1.15 * Math.cos(a), A.dy[i] + 1.15 * Math.sin(a)), rope = Math.pow(Math.abs(Math.sin(Math.PI * ((4.5 + 3.5 * A.r(i, 4)) * d + 3.2 * w[i]))), 0.65) * (0.45 + 0.55 * st(0.3, 0.6, w[i] * 0.6 + g[i] * 0.4)), e = st(0, 0.2, A.b[i] - A.a[i] + 0.2 * (w[i] - 0.5));
      h[i] = e * (0.5 + 0.34 * rope + 0.2 * A.r(i, 2)) + 0.12 * w[i] + 0.05 * g[i]; t[i] = 0.4 * rope * e + 0.25 * e + 0.2 * A.r(i, 3) + 0.35 * g[i] + 0.1 * w[i];
    }
  },
  soil(t, h) {                                                        // crumbs, clods, a few pebbles
    const f = fbm(4, 4, 7, 91, 0.66), g = fbm(60, 60, 3, 94), B = cells(40, 92, 1, f, g, 2.2), C = cells(14, 93);
    for (let i = 0; i < h.length; i++) { const p = C.r(i, 1) > 0.82 ? st(0.5, 0.2, C.a[i]) : 0, c = st(0.05, 0.4, B.b[i] - B.a[i]) * B.r(i, 1); h[i] = 0.8 * f[i] + 0.08 * c + 0.08 * g[i] + 0.2 * p; t[i] = 0.6 * f[i] + 0.12 * c + 0.2 * g[i] + p * (0.4 * C.r(i, 2) - 0.1); }
  },
  rock(t, h) {                                                        // flat-lying rock from above: thin sheets broken off along angular edges, each step with its shadow, grit in the low places
    const f = fbm(4, 4, 6, 104, 0.55), f2 = fbm(4, 4, 6, 105, 0.55), g = fbm(90, 90, 2, 106), A = cells(7, 101, 1, f, f2, 1.5), B = cells(19, 102, 1, f2, f, 2.2), C = cells(58, 103), F = fbm(2, 3, 3, 107);
    const lev = (c, id, k, s, r) => Math.floor(k * (F[(mod(Math.floor(((id / c.p | 0) + 0.5) / c.p * N), N)) * N + mod(Math.floor((id % c.p + 0.5) / c.p * N), N)] * 1.25 + r * hash(id, s, 108)));
    for (let i = 0; i < h.length; i++) {
      let z = 0, q = 0;
      for (const [c, k, s, amp, w] of [[A, 6, 1, 0.13, 0.022], [B, 7, 2, 0.07, 0.05]]) {
        const a = lev(c, c.id[i], k, s, 0.3), b = lev(c, c.id2[i], k, s, 0.3), e = c.b[i] - c.a[i], on = st(0, w, e), up = b - a; z += amp * (a + 0.5 * up * (1 - on));
        if (up > 0) q -= Math.min(1, 0.6 * up) * (0.75 * st(w * 5, w * 0.6, e)) * (amp / 0.1); else if (up < 0) q += 0.3 * st(w * 3.2, w, e) * on * (amp / 0.1); else q -= 0.13 * (1 - st(0, w * 1.4, e)) * (hash(c.id[i], 7, 109) > 0.5 ? 1 : 0.2);
      }
      const deep = st(0.42, 0.3, F[i]), stone = C.r(i, 1) > 0.72 - 0.4 * deep ? st(0.06, 0.4, C.b[i] - C.a[i]) : 0; h[i] = z + 0.16 * f[i] + 0.035 * stone + 0.02 * g[i]; t[i] = 0.55 * q + 0.35 * f2[i] + 0.12 * A.r(i, 3) + 0.07 * B.r(i, 3) + 0.24 * g[i] + stone * (0.26 * C.r(i, 2) - 0.06);
    }
  },
  ice(t, h) {                                                         // lake ice: white cracks, bubbles, cloud. The height holds the cracks themselves.
    const A = cells(3, 111), B = cells(9, 112), C = cells(44, 113), f = fbm(4, 4, 6, 114), lines = make(), dump = make();
    for (let k = 0; k < 17; k++) { const r = (s) => hash(k, s, 115); stroke(lines, dump, r(1) * N, r(2) * N, r(3) * 6.2832, 120 + 420 * r(4), 1.1 + 0.7 * r(5), (r(6) - 0.5) * 0.8, 0.5 + 0.5 * r(7), 0.15, 1, 1, true); }
    for (let i = 0; i < h.length; i++) {
      const w = 0.12 * (f[i] - 0.5), a = 1 - st(0, 0.022, Math.abs(A.b[i] - A.a[i] + w)), b = B.r(i, 1) > 0.55 ? 0.5 * (1 - st(0, 0.03, Math.abs(B.b[i] - B.a[i] + w))) : 0, o = C.r(i, 1) > 0.9 ? 0.55 * st(0.2, 0.08, C.a[i]) : 0;
      h[i] = Math.min(1, Math.max(a, b, o, lines[i]) + 0.16 * st(0.5, 0.75, f[i])); t[i] = f[i];
    }
  },
  cinder(t, h) {                                                      // black ash: grit, sharp cinders and here and there a rough block of lava with flat broken faces
    const f = fbm(5, 5, 7, 131, 0.6), f2 = fbm(8, 8, 6, 132, 0.62), w1 = fbm(5, 5, 3, 137, 0.5), w2 = fbm(6, 6, 3, 138, 0.5), A = cells(6, 133, 1, w1, w2, 1.1), B = cells(17, 134, 1, w2, w1, 1.6), C = cells(50, 135), D = cells(36, 139), g = fbm(120, 120, 2, 136), FA = facets(17, 17, 300, 1.2, f, f2, 1.6), FB = facets(40, 40, 306, 1.1, f2, f, 2);
    for (let i = 0; i < h.length; i++) {
      const p = A.r(i, 1), r = C.r(i, 1), e = A.b[i] - A.a[i] + 0.14 * (f2[i] - 0.5), pit = st(0.05 + 0.2 * D.r(i, 2) * D.r(i, 2), 0.02, D.a[i]) * (D.r(i, 1) > 0.3 ? 1 : 0), lean = (c) => (c.r(i, 4) - 0.5) * c.dx[i] + (c.r(i, 5) - 0.5) * c.dy[i];
      const big = p > 0.8 ? st(0.02, 0.26, e) * (0.42 + 0.3 * A.r(i, 2) + 0.7 * lean(A) + 0.7 * FA.z[i]) : 0, mid = B.r(i, 1) > 0.62 ? st(0.03, 0.34, B.b[i] - B.a[i] + 0.2 * (f[i] - 0.5)) * (0.24 + 0.2 * B.r(i, 2) + 0.36 * lean(B) + 0.3 * FB.z[i]) : 0, small = r > 0.66 ? st(0.05, 0.4, C.b[i] - C.a[i]) * (0.12 + 0.12 * r) : 0, top = Math.max(big, mid, small), on = big > 0.2 && top === big ? 1 : 0;
      h[i] = top * (0.75 + 0.5 * f2[i]) - 0.1 * pit * on + 0.26 * f[i] + 0.1 * f2[i] + 0.04 * g[i]; t[i] = 0.3 * f[i] + 0.3 * g[i] + (!top ? 0.2 : top === big ? 0.05 + 0.24 * A.r(i, 3) + 0.24 * FA.r(i, 1) + 0.4 * (f2[i] - 0.5) : top === mid ? 0.06 + 0.32 * B.r(i, 3) + 0.14 * FB.r(i, 1) : 0.1 + 0.26 * r) * (top ? 0.55 + 0.45 * st(0, 0.12, top) : 1) - 0.4 * pit * on;
    }
  },
  flow(t, h) {                                                        // a mountainside of ash and lava, downhill along the tile's rows: ribs of rough lava, raised edges, smooth ash in the runnels
    const u = fbm(5, 4, 5, 145, 0.55), v = fbm(4, 5, 4, 146), where = fbm(4, 3, 4, 147), f = fbm(12, 9, 6, 143, 0.66), g = fbm(70, 60, 3, 144), a = bent(fbm(9, 2, 6, 141, 0.6), u, v, 150, 120), b = bent(fbm(19, 4, 5, 142, 0.6), u, v, 190, 140);
    for (let i = 0; i < h.length; i++) { a[i] += 0.5 * (f[i] - 0.5) * st(0.35, 0.65, where[i]); const rib = st(0.47, 0.62, a[i]), crest = Math.pow(1 - Math.abs(2 * b[i] - 1), 5) * st(0.42, 0.6, where[i]), dry = st(0.45, 0.3, a[i]); h[i] = 0.9 * a[i] + 0.09 * crest * (0.3 + 0.7 * rib) + 0.3 * f[i] * (0.25 + 0.75 * rib); t[i] = rib * (0.1 + 0.5 * f[i] + 0.22 * g[i]) + (1 - rib) * (0.42 + 0.1 * g[i]) + 0.09 * crest - 0.16 * dry; }
  },
  // A whole wall of bedded rock from afar: six beds of very unequal thickness, the hard ones pale and standing out over the soft ones, plain rock between their edges. They hardly
  // wander here: the bending is done in the world (ground.js: vBend), so a bed keeps its height whichever side the wall is seen from.
  beds(t, h) {
    const B = [[0.23, 0.9, 0.74], [0.05, 0.15, 0.16], [0.12, 0.62, 0.56], [0.17, 0.34, 0.36], [0.33, 1, 0.86], [0.1, 0.2, 0.2]], w = fbm(3, 4, 5, 281, 0.55), w2 = fbm(9, 6, 5, 282, 0.55), f = fbm(4, 5, 6, 283, 0.55), run = fbm(26, 3, 4, 284, 0.55), where = fbm(4, 4, 3, 285), g = fbm(120, 120, 2, 286), top = []; let s = 0; for (const b of B) top.push((s += b[0]) * N);
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const Y = mod(y + 60 + 13 * (w[i] - 0.5) + 9 * (w2[i] - 0.5), N); let k = 0; while (k < B.length - 1 && top[k] <= Y) k++; const b = B[k], up = B[(k + 1) % B.length], dn = B[(k + B.length - 1) % B.length], under = top[k] - Y, over = Y - (k ? top[k - 1] : 0), hi = 0.5 * st(3, 0, under), lo = 0.5 * st(3, 0, over);
      const out = b[1] + (up[1] - b[1]) * hi + (dn[1] - b[1]) * lo, tone = b[2] + (up[2] - b[2]) * hi + (dn[2] - b[2]) * lo, hard = b[1] > 0.5 ? 1 : 0, shade = up[1] > b[1] ? (up[1] - b[1]) * st(15, 2, under) : 0, rim = up[1] < b[1] ? (b[1] - up[1]) * st(6, 1, under) : 0;
      const n = 7 + 2 * (k % 3), c = mod(x / N * n + 0.9 * (w[i] - 0.5) + 0.37 * k, n), j = Math.floor(c), id = j + 20 * k, split = hard && hash(id, 1, 287) > 0.35 ? st(2.6, 0.6, Math.abs(c - j - 0.5 - 0.6 * (hash(id, 2, 287) - 0.5)) / n * N) * st(0.4, 0.56, where[i]) : 0, block = hard * (hash(id, 3, 287) - 0.5);
      h[i] = 0.62 * out + 0.34 * f[i] - 0.1 * split + 0.03 * g[i]; t[i] = 0.5 * tone + 0.04 * block + 0.3 * f[i] - 0.34 * shade + 0.2 * rim - 0.16 * split - 0.16 * st(0.58, 0.8, run[i]) + 0.1 * g[i];
    }
  },
  cliff(t, h) {                                                       // sandstone from the front, up along the tile's rows: beds of every thickness that swell and thin out, ledges with their shadows, few cracks
    const w = fbm(2, 3, 5, 151, 0.5), w2 = fbm(5, 4, 5, 152, 0.55), f = fbm(9, 14, 6, 153, 0.62), g = fbm(60, 110, 2, 154), fade = fbm(3, 9, 4, 155), thin = fbm(3, 40, 3, 158, 0.55), { B, at } = BEDS, m = B.length;
    const crack = (x, Y, k, b, tall) => { const c = (x + 26 * (w2[(Y | 0) * N + (x | 0)] - 0.5)) / N * b.cracks + 7 * b.tone, j = Math.floor(c); let v = 0, block = j; for (let q = -1; q <= 1; q++) { const id = mod(j + q, b.cracks) + 40 * b.k, r = hash(id, 1, 157), p = j + q + 0.7 * (hash(id, 2, 157) - 0.5), d = Math.abs(c - p) / b.cracks * N; if (q <= 0 && c > p) block = j + q + 1; if (r > 0.72 && tall > 1 - 2 * hash(id, 3, 157)) v = Math.max(v, (0.3 + 0.5 * hash(id, 4, 157)) * st(2.6, 0.5, d)); } return [v, hash(mod(block, b.cracks) + 40 * b.k, 5, 157) - 0.5]; };
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const Y = mod(y + 24 * (w[i] - 0.5) + 12 * (w2[i] - 0.5), N), k = at[Y | 0], b = B[k], up = B[(k + 1) % m], dn = B[(k + m - 1) % m], under = (k + 1 < m ? up.y : N) - Y, over = Y - b.y, s = 0.1 + 0.9 * st(0.38, 0.58, fade[i]);
      const [c, o] = crack(x, Y, k, b, Math.min(1, over / Math.max(1, over + under))), hi = 0.5 * st(2.2, 0, under), lo = 0.5 * st(2.2, 0, over), out = b.out + (up.out - b.out) * hi + (dn.out - b.out) * lo, tone = b.tone + (up.tone - b.tone) * hi + (dn.tone - b.tone) * lo;   // both sides of a border agree on it, so it's a smooth line and not a stair
      const shadow = up.out > b.out + 0.1 ? st(13, 1.5, under) * st(-1.5, 2, under) * (up.out - b.out) : 0, rim = up.out < b.out - 0.1 ? st(5, 1, under) * (b.out - up.out) : 0;
      h[i] = 0.66 * out * s + 0.05 * o * s - 0.16 * c + 0.4 * f[i] + 0.09 * thin[i] + 0.04 * g[i]; t[i] = 0.42 * tone * s + 0.07 * o * s - 0.26 * c - 0.6 * shadow * s + 0.34 * rim * s + 0.34 * f[i] + 0.14 * thin[i] + 0.12 * g[i];
    }
  },
  granite(t, h) {                                                     // massive: a few long joints with rounded edges, shells that have flaked off, dark streaks where water runs, no beds
    const w = fbm(3, 3, 5, 161, 0.5), w2 = fbm(3, 3, 5, 162, 0.5), f = fbm(4, 4, 6, 163, 0.5), long = fbm(22, 2, 4, 164, 0.55), where = fbm(3, 3, 3, 165), g = fbm(120, 120, 2, 166), shell = bent(fbm(3, 3, 3, 167), w, w2, 90, 90);
    const line = (v, k, s, r) => { const c = v * k, j = Math.floor(c), q = c - j; let d = 9, m = 0; for (const u of [0, 1]) { const id = mod(j + u, k), a = Math.abs(q - u - 0.5 * (hash(id, s, 168) - 0.5) * (u ? 1 : 1)); if (hash(id, s + 1, 168) < r && a < d) { d = a; m = hash(id, s + 2, 168); } } return [d / k * N, m]; };
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const X = x / N, Y = y / N, [a, am] = line(mod(X + 0.16 * (w[i] - 0.5) + 0.05 * (f[i] - 0.5) + 0.0, 1), 5, 1, 0.75), [b, bm] = line(mod(Y + 0.26 * (w2[i] - 0.5) + 0.04 * (f[i] - 0.5), 1), 4, 5, 0.8), [c, cm] = line(mod(X - Y + 0.2 * (w2[i] - 0.5), 1), 3, 9, 0.7), [d, dm] = line(mod(Y + 0.2 * (w[i] - 0.5) + 0.06 * (f[i] - 0.5), 1), 11, 13, 0.3);
      const see = (m, k) => st(0.3, 0.55, where[(i + 97 * k) % h.length] + 0.35 * (m - 0.3)), J = [[a, see(am, 1), 1], [b, see(bm, 2), 1], [c, see(cm, 3) * 0.8, 0.8], [d, see(dm, 5) * 0.55, 0.45]]; let round = 0, crack = 0; for (const [e, v, big] of J) { round += v * big * Math.exp(-e / (15 * big)); crack = Math.max(crack, v * st(3.2, 0.8, e)); }
      const q = shell[i] * 5, n = Math.floor(q), z = q - n, step = st(0, 0.05, z) * (1 - 0) , sh = st(0.45, 0.6, where[(i + 40000) % h.length]);
      h[i] = 0.75 * f[i] - 0.42 * round + 0.1 * sh * (n + step) + 0.02 * g[i]; t[i] = 0.42 * f[i] - 0.5 * crack - 0.16 * round - 0.16 * st(0.56, 0.78, long[i]) * st(0.35, 0.6, w[i]) - 0.3 * sh * st(0.16, 0.05, z) * st(0, 0.03, z) + 0.34 * g[i];
    }
  },
  limestone(t, h) {                                                   // pale walls the rain has cut into: flutes side by side with sharp crests, a few level partings, small holes along them
    const w = fbm(4, 2, 5, 171, 0.5), w2 = fbm(5, 4, 5, 172, 0.5), f = fbm(4, 4, 6, 173, 0.52), g = fbm(110, 110, 2, 174), where = fbm(4, 5, 4, 175), P = cells(34, 176, 1, f, w2, 4), long = fbm(30, 2, 4, 177, 0.55), run = fbm(5, 7, 3, 179);
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const cut = (k, s, a) => { const q = k * x / N + a * (w[i] - 0.5) + 0.5 * a * (w2[i] - 0.5), j = Math.floor(q), u = 2 * (q - j) - 1; return [u * u, hash(mod(j, k), s, 178)]; }, [a, ar] = cut(17, 1, 3.4), [b, br] = cut(41, 2, 5), deep = st(0.36, 0.62, where[i] + 0.22 * (ar - 0.5)), Y = 5 * y / N + 0.55 * (w[i] - 0.5) + 0.2 * (w2[i] - 0.5), J = Math.round(Y), bed = Math.abs(Y - J - 0.7 * (hash(mod(J, 5), 4, 178) - 0.5)) / 5 * N, on = (0.35 + 0.65 * hash(mod(J, 5), 3, 178)) * st(0.36, 0.56, run[i]);
      const part = on * st(5, 1, bed), hole = P.r(i, 1) > 0.86 ? st(0.36 + 0.2 * P.r(i, 2), 0.1, P.a[i]) * (0.4 + 0.6 * P.r(i, 3)) : 0;
      h[i] = 0.8 * f[i] + 0.34 * deep * a + 0.1 * (0.35 + 0.65 * deep) * b * br - 0.12 * part - 0.12 * hole + 0.02 * g[i]; t[i] = 0.4 * f[i] + 0.2 * deep * a + 0.06 * b - 0.34 * part - 0.3 * hole - 0.3 * st(0.56, 0.8, long[i]) + 0.2 * g[i];
    }
  },
  karst(t, h) {                                                       // limestone from above: blocks between deep rounded clefts, runnels that lead into them, shallow pans, pits
    const f = fbm(4, 4, 5, 181, 0.5), f2 = fbm(4, 4, 5, 182, 0.5), g = fbm(110, 110, 2, 183), A = cells(6, 184, 1, f, f2, 2.1), r = bent(fbm(7, 7, 3, 185), f, f2, 80, 80), D = cells(9, 186, 0.9, f2, f, 0.5), P = cells(40, 187);
    for (let i = 0; i < h.length; i++) {
      const e = A.b[i] - A.a[i], open = mod(A.r(i, 6) + A.r2(i, 6), 1) > 0.42 ? 0.2 + 0.8 * st(0.36, 0.72, f2[i]) : 0, cleft = open ? 1 - st(0.02 * open, 0.13 * open, e) : 0, round = open * Math.exp(-e / 0.1), n = Math.abs(2 * r[i] - 1), run = st(0.09, 0.02, n) * st(0.95, 0.35, e) * (A.r(i, 1) > 0.3 ? 1 : 0.2), pan = D.r(i, 1) > 0.62 ? st(0.42, 0.3, D.a[i]) * (1 - cleft) : 0, pit = P.r(i, 1) > 0.88 ? st(0.42 * (0.35 + P.r(i, 2)), 0.08, P.a[i]) : 0;
      h[i] = 0.55 * f[i] - 0.55 * cleft - 0.2 * round - 0.14 * run - 0.1 * pan - 0.08 * pit + 0.02 * g[i]; t[i] = 0.4 * f[i] - 0.75 * cleft - 0.22 * run - 0.12 * pan - 0.24 * pit + 0.1 * A.r(i, 2) + 0.22 * g[i];
    }
  },
  schist(t, h) {                                                      // dark, split into thin plates that dip to one side; each ends in a broken edge with a line of shade under it
    const w = fbm(4, 4, 5, 191, 0.55), w2 = fbm(5, 5, 5, 192, 0.55), f = fbm(4, 4, 6, 193, 0.55), g = fbm(110, 110, 2, 194), where = fbm(5, 4, 4, 195), J = cells(5, 196, 1, w, w2, 0.9);
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      let z = 0, q = 0; for (const [a, b, wob, amp, s] of [[9, 4, 2.2, 1, 1], [25, 11, 3.6, 0.5, 2], [57, 25, 5, 0.22, 3]]) { const c = a * y / N - b * x / N + wob * (w[i] - 0.5) + 0.5 * wob * (w2[i] - 0.5), j = Math.floor(c), u = c - j, id = mod(j, 997), r = hash(id, s, 197), on = st(0.3, 0.55, where[i] + 0.5 * (r - 0.5) + 0.1 * (s - 1)), e = 1.6 * a / N, saw = u < 1 - e ? u / (1 - e) : (1 - u) / e; z += amp * on * (0.2 * saw + 0.1 * r); q += amp * on * (0.2 * (r - 0.5) - 0.62 * st(5 * e, 1.2 * e, u) + 0.24 * st(1 - 4 * e, 1 - 1.4 * e, u)); }
      const e = J.b[i] - J.a[i], joint = J.r(i, 1) > 0.45 ? 1 - st(0.01, 0.045, e) : 0; h[i] = 0.7 * f[i] + 0.55 * z - 0.2 * joint + 0.12 * J.r(i, 2) + 0.02 * g[i]; t[i] = 0.34 * f[i] + 0.55 * q - 0.35 * joint + 0.1 * J.r(i, 3) + 0.22 * g[i];
    }
  },
  columns(t, h) {                                                     // basalt: upright columns of uneven width, each cut across here and there, some broken off short
    const w = fbm(3, 3, 5, 211, 0.5), f = fbm(6, 6, 6, 212, 0.55), g = fbm(110, 110, 2, 213), K = 15, X0 = Array.from({ length: K }, (_, k) => k + 0.62 * (hash(k, 1, 214) - 0.5));
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const c = K * x / N + 0.9 * (w[i] - 0.5) + 0.14 * (f[i] - 0.5); let j = Math.floor(c) - 1, l = 0, r = 0; for (let q = 0; q < 3; q++) { l = X0[mod(j, K)] + j - mod(j, K); r = X0[mod(j + 1, K)] + j + 1 - mod(j + 1, K); if (c >= l && c < r) break; j++; }
      const id = mod(j, K), u = (c - l) / (r - l), px = Math.min(c - l, r - c) / K * N, n = 3 + Math.floor(5 * hash(id, 2, 214)), v = n * y / N + hash(id, 3, 214) + 0.12 * (f[i] - 0.5), s = Math.floor(v), sv = v - s, seg = mod(s, n) + 20 * id, up = mod(s + 1, n) + 20 * id, out = hash(seg, 4, 214), above = hash(up, 4, 214), py = Math.min(sv, 1 - sv) / n * N, edge = 0.3 + 0.4 * hash(id, 5, 214), facet = u < edge ? u / edge : (1 - u) / (1 - edge), hang = (1 - sv) / n * N;
      const gap = st(3.4, 0.8, px), cut = st(2.4, 0.6, py) * (hash(seg, 6, 214) > 0.4 ? 1 : 0.25); h[i] = 0.3 * facet + 0.5 * out - 0.3 * gap - 0.1 * cut + 0.22 * f[i] + 0.03 * g[i]; t[i] = 0.14 * out + 0.12 * (u < edge ? 1 : 0) - 0.6 * gap - 0.26 * cut - (above > out + 0.12 ? 0.5 * (above - out) * st(16, 2, hang) : 0) + 0.3 * f[i] + 0.12 * hash(id, 7, 214) + 0.22 * g[i];
    }
  },
  grain(t, h) {                                                       // rock at arm's length: rough, chipped in small flat faces, a sprinkle of crystals, some pits
    const f = fbm(4, 4, 7, 221, 0.7), f2 = fbm(5, 5, 7, 222, 0.7), g = fbm(128, 128, 2, 225), A = cells(64, 223), P = cells(19, 227, 1, f2, f, 2.4), D = facets(8, 8, 312, 1.1, f, f2, 1.8);
    for (let i = 0; i < h.length; i++) { const pit = P.r(i, 1) > 0.84 ? st(0.34 * (0.4 + P.r(i, 2)), 0.06, P.a[i]) : 0, k = A.r(i, 1); h[i] = 0.75 * f[i] + 0.3 * D.z[i] + 0.03 * g[i] - 0.14 * pit; t[i] = 0.5 * f2[i] + 0.18 * D.r(i, 1) + (k > 0.84 ? 0.3 : k < 0.12 ? -0.3 : 0) + 0.2 * g[i] - 0.35 * pit; }
  },
  serac(t, h) {                                                       // a glacier's front: broken off at every angle, each face with its own light, a few deep clefts, thin layers of dirt that bend with the ice
    const w = fbm(3, 3, 5, 231, 0.5), w2 = fbm(3, 3, 5, 232, 0.5), f = fbm(5, 4, 6, 233, 0.5), g = fbm(90, 60, 2, 234), where = fbm(3, 4, 4, 238), lay = bent(fbm(2, 26, 3, 237, 0.6), w, w2, 60, 90), C = cells(5, 235, 1, w, w2, 1.2, 2), A = facets(6, 3, 240, 1.1, w, w2, 1), B = facets(15, 9, 246, 1, w2, w, 1.4), D = facets(38, 27, 252, 0.9, f, w, 2);
    for (let i = 0; i < h.length; i++) {
      const a = C.r(i, 1), b = C.r2(i, 1), wide = Math.abs(a - b) > 0.2 ? 0.02 + 0.3 * st(0.45, 0.85, where[i] + 0.2 * (f[i] - 0.5)) : 0, cleft = wide ? st(1, 0.35, (C.b[i] - C.a[i]) / wide) : 0;
      h[i] = 0.9 * A.z[i] + 0.46 * B.z[i] + 0.17 * D.z[i] + 0.12 * f[i] - 0.75 * cleft + 0.004 * g[i]; t[i] = 0.2 * (A.r(i, 1) - 0.5) + 0.16 * (B.r(i, 1) - 0.5) + 0.3 * f[i] - 0.5 * cleft - 0.24 * st(0.62, 0.8, lay[i]) + 0.12 * g[i];
    }
  },
  shingle(t, h) {                                                     // pebbles rolled round by water
    const A = cells(15, 121, 0.86), B = cells(36, 122, 0.9), f = fbm(8, 8, 5, 123);
    for (let i = 0; i < h.length; i++) { const w = 0.1 * (f[i] - 0.5), dome = (c, k) => Math.sqrt(Math.max(0, 1 - (c.a[i] + w) * (c.a[i] + w) / k)), a = A.r(i, 1) > 0.22 ? dome(A, 0.24) : 0, b = 0.55 * dome(B, 0.26); h[i] = Math.max(a * (0.75 + 0.25 * A.r(i, 2)), b) + 0.04 * f[i]; t[i] = (a > b ? 0.12 + 0.8 * A.r(i, 3) : 0.1 + 0.6 * B.r(i, 3)) * (0.45 + 0.55 * st(0, 0.5, Math.max(a, b * 1.6))) + 0.12 * f[i]; }
  },
};
const FACETED = { serac: 3.4, columns: 1.5, beds: 1.6 };                         // their few deep clefts would leave next to no light and shade for the flat faces between them
// One pattern as four numbers a point: brightness round its mean, slope along x and along y (rise over run, scaled so that most
// lie well inside -1..1), height 0..1
export function paintLayer(id, out = new Uint8Array(N * N * 4), at = 0) {
  const t = make(), h = make(), n = N * N, b = (v) => v <= -1 ? 0 : v >= 1 ? 255 : Math.round(127.5 + 127.5 * v); PAINT[id](t, h);
  let m = 0, s = 0, g = 0; for (const v of t) m += v; m /= n; for (const v of t) s += (v - m) * (v - m); s = Math.sqrt(s / n) || 1;
  const slope = (y, x) => [h[y * N + ((x + 1) & (N - 1))] - h[y * N + ((x - 1) & (N - 1))], h[((y + 1) & (N - 1)) * N + x] - h[((y - 1) & (N - 1)) * N + x]];
  for (let y = 0; y < N; y += 3) for (let x = 0; x < N; x += 3) { const q = slope(y, x); g += q[0] * q[0] + q[1] * q[1]; } g = (Math.sqrt(g / Math.ceil(N / 3) ** 2) || 1) / (FACETED[id] ?? 1);
  const e = id === 'ice' ? h : level(h);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, k = at + i * 4, gx = h[y * N + ((x + 1) & (N - 1))] - h[y * N + ((x - 1) & (N - 1))], gy = h[((y + 1) & (N - 1)) * N + x] - h[((y - 1) & (N - 1)) * N + x]; out[k] = b((t[i] - m) / (3 * s)); out[k + 1] = b(gx / (2.6 * g)); out[k + 2] = b(gy / (2.6 * g)); out[k + 3] = Math.round(255 * Math.min(1, Math.max(0, e[i]))); }
  return out;
}
export function paintLayers() { const out = new Uint8Array(N * N * 4 * LAYERS.length); LAYERS.forEach((id, i) => paintLayer(id, out, i * N * N * 4)); return out; }
// Clouds for bending and breaking up borders: two of them, a fine grain, and long streaks; each spread evenly over 0..1
export function paintNoise() {                                        // 0..1 as 16-bit floats: in 8 bits a border drawn from the largest cloud climbs in stairs of 40 cm
  const out = new Uint16Array(N * N * 4), F = [fbm(5, 5, 7, 201, 0.58), fbm(5, 5, 7, 202, 0.58), fbm(110, 110, 2, 203), fbm(36, 3, 4, 204, 0.6)].map(level);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) out[i * 4 + c] = toHalf(F[c][i]); return out;
}

// Country: [pattern, second pattern in patches, the patches' share, the soil, the share of low places, what lies dead between the
// plants, how far the ground at your feet is that soil and litter and not the plants' own colour, which is what you see from afar]
const KIND = {
  blue_ice: ['gravel', 'rock', 0.2, '#2f3037', 0.16, '#6a6f76', 0], fellfield: ['gravel', 'heath', 0.36, '#554e3e', 0.18, '#8a8570', 0.25], pine_valley: ['litter', 'heath', 0.36, '#46382a', 0.18, '#6b5c42', 0.6],
  dwarf_pine: ['heath', 'gravel', 0.3, '#4a4030', 0.18, '#6f6a4c', 0.5], tundra: ['heath', 'gravel', 0.34, '#5a4c38', 0.18, '#8b7f5c', 0.5], russet: ['heath', 'grass', 0.3, '#4a382b', 0.18, '#7f6246', 0.65],
  bleached: ['grass', 'soil', 0.3, '#75674f', 0.14, '#a2936f', 0.5], birch: ['grass', 'litter', 0.42, '#4f4029', 0.16, '#8a7444', 0.6], larch: ['litter', 'grass', 0.36, '#553f2a', 0.16, '#8a6a3e', 0.6],
  sage: ['soil', 'heath', 0.3, '#8a7a5e', 0.18, '#a89c7c', 0.35], cold_desert: ['sand', 'gravel', 0.26, '#ad9372', 0.1, '#c4ab86', 0], heather: ['heath', 'grass', 0.28, '#40372a', 0.18, '#5d5a3e', 0.8],
  green_cliffs: ['grass', 'heath', 0.16, '#453f28', 0.12, '#68713f', 0.55], meadow: ['grass', 'heath', 0.1, '#504a2c', 0.1, '#7d7c48', 0.55], steppe: ['grass', 'soil', 0.18, '#85714f', 0.18, '#b5a676', 0.5],
  gold_grass: ['grass', 'soil', 0.16, '#7a6040', 0.18, '#b49b68', 0.65], gallery: ['litter', 'grass', 0.5, '#4f4028', 0.14, '#80703e', 0.55], cinder: ['cinder', 'lava', 0.2, '#2a211d', 0.07, '#4a3a32', 0],
  black_shore: ['grass', 'gravel', 0.22, '#3b3832', 0.18, '#6f6b4c', 0.5], dune_grass: ['sand', 'grass', 0.42, '#c0aa7c', 0.12, '#cdb98c', 0.3], cold_shore: ['shingle', 'gravel', 0.34, '#4f5355', 0.14, '#7d8281', 0],
};
// Soil and loose rock below, in the same words. How much of it shows follows from the tint the map gives it.
const GEO = {
  forest: ['litter', 'heath', 0.26, '#3b3022', 0.18, '#5d5233', 0.4], alluvium: ['shingle', 'sand', 0.5, '#8a7657', 0.14, '#b7a37e', 0], limestone: ['gravel', 'gravel', 0, '#8d866f', 0.16, '#cfc8b2', 0],
  volcanic: ['cinder', 'lava', 0.2, '#2a211d', 0.07, '#4a3a32', 0], lava: ['cinder', 'lava', 0.2, '#1c1716', 0.12, '#4a3a32', 0], sandstone: ['gravel', 'sand', 0.45, '#8a5a34', 0.16, '#c49a6c', 0], iron_hill: ['gravel', 'soil', 0.4, '#5f2c1c', 0.22, '#a05a38', 0], coal_measures: ['gravel', 'soil', 0.4, '#2b2b2c', 0.24, '#5c5c5e', 0],
  old_seabed: ['soil', 'gravel', 0.4, '#5f4f5d', 0.16, '#8f7f8c', 0], dark_belt: ['gravel', 'rock', 0.3, '#22251f', 0.2, '#4b5243', 0], basin_beds: ['soil', 'cracks', 0.3, '#94753c', 0.16, '#c2a468', 0],
  salt_dome: ['cracks', 'gravel', 0.3, '#bdb0a8', 0.1, '#e6dfd8', 0], salt_flat: ['cracks', 'cracks', 0, '#b9a996', 0.08, '#e8dfd2', 0], red_soil: ['soil', 'gravel', 0.26, '#74412c', 0.2, '#a87454', 0],
  limestone_granite_contact: ['gravel', 'rock', 0.4, '#786570', 0.18, '#b8a6ae', 0], granite: ['gravel', 'rock', 0.3, '#6e6562', 0.18, '#a39a96', 0], dry_lake: ['cracks', 'cracks', 0, '#b8b096', 0.08, '#e6e0cc', 0],
  quartz_veins: ['gravel', 'soil', 0.3, '#9c94a0', 0.16, '#e0dbe2', 0], black_sand: ['sand', 'shingle', 0.16, '#15161a', 0.1, '#33353b', 0],
};

// THE ROCKS. Each has a face of its own, right from an arm's length to the far side of the map: c its colour, d the second one (its beds or
// patches), stain what the water leaves on it (how much: 0..1), side: its picture from the front, top: from above, rough: how deep that is
// cut, bands: how far the beds differ, grit: how strongly the grain shows at arm's length, lichen: how much of that. In the map's own colours (sRGB).
export const ROCKS = {
  granite:    { c: '#8b8885', d: '#a19c97', stain: '#4a4746', much: 0.55, side: 'granite', top: 'granite', rough: 0.75, bands: 0.25, grit: 1, lichen: 1 },         // the start valley and the Gate: grey, massive
  gneiss:     { c: '#77746e', d: '#8d877b', stain: '#4b4740', much: 0.5, side: 'granite', top: 'granite', rough: 0.8, bands: 0.4, grit: 0.9, lichen: 1 },           // Bleakmoor
  scarp:      { c: '#66534a', d: '#7d6153', stain: '#8a4a2e', much: 0.85, side: 'granite', top: 'rock', rough: 0.95, bands: 0.6, grit: 0.8, lichen: 0.5 },             // the western scarp: darker, stained with rust
  limestone:  { c: '#beb8a6', d: '#d6d0bf', stain: '#77736a', much: 0.5, side: 'limestone', top: 'karst', rough: 1, bands: 0.35, grit: 0.55, lichen: 0.7 },            // the Knuckles, the Sail
  sandstone:  { c: '#b18f70', d: '#c9ab8a', stain: '#86604a', much: 0.45, side: 'cliff', top: 'rock', rough: 0.9, bands: 1, grit: 0.6 },                  // Windpan and its buttes: banded
  schist:     { c: '#46474e', d: '#5b5c64', stain: '#2f3036', much: 0.35, side: 'schist', top: 'schist', rough: 0.85, bands: 0.5, grit: 0.7, lichen: 0.3 },            // the White Mountain
  slate:      { c: '#6b6965', d: '#817b71', stain: '#474540', much: 0.4, side: 'schist', top: 'schist', rough: 0.8, bands: 0.5, grit: 0.7, lichen: 0.9 },              // the Larches
  greystone:  { c: '#85867a', d: '#a19f90', stain: '#4f5544', much: 0.6, side: 'cliff', top: 'rock', rough: 0.95, bands: 0.7, grit: 0.7, lichen: 1 },                // the Sound: grey-green, wet
  basalt:     { c: '#403c3a', d: '#504a47', stain: '#5b3d31', much: 0.4, side: 'columns', top: 'rock', rough: 1, bands: 0.4, grit: 0.7 },                 // Cinder Country and the black coast
  iron:       { c: '#8c4d38', d: '#a4603f', stain: '#5a2c20', much: 0.6, side: 'granite', top: 'rock', rough: 0.9, bands: 0.6, grit: 0.8 },
  coal:       { c: '#4b4a4b', d: '#67635f', stain: '#2b2b2c', much: 0.4, side: 'cliff', top: 'rock', rough: 0.9, bands: 1, grit: 0.6 },
  quartz:     { c: '#e3dfe4', d: '#f3f0f3', stain: '#b5adb3', much: 0.3, side: 'granite', top: 'granite', rough: 0.8, bands: 0.2, grit: 0.4 },
  mauve:      { c: '#8d7f8b', d: '#a5969f', stain: '#665865', much: 0.4, side: 'cliff', top: 'rock', rough: 0.9, bands: 0.8, grit: 0.6 },
  salt:       { c: '#e0d8d0', d: '#efe9e2', stain: '#b8a898', much: 0.4, side: 'limestone', top: 'karst', rough: 0.7, bands: 0.4, grit: 0.3 },
};
export const ROCK_IDS = Object.keys(ROCKS);
// Which rock a region stands on, and how far beyond its border that rock reaches: the basin's limestone gives way early, Windpan's sandstone goes
// right down its cliffs. A cliff of the layout can have a rock of its own, for so many metres on both sides: the western scarp has.
export const REGION_ROCK = { valley: ['granite', 1], basin: ['limestone', 0.5], lava: ['basalt', 0.5], coast: ['greystone', 1], knuckles: ['limestone', 1], lakeland: ['slate', 0.9], north: ['gneiss', 1], airfield: ['basalt', 0.9], glacier: ['schist', 1.1], plateau: ['sandstone', 4] };
export const CLIFF_ROCK = { scarp: ['scarp', 430] };
export const GEO_ROCK = { limestone: 'limestone', volcanic: 'basalt', lava: 'basalt', iron_hill: 'iron', coal_measures: 'coal', old_seabed: 'mauve', dark_belt: 'schist', salt_dome: 'salt', granite: 'granite', sandstone: 'sandstone', quartz_veins: 'quartz', limestone_granite_contact: 'mauve' };
// A region nobody has listed: by its name and its cold
export const rockOf = (r) => REGION_ROCK[r.id] ?? [/salt/.test(r.id) ? 'salt' : /lava|volcan|cinder|ash/.test(r.id) ? 'basalt' : /ice|glacier|snow/.test(r.id) ? 'schist' : /mesa|desert|table|canyon/.test(r.id) ? 'sandstone' : /lime|karst/.test(r.id) ? 'limestone' : 'granite', 1];

const rgb = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)], linear = (c) => c.map((v) => Math.pow(v / 255, 2.2));
// A country the table doesn't know yet: by its name first, then by how warm and how wet it is. Its colours come from its own.
export function guess(id, q = {}) {
  const says = (re) => re.test(`${id} ${q.name ?? ''}`.toLowerCase()), { t = 0, m = 0.4, trees = 0 } = q, a = q.a ?? [140, 135, 110], hex = (c, k) => `#${c.map((v) => Math.min(255, Math.round(v * k)).toString(16).padStart(2, '0')).join('')}`;
  const p = says(/salt|playa|pan\b|dry lake|mud/) ? ['cracks', 'soil', 0.15] : says(/lava|cinder|ash|volcan/) ? ['lava', 'gravel', 0.3] : says(/dune|sand|desert/) ? ['sand', 'gravel', 0.3] : says(/shingle|pebble|shore|beach/) ? ['shingle', 'gravel', 0.3]
    : says(/scree|stone|stony|rock|barren|moraine|karst/) ? ['gravel', 'heath', 0.3] : says(/moss|bog|fen|heath|moor|scrub|shrub|sage|lichen/) ? ['heath', 'grass', 0.3] : trees > 0.4 || says(/wood|forest|taiga/) ? ['litter', 'grass', 0.38] : says(/grass|meadow|steppe|prairie|marsh|reed|pasture/) ? ['grass', 'soil', 0.16]
      : t < -14 ? ['gravel', 'heath', 0.25] : m < 0.1 ? ['sand', 'gravel', 0.4] : t > 2 && m > 0.15 ? ['grass', 'soil', 0.16] : ['heath', 'gravel', 0.3];
  return [...p, hex(a, 0.55), 0.16, hex(a, 0.82), p[0] === 'grass' || p[0] === 'heath' || p[0] === 'litter' ? 0.55 : 0];
}
export const kindLook = (id) => KIND[id] ?? guess(id, BIOMES[id]), geoLook = (id) => GEO[id] ?? guess(id, { a: GEOLOGY[id]?.c });
// The table the shader reads: a row for each country (cover.js's order), then one for each kind of rock and soil; five texels a row:
// patterns and shares | the soil, how strongly the map tints with it | what lies between the plants, how much of it shows | tree tops | its own
// colour, as square roots of linear light, close to the sRGB numbers the map mixes its colours in.
export const KIND_IDS = Object.keys(BIOMES), GEO_IDS = Object.keys(GEOLOGY);
export function lookTable() {
  const rows = [...KIND_IDS.map((id) => [kindLook(id), 1, BIOMES[id], BIOMES[id].a.map((v, i) => (v + BIOMES[id].b[i]) / 2)]), ...GEO_IDS.map((id) => [geoLook(id), GEOLOGY[id].s, null, GEOLOGY[id].c])], out = new Float32Array(rows.length * 20), root = (c) => linear(c).map(Math.sqrt);
  rows.forEach(([q, tint, biome, own], r) => {
    const tree = biome?.trees > 0 ? linear(TREES[biome.tree]?.top ?? [50, 66, 48]) : [0.03, 0.05, 0.03];
    out.set([LAYERS.indexOf(q[0]), LAYERS.indexOf(q[1]), q[2], q[4], ...linear(rgb(q[3])), tint, ...linear(rgb(q[5])), q[6], ...tree, biome?.trees > 0 ? 1 : 0, ...root(own), 1], r * 20);
  });
  return { width: 5, height: rows.length, data: out };
}
// A colour of the map as daylight() in ground.js draws it: pale rock much darker than the map's, so that its shape shows in full sun
export function dim(hex) { const c = linear(rgb(hex)), l = 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2], k = (1 - 0.48 * st(0.15, 0.62, l) + 0.1 * st(0.72, 0.9, l)); return c.map((v) => (v + (l - v) * 0.06) * k); }

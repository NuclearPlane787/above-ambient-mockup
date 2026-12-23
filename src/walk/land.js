// The land as a walker meets it: the one source for heights, water, slope, country and temperature. No DOM, no three.js,
// so Node tests use the same land. Large shapes are the map's 4 m samples, drawn through a smooth surface that never
// overshoots; fine detail is procedural and never moves the ground by more than DETAIL_M.
import { SIZE_M, HALF_M, LIMITS, LAPSE_C_PER_M } from '../constants.js';
import { groundSampler, BIOMES } from '../colour.js';
import { climateField, dayCurve } from '../climate.js';
import { hash } from '../gen/noise.js';
import { beyond } from '../gen/beyond.js';

export const DETAIL_M = 0.3, DETAIL_N = 256, DETAIL_CELL_M = 0.25;   // the detail tile: 256 x 256 values, 64 m a side
const TURN = [0.8 / 1.7, 0.6 / 1.7];                                 // its second reading is turned and stretched, so no repeat shows

// A tile of bumps in -1..1 that joins up with itself: wavelengths 16 m down to 1 m. The shader reads this same array.
export const DETAIL = (() => {
  const N = DETAIL_N, out = new Float32Array(N * N), parts = [[4, 0.34], [8, 0.3], [16, 0.2], [32, 0.1], [64, 0.06]]; let top = 0;
  for (const [p, a] of parts) for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const x = c / N * p, y = r / N * p, ix = Math.floor(x), iy = Math.floor(y), u = x - ix, v = y - iy, U = u * u * u * (u * (u * 6 - 15) + 10), V = v * v * v * (v * (v * 6 - 15) + 10), h = (i, j) => hash((ix + i) % p, (iy + j) % p, 900 + p) * 2 - 1;
    out[r * N + c] += a * ((h(0, 0) * (1 - U) + h(1, 0) * U) * (1 - V) + (h(0, 1) * (1 - U) + h(1, 1) * U) * V);
  }
  for (const v of out) top = Math.max(top, Math.abs(v)); for (let i = 0; i < out.length; i++) out[i] /= top;
  return out;
})();
function tile(x, y) {                                                // the detail tile at a place in metres, joined smoothly
  const N = DETAIL_N, fx = x / DETAIL_CELL_M, fy = y / DETAIL_CELL_M, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, a = ix & 255, b = iy & 255, c = (ix + 1) & 255, d = (iy + 1) & 255;
  return (DETAIL[b * N + a] * (1 - u) + DETAIL[b * N + c] * u) * (1 - v) + (DETAIL[d * N + a] * (1 - u) + DETAIL[d * N + c] * u) * v;
}
// -1..1 at a place; times amplitude (0..1) and DETAIL_M it is the bump in metres
export const bumps = (x, y) => 0.6 * tile(x, y) + 0.4 * tile(x * TURN[0] + y * TURN[1] + 11.3, y * TURN[0] - x * TURN[1] + 4.7);

// cover: buildCover()'s arrays (src/walk/cover.js), or null for the bare land without detail
export function createLand(L, W, cover = null) {
  const { n, step, h, waterKind, waterLevel, frozen, ice } = W, top = new Float32Array(h), N = n * n;
  for (let i = 0; i < N; i++) if (waterKind[i] && frozen[i] && waterLevel[i] > top[i]) top[i] = waterLevel[i];   // you walk on a frozen lake
  const sampler = groundSampler(L), climate = climateField(L), out = beyond(L, W), clamp = (v, a, b) => v < a ? a : v > b ? b : v, q = { z: 0, gx: 0, gy: 0 };
  // Height and slope of the smooth surface: a quadratic B-spline over 3 x 3 samples. ground.js has the same sums in its shader.
  function spline(x, y) {
    const X = clamp(x, -HALF_M, HALF_M), Y = clamp(y, -HALF_M, HALF_M), fc = (X + HALF_M) / step, fr = (HALF_M - Y) / step, c = Math.round(fc), r = Math.round(fr), u = fc - c, v = fr - r;
    const a = [0.5 * (0.5 - u) * (0.5 - u), 0.75 - u * u, 0.5 * (0.5 + u) * (0.5 + u)], b = [0.5 * (0.5 - v) * (0.5 - v), 0.75 - v * v, 0.5 * (0.5 + v) * (0.5 + v)], da = [u - 0.5, -2 * u, u + 0.5], db = [v - 0.5, -2 * v, v + 0.5];
    let z = 0, gx = 0, gr = 0;
    for (let j = 0; j < 3; j++) { const R = clamp(r + j - 1, 0, n - 1) * n; for (let i = 0; i < 3; i++) { const t = top[R + clamp(c + i - 1, 0, n - 1)]; z += t * a[i] * b[j]; gx += t * da[i] * b[j]; gr += t * a[i] * db[j]; } }
    q.z = z; q.gx = gx / step; q.gy = -gr / step;
    if (X !== x || Y !== y) q.z += out(x, y) - out(X, Y);            // beyond the map: simple country, joined to its edge
    return q;
  }
  const base = (x, y) => spline(x, y).z;
  const index = (x, y) => clamp(Math.round((HALF_M - y) / step), 0, n - 1) * n + clamp(Math.round((x + HALF_M) / step), 0, n - 1);
  function amplitude(x, y) {                                         // 0..1, straight between the samples
    if (!cover || Math.abs(x) >= HALF_M || Math.abs(y) >= HALF_M) return 0;
    const fc = (x + HALF_M) / step, fr = (HALF_M - y) / step, c = Math.min(n - 2, fc | 0), r = Math.min(n - 2, fr | 0), u = fc - c, v = fr - r, i = (r * n + c) * 4 + 3, m = cover.mix;
    return ((m[i] * (1 - u) + m[i + 4] * u) * (1 - v) + (m[i + 4 * n] * (1 - u) + m[i + 4 * n + 4] * u) * v) / 255;
  }
  const detail = (x, y) => { const a = amplitude(x, y); return a ? a * DETAIL_M * bumps(x, y) : 0; };
  const height = (x, y) => base(x, y) + detail(x, y);
  // The planner's rule for a 4 m square (checks.js): 0 walkable, 1 too steep, 2 deep open water, 3 off the map
  const lim = Math.tan(LIMITS.walk_max_slope_deg * Math.PI / 180) * step, lim2 = lim * lim * (1 + 1e-6), deep = (i) => waterKind[i] && !frozen[i] && waterLevel[i] - h[i] > LIMITS.wade_depth_m;
  function ground(x, y) {
    if (!(Math.abs(x) < HALF_M && Math.abs(y) < HALF_M)) return 3;
    const i = Math.floor((HALF_M - y) / step) * n + Math.floor((x + HALF_M) / step), a = top[i], b = top[i + 1], c = top[i + n], d = top[i + n + 1], e = Math.max(Math.abs(b - a), Math.abs(d - c)), f = Math.max(Math.abs(c - a), Math.abs(d - b));
    return deep(i) || deep(i + 1) || deep(i + n) || deep(i + n + 1) ? 2 : e * e + f * f <= lim2 ? 0 : 1;
  }
  function water(x, y) {                                             // open or frozen water at a place, or null
    if (Math.abs(x) > HALF_M || Math.abs(y) > HALF_M) return base(x, y) < 0 ? { kind: 3, level: 0, depth: -base(x, y), frozen: false } : null;
    const i = index(x, y); if (!waterKind[i]) return null; const level = waterLevel[i];
    return { kind: waterKind[i], level, depth: Math.max(0, level - (frozen[i] ? h[i] : base(x, y))), frozen: !!frozen[i] };
  }
  function kind(x, y) {                                              // the country here: a copy, safe to keep
    const X = clamp(x, -HALF_M, HALF_M), Y = clamp(y, -HALF_M, HALF_M), s = spline(X, Y), o = sampler(X, Y, s.z, Math.sqrt(s.gx * s.gx + s.gy * s.gy)), i = index(X, Y);
    return { id: o.biome, name: BIOMES[o.biome].name, trees: o.trees, tree: o.tree, snow: o.snow, rock: o.rock, mean: o.mean, wet: o.wet, geology: o.geo, ice: !!ice[i] };
  }
  function temperature(x, y, hour) { const X = clamp(x, -HALF_M, HALF_M), Y = clamp(y, -HALF_M, HALF_M), m = climate.sample(X, Y), w = water(X, Y); return m.mean + m.swing * dayCurve(hour) - LAPSE_C_PER_M * ((w ? w.level : base(X, Y)) - m.ref); }
  return {
    L, W, n, step, top, cover, beyond: out,
    base, detail, height, amplitude, ground, water, kind, temperature,
    slope: (x, y) => { const s = spline(x, y); return { x: s.gx, y: s.gy, tan: Math.sqrt(s.gx * s.gx + s.gy * s.gy) }; },   // uphill in metres a metre, east and north
    walkable: (x, y) => ground(x, y) === 0,
    inside: (x, y, margin = 0) => Math.abs(x) <= HALF_M - margin && Math.abs(y) <= HALF_M - margin,
    size: SIZE_M,
  };
}

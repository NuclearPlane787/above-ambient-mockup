// Temperature and wind anywhere on the map, from the regions' climates.
import { LAPSE_C_PER_M, CLIMATE_BLEND_M, REGION_MAIN_SITE, SIZE_M, HALF_M } from './constants.js';
import { inPolygon, nearestOnLine } from './geometry.js';
import { fbm, noise2 } from './gen/noise.js';

// -1 at 05:00, +1 at 14:00, half a cosine each way
export function dayCurve(hour) {
  const t = (((hour - 5) % 24) + 24) % 24;
  return t <= 9 ? -Math.cos(Math.PI * t / 9) : Math.cos(Math.PI * (t - 9) / 15);
}
export function refHeight(L, r) {
  if (r.ref_m != null) return r.ref_m;
  return (L.sites || []).find((s) => s.id === REGION_MAIN_SITE[r.id])?.z ?? 0;
}
// Each region's share at a point. A region fades out over blend_m on both sides of its border (tight ones first: a tableland
// stops at its cliff, a glacier's cold reaches a little further, open country melts together over about a kilometre).
const BLEND = { plateau: 130, glacier: 320 }, WIDE_M = 760, ease = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
export const blendOf = (r) => r.blend_m ?? BLEND[r.id] ?? WIDE_M;
export function regionWeights(L, x, y, wide = 0) {
  const ux = 300 * fbm(x / 560, y / 560, 641, 3) + 270 * noise2(x / 1500, y / 1500, 643), uy = 300 * fbm(x / 560, y / 560, 642, 3) + 270 * noise2(x / 1500, y / 1500, 644), bend = (r) => wide ? 1 : Math.min(1, Math.max(0, (blendOf(r) - 250) / 510));   // no ruler-straight borders, but a tableland's stays on its cliff
  const R = (L.regions || []).filter((r) => r.polygon?.length > 2 && r.climate), D = R.map((r) => { const q = bend(r), X = x + ux * q, Y = y + uy * q, d = nearestOnLine(r.polygon, X, Y, true).d; return inPolygon(r.polygon, X, Y) ? d : -d; });
  const B = R.map((r) => wide || blendOf(r)), S = R.map((r, i) => ease(0.5 + D[i] / (2 * B[i]))); let t = 0;
  const w = R.map((r, i) => { let v = S[i]; if (!wide) for (let j = 0; j < R.length; j++) if (B[j] < B[i]) v *= 1 - S[j]; const d = Math.max(0, -D[i]), q = 14400 / (d * d + 14400); v += 1e-4 * q * q; t += v; return v; });
  return R.map((r, i) => ({ region: r, w: w[i] / t }));
}
function mix(L, W) {
  let mean = 0, swing = 0, ref = 0, wx = 0, wy = 0, ws = 0;
  for (const { region: r, w } of W) {
    mean += w * r.climate.mean_c; swing += w * r.climate.swing_c; ref += w * refHeight(L, r);
    const a = (r.climate.wind_from_deg ?? 0) * Math.PI / 180, s = r.climate.wind_m_s ?? 0; wx += w * s * Math.sin(a); wy += w * s * Math.cos(a); ws += w * s;
  }
  return { mean, swing, ref, wx, wy, ws };
}
export const meanAt = (L, x, y, h) => { const m = mix(L, regionWeights(L, x, y)); return m.mean - LAPSE_C_PER_M * (h - m.ref); };
export const climateAt = (L, x, y, h, hour) => { const m = mix(L, regionWeights(L, x, y)); return m.mean - LAPSE_C_PER_M * (h - m.ref) + m.swing * dayCurve(hour); };
export function windAt(L, x, y) {
  const m = mix(L, regionWeights(L, x, y));
  return { from_deg: ((Math.atan2(m.wx, m.wy) * 180 / Math.PI) + 360) % 360, m_s: m.ws };
}
// The blend on a coarse grid (weights are smooth), read back with sample(): cheap enough for every pixel.
// How wet the ground is, 0 to 1: each region's own, blended wider than its temperature, more beside lakes, streams and the sea
const WET = { pine_valley: 0.55, gold_grass: 0.2, green_cliffs: 0.85, black_shore: 0.5, blue_ice: 0.5, tundra: 0.34, larch: 0.48, cold_desert: 0.03 };
export const wetOf = (r) => r.climate?.wet ?? WET[r.biome] ?? 0.4;
export function climateField(L, cell = 64) {
  const n = SIZE_M / cell + 1, ids = (L.regions || []).filter((r) => r.polygon?.length > 2 && r.climate), k = ids.length;
  const W = new Float32Array(n * n * k), M = new Float32Array(n * n), S = new Float32Array(n * n), R = new Float32Array(n * n), Q = new Float32Array(n * n), A = new Float32Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c, w = regionWeights(L, c * cell - HALF_M, HALF_M - r * cell), m = mix(L, w);
    w.forEach((v, j) => { W[i * k + j] = v.w; }); M[i] = m.mean; S[i] = m.swing; R[i] = m.ref;
    // damp ground: far from the water in some places, hardly beside it in others
    const x = c * cell - HALF_M, y = HALF_M - r * cell; let q = 0, fresh = 1e9, sea = 1e9; for (const v of regionWeights(L, x, y, 620)) q += v.w * wetOf(v.region);
    for (const l of L.lakes || []) fresh = Math.min(fresh, inPolygon(l.polygon, x, y) ? 0 : nearestOnLine(l.polygon, x, y, true).d);
    for (const l of L.rivers || []) fresh = Math.min(fresh, nearestOnLine(l.points, x, y).d + 60);
    for (const l of L.sea || []) sea = Math.min(sea, inPolygon(l.polygon, x, y) ? 0 : nearestOnLine(l.polygon, x, y, true).d);
    const reach = 1 + 0.95 * noise2(x / 420, y / 420, 645); fresh /= Math.max(0.3, reach); Q[i] = Math.min(1, q + 0.3 * Math.exp(-fresh * fresh / 32000)); A[i] = Math.min(sea, 5000);
  }
  const out = { mean: 0, swing: 0, ref: 0, wet: 0, sea: 0, w: new Float32Array(k) };
  return {
    regions: ids,
    sample(x, y) {
      const fx = Math.min(n - 1.0001, Math.max(0, (x + HALF_M) / cell)), fy = Math.min(n - 1.0001, Math.max(0, (HALF_M - y) / cell)), c = fx | 0, r = fy | 0, u = fx - c, v = fy - r, i = r * n + c;
      const a = (1 - u) * (1 - v), b = u * (1 - v), d = (1 - u) * v, e = u * v;
      out.mean = M[i] * a + M[i + 1] * b + M[i + n] * d + M[i + n + 1] * e; out.swing = S[i] * a + S[i + 1] * b + S[i + n] * d + S[i + n + 1] * e; out.ref = R[i] * a + R[i + 1] * b + R[i + n] * d + R[i + n + 1] * e;
      out.wet = Q[i] * a + Q[i + 1] * b + Q[i + n] * d + Q[i + n + 1] * e; out.sea = A[i] * a + A[i + 1] * b + A[i + n] * d + A[i + n + 1] * e;
      for (let j = 0; j < k; j++) out.w[j] = W[i * k + j] * a + W[(i + 1) * k + j] * b + W[(i + n) * k + j] * d + W[(i + n + 1) * k + j] * e;
      return out;
    },
  };
}
// Temperature on an outN x outN grid
export function tempGrid(L, world, hour, outN = 505) {
  const F = climateField(L), t = new Float32Array(outN * outN), q = dayCurve(hour), { n, h, waterKind, waterLevel } = world, k = (n - 1) / (outN - 1), cell = SIZE_M / (outN - 1);
  for (let r = 0; r < outN; r++) for (let c = 0; c < outN; c++) {
    const i = Math.round(r * k) * n + Math.round(c * k), m = F.sample(c * cell - HALF_M, HALF_M - r * cell);
    t[r * outN + c] = m.mean + m.swing * q - LAPSE_C_PER_M * ((waterKind[i] ? waterLevel[i] : h[i]) - m.ref);
  }
  return t;
}

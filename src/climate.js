// Temperature and wind anywhere on the map, from the regions' climates.
import { LAPSE_C_PER_M, CLIMATE_BLEND_M, REGION_MAIN_SITE, SIZE_M, HALF_M } from './constants.js';
import { polygonDistance } from './geometry.js';

// -1 at 05:00, +1 at 14:00, half a cosine each way
export function dayCurve(hour) {
  const t = (((hour - 5) % 24) + 24) % 24;
  return t <= 9 ? -Math.cos(Math.PI * t / 9) : Math.cos(Math.PI * (t - 9) / 15);
}
export function refHeight(L, r) {
  if (r.ref_m != null) return r.ref_m;
  return (L.sites || []).find((s) => s.id === REGION_MAIN_SITE[r.id])?.z ?? 0;
}
// Each region's share at a point: 1 / (d² + blend²)², d = distance to the region, shares add up to 1.
export function regionWeights(L, x, y) {
  const R = (L.regions || []).filter((r) => r.polygon?.length > 2 && r.climate), b2 = CLIMATE_BLEND_M * CLIMATE_BLEND_M; let t = 0;
  const w = R.map((r) => { const d = polygonDistance(r.polygon, x, y), q = b2 / (d * d + b2), v = q * q; t += v; return v; });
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
export function climateField(L, cell = 64) {
  const n = SIZE_M / cell + 1, ids = (L.regions || []).filter((r) => r.polygon?.length > 2 && r.climate), k = ids.length;
  const W = new Float32Array(n * n * k), M = new Float32Array(n * n), S = new Float32Array(n * n), R = new Float32Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c, w = regionWeights(L, c * cell - HALF_M, HALF_M - r * cell), m = mix(L, w);
    w.forEach((v, j) => { W[i * k + j] = v.w; }); M[i] = m.mean; S[i] = m.swing; R[i] = m.ref;
  }
  const out = { mean: 0, swing: 0, ref: 0, w: new Float32Array(k) };
  return {
    regions: ids,
    sample(x, y) {
      const fx = Math.min(n - 1.0001, Math.max(0, (x + HALF_M) / cell)), fy = Math.min(n - 1.0001, Math.max(0, (HALF_M - y) / cell)), c = fx | 0, r = fy | 0, u = fx - c, v = fy - r, i = r * n + c;
      const a = (1 - u) * (1 - v), b = u * (1 - v), d = (1 - u) * v, e = u * v;
      out.mean = M[i] * a + M[i + 1] * b + M[i + n] * d + M[i + n + 1] * e; out.swing = S[i] * a + S[i + 1] * b + S[i + n] * d + S[i + n + 1] * e; out.ref = R[i] * a + R[i + 1] * b + R[i + n] * d + R[i + n + 1] * e;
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

// The kinds of country as data: biomes.png (one number a sample), one mask a kind for a game engine's ground layers, and the
// list that says what each number means. The planner's Biomes layer paints the same numbers.
import { HALF_M } from './constants.js';
import { BIOMES, groundSampler } from './colour.js';

export const KINDS = Object.keys(BIOMES);
// -> { n, kind: each sample's kind (an index into KINDS), masks: null or one Uint8Array a kind whose sum is 255 at every sample,
//      list: [{ index, id, name, mean_c, wetness, share }] }. Under water a sample has the kind its bed would have dry.
export function biomeMap(L, world, { masks = false } = {}) {
  const { n, step, h, waterKind } = world, N = n * n, K = KINDS.length, at = groundSampler(L), kind = new Uint8Array(N), M = masks ? KINDS.map(() => new Uint8Array(N)) : null;
  const count = new Float64Array(K), warm = new Float64Array(K), wet = new Float64Array(K), part = new Float64Array(K); let land = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c, w = c ? i - 1 : i, e = c < n - 1 ? i + 1 : i, no = r ? i - n : i, so = r < n - 1 ? i + n : i;
    const gx = (h[e] - h[w]) / ((e - w) * step), gy = (h[no] - h[so]) / ((so - no) / n * step), o = at(c * step - HALF_M, HALF_M - r * step, h[i], Math.sqrt(gx * gx + gy * gy)), k = o.kind;
    kind[i] = k; if (!waterKind[i]) { land++; count[k]++; warm[k] += o.mean; wet[k] += Math.min(1, Math.max(0, o.wet)); }
    if (!M) continue;
    // Shares in steps of 1/15 pack far smaller than in steps of 1/255, and nobody can see the difference. The strongest kind takes what is left over.
    let left = 15; for (let j = 0; j < K; j++) { part[j] = j === k ? 0 : Math.floor(o.shares[j] / o.total * 15 + 0.35); left -= part[j]; }
    if (left < 1) { for (let j = 0; j < K && left < 1; j++) if (part[j] > 0) { left += part[j]; part[j] = 0; } } part[k] = left; for (let j = 0; j < K; j++) while (part[j] > part[k]) { part[j]--; part[k]++; }
    for (let j = 0; j < K; j++) if (part[j]) M[j][i] = part[j] * 17;
  }
  const r1 = (v) => Math.round(v * 10) / 10 + 0, r2 = (v) => Math.round(v * 100) / 100 + 0;
  const list = KINDS.map((id, j) => ({ index: j, id, name: BIOMES[id].name, mean_c: count[j] ? r1(warm[j] / count[j]) : BIOMES[id].t, wetness: count[j] ? r2(wet[j] / count[j]) : BIOMES[id].m, share: Math.round(count[j] / land * 1e5) / 1e5 }));
  return { n, kind, masks: M, list };
}

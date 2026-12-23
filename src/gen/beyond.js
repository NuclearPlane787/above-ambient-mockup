// The country outside the map's edge: simple, never walked, only seen. beyond(layout, world) -> (x, y) => metres to add to
// the height of the map's nearest edge point. layout.beyond says how each side goes on:
//   { sea: true, fall, rough }   whatever stands on the edge comes down to the sea within `fall` metres
//   { rise, rough }              the land goes on and climbs `rise` metres within 3 km, with hills `rough` metres high
import { HALF_M } from '../constants.js';
import { fbm, noise2, ridged } from './noise.js';

const smooth = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t), clamp = (v) => v < -HALF_M ? -HALF_M : v > HALF_M ? HALF_M : v, BED_M = -45;
export function beyond(L, W = null) {
  const seed = (L.seed || 1) * 1000 + 700, sides = L.beyond ?? {}, far = (x, y) => [['west', -HALF_M - x], ['east', x - HALF_M], ['north', y - HALF_M], ['south', -HALF_M - y]].filter(([, d]) => d > 0);
  const edge = (x, y) => { if (!W?.h) return 0; const { n, step, h } = W; return h[Math.round((HALF_M - clamp(y)) / step) * n + Math.round((clamp(x) + HALF_M) / step)]; };
  return (x, y) => {
    const out = far(x, y); if (!out.length) return 0;
    const base = edge(x, y), away = Math.max(...out.map(([, d]) => d)), w = 700 * smooth(away / 2200), px = clamp(x) + w * noise2(x / 1500, y / 1500, seed + 21), py = clamp(y) + w * noise2(x / 1500, y / 1500, seed + 22);
    let z = away > 60 && W?.h ? base + (edge(px, py) - base) * smooth(away / 900) : base;        // the edge's own shape wanders, so no coast runs on as a ruled line
    for (const [s, d] of out) { const o = sides[s] ?? {}; if (!o.sea) z += smooth((z + 10) / 60) * (smooth(d / 3000) * (o.rise ?? 0) + smooth(d / 900) * (o.rough ?? 0) * (ridged(x / 1900, y / 1900, seed, 3) - 0.35 + 0.25 * fbm(x / 420, y / 420, seed + 9, 2))); }
    for (const [s, d] of out) { const o = sides[s] ?? {}; if (o.sea) { const t = smooth(d / (o.fall ?? 1200) - 0.22 * noise2(x / 700, y / 700, seed + 31) * smooth(d / 400)); z += (BED_M - z) * t; if (z > 0) z += 4 * t * (1 - t) * (o.rough ?? 0) * (ridged(x / 900, y / 900, seed + 5, 3) - 0.4); } }
    return z - base;
  };
}

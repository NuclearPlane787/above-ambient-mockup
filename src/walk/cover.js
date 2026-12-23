// What lies on the ground at every 4 m sample, worked out once (in a worker, in pieces, before anybody asks for it) for the shaders, plants and body.
// albedo: r, g, b the bare ground's own colour (sRGB, no sun, no trees, no snow), a = snow 0..255
// mix:    r = kind of country (index into Object.keys(BIOMES)), g = bare rock 0..255, b = trees 0..255, a = height of the fine detail 0..255 (of DETAIL_M)
import { HALF_M } from '../constants.js';
import { groundSampler, BIOMES } from '../colour.js';
import { siteFrame, siteDistance, nearestOnLine } from '../geometry.js';

export const KINDS = Object.keys(BIOMES), ICE = 255, LAKE_ICE = KINDS.length;   // two more values of mix.r: glacier ice, and lake ice. The ground reads their mean as the share of glacier ice, so only that one may be large
export function buildCover(L, W) { const job = coverSteps(L, W); let s; do s = job.next(); while (!s.done); return s.value; }
export function* coverSteps(L, W, rows = 24) {                       // the same, resting after every `rows` rows
  const { n, step, h, waterKind, frozen, ice } = W, N = n * n, albedo = new Uint8Array(N * 4), mix = new Uint8Array(N * 4), at = groundSampler(L), b255 = (v) => v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
  for (let r = 0; r < n; r++) { if (r && r % rows === 0) yield r / n; for (let c = 0; c < n; c++) {
    const i = r * n + c, k = i * 4, w = c ? i - 1 : i, e = c < n - 1 ? i + 1 : i, no = r ? i - n : i, so = r < n - 1 ? i + n : i;
    const gx = (h[e] - h[w]) / ((e - w) * step), gy = (h[no] - h[so]) / ((so - no) / n * step), slope = Math.sqrt(gx * gx + gy * gy), o = at(c * step - HALF_M, HALF_M - r * step, h[i], slope), wet = waterKind[i];
    albedo[k] = o.bare[0]; albedo[k + 1] = o.bare[1]; albedo[k + 2] = o.bare[2]; albedo[k + 3] = wet ? (frozen[i] ? 90 : 0) : b255(o.snow);
    mix[k] = ice[i] ? ICE : wet && frozen[i] ? LAKE_ICE : KINDS.indexOf(o.biome); mix[k + 1] = b255(o.rock); mix[k + 2] = wet || ice[i] ? 0 : b255(o.trees);
    // smooth where people build, by water and on lake ice; rough on rock; soft under snow
    mix[k + 3] = wet || waterKind[w] || waterKind[e] || waterKind[no] || waterKind[so] ? 0 : ice[i] ? 90 : b255(0.42 + 0.58 * o.rock - 0.2 * o.snow * (1 - o.rock));
  } }
  const near = (x0, y0, x1, y1, f) => { for (let r = Math.max(0, Math.ceil((HALF_M - y1) / step)); r <= Math.min(n - 1, Math.floor((HALF_M - y0) / step)); r++) for (let c = Math.max(0, Math.ceil((x0 + HALF_M) / step)); c <= Math.min(n - 1, Math.floor((x1 + HALF_M) / step)); c++) { const s = f(c * step - HALF_M, HALF_M - r * step), k = (r * n + c) * 4 + 3; if (s < 1) mix[k] = Math.round(mix[k] * Math.max(0, s)); } };
  for (const s of L.sites || []) { const f = siteFrame(s), R = Math.sqrt(f.hl * f.hl + f.hw * f.hw) + 40; near(s.x - R, s.y - R, s.x + R, s.y + R, (x, y) => (siteDistance(s, x, y, f) - 8) / 24); }
  for (const r of W.geometry?.routes || []) if (r.kind === 'rail') for (let i = 0; i + 1 < r.line.length; i++) { const a = r.line[i], b = r.line[i + 1]; near(Math.min(a[0], b[0]) - 16, Math.min(a[1], b[1]) - 16, Math.max(a[0], b[0]) + 16, Math.max(a[1], b[1]) + 16, (x, y) => (nearestOnLine([a, b], x, y).d - 5) / 10); }
  return { n, albedo, mix };
}

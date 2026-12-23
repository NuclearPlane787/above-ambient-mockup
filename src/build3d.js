// Everything heavy about the 3D view, with no three.js in it, so a worker can do it: the sunlit ground picture, the
// mesh in tiles, and where the pines stand. build3D(layout, world) -> plain arrays for view3d.js to hand to the GPU.
import { HALF_M, SIZE_M } from './constants.js';
import { paint, groundSampler, TREES } from './colour.js';
import { hash } from './gen/noise.js';

export const SUN = [-0.62, -0.5, 0.5].map((v, _, a) => v / Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]));
const TILE = 252;                                          // squares a side: 253 x 253 points still fit 16-bit indices

// Sun from the south-west: shadow line swept across the grid, then colour x light
export function bakeSun(world, rgba, [sx, sy, sz]) {
  const { n, step, h, waterKind, waterLevel } = world, H = (i) => waterKind[i] ? waterLevel[i] : h[i], S = new Float32Array(n * n);
  const flat = Math.sqrt(sx * sx + sy * sy), tan = sz / flat, ax = Math.abs(sx), ay = Math.abs(sy);
  const byRow = ay >= ax, run = step * flat / Math.max(ax, ay), k = byRow ? sx / ay : sy / ax, back = byRow ? (sy > 0 ? -1 : 1) : (sx > 0 ? 1 : -1);
  for (let a = 0; a < n; a++) {
    const u = back === -1 ? a : n - 1 - a;
    for (let b = 0; b < n; b++) {
      const i = byRow ? u * n + b : b * n + u, bx = byRow ? b + k : b - k; let v = -1e9;
      if (a && bx >= 0 && bx < n - 1) { const f = Math.floor(bx), t = bx - f, p = u + back, j0 = byRow ? p * n + f : f * n + p, j1 = byRow ? j0 + 1 : j0 + n; v = S[j0] * (1 - t) + S[j1] * t - run * tan; }
      const z = H(i); S[i] = v > z ? v : z;
    }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c, w = c ? i - 1 : i, e = c < n - 1 ? i + 1 : i, no = r ? i - n : i, so = r < n - 1 ? i + n : i;
    const gx = (H(e) - H(w)) / ((e - w) * step), gy = (H(no) - H(so)) / ((so - no) / n * step), l = Math.sqrt(gx * gx + gy * gy + 1);
    const dif = Math.max(0, (-gx * sx - gy * sy + sz) / l), sh = 1 - Math.min(1, (S[i] - H(i)) / 6), q = 1.42 * dif * Math.max(0, sh), a = 0.3 + 0.12 / l;
    const j = i * 4, m = (v, sun, amb) => 255 * Math.pow(Math.min(1, Math.pow(v / 255, 2.2) * (q * sun + a * amb)), 1 / 2.2);
    if (waterKind[i] && !world.frozen[i]) { rgba[j + 3] = 200; continue; }
    rgba[j] = m(rgba[j], 1.05, 0.86); rgba[j + 1] = m(rgba[j + 1], 0.98, 1.0); rgba[j + 2] = m(rgba[j + 2], 0.86, 1.28); rgba[j + 3] = 255;
  }
  return rgba;
}

// Water colour at the foot of a cliff would smear up the wall (the mesh is coarser than the picture): use the wall's own.
function dryWalls({ n, h, waterKind, waterLevel }, rgba) {
  for (let r = 3; r < n - 3; r++) for (let c = 3; c < n - 3; c++) {
    const i = r * n + c; if (!waterKind[i]) continue;
    for (const j of [i - 1, i + 1, i - n, i + n, i - 2, i + 2, i - 2 * n, i + 2 * n, i - 3, i + 3, i - 3 * n, i + 3 * n]) if (!waterKind[j] && h[j] > waterLevel[i] + 4) { for (let q = 0; q < 4; q++) rgba[i * 4 + q] = rgba[j * 4 + q]; break; }
  }
}

// One tile's points and triangles; tiles on the world's edge get a skirt down to -80 m.
function tile({ n, step, h, waterKind, waterLevel }, r0, c0) {
  const m = TILE + 1, last = n - 1, edges = [r0 === 0, r0 + TILE === last, c0 === 0, c0 + TILE === last], skirts = edges.filter(Boolean).length;
  const pos = new Float32Array((m * m + skirts * m) * 3), idx = new Uint16Array((TILE * TILE + skirts * TILE) * 6); let q = 0, lo = Infinity, hi = -Infinity;
  const put = (v, r, c, drop) => { const i = (r0 + r) * n + c0 + c, z = drop ? -80 : waterKind[i] ? waterLevel[i] : h[i]; pos[v * 3] = (c0 + c) * step - HALF_M; pos[v * 3 + 1] = z; pos[v * 3 + 2] = (r0 + r) * step - HALF_M; if (z < lo) lo = z; if (z > hi) hi = z; };
  const tri = (a, b, c) => { idx[q++] = a; idx[q++] = b; idx[q++] = c; };
  for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) {
    put(r * m + c, r, c); if (r === TILE || c === TILE) continue;
    const v = r * m + c, i = (r0 + r) * n + c0 + c;         // split each square along its flatter diagonal
    if (Math.abs(h[i] - h[i + n + 1]) < Math.abs(h[i + 1] - h[i + n])) { tri(v, v + m, v + m + 1); tri(v, v + m + 1, v + 1); } else { tri(v, v + m, v + 1); tri(v + 1, v + m, v + m + 1); }
  }
  let s = m * m;
  edges.forEach((on, side) => {
    if (!on) return;
    for (let j = 0; j < m; j++) { const r = side === 0 ? 0 : side === 1 ? TILE : j, c = side === 2 ? 0 : side === 3 ? TILE : j; put(s + j, r, c, true); if (j < TILE) { const a = r * m + c, b = side < 2 ? a + 1 : a + m; tri(a, b, s + j); tri(b, s + j + 1, s + j); } }
    s += m;
  });
  const x = c0 * step - HALF_M, z = r0 * step - HALF_M, w = TILE * step;
  return { pos, idx, centre: [x + w / 2, (lo + hi) / 2, z + w / 2], radius: Math.sqrt(w * w / 2 + (hi - lo) * (hi - lo) / 4) };
}
// Trees where the ground sampler says they stand, of the kind that country has: cones (0) and round crowns (1), a matrix and a tint each.
function plant(L, W) {
  const at = groundSampler(L), gap = 15, sets = [[[], []], [[], []]], clear = (L.sites || []).filter((s) => s.z != null);
  for (let gy = 0; gy < SIZE_M / gap; gy++) for (let gx = 0; gx < SIZE_M / gap; gx++) {
    const x = (gx + hash(gx, gy, 1)) * gap - HALF_M, y = HALF_M - (gy + hash(gx, gy, 2)) * gap, c = Math.round((x + HALF_M) / W.step), r = Math.round((HALF_M - y) / W.step);
    if (c < 1 || r < 1 || c >= W.n - 1 || r >= W.n - 1) continue; const i = r * W.n + c; if (W.waterKind[i] || W.ice[i]) continue;
    const ax = (W.h[i + 1] - W.h[i - 1]) / (2 * W.step), ay = (W.h[i - W.n] - W.h[i + W.n]) / (2 * W.step), o = at(x, y, W.h[i], Math.sqrt(ax * ax + ay * ay));
    if (o.trees * 0.95 < hash(gx, gy, 3) || clear.some((s) => Math.abs(x - s.x) < s.flat_m[0] / 2 + 15 && Math.abs(y - s.y) < s.flat_m[1] / 2 + 15)) continue;
    const q = TREES[o.tree], k = q.h[0] + (q.h[1] - q.h[0]) * hash(gx, gy, 4), w = k * q.w, s = o.mean < -4 ? 0.35 : o.mean < -1.5 ? 0.12 : 0, v = 0.8 + 0.4 * hash(gx, gy, 5), [M, T] = sets[q.round ? 1 : 0];
    M.push(w, 0, 0, 0, 0, k, 0, 0, 0, 0, w, 0, x, W.h[i] - 0.6, -y, 1); T.push(q.c[0] * v * (1 - s) + 0.32 * s, q.c[1] * v * (1 - s) + 0.34 * s, q.c[2] * v * (1 - s) + 0.38 * s);
  }
  return sets.map(([m, t]) => ({ matrix: new Float32Array(m), tint: new Float32Array(t) }));
}
export function build3D(layout, world) {
  const { n, step, waterKind } = world, rgba = bakeSun(world, paint(layout, world, { shade: false }), SUN), tiles = []; dryWalls(world, rgba);
  for (let r = 0; r < n - 1; r += TILE) for (let c = 0; c < n - 1; c += TILE) tiles.push(tile(world, r, c));
  let wet = 0; for (let c = 0; c < n; c++) if (waterKind[(n - 1) * n + c] === 3) wet++;
  return { n, step, rgba: new Uint8Array(rgba.buffer), tiles, trees: plant(layout, world), openSea: wet > n * 0.8 };
}
export const buffersOf = (b) => [b.rgba.buffer, ...b.trees.flatMap((t) => [t.matrix.buffer, t.tint.buffer]), ...b.tiles.flatMap((t) => [t.pos.buffer, t.idx.buffer])];

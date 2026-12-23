// Look at a formation's shape without a browser: node tools/shape.mjs src/formations/shapes-hollow.js [id ...] [--out <folder>] [--flat]
// For each: its size, triangles, holes you can see through and how long it took, and a picture: the four sides, a view from the
// ground 160 m off, one from above, and under them its outlines, black on white. --flat: on level ground instead of the real land.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodePng, encodePng } from '../src/export.js';
import { buildShape } from '../src/formations/kit.js';

const root = new URL('../', import.meta.url), W = 380, H = 300;
let heights = null;
export async function landAt() {                                      // the exported land: (x, y) → metres above the sea
  heights ??= (await decodePng(readFileSync(new URL('world/export/height.png', root)))).data; const n = 2017;
  return (x, y) => { const c = Math.min(n - 1.001, Math.max(0, (x + 4032) / 4)), r = Math.min(n - 1.001, Math.max(0, (4032 - y) / 4)), i = c | 0, j = r | 0, u = c - i, v = r - j, k = j * n + i, h = (q) => heights[q] / 65535 * 1500 - 60; return (h(k) * (1 - u) + h(k + 1) * u) * (1 - v) + (h(k + n) * (1 - u) + h(k + n + 1) * u) * v; };
}
// The land round a place in the shape's own axes, against its foot (x right, z back; yaw_deg: the compass bearing its front looks to)
export const groundAt = (h, { x, y, yaw_deg = 0, z = null }) => { const a = yaw_deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), z0 = z ?? Math.max(0, h(x, y)); return (u, v) => Math.max(0, h(x + u * c - v * s, y - u * s - v * c)) - z0; };
export function places() { const L = JSON.parse(readFileSync(new URL('world/layouts/f.json', root))), D = JSON.parse(readFileSync(new URL('briefs/formations-draft.json', root))).formations; return new Map([...D, ...(L.formations ?? [])].map((f) => [f.id, f])); }

// Draw a mesh into a picture. view: { yaw, pitch, dist (0: straight on, no perspective), scale }. solid: outline only
export function render(m, ground, reach, view, solid = false) {
  const px = new Uint8Array(W * H * 3).fill(solid ? 255 : 0), zb = new Float32Array(W * H).fill(Infinity), a = view.yaw * Math.PI / 180, b = (view.pitch ?? 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), S = view.scale, L = [0.45, 0.75, -0.48];
  if (!solid) for (let i = 0; i < W * H; i++) { const t = (i / W) / H; px[i * 3] = 150 + 60 * t; px[i * 3 + 1] = 175 + 45 * t; px[i * 3 + 2] = 205 + 25 * t; }
  const to = (x, y, z) => { const u = x * ca + z * sa, w0 = -x * sa + z * ca, v0 = y - view.mid, v = v0 * cb - w0 * sb, w = v0 * sb + w0 * cb, d = view.dist ? view.dist / Math.max(1, view.dist - w) : 1; return [W / 2 + u * S * d, H * (view.foot ?? 0.62) - v * S * d, -w]; };
  const tri = (A, B, C, c) => { const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1]))), D = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(D) < 1e-9) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = x + 0.5, q = y + 0.5, e = ((B[0] - p) * (C[1] - q) - (C[0] - p) * (B[1] - q)) / D, f = ((C[0] - p) * (A[1] - q) - (A[0] - p) * (C[1] - q)) / D, g = 1 - e - f; if (e < 0 || f < 0 || g < 0) continue; const z = e * A[2] + f * B[2] + g * C[2], i = y * W + x; if (z < zb[i]) { zb[i] = z; px[i * 3] = c[0]; px[i * 3 + 1] = c[1]; px[i * 3 + 2] = c[2]; } } };
  const n = 48, R = reach * 1.5, g = (i, j) => { const x = (i / n * 2 - 1) * R, z = (j / n * 2 - 1) * R; return [x, ground(x, z), z]; }, tone = (r, s) => 255 * Math.pow(Math.min(1, Math.max(0, r * s)), 1 / 2.2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const A = g(i, j), B = g(i + 1, j), C = g(i, j + 1), D = g(i + 1, j + 1), nx = A[1] - B[1], nz = A[1] - C[1], k = 2 * R / n, l = Math.hypot(nx, k, nz), s = 0.35 + 0.75 * Math.max(0, (nx * L[0] + k * L[1] + nz * L[2]) / l), c = solid ? [255, 255, 255] : [tone(0.42, s), tone(0.44, s), tone(0.42, s)]; const [a1, b1, c1, d1] = [A, B, C, D].map((p) => to(...p)); tri(a1, b1, c1, c); tri(b1, d1, c1, c); }
  const P = m.position, N = m.normal, I = m.index, K = m.color, X = m.more;
  for (let t = 0; t < I.length; t += 3) { const [i, j, k] = [I[t], I[t + 1], I[t + 2]], nx = (N[i * 3] + N[j * 3] + N[k * 3]) / 3, ny = (N[i * 3 + 1] + N[j * 3 + 1] + N[k * 3 + 1]) / 3, nz = (N[i * 3 + 2] + N[j * 3 + 2] + N[k * 3 + 2]) / 3, open = (X[i * 4 + 1] + X[j * 4 + 1] + X[k * 4 + 1]) / 3, s = (0.25 + 0.3 * (0.5 + 0.5 * ny)) * open + 0.85 * Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]); tri(to(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), to(P[j * 3], P[j * 3 + 1], P[j * 3 + 2]), to(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]), solid ? [0, 0, 0] : [tone(K[i * 3], s), tone(K[i * 3 + 1], s), tone(K[i * 3 + 2], s)]); }
  return px;
}
export function holesIn(px) {                                         // patches of sky with stone all round them, of more than 12 dots
  const seen = new Uint8Array(W * H); let holes = 0; for (let s = 0; s < W * H; s++) { if (seen[s] || px[s * 3] < 128) continue; const q = [s]; seen[s] = 1; let edge = false; for (let k = 0; k < q.length; k++) { const i = q[k], x = i % W, y = (i / W) | 0; if (!x || !y || x === W - 1 || y === H - 1) edge = true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + a, v = y + b, j = v * W + u; if (u >= 0 && v >= 0 && u < W && v < H && !seen[j] && px[j * 3] >= 128) { seen[j] = 1; q.push(j); } } } if (!edge && q.length > 12) holes++; } return holes;
}
export function sizeOf(m, ground) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9; const P = m.position; for (let i = 0; i < P.length; i += 3) { if (P[i + 1] < ground(P[i], P[i + 2])) continue; x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); y1 = Math.max(y1, P[i + 1]); } return { w: x1 - x0, h: y1, d: z1 - z0, x0, x1, z0, z1 }; }
export const SIDES = [['front', 180], ['its left', 90], ['back', 0], ['its right', -90]];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args.splice(i, 2)[1]; }, out = opt('--out') ?? '/tmp/above-ambient/shapes', fi = args.indexOf('--flat'), flat = fi >= 0 && !!args.splice(fi, 1), [file, ...ids] = args, { SHAPES } = await import(pathToFileURL(resolve(file)).href), at = places(), h = flat || !existsSync(new URL('world/export/height.png', root)) ? null : await landAt(); mkdirSync(out, { recursive: true });
  for (const id of ids.length ? ids : Object.keys(SHAPES)) {
    const def = SHAPES[id], p = { ...at.get(id), ...def.place }, ground = h ? groundAt(h, { yaw_deg: 0, ...p }) : () => 0, t0 = performance.now(), m = buildShape(id, def, ground), ms = Math.round(performance.now() - t0), z = sizeOf(m, ground), reach = Math.max(z.w, z.d, z.h) * 0.62, mid = z.h * 0.45, scale = Math.min(W * 0.86 / Math.max(z.w, z.d), H * 0.72 / Math.max(10, z.h)), sheet = new Uint8Array(W * 3 * H * 3 * 4).fill(255), holes = [];
    const put = (px, c, r) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3, o = ((r * H + y) * W * 3 + c * W + x) * 4; sheet[o] = px[i]; sheet[o + 1] = px[i + 1]; sheet[o + 2] = px[i + 2]; } };
    SIDES.forEach(([, yaw], i) => { put(render(m, ground, reach, { yaw, scale, mid }), i % 3, i < 3 ? 0 : 1); }); put(render(m, ground, reach, { yaw: 215, pitch: 4, dist: 160, scale: scale * 0.9, mid }), 1, 1); put(render(m, ground, reach, { yaw: 215, pitch: 55, scale: scale * 0.8, mid: 0, foot: 0.5 }), 2, 1);
    SIDES.forEach(([, yaw], i) => { const px = render(m, () => -500, reach, { yaw, scale, mid }, true); holes.push(holesIn(px)); if (i < 3) put(px, i, 2); });
    const f = `${out}/${id}.png`; writeFileSync(f, await encodePng({ width: W * 3, height: H * 3, data: sheet })); const bytes = m.position.length / 3 * 24 + m.index.length * 2;
    console.log(`${id}: ${z.w.toFixed(0)} wide x ${z.d.toFixed(0)} deep x ${z.h.toFixed(0)} m tall (asked: ${p.width_m} x ${p.height_m} tall), ${m.index.length / 3} triangles, ${m.position.length / 3} corners, about ${Math.round(bytes / 1024)} KB, holes seen from the four sides ${holes.join(' ')}, ${ms} ms → ${f}`);
  }
}

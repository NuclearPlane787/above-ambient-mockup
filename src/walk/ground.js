// The ground of the walk: squares of 0.25 m at the feet, twice as large ring by ring, out to the mountains and past the map's
// edge. The heights are land.js's own, read by the GPU from the same arrays with the same sums, so what is drawn is what the
// body stands on. The look: colour and cover from the map's 4 m samples, borders broken up with noise, and close up the
// patterns of ground-look.js.
import * as THREE from '../../vendor/three.module.js';
import { HALF_M, SIZE_M } from '../constants.js';
import { DETAIL, DETAIL_M, DETAIL_N, DETAIL_CELL_M } from './land.js';
import { buildCover, ICE, LAKE_ICE } from './cover.js';
import { fbm, noise2 } from '../gen/noise.js';
import { LIGHT_GLSL } from './light.js';
import { createShade, shadeHeights, toHalf, SHADE_N } from './shade.js';
import { N as TILE_N, LAYERS, MAT, KIND_IDS, GEO_IDS, ROCKS, ROCK_IDS, dim, paintLayers, paintNoise, lookTable } from './ground-look.js';
import { rockField, rockMap, CELL as GCELL, ROCK_N as GN } from './rocks.js';
export { rockField, rockMap };

// ---- The rings. Level k has squares of 0.25 x 2^k m and reaches RANGE[k] metres from the player (measured along the axes).
// Over its last quarter its points slide onto the next level's, so the rings meet without a crack or a jump. This holds as
// long as RANGE[k] + SIDE x the next level's square <= 0.75 x RANGE[k + 1] (tests/walk-ground.test.mjs checks it).
export const SIDE = 32, FINEST_M = 0.25, RANGE = [22, 64, 150, 330, 760, 2400, 5600, 8840, 14520, 1e9], FAR_M = 24576;
export const squareOf = (k) => FINEST_M * 2 ** k;
const SLACK_M = 0.5, NEAR_M = 57;                                                    // the walk's near pass reaches 26.5 m deep: up to 56 m away in the corners of a wide window
// Which blocks of SIDE x SIDE squares to draw from (ex, ez): use(level, column, row), each on the level's own fixed grid
export function pickBlocks(ex, ez, use, slack = 0) {                  // slack: how far the player may go before they are picked again
  const top = RANGE.length - 1, m = Math.round(FAR_M / (SIDE * squareOf(top)));
  for (let j = -m; j < m; j++) for (let i = -m; i < m; i++) visit(top, i, j, ex, ez, use, slack);
}
function visit(k, i, j, ex, ez, use, slack) {
  const b = SIDE * squareOf(k), x = i * b, z = j * b; let near = 0; if (x - ex > near) near = x - ex; if (ex - x - b > near) near = ex - x - b; if (z - ez > near) near = z - ez; if (ez - z - b > near) near = ez - z - b;
  if (!k || near >= RANGE[k - 1] + slack) { use(k, i, j); return; }
  visit(k - 1, 2 * i, 2 * j, ex, ez, use, slack); visit(k - 1, 2 * i + 1, 2 * j, ex, ez, use, slack); visit(k - 1, 2 * i, 2 * j + 1, ex, ez, use, slack); visit(k - 1, 2 * i + 1, 2 * j + 1, ex, ez, use, slack);
}
export const morphAt = (k, dist) => Math.min(1, Math.max(0, (dist - 0.75 * RANGE[k]) / (0.25 * RANGE[k])));

// ---- The country outside the map, seen but never walked: heights, slopes and colours on a 96 m grid, worked out once.
export const OUT_N = 512, OUT_CELL = 2 * FAR_M / OUT_N;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// High moor by its yearly mean, warm to cold: dry grass, moor grass, brown heath, lichen, bare stones. Muted, in the map's own kind of colours.
const MOOR = [[12, 150, 131, 86], [7, 134, 126, 84], [2.5, 118, 104, 78], [-2, 112, 102, 84], [-7, 108, 106, 90], [-14, 104, 104, 100], [-22, 92, 94, 100]];
export function moorColour(t, out = [0, 0, 0]) { let i = 0; while (i < MOOR.length - 2 && t < MOOR[i + 1][0]) i++; const a = MOOR[i], b = MOOR[i + 1], k = clamp((a[0] - t) / (a[0] - b[0]), 0, 1); for (let j = 0; j < 3; j++) out[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * k; return out; }
// What lies along the map's border, 100 to 500 m inside it, as running sums round the whole square: any stretch's mean is then one
// subtraction. near(x, y, wide): the mean colour, snow, dry land and sea-level temperature along `wide` metres each side of the nearest place.
export function borderMeans(land, cover) {
  const S = 48, side = SIZE_M / S, n = 4 * side, D = [100, 150, 200, 260, 320, 380, 440, 500], sum = new Float64Array((3 * n + 1) * 6), v = new Float64Array(6), out = new Float64Array(6), one = new Float64Array(n * 6);
  const place = (k) => { const s = (k / side) | 0, t = (k - s * side + 0.5) * S - HALF_M; return s === 0 ? [t, HALF_M, 0, -1] : s === 1 ? [HALF_M, -t, -1, 0] : s === 2 ? [-t, -HALF_M, 0, 1] : [-HALF_M, t, 1, 0]; };   // clockwise from the north-west corner; the last two: the way in
  for (let k = 0; k < n; k++) {
    const [x, y, ix, iy] = place(k); v.fill(0); let all = 0;
    for (const d of D) { const X = clamp(x + ix * d, 100 - HALF_M, HALF_M - 100), Y = clamp(y + iy * d, 100 - HALF_M, HALF_M - 100), i = Math.round((HALF_M - Y) / land.step) * land.n + Math.round((X + HALF_M) / land.step), dry = land.W.waterKind[i] ? 0 : cover && cover.mix[i * 4 + 1] > 150 ? 0.15 : 1; all += dry; v[5] += (land.temperature(X, Y, 9.5) + 0.0065 * land.base(X, Y)) / D.length; if (cover && dry) { for (let j = 0; j < 3; j++) v[j] += dry * cover.albedo[i * 4 + j]; v[3] += dry * cover.albedo[i * 4 + 3] / 255; } }
    v[4] = all / D.length; for (let j = 0; j < 4; j++) v[j] /= D.length; one.set(v, k * 6);                                     // colours and snow weighed by how much of it is dry land
  }
  for (let k = 0; k < 3 * n; k++) for (let j = 0; j < 6; j++) sum[(k + 1) * 6 + j] = sum[k * 6 + j] + one[(k % n) * 6 + j];
  return (x, y, wide) => {
    const X = clamp(x, -HALF_M, HALF_M), Y = clamp(y, -HALF_M, HALF_M), top = HALF_M - Y, right = HALF_M - X, m = Math.min(top, right, Y + HALF_M, X + HALF_M);
    const at = n + (m === top ? X + HALF_M : m === right ? SIZE_M + HALF_M - Y : m === Y + HALF_M ? 2 * SIZE_M + HALF_M - X : 3 * SIZE_M + Y + HALF_M) / S, r = clamp(wide / S, 0.5, n / 3), a = at - r, b = at + r, S0 = (q, j) => { const i = Math.floor(q), f = q - i; return sum[i * 6 + j] * (1 - f) + sum[(i + 1) * 6 + j] * f; };
    for (let j = 0; j < 6; j++) out[j] = (S0(b, j) - S0(a, j)) / (b - a); if (out[4] > 0.01) for (let j = 0; j < 4; j++) out[j] /= out[4]; return out;
  };
}
export function farCountry(land, cover = land.cover) {
  const { n, step, top, beyond } = land, N = OUT_N, raw = new Float32Array(N * N), z = new Float32Array(N * N), look = new Uint8Array(N * N * 4), at = (i) => (i + 0.5) * OUT_CELL - FAR_M;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const x = at(c), y = -at(r), X = clamp(x, -HALF_M, HALF_M), Y = clamp(y, -HALF_M, HALF_M); raw[r * N + c] = top[Math.round((HALF_M - Y) / step) * n + Math.round((X + HALF_M) / step)] + (X !== x || Y !== y ? beyond(x, y) : 0); }
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {           // one point stands for 96 m: smooth away what is smaller
    let h = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) h += raw[clamp(r + b, 0, N - 1) * N + clamp(c + a, 0, N - 1)] * (2 - Math.abs(a)) * (2 - Math.abs(b)); z[r * N + c] = h / 16;
  }
  // Colours: what lies just inside the border, taken from an ever longer stretch of it the farther out you go, so its borders fan
  // out and fade; from a kilometre out high moor and snow, by temperature. All of it wavers, so nothing runs on as a ruled line.
  const half = new Uint16Array(N * N * 4), near = borderMeans(land, cover), moor = [0, 0, 0];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const k = r * N + c, w = c ? k - 1 : k, e = c < N - 1 ? k + 1 : k, u = r ? k - N : k, d = r < N - 1 ? k + N : k, gx = (z[e] - z[w]) / ((e - w) * OUT_CELL), gz = (z[d] - z[u]) / ((d - u) / N * OUT_CELL), s = Math.hypot(gx, gz);
    half[k * 4] = toHalf(z[k]); half[k * 4 + 1] = toHalf(gx); half[k * 4 + 2] = toHalf(gz); half[k * 4 + 3] = toHalf(smooth(0.42, 0.8, s));
    const x = at(c), y = -at(r), away = Math.max(Math.abs(x), Math.abs(y)) - HALF_M; if (away < -2 * OUT_CELL) continue;
    const far = Math.max(0, away), wave = 900 * smooth(0, 1600, far), q = near(x + wave * fbm(x / 1100, y / 1100, 731, 3), y + wave * fbm(x / 1100, y / 1100, 732, 3), 60 + 0.55 * far), t = q[5] - 0.0065 * z[k] + 1.6 * fbm(x / 420, y / 420, 733, 3);
    moorColour(t, moor); const own = 1 - smooth(-150, 1000, far + 420 * fbm(x / 700, y / 700, 734, 3)), dry = q[4] > 0.02 ? own : 0, tone = 1 + 0.16 * fbm(x / 800, y / 800, 735, 3);
    for (let j = 0; j < 3; j++) look[k * 4 + j] = clamp((moor[j] + (q[j] - moor[j]) * dry) * tone, 0, 255);
    const cold = smooth(-0.5, -9.5, t + 3 * fbm(x / 330, y / 330, 736, 2)); look[k * 4 + 3] = 255 * (cold + (q[3] - cold) * dry * 0.8) * (1 - 0.75 * smooth(0.5, 0.95, s)) * smooth(-2, 4, z[k]);
  }
  return { z, half, look, height: (x, zz) => z[clamp(Math.floor((zz + FAR_M) / OUT_CELL), 0, N - 1) * N + clamp(Math.floor((x + FAR_M) / OUT_CELL), 0, N - 1)] };
}

// ---- What the shader needs besides the cover: slopes, which rock lies below, how open the sky is, and where the shore runs.
export function slopes({ n, step, top }) {                            // rise over run to the east and to the south at every sample, as the spline has it
  const out = new Uint16Array(n * n * 2), a = new Float32Array(n * n);
  for (let r = 0; r < n; r++) { const u = (r ? r - 1 : 0) * n, m = r * n, d = (r < n - 1 ? r + 1 : r) * n; for (let c = 0; c < n; c++) a[m + c] = 0.125 * (top[u + c] + top[d + c]) + 0.75 * top[m + c]; }
  for (let r = 0; r < n; r++) for (let c = 0, k = r * n; c < n; c++, k++) out[k * 2] = toHalf((a[c < n - 1 ? k + 1 : k] - a[c ? k - 1 : k]) / (2 * step));
  for (let r = 0; r < n; r++) for (let c = 0, k = r * n; c < n; c++, k++) a[k] = 0.125 * (top[c ? k - 1 : k] + top[c < n - 1 ? k + 1 : k]) + 0.75 * top[k];
  for (let r = 0; r < n; r++) for (let c = 0, k = r * n; c < n; c++, k++) out[k * 2 + 1] = toHalf((a[r < n - 1 ? k + n : k] - a[r ? k - n : k]) / (2 * step));
  return out;
}
function blurred(z, R, passes = 4) {                                  // a running mean over R squares each way, along the rows, then the columns, and again
  const m = z.slice(), t = new Float32Array(GN * GN);
  for (let pass = 0; pass < passes; pass++) { const s = pass & 1 ? GN : 1, l = pass & 1 ? 1 : GN; for (let a = 0; a < GN; a++) { let q = 0; const at = (b) => m[a * l + clamp(b, 0, GN - 1) * s]; for (let b = -R; b <= R; b++) q += at(b); for (let b = 0; b < GN; b++) { t[a * l + b * s] = q / (2 * R + 1); q += at(b + R + 1) - at(b - R); } } m.set(t); }
  return m;
}
// On a 16 m grid. soft, read smoothly: r how much of another rock or soil lies here, g openness to the sky, b volcanic ash and cinders, a the foot of a
// wall. hard, read as it is: r which soil or deposit (+1; 128 more: ice lies within some 40 m), g which rock stands up out of it (128 more: a neighbour has another).
export function lie(layout, land) {
  const map = rockMap(land, layout), M = GN * GN, soft = new Uint8Array(M * 4), hard = new Uint8Array(M * 2), { n, top } = land, z = new Float32Array(M), low = new Float32Array(M), fire = new Float32Array(M), foot = new Float32Array(M), burnt = new Set(['volcanic', 'lava']);
  for (let r = 0; r < GN; r++) for (let c = 0; c < GN; c++) { const k = r * GN + c; z[k] = top[Math.min(n - 1, r * 4) * n + Math.min(n - 1, c * 4)]; hard[k * 2] = map.geo[k]; hard[k * 2 + 1] = map.rock[k]; soft[k * 4] = Math.round(255 * map.share[k]); fire[k] = Math.max(burnt.has(GEO_IDS[map.geo[k] - 1]) ? map.share[k] : 0, 0.3 * map.ash[k]); }
  for (const R of [3, 9, 26]) { const m = blurred(z, R); for (let k = 0; k < M; k++) low[k] += Math.max(0, m[k] - z[k]) / (R * GCELL); }   // lower than its surroundings, 50 m to 400 m round: less sky
  for (let r = 0; r < GN; r++) for (let c = 0; c < GN; c++) {         // under a wall: how far the ground within 48 m stands above a line of fallen stones, 31 degrees, up from here; and none of it lower
    const k = r * GN + c; let hi = z[k], lo = z[k], up = 0; for (let v = Math.max(0, r - 3); v <= Math.min(GN - 1, r + 3); v++) for (let u = Math.max(0, c - 3); u <= Math.min(GN - 1, c + 3); u++) { const q = z[v * GN + u], d = Math.hypot(u - c, v - r); up = Math.max(up, q - z[k] - 0.6 * GCELL * d); if (d < 2.9) { hi = Math.max(hi, q); lo = Math.min(lo, q); } }
    foot[k] = smooth(2, 16, up) * smooth(0.45, 0.1, (z[k] - lo) / (hi - lo + 1e-3));
  }
  const cold = land.W?.ice; for (let r = 0; r < GN; r++) for (let c = 0; c < GN; c++) {   // so that the shader looks more closely only where it has to
    const k = (r * GN + c) * 2, own = hard[k + 1] & 127; let other = false, ice = false; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) other ||= (hard[(clamp(r + v, 0, GN - 1) * GN + clamp(c + u, 0, GN - 1)) * 2 + 1] & 127) !== own;
    if (cold) for (let v = -12; v <= 12 && !ice; v += 4) for (let u = -12; u <= 12; u += 4) if (cold[clamp(r * 4 + v, 0, n - 1) * n + clamp(c * 4 + u, 0, n - 1)]) { ice = true; break; } if (other) hard[k + 1] = own + 128; if (ice) hard[k] += 128;
  }
  const ash = blurred(fire, 1, 2); for (let k = 0; k < M; k++) { soft[k * 4 + 1] = Math.round(255 / (1 + 1.5 * low[k])); soft[k * 4 + 2] = Math.round(255 * ash[k]); soft[k * 4 + 3] = Math.round(255 * foot[k]); }
  return { soft, hard };
}
// Which blocks need the whole shader: those near ash and cinders, glacier ice or a frozen lake, and round the map's edge, where its ground goes on mirrored. x, z: a corner, b: the side, s: its squares' side
export function rareGround({ soft, hard }, { W, n }) {
  const L = GN + 1, sum = new Int32Array(L * L), cold = W?.frozen; for (let r = 0; r < GN; r++) for (let c = 0; c < GN; c++) {
    const k = r * GN + c; let v = soft[k * 4 + 2] > 4 || hard[k * 2] > 127; if (cold) for (let a = -2; a <= 2 && !v; a++) for (let b = -2; b <= 2 && !v; b++) v = cold[clamp(r * 4 + a, 0, n - 1) * n + clamp(c * 4 + b, 0, n - 1)] > 0; sum[(r + 1) * L + c + 1] = sum[r * L + c + 1] + sum[(r + 1) * L + c] - sum[r * L + c] + (v ? 1 : 0);
  }
  return (x, z, b, s) => {
    if (x < -HALF_M || z < -HALF_M || x + b > HALF_M || z + b > HALF_M) return Math.max(x, -x - b, z, -z - b) - HALF_M < 700; const pad = 32 + 4 * s, i = (v) => clamp(Math.floor((v + HALF_M) / GCELL), 0, GN - 1), c0 = i(x - pad), c1 = i(x + b + pad + GCELL) + 1, r0 = i(z - pad), r1 = i(z + b + pad + GCELL) + 1;
    return sum[r1 * L + c1] - sum[r0 * L + c1] - sum[r1 * L + c0] + sum[r0 * L + c0] > 0;
  };
}
// ---- The trodden paths (layout.trails). A picture of the ground round the player: 1 in the middle of the tread, 0 beside it. The line itself
// sways a little and its width changes, as nobody walks along a ruler.
export const PATH_N = 1024, PATH_CELL = 0.375, PATH_M = PATH_N * PATH_CELL;
export function layPaths(trails) {                                    // short pieces, [x, z, x, z, half the width], sorted into 64 m squares
  const cells = new Map(), C = 64, STEP = 1.5; let pieces = 0;
  for (const [i, t] of (trails ?? []).entries()) {
    const P = t.points ?? [], total = P.slice(1).reduce((a, p, k) => a + Math.hypot(p[0] - P[k][0], p[1] - P[k][1]), 0); let last = null, gone = 0;
    for (let s = 0; s + 1 < P.length; s++) {
      const [ax, ay] = P[s], [bx, by] = P[s + 1], l = Math.hypot(bx - ax, by - ay); if (!(l > 0)) continue; const m = Math.max(1, Math.round(l / STEP)), nx = -(by - ay) / l, ny = (bx - ax) / l;
      for (let j = last ? 1 : 0; j <= m; j++) {
        const x = ax + (bx - ax) * j / m, y = ay + (by - ay) * j / m, ends = Math.min(1, 0.25 * (s === 0 ? j * l / m : 9), 0.25 * (s === P.length - 2 ? (m - j) * l / m : 9)), off = ends * (0.42 * noise2(x / 13, y / 13, 951 + i) + 0.14 * noise2(x / 4.1, y / 4.1, 952 + i)), at = [x + nx * off, -(y + ny * off), (t.width_m ?? 1) / 2 * (1 + 0.3 * noise2(x / 5.3, y / 5.3, 953 + i) + 0.22 * noise2(x / 17, y / 17, 954 + i))], far = Math.min(1, (gone + l * j / m) / 3.5, (total - gone - l * j / m) / 3.5); at[2] = -0.45 + (at[2] + 0.45) * Math.max(0, far);   // it starts and ends in a few single steps
        if (last) { const k = Math.floor((last[0] + at[0]) / 2 / C) * 4096 + Math.floor((last[1] + at[1]) / 2 / C); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([last[0], last[1], at[0], at[1], (last[2] + at[2]) / 2]); pieces++; }
        last = at;
      }
      gone += l;
    }
  }
  return { cells, C, pieces };
}
export function drawPaths(paths, cx, cz, out) {                       // into out, PATH_N x PATH_N numbers 0..255; row 0 is the north edge
  out.fill(0); const { cells, C } = paths, x0 = cx - PATH_M / 2, z0 = cz - PATH_M / 2; let any = 0;
  for (let i = Math.floor((x0 - 4) / C); i <= Math.floor((x0 + PATH_M + 4) / C); i++) for (let j = Math.floor((z0 - 4) / C); j <= Math.floor((z0 + PATH_M + 4) / C); j++) for (const [ax, az, bx, bz, h] of cells.get(i * 4096 + j) ?? []) {
    const wide = h + 0.6, c0 = Math.max(0, Math.ceil((Math.min(ax, bx) - wide - x0) / PATH_CELL - 0.5)), c1 = Math.min(PATH_N - 1, Math.floor((Math.max(ax, bx) + wide - x0) / PATH_CELL - 0.5)), r0 = Math.max(0, Math.ceil((Math.min(az, bz) - wide - z0) / PATH_CELL - 0.5)), r1 = Math.min(PATH_N - 1, Math.floor((Math.max(az, bz) + wide - z0) / PATH_CELL - 0.5)), ux = bx - ax, uz = bz - az, q = ux * ux + uz * uz || 1;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const x = x0 + (c + 0.5) * PATH_CELL - ax, z = z0 + (r + 0.5) * PATH_CELL - az, t = clamp((x * ux + z * uz) / q, 0, 1), v = 255 * smooth(h + 0.5, h - 0.35, Math.hypot(x - ux * t, z - uz * t)); if (v > out[r * PATH_N + c]) { out[r * PATH_N + c] = v; any++; } }
  }
  return any;
}
export function shores({ W, top }) {                                  // r: height above the nearest water's level, -2..2 m; g: 255 where that water is a frozen lake
  const { n, waterKind, waterLevel, frozen } = W, out = new Uint8Array(n * n * 2), up = new Float32Array(n * n).fill(9), off = new Uint8Array(n * n).fill(99);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c; if (!waterKind[i]) continue; const l = waterLevel[i]; up[i] = top[i] - l; off[i] = 0; out[i * 2 + 1] = frozen[i] ? 255 : 0;
    if (r && c && r < n - 1 && c < n - 1 && waterKind[i - 1] && waterKind[i + 1] && waterKind[i - n] && waterKind[i + n]) continue;
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const a = r + v, b = c + u, q = u * u + v * v; if (a < 0 || b < 0 || a >= n || b >= n) continue; const j = a * n + b; if (waterKind[j] || q > off[j]) continue; const d = top[j] - l; if (q < off[j] || d < up[j]) { up[j] = d; off[j] = q; out[j * 2 + 1] = frozen[i] ? 255 : 0; } }
  }
  for (let i = 0; i < up.length; i++) out[i * 2] = Math.round(255 * clamp(up[i] / 4 + 0.5, 0, 1)); return out;
}
// The cover has no snow on open water's own samples, 4 m wide each. Along the banks they get their neighbours' snow, and the shader cuts it off at the true water line.
export function banks(cover, { n, waterKind, frozen }) {
  const out = cover.albedo.slice(), open = (i) => waterKind[i] && !frozen[i];
  for (let r = 2; r < n - 2; r++) for (let c = 2; c < n - 2; c++) { const i = r * n + c; if (!open(i)) continue; let s = 0, m = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const j = i + v * n + u; if (!open(j)) { s += cover.albedo[j * 4 + 3]; m++; } } if (m) out[i * 4 + 3] = s / m; }
  return out;
}

// ---- The shader. Places are three.js's x and z; the map's rows run south, so textures lie the right way round as they are.
const f = (v) => { const s = String(v); return /[.e]/.test(s) ? s : `${s}.0`; }, vec = (a) => `vec${a.length}(${a.map(f).join(', ')})`;
export const HEIGHT_GLSL = `
uniform highp sampler2D uTop, uOut, uDetail; uniform sampler2D uMix;
// a quadratic B-spline over 3 x 3 values of a square grid; g: the place in squares, whole numbers on the values
float aaSpline(highp sampler2D t, vec2 g, int last) {
  vec2 c = floor(g + 0.5), u = g - c; vec3 a = vec3(0.5 * (0.5 - u.x) * (0.5 - u.x), 0.75 - u.x * u.x, 0.5 * (0.5 + u.x) * (0.5 + u.x)), b = vec3(0.5 * (0.5 - u.y) * (0.5 - u.y), 0.75 - u.y * u.y, 0.5 * (0.5 + u.y) * (0.5 + u.y)); float z = 0.0;
  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) z += a[i] * b[j] * texelFetch(t, clamp(ivec2(c) + ivec2(i - 1, j - 1), ivec2(0), ivec2(last)), 0).r;
  return z;
}
// the small bumps (land.js: bumps), -1..1, and their slopes to the east and to the south for each metre; lod: how much to smooth them
vec3 aaTurnBack(vec3 t) { return vec3(t.x, ${f(0.8 / 1.7)} * t.y - ${f(0.6 / 1.7)} * t.z, ${f(0.6 / 1.7)} * t.y + ${f(0.8 / 1.7)} * t.z); }
vec2 aaBumpA(vec2 p) { return (vec2(p.x, -p.y) / ${f(DETAIL_CELL_M)} + 0.5) / ${f(DETAIL_N)}; }
vec2 aaBumpB(vec2 p) { vec2 m = vec2(p.x, -p.y); return (vec2(m.x * ${f(0.8 / 1.7)} + m.y * ${f(0.6 / 1.7)} + 11.3, m.y * ${f(0.8 / 1.7)} - m.x * ${f(0.6 / 1.7)} + 4.7) / ${f(DETAIL_CELL_M)} + 0.5) / ${f(DETAIL_N)}; }
float aaHeight(vec2 p, float lod) {
  vec2 q = clamp(p, -${f(HALF_M)}, ${f(HALF_M)}); float z = aaSpline(uTop, (q + ${f(HALF_M)}) / 4.0, 2016), away = max(abs(p.x), abs(p.y)) - ${f(HALF_M)};
  if (away > 0.0) return mix(z, aaSpline(uOut, (p + ${f(FAR_M)}) / ${f(OUT_CELL)} - 0.5, ${OUT_N - 1}), smoothstep(0.0, 320.0, away));
  float a = textureLod(uMix, (p + ${f(HALF_M + 2)}) / 8068.0, 0.0).a;
  return z + a * ${f(DETAIL_M)} * (0.6 * textureLod(uDetail, aaBumpA(p), lod).r + 0.4 * textureLod(uDetail, aaBumpB(p), max(0.0, lod - 0.77)).r);
}`;
// vBend: how far the patterns wander sideways here, and how far the rock's beds rise. By sums, not from a texture: a texture's in-between values come in
// steps, which tore the beds into saw teeth.
export const VERTEX = `invariant gl_Position; attribute vec3 block; varying vec3 vWp, vBend; uniform vec2 uEye; ${HEIGHT_GLSL}   // block: its corner (x, z) and the side of its squares
const float RANGE[${RANGE.length}] = float[${RANGE.length}](${RANGE.map(f).join(', ')});
void main() {
  float s = block.z; vec2 g = block.xy / s + position.xz, d = abs(g * s - uEye); int k = int(log2(s / ${f(FINEST_M)}) + 0.5);   // g: whole numbers on the level's own grid, so blocks that share a point agree on it to the last digit
  float m = clamp((max(d.x, d.y) / RANGE[k] - 0.75) * 4.0, 0.0, 1.0); g -= mod(g, 2.0) * m; vec2 p = g * s;
  vBend = vec3(11.0 * sin(p.yx / vec2(61.0, 53.0) + 1.8 * sin(p / vec2(137.0, 149.0) + vec2(0.0, 2.0))) + 2.6 * sin(p.yx / vec2(17.0, 19.0) + 1.3 * sin(p / vec2(29.0, 23.0))), 9.0 * sin(p.x / 171.0 + 1.3 * sin(p.y / 203.0)) + 6.0 * sin(p.y / 127.0 + 1.1 * sin(p.x / 189.0) + 1.0) + 0.03 * (p.x - p.y));
  vWp = vec3(p.x, aaHeight(p, max(0.0, float(k - 1) + m)), p.y);        // bumps smaller than a square are smoothed away, by the same amount on both sides of a border
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (vWp - cameraPosition), 1.0);   // from the eye, so no digits are lost far from the map's middle
}`;

const K = KIND_IDS.length, at = (id) => LAYERS.indexOf(id), geoIs = (...ids) => ids.map((id) => GEO_IDS.indexOf(id)).filter((i) => i >= 0).map((i) => `geo == ${i}`).join(' || ') || 'false', MOOR_ROW = Math.max(0, KIND_IDS.indexOf('tundra')), RK = ROCK_IDS.map((id) => ROCKS[id]);
// for each rock: its colour, its beds', its stains' | its picture from the side and from above, how much stain, how rough | bands, grit, lichen
export const rockTables = () => ({ uRock: new Float32Array(RK.flatMap((r) => [r.c, r.d, r.stain].flatMap(dim))), uFace: new Float32Array(RK.flatMap((r) => [at(r.side), at(r.top), r.much, r.rough, r.bands, r.grit, r.lichen ?? 0, 0])), uMat: new Float32Array(LAYERS.flatMap((id) => MAT[id])) });
// Each texture is read only as far from the eye as its pattern can still be seen: a pixel is about 1.5 mm wide for each metre of distance.
export const FRAGMENT = `varying vec3 vWp, vBend;
uniform sampler2D uAlbedo, uMix, uSlope, uLie, uRocks, uShore, uNoise, uOutLook, uTrail; uniform highp sampler2D uDetail, uOut; uniform vec4 uLook[${(K + GEO_IDS.length) * 5}]; uniform mediump sampler2DArray uTiles; uniform vec2 uCone; uniform vec3 uTrailAt; uniform float uLean;   // uLean 1: leave out the layers that are missed least, for slower machines
${LIGHT_GLSL}
uniform vec4 uMat[${LAYERS.length}], uFace[${RK.length * 2}]; uniform vec3 uRock[${RK.length * 3}];   // ground-look.js's tables. A constant array would be copied for every pixel
// Two programs from one text: CLOSE for the walk's near pass, 26.5 m deep (57 m away at most, in a wide window's corners), and one for all that lies
// further off. What can't be seen from there drops out of each when it is compiled.
#ifdef CLOSE
#define IN(d) (d > 57.0 || dist < d)
#define BEYOND(d) (d < 57.0 && dist > d)
#define RISE(a, b) (a > 57.0 ? 0.0 : smoothstep(a, b, dist))
#define MAP(t, at, x, y, m) textureLod(t, at, log2(max(1.0, (m) * 0.25)))   // the map's 4 m samples are never smaller than a pixel here. m: over how many metres to read
#define CLOUD puff
#else
#define IN(d) (d > 26.0 && dist < d)
#define BEYOND(d) (d < 26.0 || dist > d)
#define RISE(a, b) (b <= 26.0 ? 1.0 : smoothstep(a, b, dist))
#define MAP(t, at, x, y, m) textureGrad(t, at, x + vec2((m) / 8068.0, 0.0), y + vec2(0.0, (m) / 8068.0))
#define CLOUD cloud
#endif
#define FADE(a, b) (1.0 - RISE(a, b))
#ifdef PLAIN
#define RARE(x) false
#else
#define RARE(x) (x)
#endif
const vec4 EVEN = vec4(0.5), FLAT = vec4(0.0, 0.0, 0.0, 0.5);
#define FIELDS floor((n0.r + 0.2 * n1.r + 0.05 * n3.g) * 11.0)
#define FIELD sin(FIELDS * vec2(2.3, 4.1))
vec2 gX, gY; vec3 wX, wY; float dist, px, mean;                              // how the place changes from one pixel to the next, how far away it is, and how wide a pixel is there
vec4 cloud(vec2 p, float size, vec2 r) { mat2 R = mat2(r.x, -r.y, r.y, r.x) / size; return textureGrad(uNoise, R * p, R * gX, R * gY); }
vec4 puff(vec2 p, float size, vec2 r) { return textureLod(uNoise, mat2(r.x, -r.y, r.y, r.x) * p / size, log2(mean * ${f(TILE_N)} / size)); }   // the same, cheaper: for the small ones, which only break up borders
// one pattern at one size, turned by an angle (its cosine and sine): brightness round 0, slopes to the east and south, height 0..1
vec4 tile(float layer, vec2 p, float size, vec2 r) { mat2 R = mat2(r.x, -r.y, r.y, r.x); vec4 t = textureGrad(uTiles, vec3(R * p / size, layer), R * gX / size, R * gY / size); t.xyz = t.xyz * 2.0 - 1.0; t.yz = t.yz * R; return t; }
vec4 tileTo(float layer, vec2 p, float size, vec2 r, float far) { return dist < far ? mix(tile(layer, p, size, r), FLAT, smoothstep(0.5 * far, far, dist)) : FLAT; }   // the same, fading out: nothing is read beyond far
// Where one material gives way to another. share: how much of the ground here is the new one; h: how high its own pattern stands at this very spot, 0..1.
// Its highest stones or tufts come first, so a border runs round stones and never along a line. e: how soft, from a pixel's size; far off it is an even mixture.
float over(float share, float h, float e) { return smoothstep(-e, e, share * (1.0 + 2.0 * e) - e - 1.0 + h); }
float soft(float size) { return clamp(7.0 * px / size, 0.06, 0.5); }
// Rock is seen from the side it faces, or from above where it lies flat: one picture at a time (uFrom), so nothing is drawn across itself.
// xyz: which way it tilts, w: brightness; deep: how high it stands
vec2 from; float deep;                                                 // from: 1 looking down on it, and 1 looking along the x axis
float wins(float share, float higher) { return smoothstep(0.34, 0.66, share + 2.4 * share * (1.0 - share) * higher); }   // where two pictures meet, the higher stones of either cover the other: laid half over each other they would both be seen
// is there salt in this square of the map of rocks?
float panAt(ivec2 q) { int geo = (int(texelFetch(uRocks, q, 0).r * 255.0 + 0.5) & 127) - 1; return ${geoIs('salt_flat', 'dry_lake', 'salt_dome')} ? 1.0 : 0.0; }
vec4 face(float side, float top, vec3 p, float size) {
  vec4 o = vec4(0.0); float k = 1.0 / size; deep = 0.0;
  if (from.x < 1.0) {
    if (from.y > 0.0) { vec4 t = textureGrad(uTiles, vec3(p.zy * k, side), wX.zy * k, wY.zy * k); t.xyz = t.xyz * 2.0 - 1.0; o = vec4(0.0, t.z, t.y, t.x); deep = t.a; }
    if (from.y < 1.0) { vec4 t = textureGrad(uTiles, vec3(p.xy * k + vec2(0.37, 0.0), side), wX.xy * k, wY.xy * k); t.xyz = t.xyz * 2.0 - 1.0; float w = 1.0 - from.y; o = mix(o, vec4(t.y, t.z, 0.0, t.x), w); deep = mix(deep, t.a, w); }
  }
  if (from.x > 0.0) { vec4 t = textureGrad(uTiles, vec3(p.xz * k, top), gX * k, gY * k); t.xyz = t.xyz * 2.0 - 1.0; float w = wins(from.x, t.a - deep); o = mix(o, vec4(t.y, 0.0, t.z, t.x), w); deep = mix(deep, t.a, w); }
  return o;
}
// The map's colours are made to be read flat. In full sun the pale rocks come out much darker than their own colour, so their shape still shows
// (salt stays the palest), and green is less pure.
vec3 daylight(vec3 c) { float l = dot(c, vec3(0.3, 0.55, 0.15)), green = clamp((c.g - max(c.r, c.b)) / (c.g + 1e-3), 0.0, 1.0), rusty = clamp(1.4 * (c.r - max(c.g, c.b)) / (c.r + 1e-3) - 0.8, 0.0, 0.24); return mix(c, vec3(l), 0.06 + 0.3 * green + rusty) * (1.0 - 0.62 * smoothstep(0.15, 0.62, l) + 0.17 * smoothstep(0.72, 0.9, l)) * (1.0 - 0.12 * green); }
// and as the plants' own leaves draw them (scatter.js: own): where they have become too small to be drawn, the ground goes on in their tone
vec3 planted(vec3 c) { float l = dot(c, vec3(0.3, 0.55, 0.15)), green = clamp((c.g - max(c.r, c.b)) / (c.g + 1e-3), 0.0, 1.0); return mix(c, vec3(l), 0.06 + 0.3 * green) * 0.95 * (1.0 - 0.5 * smoothstep(0.24, 0.72, l)) * (1.0 - 0.12 * green); }
// where to cut a mixture of even noises so that this share of the ground lies below it
float share(float t) { return t < 0.5 ? sqrt(max(t, 0.0) * 0.5) : 1.0 - sqrt((1.0 - t) * 0.5); }
float grain(vec2 c) { vec3 q = fract(vec3(c.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 turned(vec2 m) { return vec2(m.x * ${f(0.8 / 1.7)} + m.y * ${f(0.6 / 1.7)}, m.y * ${f(0.8 / 1.7)} - m.x * ${f(0.6 / 1.7)}); }
// Plants too far off to be drawn one by one: upright rows of tufts standing in the world, seen where the line of sight passes through them, light at
// the tip and dark at the foot. rise: how fast that line climbs out of the ground towards the eye, per metre. -> brightness round 0
float tufts(vec2 p, vec2 u, float rise, float tall, float odd) {
  bool e = abs(u.x) > abs(u.y); float to = e ? u.x : u.y, S = exp2(floor(log2(tall / rise) - 0.25 + 0.5 * odd)), d = -sign(to) * (e ? p.x : p.y), a = e ? p.y : p.x, l = max(0.0, log2(px * 60.0));
  d += S * 2.6 * textureLod(uNoise, vec2(a / 5.3, floor(d / S * 0.5) * 0.171 + 0.4), l).r; float n = floor(d / S), t = (d / S - n) * S / abs(to), h = t * rise / tall;   // the row in front of this spot, and how high above its foot the line of sight crosses it
  vec2 q = textureLod(uNoise, vec2((a + (e ? u.y : u.x) * t) / 3.1, n * 0.377), l).rg; return (h < 1.5 * q.r - 0.1 ? 0.6 * smoothstep(0.0, 0.8, h) - 0.2 : -0.2) + 0.6 * (q.g - 0.5);
}
void main() {
  vec3 wp = vWp, eye = cameraPosition - wp; dist = length(eye); vec3 V = eye / dist; vec2 p = wp.xz; wX = dFdx(wp); wY = dFdy(wp); gX = wX.xz; gY = wY.xz; vec2 rawX = gX, rawY = gY;
  { float a = dot(gX, gX) + 1e-12, b = dot(gY, gY) + 1e-12; px = sqrt(min(a, b)); px = clamp(px, dist * 0.0003, dist * 0.003); gY *= pow(min(1.0, 25.0 * a / b), 0.18); gX *= pow(min(1.0, 25.0 * b / a), 0.18); mean = pow(max(a, b), 0.36) * pow(min(a, b), 0.14); }   // a pixel far off covers a long, thin strip: read a somewhat shorter one, which is sharper across and costs fewer samples
#ifdef CLOSE
  const float away = 0.0, outside = 0.0; const bool abroad = false;
#else
  float away = max(max(abs(p.x), abs(p.y)) - ${f(HALF_M)}, 0.0);
#endif
  float close = exp(-dist / 55.0), mid = exp(-dist / 420.0), blur = RISE(150.0, 2600.0);
  // Clouds of noise, 200 m to 0.1 m. Each is a tile turned its own way, and all are bent by the largest, so no repeat lines up into a grid.
  vec4 n0 = textureLod(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * p / 871.0, 4.5); vec2 lost = vBend.xy, P = p + lost;
  vec4 n1 = CLOUD(P, 223.0, vec2(0.8, 0.6)), n2 = vec4(n1.gr, 0.5, 0.5), n3 = EVEN, n4 = EVEN;
  if (IN(1100.0)) n2 = mix(CLOUD(P + 31.0 + 18.0 * (n1.rg - 0.5), 41.0, vec2(0.96, -0.28)), n2, RISE(500.0, 1100.0)); if (IN(280.0)) n3 = mix(puff(P + 7.0, 8.3, vec2(0.6, 0.8)), EVEN, RISE(90.0, 280.0)); if (IN(26.0)) n4 = mix(puff(P + 3.0, 1.9, vec2(1.0, 0.0)), EVEN, RISE(10.0, 26.0));
  // Beyond the map's edge its own ground still shows for a moment, mirrored, and gives way in patches to the colours of farCountry()
#ifndef CLOSE
  float outside = smoothstep(0.0, 300.0, away * (0.45 + 1.1 * n1.g)); bool abroad = outside >= 1.0;
#endif
  vec2 q = away > 0.0 ? ${f(HALF_M)} - abs(mod(p + ${f(HALF_M)}, ${f(4 * HALF_M)}) - ${f(2 * HALF_M)}) : p, uv = (q + ${f(HALF_M + 2)}) / 8068.0, dX = gX / 8068.0, dY = gY / 8068.0, g = vec2(0.0), bend = vec2(0.0); vec4 m = vec4(0.0); float sheer = 0.0, hump = 0.0, raw = 0.0;
  // The land's slope here. Then the map's 4 m samples, read a little to one side: how far follows clouds of every size down to a stone's, so where two
  // countries meet they reach into each other and mix over some metres, and no square shows. Steep ground hardly strays.
  if (!abroad) {
    vec2 at = (clamp(p, -${f(HALF_M)}, ${f(HALF_M)}) + ${f(HALF_M + 2)}) / 8068.0; 
    g = MAP(uSlope, at, dX, dY, min(away * 0.7, 70.0)).rg; raw = length(g); float pleat = 0.85 * smoothstep(0.75, 1.5, length(g)); if (pleat > 0.0) g = mix(g, MAP(uSlope, at, dX, dY, 15.0).rg, pleat); if (away > 0.0) g *= 1.0 - step(vec2(${f(HALF_M)}), abs(p)) * smoothstep(0.0, 40.0, away);   // the 4 m samples of a sheer face stand in folds: light it by a wider spot
    sheer = smoothstep(0.7, 1.5, length(g)); bend = ((n2.rg - 0.5) * 9.0 + (n3.rg - 0.5) * 4.0 + (n4.rg - 0.5) * 2.4) * (1.0 - 0.85 * sheer); m = MAP(uMix, uv + bend / 8068.0, dX, dY, 0.0);
  }
  if (away > 0.0) { vec4 o = textureLod(uOut, (p + ${f(FAR_M)}) / ${f(2 * FAR_M)}, 0.0); float ease = smoothstep(0.0, 320.0, away); g = mix(g, o.gb, ease); m = mix(m, vec4(m.r, o.a, 0.0, 0.0), max(outside, ease)); }
  if (IN(300.0) && m.a > 0.0) {                                    // and its small bumps
    vec2 a = vec2(gX.x, -gX.y) / ${f(DETAIL_CELL_M * DETAIL_N)}, b = vec2(gY.x, -gY.y) / ${f(DETAIL_CELL_M * DETAIL_N)}; vec3 bump = 0.6 * textureGrad(uDetail, aaBumpA(p), a, b).rgb + 0.4 * aaTurnBack(textureGrad(uDetail, aaBumpB(p), turned(a), turned(b)).rgb);
    float on = FADE(130.0, 300.0); g += m.a * ${f(DETAIL_M)} * vec2(bump.y, -bump.z) * on; hump = bump.x * on;
  }
  float steep = length(g); vec3 N0 = normalize(vec3(-g.x, 1.0, -g.y));
  vec4 cover = vec4(0.0), lie = vec4(0.0, 0.85, 0.0, 0.0); int kind = ${MOOR_ROW}, geo = -1, rk = ${Math.max(0, ROCK_IDS.indexOf('gneiss'))}; bool byIce = false; float pan = 1.0;
  if (!abroad) {
    cover = MAP(uAlbedo, uv + bend / 8068.0, dX, dY, sheer * 11.0);
    // which country this is, which soil and rock lie below, how much of them shows, how much of the sky it sees, volcanic ash, and whether a wall stands over it
    vec2 spot = clamp(q + bend + (vec2(n3.b, n4.b) - 0.5) * 4.0 * (1.0 - sheer), -${f(HALF_M)}, ${f(HALF_M)}); kind = int(texelFetch(uMix, ivec2((spot + ${f(HALF_M)}) / 4.0 + 0.5), 0).r * 255.0 + 0.5);
    lie = textureLod(uLie, (q + ${f(HALF_M + GCELL / 2)}) / ${f(GN * GCELL)}, 0.0); vec2 way = (clamp(q + bend + 0.6 * lost + 16.0 * (vec2(n2.b, n3.b) - 0.5) * (1.0 - sheer) + 5.0 * sheer * sin(wp.y * vec2(0.061, 0.053) + 7.0 * n1.gr), -${f(HALF_M)}, ${f(HALF_M)}) + ${f(HALF_M)}) / ${f(GCELL)}; ivec2 below = ivec2(texelFetch(uRocks, ivec2(way + 0.5), 0).rg * 255.0 + 0.5); byIce = below.r > 127; geo = (below.r & 127) - 1; if (${geoIs('salt_flat', 'dry_lake', 'salt_dome')}) { ivec2 sq = ivec2(way); vec2 in1 = fract(way); pan = mix(mix(panAt(sq), panAt(sq + ivec2(1, 0)), in1.x), mix(panAt(sq + ivec2(0, 1)), panAt(sq + 1), in1.x), in1.y); }   /* the share of salt round here: beside another rock its shore would follow the squares */ rk = below.g & 127; lie.g = mix(lie.g, 0.85, outside);
    if (below.g > 127) {   // another rock near by: of the four squares round here the one that weighs most, so the border between two has no steps. It wanders, also up a wall, and is ragged close by
      way += (n3.rg - 0.5) * 0.35 + (n4.rg - 0.5) * 0.1; ivec2 sq = ivec2(way); vec2 in1 = fract(way); vec4 four = mod(floor(vec4(texelFetch(uRocks, sq, 0).g, texelFetch(uRocks, sq + ivec2(1, 0), 0).g, texelFetch(uRocks, sq + ivec2(0, 1), 0).g, texelFetch(uRocks, sq + 1, 0).g) * 255.0 + 0.5), 128.0);
      vec4 w = vec4((1.0 - in1.x) * (1.0 - in1.y), in1.x * (1.0 - in1.y), (1.0 - in1.x) * in1.y, in1.x * in1.y), s = vec4(dot(w, vec4(equal(four, four.xxxx))), dot(w, vec4(equal(four, four.yyyy))), dot(w, vec4(equal(four, four.zzzz))), dot(w, vec4(equal(four, four.wwww)))); float top = max(max(s.x, s.y), max(s.z, s.w)); rk = int(s.x == top ? four.x : s.y == top ? four.y : s.z == top ? four.z : four.w);
    }
    if (away * (0.4 + 1.2 * n2.r) > 30.0) { kind = ${MOOR_ROW}; geo = -1; lie.ba = vec2(0.0); }   // no mirrored countries out there, only their colours for a moment
  }
  float low = lie.r, open = lie.g, foot = lie.a;
  if (away > 0.0) { vec2 stray = (n1.rg - 0.5) * 150.0 + bend * 3.0; cover = mix(cover, textureLod(uOutLook, (p + stray + ${f(FAR_M)}) / ${f(2 * FAR_M)}, 0.0), outside); }
  float snow = cover.a, trees = m.b, lum = 0.0; if (uFresh > 0.0) snow = max(snow, uFresh * (0.35 + 0.65 * lie.g) * smoothstep(1.0, 0.45, steep)); /* what a blizzard has laid on open ground */ vec3 S1 = uRock[rk * 3], S2 = uRock[rk * 3 + 1];   // the rock here
  // height above the water beside it: the shore is wet, the bed under open water is pebbles and mud, a frozen lake is ice
  vec2 shore = abroad ? vec2(1.0, 0.0) : MAP(uShore, uv, dX, dY, 0.0).rg; float above = (shore.r - 0.5) * 4.0 + 10.0 * step(0.996, shore.r); if (away > 0.0) above = wp.y; bool frozen = RARE(shore.g > 0.5 && away <= 0.0); float bed = frozen ? 0.0 : smoothstep(0.05, -0.12, above);
  // a trodden path (trails.js's picture of the paths round the player)
  float path = 0.0; vec2 ditch = vec2(0.0); if (uTrailAt.z > 0.0 && IN(190.0)) { vec2 t = (p - uTrailAt.xy) / uTrailAt.z + 0.5; if (t.x > 0.0 && t.y > 0.0 && t.x < 1.0 && t.y < 1.0) path = textureGrad(uTrail, t, gX / uTrailAt.z, gY / uTrailAt.z).r; if (path > 0.0 && IN(26.0)) ditch = (path - vec2(textureLod(uTrail, t + vec2(${f(1 / PATH_N)}, 0.0), 0.0).r, textureLod(uTrail, t + vec2(0.0, ${f(1 / PATH_N)}), 0.0).r)) * FADE(10.0, 26.0); path = clamp((path - mix(0.22, 0.06, RISE(25.0, 130.0))) * mix(1.7, 1.3, RISE(25.0, 130.0)), 0.0, 1.0) * FADE(130.0, 190.0); }
  float bareRock = m.g, rocky = smoothstep(0.55, 0.95, steep) * 0.7 + 0.3 * bareRock, ks = 4.0 * rocky * (1.0 - rocky); rocky = smoothstep(mix(0.4, 0.0, blur), mix(0.56, 1.0, blur), rocky + ks * (0.4 * (n2.b - 0.5) + 0.4 * (n3.g - 0.5) + 0.3 * (n4.g - 0.5))) * (1.0 - bed); rocky = max(rocky, smoothstep(0.85, 1.1, steep + 0.4 * (n3.r - 0.5) + 0.15 * (n4.r - 0.5)));
  // The volcano: black ash over a belt of some tens of metres, its largest cinders first
  float cinders = 0.0; if (RARE(lie.b > 0.02)) { float d = smoothstep(0.24, 0.76, lie.b + 0.42 * (n1.g - 0.5) + 0.34 * (n2.r - 0.5) + 0.22 * (n3.g - 0.5)); if (d > 0.0) cinders = d < 1.0 ? over(d, IN(90.0) ? tile(${f(at('cinder'))}, p, 4.3, vec2(1.0, 0.0)).a : 0.5, IN(90.0) ? max(soft(1.2), RISE(40.0, 90.0) * 0.5) : 0.5) : 1.0; }
  if (foot > 0.08) { float upTo = max(0.62, 1.02 + 1.8 * (n2.g - 0.5) + 0.7 * (n3.r - 0.5)); rocky = mix(rocky, smoothstep(upTo - 0.15, upTo + 0.15, steep), min(1.0, 2.6 * (foot - 0.08)) * mix(1.0, smoothstep(0.25, 0.55, foot), smoothstep(0.8, 1.2, steep))); }   // rubble lies some way up a wall's foot, here further and there less, so the wall never ends in a line
  bool fire = cinders > 0.5; rocky *= 1.0 - cinders;
  vec3 c = vec3(0.0), tilt = vec3(0.0), run3 = vec3(0.0); float high = 0.5, shine = 0.0, gloss = 60.0;
  raw = max(raw, steep); float flatness = smoothstep(0.65, 0.75, inversesqrt(1.0 + raw * raw) + 0.12 * (n3.g - 0.5) + 0.08 * (n4.g - 0.5));   /* from 45 degrees on it is laid on from the side: neither way is it drawn out to more than 1.4 times its length */
   from = vec2(flatness, smoothstep(-0.045, 0.045, abs(N0.x) - abs(N0.z) + 0.2 * (n2.r - 0.5) + 0.08 * (n4.r - 0.5)));
  // What covers all: glacier ice (the map's kinds are small numbers and ice is 255, so their mean is how much of the ground here is ice), a frozen lake away from its banks,
  // and snow that is sure to lie, whatever the pattern under it (its lowest value is counted on). Under them nothing is worked out. All four pixels of a square agree
  // on the snow, so the sums from one pixel to the next hold.
  float glacier = kind == ${LAKE_ICE} || abroad || (away > 0.0 && wp.y <= 3.0) ? 0.0 : m.r; bool icy = RARE(glacier + 0.3 * (n3.g - 0.5) > 0.5), iced = icy || (frozen && away <= 0.0 && above + 0.05 * (n4.r - 0.5) < 0.03), buried;
  { float k = 4.0 * snow * (1.0 - snow), sure = snow + k * (0.74 * (n1.g - 0.5) + 0.4 * (n2.r - 0.5) + 0.13 * (n3.r - 0.5) + 0.05 * (n4.r - 0.5) - 0.24 * hump - 0.15 * close - 0.16 * N0.z + 0.25 * (1.0 - open)) - (0.6 + 0.4 * snow) * smoothstep(0.42, -0.02, above + 0.3 * (n3.g - 0.5));
    float b = sure > 0.52 + mix(min(fwidth(sure), 0.3), 0.5, RISE(3000.0, 9000.0)) && steep < 0.9 && bed <= 0.0 && !frozen && !(${geoIs('salt_flat', 'dry_lake', 'salt_dome')}) ? 1.0 : 0.0; b -= abs(dFdx(b)); b -= abs(dFdy(b)); buried = b > 0.5; }
  // 1. the ground itself. Under deep snow and on bare rock none of it shows
  if (!iced && !buried && (snow < 0.985 || steep > 0.7 || bed > 0.0 || frozen) && rocky < 0.995) {
    // The map mixes the soil's or rock's own colour evenly into the ground. Here the mixture is taken apart again: stones of it among what grows there, thick
    // in some places and far apart in others, together the same share and, from afar, the same colour.
    bool all = cinders >= 1.0; int own = kind < ${K} ? kind : 0, row = own; vec3 tint = sqrt(cover.rgb); float dens = 0.0, ring = 0.0, salt = 0.0; bool had = false; vec4 grav = FLAT;   // ring: the shade and damp round a stone. all: nothing but ash and cinders here
    if (!all && geo >= 0 && low > 0.01) {
      vec4 G = vec4(uLook[(${K} + geo) * 5 + 4].rgb, uLook[(${K} + geo) * 5 + 1].a); float t = clamp(low * G.a * 0.95, 0.0, 0.98), many = clamp(t + 2.0 * t * (1.0 - t) * (n1.g - 0.5), 0.0, 1.0);
      dens = smoothstep(-0.2, 0.2, share(many) - 0.5 - 0.5 * (n2.g - 0.5) - 0.34 * (n3.r - 0.5) + 0.12 * hump); dens = mix(dens, many, RISE(15.0, 190.0));
      bool rubble = uLook[(${K} + geo) * 5].x == ${f(at('gravel'))}; float some = dens; if (dens > 0.01 && IN(60.0) && (rubble || dens < 0.99)) { grav = tile(${f(at('gravel'))}, p, 2.3, vec2(1.0, 0.0)); had = true; float h = grav.a, e = max(rubble ? soft(0.6) : 0.34, RISE(20.0, 60.0) * 0.5); some = over(rubble ? 0.52 * dens : dens, h, e); if (rubble) ring = 0.8 * over(min(1.0, 0.52 * dens + 0.14), h, 0.12) * (1.0 - some); }   // rubble: the very stones that are drawn below, with the soil in the joints
      vec3 pure = mix(G.rgb, tint, max(0.56 - 0.42 * G.a, t * t)), grown = clamp((tint - t * pure) / (1.02 - t), 0.0, 1.0); if (t > 0.45 && some < 1.0) grown = mix(grown, uLook[own * 5 + 4].rgb, smoothstep(0.45, 0.7, t));
      if (${geoIs('salt_flat', 'dry_lake', 'salt_dome')}) { salt = smoothstep(0.42, 0.42 + max(0.05, 0.02 * px), min(low, 0.42 + 1.6 * (pan - 0.72)) + 0.34 * (n2.g - 0.5) + 0.2 * (n3.r - 0.5) + 0.12 * (n1.r - 0.5)); some = salt; snow *= 1.0 - salt; /* salt melts it */ grown = uLook[own * 5 + 4].rgb; }   // a pan has one clear shore
      tint = mix(grown, pure, some); if (some > 0.5) row = ${K} + geo; dens = some;
    }
    vec4 L0 = uLook[row * 5 + 0], L1 = uLook[row * 5 + 1], L2 = uLook[row * 5 + 2]; float leafy = mix(uLook[own * 5 + 2].a, geo >= 0 ? uLook[(${K} + geo) * 5 + 2].a : 0.0, dens); vec3 base = mix(daylight(tint * tint), planted(tint * tint), min(1.0, 1.6 * leafy)); base *= clamp(0.052 / (dot(base, vec3(0.3, 0.55, 0.15)) + 1e-3), 1.0, 3.0); if (salt > 0.0) base = mix(base, vec3(0.7, 0.67, 0.61) * (0.93 + 0.14 * n2.r), salt);
    // what the water has washed bare: pebbles by lakes and streams, the beach's own sand by the sea; blocks that have come down under a wall
    bool sea = abs(wp.y - above) < 0.3; float beach = frozen || sea ? 0.0 : smoothstep(0.95, 0.12, above + 0.55 * (n3.r - 0.5) + 0.45 * (n2.g - 0.5)), scree = fire ? 0.0 : clamp(1.9 * foot + 0.8 * (n2.r - 0.5) + 0.5 * (n3.g - 0.5) - 0.2, 0.0, 0.92) * smoothstep(0.08, 0.25, foot) * (1.0 - bed);
    float loose = max(beach, bed), size = 1.35, heap = ${f(at('shingle'))}; if (steep + 0.1 * (n2.r - 0.5) > 0.11) { size = 3.1; heap = ${f(at('gravel'))}; }   // round pebbles where the water can roll them, broken stones on a slope
    if (loose > 0.0) loose = loose < 1.0 && IN(80.0) ? over(loose, tile(heap, p, size, vec2(1.0, 0.0)).a, max(soft(0.3), RISE(30.0, 80.0) * 0.5)) : loose;
    bool pebbles = loose > 0.5; float layer = fire ? ${f(at('cinder'))} : pebbles ? heap : L0.x, stand = 0.0; vec4 M = uMat[int(layer)]; if (pebbles) M.x = size; if (pebbles && size > 2.0) M.y = 0.62;
    // the pattern at its own size; close by a third of it, further off six times it
    vec4 a = FLAT; float first = layer, wide1 = M.x; bool pure1 = false;
    // The country's second ground lies in patches, and is not cut out of the first: where a patch begins only its highest stones look out, further in more of them, and the first ground runs in between right to its middle
    float inner = fire || pebbles ? 0.0 : smoothstep(0.0, 0.2, share(L0.z) - 0.36 * n2.b - 0.34 * mix(n2.r, n3.g, mid) - 0.3 * n4.r);
    if (inner > 0.0) {
      vec4 M2 = uMat[int(L0.y)]; bool stony = L0.y == ${f(at('gravel'))} || L0.y == ${f(at('rock'))}; float part = (stony ? 0.62 : 0.9) * inner, far = RISE(16.0, 60.0); vec4 s = !IN(60.0) ? FLAT : had && L0.y == ${f(at('gravel'))} ? grav : tile(L0.y, p, M2.x, vec2(1.0, 0.0)); /* further off nobody can tell the two apart */
      stand = over(part, s.a, max(stony ? soft(0.3 * M2.x) : 0.34, 0.5 * far)); if (stony) ring = max(ring, over(min(1.0, part + 0.16), s.a, 0.12) * (1.0 - stand) * (1.0 - far) * (L0.x == ${f(at('sand'))} ? 0.2 : 1.0)); a = s; pure1 = stand > 0.98 && IN(60.0); M.yzw = mix(M.yzw, M2.yzw, stand); if (stand > 0.5) { layer = L0.y; M.x = M2.x; }
    }
    float whole = 1.0; vec2 hop = vec2(0.0); if (first == ${f(at('litter'))} || first == ${f(at('grass'))} || first == ${f(at('heath'))} || first == ${f(at('soil'))}) hop = wide1 * sin(floor((n3.g + 0.3 * n2.r + 0.12 * n4.r) * 9.0) * vec2(2.3, 4.1)); else if (first == ${f(at('sand'))}) { float patch1 = (n2.g + 0.25 * n3.r + 0.06 * n4.r) * 10.0, in1 = fract(patch1); hop = wide1 * sin(floor(patch1) * vec2(2.3, 4.1)); whole = 0.38 * smoothstep(0.0, 0.3, min(in1, 1.0 - in1)); }   /* the wind's ripples die down before another field of them begins */   // every few metres it goes on from another place in the tile, or its darkest spot would stand there in rows
    if (!all && !pure1) { vec4 s = had && first == ${f(at('gravel'))} ? grav : tileTo(first, p + hop, wide1, vec2(1.0, 0.0), 40.0 * wide1); s = mix(FLAT, s, whole); a = IN(60.0) ? mix(s, a, stand) : s; }   // the first ground is read only where it shows
    bool plain = layer == ${f(at('cracks'))} || layer == ${f(at('sand'))};
    vec4 b = tileTo(layer, p + 3.7, M.x * 0.31, vec2(0.6, 0.8), 11.0), e = FLAT; high = a.a; if (salt > 0.5) M.y = 0.3;
    // Every some 20 m the middle one goes on from another place in the tile, along ragged lines (field), so no spot comes back in rows. On salt: plates of a few metres, and great ones for whoever comes by air
    if (!all && (!plain || salt > 0.5) && BEYOND(13.0)) { float big = salt < 0.5 ? 6.3 * M.x : 23.0, great = salt < 0.5 ? 0.0 : RISE(170.0, 260.0); if (great < 1.0) e = tileTo(layer, P + big * FIELD, big, vec2(0.8, -0.6), salt < 0.5 ? 120.0 * M.x : 4000.0); if (great > 0.0) e = mix(e, tileTo(layer, P + 97.0 * FIELD, 97.0, vec2(0.8, -0.6), 4000.0), great); e *= RISE(13.0, 26.0); }
    float level = 1.0; if (layer == ${f(at('sand'))}) { level = 0.3 + 0.7 * smoothstep(0.74, 0.5, steep + 0.12 * (n2.r - 0.5)); a = mix(FLAT, a, level); b.xyz *= level; high = a.a; }   // the wind ripples sand up to where it begins to slide
    float tone = 0.72 * a.x + 0.5 * b.x * close + M.w * e.x * (1.0 - 0.8 * close); vec2 slant = (0.8 * a.yz + 0.55 * b.yz * close + 0.3 * e.yz) * M.z * (0.25 + 0.75 * mid);
    // At your feet it's soil, and between the plants what they dropped; with distance the plants close up, and the ground is their colour and has their tufts
    float thick = (all ? 0.0 : leafy) * (1.0 - loose), near = 1.0 - smoothstep(9.0, 56.0, dist * (0.55 + 0.6 * n2.r + 0.3 * n3.r)); c = base;
    if (thick > 0.0 && near > 0.0) c = mix(c, mix(L1.rgb, L2.rgb, smoothstep(0.05, 0.85, 0.7 * a.a + 0.3 * n3.g)) * (0.8 + 0.4 * n3.b), thick * near);
#ifndef CLOSE
    if (thick > 0.0 && BEYOND(34.0) && IN(460.0) && uLean < 0.5) { vec2 u = normalize(V.xz); float rise = V.y / max(length(V.xz), 1e-3) - dot(g, u); if (rise > 0.0015) c *= 1.0 + 0.5 * min(1.0, 1.5 * thick) * tufts(p, u, rise, 0.5, n3.r) * RISE(34.0, 70.0) * FADE(180.0, 460.0) * (1.0 - smoothstep(0.15, 0.6, rise)); }
#endif
    if (stand > 0.0 && L0.y == ${f(at('soil'))}) c = mix(c, L1.rgb * 1.35, 0.4 * stand * FADE(12.0, 80.0));
    // stones are the colour of the rock here, dusty with the ground they lie in
    float stones = stand > 0.0 && L0.y == ${f(at('gravel'))} ? stand : L0.x == ${f(at('gravel'))} && !pebbles && !fire ? 1.0 - stand : 0.0; if (stones > 0.0 && row < ${K}) c = mix(c, mix(mix(S1, S2, n4.g), base, L0.x == ${f(at('sand'))} ? 0.62 : 0.3), 0.6 * mid * stones); c *= 1.0 - 0.42 * ring; if (loose > 0.0) c = mix(c, mix(S1, S2, 0.5 + 0.8 * a.x) * (0.8 + 0.4 * n3.b), 0.85 * loose * (sea ? 0.0 : 1.0));
    c *= max(0.15, 1.0 + M.y * tone); if (!fire) { float dip = smoothstep(0.16, 0.0, a.a - L0.w + 0.12 * (n3.g - 0.5)); c *= 1.0 - (layer == ${f(at('sand'))} ? 0.1 : 0.3) * dip * (0.3 + 0.7 * mid) * (1.0 - bed); c *= 1.0 - 0.22 * smoothstep(0.05, -0.75, hump + 0.5 * (n3.r - 0.5)) * thick; }   // darker in the pattern's low places, and damper in hollows
    if (RARE(cinders > 0.0)) {
      // black ash, ribs of rough lava and rust-red streaks, all running down from its top. (angle, distance) round the cone is the pattern's own grid, so its lines spread as the mountain does
      vec2 o = p - uCone; float r = max(length(o), 30.0); vec2 out1 = o / r, along = vec2(-out1.y, out1.x), l = vec2(${f(9 / (2 * Math.PI))}, 1.0 / 1300.0), aX = vec2(dot(along, gX) / r, dot(out1, gX)), aY = vec2(dot(along, gY) / r, dot(out1, gY)), s = vec2(atan(o.y, o.x) + (0.9 * lost.x + 9.0 * (n1.r - 0.5) + 3.0 * (n2.g - 0.5)) / r, r + 2.0 * lost.y);
      vec2 l4 = vec2(${f(5 / (2 * Math.PI))}, 1.0 / 3100.0);   // the rust runs down with the ribs, in long streaks, and doesn't lie across them in blotches
      vec4 B = textureGrad(uTiles, vec3(s * l + 0.31, ${f(at('flow'))}), aX * l, aY * l); B.xyz = B.xyz * 2.0 - 1.0;
      float rib = smoothstep(0.44, 0.76, 0.18 + 0.5 * B.a + 0.3 * (n2.b - 0.5) + 0.07 + 0.25 * (n3.r - 0.5)), rust = smoothstep(0.49, 0.68, 0.46 * textureGrad(uNoise, s * l4 + 0.17, aX * l4, aY * l4).g + 0.28 * B.a + 0.12 * n1.g + 0.14 * n2.r) * (0.35 + 0.65 * smoothstep(0.3, 0.7, 0.25 + 0.5 * n3.g)), pale = mix(1.0, 0.62, RISE(250.0, 2400.0));
      vec3 ash = mix(vec3(0.128, 0.119, 0.115), vec3(0.08, 0.072, 0.07), rib); ash = mix(ash, vec3(0.27, 0.105, 0.055), 0.7 * rust) * pale * (1.0 + 0.4 * B.x); run3.xz = (B.y * along * 0.6) * mix(1.0, 0.5, RISE(150.0, 1500.0));
      // cinders and blocks of rough lava, laid on from the side where the ground is steep
      vec4 u1 = vec4(0.0); float h1 = 0.5; if (IN(260.0)) { u1 = face(${f(at('cinder'))}, ${f(at('cinder'))}, wp, 4.3); h1 = deep; } if (all) a = vec4(u1.w, u1.x, u1.z, h1); vec4 u2 = vec4(0.0); float h2 = 0.0, wide = RISE(260.0, 560.0); if (wide < 1.0) { u2 = face(${f(at('cinder'))}, ${f(at('cinder'))}, wp + bend.xyx * 0.1 + 7.0, 13.7); h2 = deep; } if (wide > 0.0) { u2 = mix(u2, face(${f(at('cinder'))}, ${f(at('cinder'))}, wp + 3.0 * bend.xyx + 40.0, 71.0), wide); h2 = mix(h2, deep, wide); }   // blocks and, from afar, whole fields of clotted lava
      float cut = 1.0 - 0.6 * smoothstep(0.3, 0.95, rib + 0.35 * (n3.r - 0.5)), block = smoothstep(cut - 0.02 - 0.1 * wide, cut + 0.02 + 0.1 * wide, h2) * FADE(1800.0, 3600.0), fine = FADE(60.0, 260.0);
      vec3 stuff = ash * (1.0 + 0.8 * b.x) * mix(1.0, 0.7 + 0.55 * h1 + 0.45 * u1.w, fine) * (1.0 - 0.45 * smoothstep(cut - 0.14, cut, h2) * mid); stuff = mix(stuff, ash * (1.0 + 0.75 * u2.w + 0.45 * b.x), block); vec3 lean = mix(u1.xyz * 0.75 * fine + 0.3 * u2.xyz, u2.xyz, block) + 0.4 * run3 + 0.7 * vec3(b.y, 0.0, b.z);   // b: the small stones at your feet
      c = mix(c, stuff, cinders); slant = mix(slant, vec2(0.0), cinders); tilt = lean * cinders; high = mix(high, max(h1 * 0.6, block), cinders);
    }
    // blocks that came down the wall, each with its own dark side and its shade on what lies round it
    if (scree > 0.0) { vec4 s, s2; if (steep + 0.3 * (n3.g - 0.5) > 0.7) { s = face(${f(at('gravel'))}, ${f(at('gravel'))}, wp, 9.7); s = vec4(s.w, s.x, s.z, deep); s2 = FLAT; if (IN(110.0)) { s2 = face(${f(at('gravel'))}, ${f(at('gravel'))}, wp + 5.0, 3.1); s2 = mix(vec4(s2.w, s2.x, s2.z, deep), FLAT, RISE(70.0, 110.0)); } } else { s = tileTo(${f(at('gravel'))}, p, 9.7, vec2(0.6, 0.8), 500.0); s2 = tileTo(${f(at('gravel'))}, p + 5.0, 3.1, vec2(0.28, 0.96), 110.0); }   /* up a wall from the side, or every stone would be drawn out down the slope */ float cut2 = over(min(scree, 0.36), s2.a, soft(0.7)), cut = over(min(0.75 * scree, 0.36), s.a, max(soft(2.0), RISE(120.0, 500.0) * 0.5)), under = over(min(0.75 * scree + 0.14, 0.5), s.a, 0.12), soil = smoothstep(0.2, 0.7, scree); vec3 grit = mix(S1, S2, 0.3) * (0.6 + 0.5 * s2.x);
      c = mix(c, grit, max(0.8 * soil, 0.95 * smoothstep(0.7, 1.1, steep))); c = mix(c, mix(S1, S2, clamp(0.5 + 0.7 * s2.x, 0.0, 1.0)) * (1.0 + 0.45 * s2.x), cut2) * (1.0 - 0.5 * under * (1.0 - cut)); c = mix(c, mix(S1, S2, clamp(0.5 + 0.7 * s.x, 0.0, 1.0)) * (1.0 + 0.55 * s.x + 0.14 * s2.x), cut); slant = mix(mix(slant, s2.yz * 0.8, max(cut2, 0.6 * soil)), s.yz + s2.yz * 0.16, cut); }
    if (path > 0.0) {                                                   // trodden: bare earth in grass and heath, swept grit in the desert; its edge is ragged with what still grows there
      float worn = smoothstep(0.22, 0.6, path + 0.5 * (a.a - 0.5) * close + 0.3 * (n4.r - 0.5) + 0.35 * (n3.r - 0.5) * mid); vec3 earth = thick > 0.0 ? mix(L1.rgb, L2.rgb, 0.35 + 0.25 * n3.g) * 1.12 : mix(base, c, 0.3) * 1.2; earth *= 0.86 + 0.28 * n3.r + 0.16 * b.x * close; c = mix(c * (1.0 - 0.25 * smoothstep(0.05, 0.35, path)), earth, worn * (fire ? 0.6 : 0.92)); slant = slant * (1.0 - 0.8 * worn) + 0.4 * ditch; high = mix(high, 0.35, worn);
    }
    tilt.xz += slant;
    if (uLean < 0.5 && IN(12.0) && uSunDir.y > 0.02) { vec2 to = normalize(uSunDir.xz + 1e-4) * min(1.6, length(uSunDir.xz) / uSunDir.y) * 0.022 * M.x; float over1 = 0.5 + (layer == first ? whole : 1.0) * (textureLod(uTiles, vec3((p + to + (layer == first ? hop : vec2(0.0))) / M.x, layer), max(0.0, 0.5 * log2(length(gX) * length(gY)) + log2(${f(TILE_N)} / M.x))).a - 0.5) - a.a; c *= 1.0 - 0.42 * level * smoothstep(0.08, 0.5, over1) * FADE(6.0, 12.0); }   // a stone or tuft on the sun's side stands in the light
    c = mix(c, mix(S1, base, 0.4) * vec3(0.5, 0.52, 0.46) * (0.75 + 0.5 * a.x), bed); float wet = smoothstep(0.36, 0.06, above + 0.16 * (n4.r - 0.5) + 0.14 * (n3.r - 0.5)) * (1.0 - bed) * (frozen ? 0.0 : 1.0); c *= 1.0 - 0.52 * wet * (sea ? 1.0 : 0.2 + 0.8 * FADE(110.0, 380.0));   // the water's rim; from afar a dark line along both banks would make a road of every river
    float around = exp(-dist / 260.0), dry = 1.0 - cinders; c *= 1.0 + 0.2 * (n1.r - 0.5) + 0.3 * (n0.g - 0.5) + mix(around, 1.0, 0.7 * RISE(60.0, 220.0)) * 0.32 * (n2.g - 0.5) + around * 0.12 * (n3.b - 0.5); c = mix(c, c * mix(vec3(1.2, 1.0, 0.72), vec3(1.06, 0.95, 0.94), clamp(3.0 * (c.g - max(c.r, c.b)) / (c.g + 1e-3), 0.0, 1.0)), dry * 0.6 * smoothstep(0.35, 0.9, 0.6 * mix(n0.r, n1.g, 0.5) + 0.4 * mix(0.5, n2.r, around)));   // drier here, darker there
    if (trees > 0.0) { c = mix(c, c * vec3(0.62, 0.6, 0.55), 0.55 * trees); if (BEYOND(500.0)) { vec4 L3 = uLook[own * 5 + 3]; c = mix(c, L3.rgb * (0.7 + 0.6 * n2.r) * 1.15, L3.a * RISE(500.0, 2200.0) * 0.78 * trees); } }
  }
  open *= 1.0 - 0.3 * trees; open *= 1.0 - 0.3 * foot; float sky0 = open;
  // 2. bare rock where it is steep: the face its kind has, at up to four sizes, so there is something to see from an arm's length and from 5 km
  if (iced) open *= 1.0 - 0.08 * rocky; else if (rocky > 0.005 && !buried) {
    vec4 F1 = uFace[rk * 2], F2 = uFace[rk * 2 + 1]; float vast = F1.x, far1 = 1.0; if (F1.x == ${f(at('cliff'))}) { vast = ${f(at('beds'))}; far1 = 1.0 - 0.72 * RISE(120.0, 520.0); } /* from afar a few great beds, not every ledge */ if (F1.x == ${f(at('columns'))}) { vast = ${f(at('cinder'))}; if (raw + 0.9 * (n2.r - 0.5) + 0.5 * (n3.r - 0.5) < 1.55) F1.x = vast; }   // basalt stands in columns only where a face is sheer
    vec3 at = vec3(wp.x + lost.x, wp.y + vBend.z + 5.0 * (n1.r - 0.5), wp.z + lost.y), S3 = uRock[rk * 3 + 2], lean = vec3(0.0); float tone = 0.0, beds = 0.0, pit = 0.5;
#ifndef CLOSE
    { float w = RISE(30.0, 120.0); vec4 r = face(vast, F1.y, at, 193.0); tone += 0.5 * w * r.w; lean += w * r.xyz; beds += w * r.w; }
#endif
    if (IN(1700.0)) { float w = (0.05 + 0.95 * RISE(6.0, 36.0)) * FADE(900.0, 1700.0) * far1; vec4 r = face(F1.x, F1.y, at + 71.0, 47.0); tone += 0.46 * w * r.w; lean += w * r.xyz; beds += w * r.w; }
    if (IN(340.0)) { float w = (0.2 + 0.8 * RISE(2.0, 14.0)) * FADE(150.0, 340.0); vec4 r = face(F1.x, F1.y, at + 13.0, 11.3); tone += 0.4 * w * r.w; lean += 0.9 * w * r.xyz; beds += 0.5 * w * r.w; pit = deep; }
    if (IN(44.0)) { float w = FADE(18.0, 44.0); vec4 r = face(F1.x, F1.y, at + 3.0, 2.7); tone += 0.42 * w * r.w; lean += w * r.xyz; }
    if (IN(13.0) && uLean < 0.5) { float w = FADE(5.0, 13.0) * F2.y; vec4 r = face(${f(at('grain'))}, ${f(at('grain'))}, wp, 0.72); tone += 0.46 * w * r.w; lean += 0.75 * w * r.xyz; }
    vec3 rock = mix(S1, S2, clamp(0.35 + F2.x * (0.9 * beds + 0.5 * (n1.g - 0.5)) + 0.35 * (n2.r - 0.5), 0.0, 1.0)); 
    if (from.x < 1.0 && IN(1300.0)) { vec2 k = vec2(1.0 / 31.0, 1.0 / 170.0); float s = from.y > 0.5 ? textureGrad(uNoise, at.zy * k, wX.zy * k, wY.zy * k).r : textureGrad(uNoise, at.xy * k + 0.3, wX.xy * k, wY.xy * k).r; rock = mix(rock, S3, F1.z * (1.0 - from.x) * smoothstep(0.6, 1.0, s + 0.7 * (n1.r - 0.5)) * (1.0 - 0.6 * blur) * (0.25 + 0.75 * RISE(10.0, 60.0))); }   // where water runs down it
    if (F2.z > 0.0 && IN(26.0)) rock = mix(rock, mix(vec3(0.2, 0.205, 0.15), vec3(0.23, 0.24, 0.225), n3.b), 0.42 * F2.z * smoothstep(0.55, 0.75, n3.r) * smoothstep(0.62, 0.74, n4.g) * FADE(12.0, 26.0));   // lichen
    rock *= max(0.14, 1.0 + (1.5 - 0.45 * smoothstep(0.0, 0.25, dot(N0, uSunDir))) * tone); lean *= F1.w * 0.78;
    if (N0.y > 0.8 && IN(90.0)) {                                // loose stones and grit where it lies flat enough, most below a wall
      float d = clamp(0.3 + 0.8 * (n2.g - 0.5) + 0.55 * (n3.r - 0.5) + 0.7 * foot + 0.35 * (0.5 - pit), 0.0, 0.85) * smoothstep(0.8, 0.9, N0.y) * FADE(45.0, 90.0); vec4 s = tile(${f(at('gravel'))}, p, 2.6, vec2(0.8, 0.6)); float on = over(min(d, 0.3), s.a, soft(0.5)), under = over(min(0.42, d + 0.1), s.a, 0.09) * (1.0 - on);
      rock = mix(rock * (1.0 - 0.42 * under), mix(S1, S2, clamp(0.5 + s.x, 0.0, 1.0)) * (1.0 + 0.5 * s.x), on); lean = mix(lean, vec3(s.y, 0.0, s.z) * 0.8, on);
    }
    if (path > 0.0) { float worn = from.x * smoothstep(0.2, 0.6, path + 0.4 * (0.5 - pit) + 0.35 * (n3.r - 0.5)); rock = mix(rock, mix(S1, S2, 0.8) * (1.04 + 0.3 * n3.g + 0.2 * (n4.g - 0.5)), 0.75 * worn); lean *= 1.0 - 0.7 * worn; }
    float bare = IN(70.0) && rocky < 0.995 ? mix(over(rocky, 1.0 - high, max(soft(1.6), RISE(25.0, 70.0) * 0.5)), rocky, RISE(35.0, 70.0)) : rocky; c = mix(c, rock, bare); tilt = mix(tilt, lean, bare); high = mix(high, clamp(0.5 + 0.7 * tone, 0.0, 1.0), rocky); open *= 1.0 - 0.34 * rocky * smoothstep(0.05, -0.6, tone);
  }
  vec3 N = normalize(N0 - tilt);
  // 3. snow: fewer and larger patches, deepest in hollows and on the side away from the sun, with some thickness at the edge
  float white = 0.0; if (snow > 0.004 || rocky > 0.3) {
  float k = 4.0 * snow * (1.0 - snow), body = snow + k * (0.74 * (n1.g - 0.5) + 0.4 * (n2.r - 0.5)), lies = body + k * (0.13 * (n3.r - 0.5) + 0.05 * (n4.r - 0.5) - 0.24 * hump - 0.3 * (high - 0.5) * exp(-dist / 90.0) - 0.16 * N0.z + 0.25 * (1.0 - sky0));
  if (!frozen) lies -= (0.6 + 0.4 * snow) * smoothstep(0.42, -0.02, above + 0.3 * (n3.g - 0.5)); float ledge = mix(N.y, N0.y, RISE(30.0, 140.0)); lies -= 1.2 * smoothstep(0.9, 1.5, steep) * (1.0 - 0.8 * smoothstep(0.55, 0.8, ledge)); if (rocky > 0.3) lies += 0.35 * smoothstep(0.1, 0.5, abroad ? snow : textureLod(uAlbedo, uv, 4.5).a) * smoothstep(0.6, 0.85, ledge) * rocky;   // ledge: far off one ledge is less than a pixel
  float ax = dFdx(body), ay = dFdy(body), det = rawX.x * rawY.y - rawX.y * rawY.x, sharp = mix(clamp(0.8 * fwidth(lies), 0.006, 0.3), 0.5, RISE(3000.0, 9000.0)); white = smoothstep(0.5 - sharp, 0.5 + sharp, lies) * (1.0 - bed);
  vec2 rim = abs(det) > 1e-12 ? vec2(ax * rawY.y - ay * rawX.y, ay * rawX.x - ax * rawY.x) / det : vec2(0.0); float slope1 = clamp(length(rim), 0.02, 0.3), inside = (lies - 0.5) / slope1, thin = smoothstep(0.09, 0.02, px);   // rim: the way into the patch; inside: how many metres in
  if (iced) open = mix(open, 0.5 + 0.5 * open, white); else if (white > 0.01) {
    vec4 a = tileTo(0.0, P, 9.7, vec2(0.819, 0.574), 420.0), b = IN(26.0) ? tileTo(0.0, p + 2.3, 2.3, vec2(0.28, -0.96), 26.0) : FLAT, e = FLAT; if (uLean < 0.5) e = tileTo(0.0, P, 53.0, vec2(0.574, 0.819), 1300.0); float blown = 0.35 + 0.65 * smoothstep(0.36, 0.68, 0.6 * n1.r + 0.4 * n2.g), worn = 0.0; vec4 tr = FLAT; if (path > 0.0) { tr = tileTo(${f(at('soil'))}, p, 1.6, vec2(1.0, 0.0), 40.0); worn = smoothstep(0.2, 0.62, path + 0.55 * (tr.a - 0.5) * close + 0.4 * (n3.r - 0.5) * mid + 0.25 * (n4.r - 0.5)); }
    vec3 s = mix(vec3(0.63, 0.7, 0.79), vec3(0.73, 0.77, 0.82), clamp(0.5 + 0.9 * (a.a - 0.5) * blown + 0.7 * (e.a - 0.5), 0.0, 1.0)) * (0.95 + 0.1 * n2.r); s *= 1.0 - 0.2 * smoothstep(0.55, 1.0, dot(N0, uSunDir)); vec2 dr = (blown * (0.2 * a.yz + 0.1 * b.yz * close) + 0.2 * e.yz) * (0.3 + 0.7 * mid);
    if (path > 0.0) { s = mix(s, vec3(0.565, 0.625, 0.71) * (0.94 + 0.3 * tr.x), worn * 0.8); dr = mix(dr, tr.yz * 0.55, worn) + 0.4 * ditch; }   // trodden snow: packed, bluish, dented
    if (inside < 0.6 && thin > 0.0) dr -= rim / slope1 * 0.8 * exp(-max(inside, 0.0) / 0.13) * thin; s = mix(s, vec3(0.52, 0.585, 0.67), 0.3 * smoothstep(0.7, 0.5, lies) * (1.0 - blur));
    c = mix(c, s, white); N = normalize(mix(N, normalize(N0 - vec3(dr.x, 0.0, dr.y)), white * 0.95)); open = mix(open, 0.5 + 0.5 * open, white);
    if (IN(9.0)) { vec2 cell = floor(p * 115.0); float r = grain(cell), tw = fract(r * 91.7 + dot(V, vec3(7.3, 11.9, 5.7))); shine += white * smoothstep(0.975, 1.0, r) * smoothstep(0.8, 1.0, tw) * FADE(3.0, 9.0) * (1.0 - worn) * 1.2; }
  }
  if (white < 0.99 && k > 0.0 && inside > -2.0) { c *= mix(1.0, 1.0 - 0.3 * exp(min(inside, 0.0) / 0.5), (1.0 - white) * smoothstep(0.5, 0.08, px)); open *= 1.0 - 0.5 * exp(min(inside, 0.0) / 0.09) * (1.0 - white) * thin; }   // the ground beside it is wet from the melt, and right at the edge in its shade
  }
  // 4. glacier ice: white and grainy on top; the front stands in blocks and towers split by deep blue clefts, with thin bands of dirt, darker towards its foot
  if (icy) {
    float s = steep + 0.3 * (n2.r - 0.5) + 0.2 * (n1.g - 0.5), up = smoothstep(0.22, 0.75, s), y = wp.y + 14.0 * (n1.r - 0.5); vec3 w2 = wp + vec3(lost.x, 0.0, lost.y); float L = ${f(at('serac'))};
    // the great clefts. Each field of ice has its own, of its own size and every other one turned round: one tile laid end to end showed the same star all the way up
    float fields = FIELDS; vec2 field = sin(fields * vec2(2.3, 4.1)); float half1 = fract(fields * 0.5) > 0.25 ? -1.0 : 1.0; vec4 A = face(L, L, (w2 * half1 + vec3(field.x, 0.0, field.y) * 74.0) * vec3(1.0, 0.7 * half1, 1.0), 58.0 + 40.0 * fract(fields * 0.618)); float hA = deep; A.xz *= half1; vec4 B = up > 0.0 && IN(1500.0) ? FADE(800.0, 1500.0) * face(L, L, w2 * vec3(1.0, 0.75, 1.0) + 17.0, 19.0) : vec4(0.0); float hB = up > 0.0 && IN(1500.0) ? deep : 0.5; vec4 C = IN(160.0) ? FADE(80.0, 160.0) * face(L, 0.0, w2 + 5.0, 4.7) : vec4(0.0), g0 = tileTo(0.0, p, 5.0, vec2(0.34, 0.94), 300.0);
    float cleft = max(smoothstep(0.13, 0.03, hA) * smoothstep(0.1, 0.4, s), 0.8 * up * smoothstep(0.11, 0.02, hB)), dirt = up * smoothstep(0.55, 0.85, 0.5 + 0.5 * sin(y * 0.19 + 5.0 * n1.g + 1.5 * sin(y * 0.071))) * smoothstep(0.4, 0.75, n1.g) * 0.6 + 0.8 * up * foot * (0.4 + n2.g);
    vec3 ice = mix(vec3(0.7, 0.765, 0.82), vec3(0.47, 0.6, 0.68), up * clamp(0.45 - 0.55 * A.w - 0.35 * B.w, 0.0, 1.0)); ice = mix(ice, vec3(0.09, 0.235, 0.33), 0.85 * cleft); ice *= 1.0 + up * (0.42 * A.w + 0.34 * B.w + 0.25 * C.w) + 0.08 * g0.x; ice = mix(ice, vec3(0.2, 0.19, 0.175) * (1.0 + 0.4 * B.w), min(0.7, 0.55 * dirt)); ice = mix(ice, vec3(0.72, 0.765, 0.815), up * (1.0 - cleft) * smoothstep(0.8, 0.93, N0.y));
    c = ice; vec3 lean = vec3(g0.y, 0.0, g0.z) * 0.14 * (1.0 - up) + (0.25 + 0.75 * up) * (A.xyz * 0.7 + up * (B.xyz * 0.62 + C.xyz * 0.4)); N = normalize(N0 - lean); shine = 0.12 * up * (1.0 - min(1.0, dirt)); gloss = 40.0; open *= 1.0 - 0.45 * cleft - 0.25 * up * foot;
  }
  // where it rubs along the rock it has thrown up a bank of grey rubble, some 20 m wide: ice and rock never meet in a line
  if (RARE(byIce) && !abroad && !frozen && kind != ${LAKE_ICE}) {
    float wide = textureLod(uMix, uv + 0.5 * bend / 8068.0, 3.0).r, bank = smoothstep(0.16, 0.42, wide) * smoothstep(0.8, 0.5, wide);
    if (bank > 0.0 && above > 1.0) {
      bank *= 0.55 + 0.9 * n2.r; vec4 s = tileTo(${f(at('gravel'))}, p + 7.0 * FIELD, 6.7, vec2(0.6, 0.8), 1500.0); float on = over(min(0.92, bank), s.a, max(soft(2.0), RISE(60.0, 600.0) * 0.4));
      c = mix(c, mix(S1, S2, clamp(0.5 + 0.8 * s.x, 0.0, 1.0)) * (0.92 + 0.6 * s.x), on); N = normalize(mix(N, normalize(N0 - vec3(s.y, 0.0, s.z) * 0.9), on)); shine *= 1.0 - on; white *= 1.0 - on;
    }
  }
  // 5. a frozen lake: dark clear ice, white cracks, snow blown across parts of it
  if (RARE(frozen && away <= 0.0)) {
    float ice = smoothstep(0.09, 0.03, above + 0.05 * (n4.r - 0.5)), crisp = mix(0.07, 0.03, close);
    if (ice > 0.01) {
      vec4 a = tile(${f(at('ice'))}, p, 13.0, vec2(0.8, 0.6)), b = vec4(0.0), s = tileTo(0.0, p, 9.7, vec2(0.819, 0.574), 500.0); if (IN(400.0)) b = tile(${f(at('ice'))}, p + 5.0, 3.9, vec2(0.6, -0.8)); float line = max(a.a * a.a, 0.55 * b.a * b.a * (0.3 + 0.7 * mid)), drift = smoothstep(0.56 - 0.45 * crisp, 0.56 + 0.45 * crisp, 0.44 * n1.r + 0.28 * n2.g + 0.16 * n3.r + 0.12 * n4.g + 0.2 * (s.a - 0.5));
      vec3 clear = mix(vec3(0.035, 0.085, 0.115), vec3(0.13, 0.24, 0.29), smoothstep(0.3, 0.9, 0.6 * a.x + 0.5) * 0.6 + 0.3 * n2.r); clear = mix(clear, vec3(0.6, 0.7, 0.76), line * 0.75); vec3 snowy = vec3(0.7, 0.755, 0.815) * (1.0 + 0.1 * s.x);
      c = mix(c, mix(clear, snowy, drift), ice); N = normalize(mix(N, normalize(vec3(0.0, 1.0, 0.0) - vec3(s.y, 0.0, s.z) * 0.2 * drift - vec3(a.y + b.y, 0.0, a.z + b.z) * 0.05 - vec3(n3.r - 0.5, 0.0, n3.g - 0.5) * 0.06 - vec3(n4.r - 0.5, 0.0, n4.g - 0.5) * 0.05), ice)); shine = mix(shine, 1.0 - drift, ice); gloss = 220.0; open = mix(open, 1.0, ice * 0.5);
      float fr = (0.03 + 0.6 * pow(1.0 - max(dot(N, V), 0.0), 5.0)) * (1.0 - drift) * ice; vec3 sky = aaSky(reflect(-V, N)); c *= 1.0 - fr; vec3 lit = aaLit(c, N, wp, open) + sky * fr + uSunCol * aaSun(wp) * shine * 0.5 * pow(max(dot(N, normalize(uSunDir + V)), 0.0), gloss);
      gl_FragColor = aaOut(aaHaze(lit, wp)); return;
    }
  }
  float sunny = aaSunFor(wp, cinders > 0.0 && white < 0.5); if (cinders > 0.0 && white < 0.5) c *= mix(1.0, mix(1.15, 0.33, smoothstep(0.0, 0.42, sunny * max(max(dot(N, uSunDir), dot(N0, uSunDir)), 0.0))), cinders);   // black in the sun, and still readable in the mountain's own shade, as an eye that has got used to it sees it
  open = max(open, 0.46) * (1.0 + 0.15 * dot(N.xz, normalize(uSunDir.xz + 1e-4)));   // light thrown back by the other wall reaches the deepest gorge; the brighter side of the sky is in aaSoft, and the ground's own small shapes get a little more of it
  vec3 lit = aaLit(c, N, wp, open); sunny = aaSunFor(wp, shine > 0.0); if (shine > 0.0) lit += uSunCol * sunny * shine * (gloss == 60.0 ? 0.55 : 0.3 * pow(max(dot(N, normalize(uSunDir + V)), 0.0), gloss));
  gl_FragColor = aaOut(dist * uHazeDen < 0.002 ? lit : aaHaze(lit, wp));   // no haze to speak of within some 30 m: most of the picture's pixels
}`;
// The near pass's ground as the far pass sees it: cut off where that one begins, in one plain colour (see create: hide)
const MASK_VERTEX = VERTEX.replace(/vBend = [^;]*;/, 'vBend = vec3(0.0);').replace(/}$/, `  float w = gl_Position.w, cut = projectionMatrix[3][2] / (projectionMatrix[2][2] - 1.0); gl_Position.z = (w * (cut + 0.08) - 0.16 * cut) / (cut - 0.08);
}`), MASK_FRAGMENT = `varying vec3 vWp; uniform sampler2D uAlbedo; ${LIGHT_GLSL}
void main() { vec4 c = textureLod(uAlbedo, (clamp(vWp.xz, -${f(HALF_M)}, ${f(HALF_M)}) + ${f(HALF_M + 2)}) / 8068.0, 1.0); gl_FragColor = aaOut(mix(c.rgb, vec3(0.7), c.a) * (uSunCol * max(uSunDir.y, 0.0) + uSkyCol) * 0.8); }`;
// the fragment shader needs only the bumps' two lookups from HEIGHT_GLSL
const BUMPS_GLSL = HEIGHT_GLSL.slice(HEIGHT_GLSL.indexOf('vec3 aaTurnBack'), HEIGHT_GLSL.indexOf('float aaHeight'));

// ---- Textures
function texture(data, w, h, format, type, { mips = false, repeat = false, smoothly = true, aniso = 1, srgb = false, free = false } = {}) {
  const t = new THREE.DataTexture(data, w, h, format, type); t.generateMipmaps = mips; t.magFilter = smoothly ? THREE.LinearFilter : THREE.NearestFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : t.magFilter;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (free) t.onUpdate = () => { t.onUpdate = null; t.image = { width: w, height: h, data: null }; };   // once on the GPU, let the copy go
  t.needsUpdate = true; return t;
}
function bumpTexture() {                                              // land.js's DETAIL with its slopes to the east and north, for each metre
  const n = DETAIL_N, out = new Uint16Array(n * n * 4), at = (r, c) => DETAIL[((r + n) % n) * n + (c + n) % n];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const k = (r * n + c) * 4; out[k] = toHalf(at(r, c)); out[k + 1] = toHalf((at(r, c + 1) - at(r, c - 1)) / (2 * DETAIL_CELL_M)); out[k + 2] = toHalf((at(r + 1, c) - at(r - 1, c)) / (2 * DETAIL_CELL_M)); out[k + 3] = toHalf(1); }
  return out;
}
function blocks(shape, room) {                                        // many blocks of one shape, drawn at once
  const g = new THREE.InstancedBufferGeometry(), a = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3); a.setUsage(THREE.DynamicDrawUsage); g.setIndex(shape.index); g.setAttribute('position', shape.attributes.position); g.setAttribute('block', a); g.instanceCount = 0; return g;
}
function blockShape() {                                               // whole numbers 0..SIDE; strips 16 wide, so the GPU reuses the points it has just worked out
  const n = SIDE + 1, pos = new Float32Array(n * n * 3), idx = new Uint16Array(SIDE * SIDE * 6); let q = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { pos[(r * n + c) * 3] = c; pos[(r * n + c) * 3 + 2] = r; }
  for (let s = 0; s < SIDE; s += 16) for (let r = 0; r < SIDE; r++) for (let c = s; c < s + 16; c++) { const a = r * n + c; idx[q++] = a; idx[q++] = a + n; idx[q++] = a + n + 1; idx[q++] = a; idx[q++] = a + n + 1; idx[q++] = a + 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
// The lowest and highest ground in any block, for leaving out what the camera can't see
function reach(land, far) {
  const { n, top } = land, S = 16, m = (n - 1) / S, lo = new Float32Array(m * m), hi = new Float32Array(m * m), q = [0, 0];
  for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) { let a = Infinity, b = -Infinity; for (let j = r * S; j <= (r + 1) * S; j++) for (let i = c * S; i <= (c + 1) * S; i++) { const v = top[j * n + i]; if (v < a) a = v; if (v > b) b = v; } lo[r * m + c] = a; hi[r * m + c] = b; }
  return (x, z, b) => {
    let a = Infinity, t = -Infinity; const C = 64, x0 = clamp(Math.floor((x + HALF_M) / C), 0, m - 1), x1 = clamp(Math.ceil((x + b + HALF_M) / C) - 1, 0, m - 1), z0 = clamp(Math.floor((z + HALF_M) / C), 0, m - 1), z1 = clamp(Math.ceil((z + b + HALF_M) / C) - 1, 0, m - 1);
    for (let r = z0; r <= z1; r++) for (let c = x0; c <= x1; c++) { if (lo[r * m + c] < a) a = lo[r * m + c]; if (hi[r * m + c] > t) t = hi[r * m + c]; }
    if (x < -HALF_M || z < -HALF_M || x + b > HALF_M || z + b > HALF_M) { const o = (v) => clamp(Math.floor((v + FAR_M) / OUT_CELL), 0, OUT_N - 1); for (let r = o(z - OUT_CELL); r <= o(z + b + OUT_CELL); r++) for (let c = o(x - OUT_CELL); c <= o(x + b + OUT_CELL); c++) { const v = far.z[r * OUT_N + c]; if (v < a) a = v - 5; if (v > t) t = v + 5; } }
    q[0] = a - DETAIL_M; q[1] = t + DETAIL_M; return q;
  };
}

// The volcano whose flanks the lava runs down: the largest cone of the layout (three.js's x and z)
function volcano(L) { let best = null; for (const f of L.features ?? []) if (f.kind === 'cone' && f.r * f.height > (best ? best.r * best.height : 0)) best = f; return new THREE.Vector2(best?.x ?? 0, -(best?.y ?? 0)); }
const TURN_COS = 1 - 0.5 * (0.08 * Math.PI / 180) ** 2;               // sweep the shadow again once the sun has moved 0.08 degrees: often, in small steps, so it creeps and never jumps
export function create(ctx) {
  const { land, light, state, renderer } = ctx, cover = ctx.cover ?? buildCover(ctx.layout, ctx.world), n = land.n, RGBA = THREE.RGBAFormat, U8 = THREE.UnsignedByteType, HF = THREE.HalfFloatType, far = farCountry(land, cover), below = lie(ctx.layout, land), paths = layPaths(ctx.layout.trails), treads = new Uint8Array(paths.pieces ? PATH_N * PATH_N : 1);
  const tiles = new THREE.DataArrayTexture(paintLayers(), TILE_N, TILE_N, LAYERS.length); tiles.format = RGBA; tiles.type = U8; tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.generateMipmaps = true; tiles.minFilter = THREE.LinearMipmapLinearFilter; tiles.magFilter = THREE.LinearFilter; tiles.anisotropy = 6; tiles.needsUpdate = true;
  const T = {
    uTop: ctx.heightsTexture ??= texture(land.top, n, n, THREE.RedFormat, THREE.FloatType, { smoothly: false }), uAlbedo: texture(banks(cover, ctx.world), n, n, RGBA, U8, { mips: true, aniso: 8, srgb: true, free: true }), uMix: texture(cover.mix, n, n, RGBA, U8, { mips: true, aniso: 4 }),
    uSlope: texture(slopes(land), n, n, THREE.RGFormat, HF, { mips: true, aniso: 8, free: true }), uLie: texture(below.soft, GN, GN, RGBA, U8), uRocks: texture(below.hard, GN, GN, THREE.RGFormat, U8, { smoothly: false }), uShore: texture(shores(land), n, n, THREE.RGFormat, U8, { free: true }),
    uDetail: texture(bumpTexture(), DETAIL_N, DETAIL_N, RGBA, HF, { mips: true, repeat: true, aniso: 4 }), uNoise: texture(paintNoise(), TILE_N, TILE_N, RGBA, HF, { mips: true, repeat: true, aniso: 4, free: true }), uTrail: texture(treads, paths.pieces ? PATH_N : 1, paths.pieces ? PATH_N : 1, THREE.RedFormat, U8, { mips: true, aniso: 8 }),
    uOut: texture(far.half, OUT_N, OUT_N, RGBA, HF), uOutLook: texture(far.look, OUT_N, OUT_N, RGBA, U8, { srgb: true }), uTiles: tiles,
  };
  const uniforms = { ...light.U, uLean: { value: 0 }, uLook: { value: lookTable().data }, ...Object.fromEntries(Object.entries(rockTables()).map(([k, value]) => [k, { value }])), uTrailAt: { value: new THREE.Vector3(1e6, 1e6, 0) }, uCone: { value: volcano(ctx.layout) }, uEye: { value: new THREE.Vector2(state.x, -state.y) } }; for (const k of Object.keys(T)) uniforms[k] = { value: T[k] };
  // Four programs from one text: far off and close by (CLOSE), and each of them also without what only a volcano, a glacier or a frozen lake needs (PLAIN). What a pixel
  // skips still costs it time, as the graphics chip keeps room for it: so a block gets the whole program only near one of those.
  const [material, feet, plain, plainFeet] = [{}, { CLOSE: 1 }, { PLAIN: 1 }, { CLOSE: 1, PLAIN: 1 }].map((defines) => new THREE.ShaderMaterial({ defines, uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT.replace('vec2 gX, gY;', `${BUMPS_GLSL}\nvec2 gX, gY;`) })), mask = new THREE.ShaderMaterial({ uniforms, vertexShader: MASK_VERTEX, fragmentShader: MASK_FRAGMENT }), shape = blockShape(), group = new THREE.Group(), span = reach(land, far), rare = rareGround(below, land), bounds = new Map();
  // Blocks near the player are drawn in both of the walk's passes, the rest only in the far one (layer 1); a: how many near ones there are, b: how many of the rest
  const ROOM = 4096, gl = renderer.getContext?.(), sets = [[plain, plainFeet], [material, feet]].map(([out, close]) => {
    const near = blocks(shape, 256), rest = blocks(shape, ROOM), S = { near, rest, a: 0, b: 0 }, mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; group.add(o); return o; }; mesh(rest, out).layers.set(1);
    mesh(near, out).onBeforeRender = (r, s, camera) => { near.instanceCount = camera.far > 100 ? S.a : 0; }; mesh(near, close).onBeforeRender = (r, s, camera) => { near.instanceCount = camera.far > 100 ? 0 : S.a; };   // each pass draws one of the two
    // What the near pass will cover is taken out of the far one first: its own ground, up to where the far pass begins, laid in front of everything there (depth 0).
    // Without it the far pass worked out all the country that lies behind the ground at your feet. It gets a plain colour, for whoever reads that picture (the hot air over a plain).
    const hide = mesh(near, mask); hide.visible = !!gl; hide.renderOrder = -1e6; hide.onBeforeRender = (r, s, camera) => { near.instanceCount = camera.far > 100 ? S.a : 0; gl.depthRange(0, 0); }; hide.onAfterRender = () => gl.depthRange(0, 1);
    for (const g of [near, rest]) { const a = g.attributes.block; a.updateRanges = [{ start: 0, count: 0 }]; a.clearUpdateRanges = () => {}; } return S;   // one range each, kept, so no frame makes a new one
  });
  const list = { x: new Float32Array(ROOM), z: new Float32Array(ROOM), s: new Float32Array(ROOM), y: new Float32Array(ROOM), r: new Float32Array(ROOM), k: new Uint8Array(ROOM), o: new Uint8Array(ROOM) }; let used = 0, ex = NaN, ez = NaN;
  function use(k, i, j) {
    if (used >= ROOM) return; const s = squareOf(k), b = SIDE * s, x = i * b, z = j * b, id = (k * 8192 + j + 4096) * 8192 + i + 4096; let q = bounds.get(id);
    if (!q) { const [lo, hi] = span(x, z, b); if (bounds.size > 20000) bounds.clear(); bounds.set(id, q = [(lo + hi) / 2, Math.sqrt(b * b / 2 + (hi - lo) * (hi - lo) / 4) + 0.5, rare(x, z, b, s) ? 1 : 0]); }
    list.x[used] = x; list.z[used] = z; list.s[used] = s; list.y[used] = q[0]; list.r[used] = q[1]; list.o[used] = q[2]; list.k[used++] = k;
  }
  const lens = new THREE.PerspectiveCamera(), sight = new THREE.Frustum(), matrix = new THREE.Matrix4(), rad = Math.PI / 180; lens.rotation.order = 'YXZ';
  const send = (t, c) => { if (!c) { t.array[0] = t.array[1] = 1e7; t.array[2] = 1; c = 1; } t.updateRanges[0].start = 0; t.updateRanges[0].count = c * 3; t.needsUpdate = true; return c; };   // only the part in use goes to the GPU. Where there is none, one block out of sight: so every program is ready before you come to where it's needed
  function follow(s) {                                                // lay the rings round the player, then keep the blocks in sight (a little more than the camera's view)
    const x = s.x, z = -s.y; uniforms.uEye.value.set(x, z); if (!(Math.abs(x - ex) < SLACK_M && Math.abs(z - ez) < SLACK_M)) { ex = x; ez = z; used = 0; pickBlocks(x, z, use, SLACK_M); }
    const fov = Math.min(140, ctx.camera.fov * 1.06 + 3), aspect = ctx.camera.aspect * 1.05; if (fov !== lens.fov || aspect !== lens.aspect) { lens.fov = fov; lens.aspect = aspect; lens.near = 0.05; lens.far = 60000; lens.updateProjectionMatrix(); } lens.position.set(x, s.z + (s.eye ?? 1.7), z); lens.rotation.set(s.pitch * rad, -s.yaw * rad, 0); lens.updateMatrixWorld();
    const P = sight.setFromProjectionMatrix(matrix.multiplyMatrices(lens.projectionMatrix, lens.matrixWorldInverse)).planes; for (let i = 0; i < 2; i++) sets[i].a = sets[i].b = 0;
    for (let k = 0; k < RANGE.length; k++) for (let i = 0; i < used; i++) {   // the nearest first: they hide what lies behind
      if (list.k[i] !== k) continue; const w = SIDE * list.s[i], cx = list.x[i] + w / 2, cz = list.z[i] + w / 2, cy = list.y[i], r = list.r[i]; let seen = true;
      for (let q = 0; q < 6 && seen; q++) { const n = P[q].normal; seen = n.x * cx + n.y * cy + n.z * cz + P[q].constant > -r; } if (!seen) continue;
      const S = sets[list.o[i]], close = Math.max(list.x[i] - x, x - list.x[i] - w, list.z[i] - z, z - list.z[i] - w) < NEAR_M && S.a < 256, to = (close ? S.near : S.rest).attributes.block.array, o = (close ? S.a++ : S.b++) * 3; to[o] = list.x[i]; to[o + 1] = list.z[i]; to[o + 2] = list.s[i];
    }
    for (let i = 0; i < 2; i++) { const S = sets[i]; S.near.instanceCount = S.a = send(S.near.attributes.block, S.a); S.rest.instanceCount = S.b = send(S.rest.attributes.block, S.b); }
  }
  // the hills' shadow
  const shade = createShade(shadeHeights(land), { outside: far.height }), shadeMap = texture(shade.data, SHADE_N, SHADE_N, THREE.RedFormat, HF), S = light.U.uSunDir.value;
  const moved = () => { const d = shade.dir, l = Math.hypot(d.x, d.y, d.z) || 1; return !shade.rounds || (d.x * S.x + d.y * S.y + d.z * S.z) / l < TURN_COS; };
  function sun() { if (shade.busy) { if (shade.step()) shadeMap.needsUpdate = true; } else if (!shade.rounds) { shade.run(S); shadeMap.needsUpdate = true; } else if (moved()) shade.start(S); }
  light.U.uShade.value = shadeMap; light.U.uShadeOn.value = 1;
  const walked = uniforms.uTrailAt.value; function tread(s) { if (!paths.pieces || Math.max(Math.abs(s.x - walked.x), Math.abs(-s.y - walked.y)) < 22) return; const x = Math.round(s.x / 6) * 6, z = Math.round(-s.y / 6) * 6; walked.set(x, z, drawPaths(paths, x, z, treads) ? PATH_M : 0); T.uTrail.needsUpdate = true; }   // the paths' picture moves on every 22 m
  follow(state); tread(state);
  return {
    object: group, material, shade,
    update(s) { follow(s); tread(s); sun(); },
    settled: () => !shade.busy && !moved(),
    blocks: () => [used, sets[0].a + sets[1].a, sets[0].b + sets[1].b],
    lean(on) { uniforms.uLean.value = on ? 1 : 0; },                   // about ten texture reads fewer for each pixel
    // The heights as they are drawn: the real rings seen from straight above, n x n points of a square of 2 x half metres round
    // (cx, cy), row 0 in the south, four numbers each (x, height, z, 1). For tests/browser-walk-ground.mjs.
    drawn(cx, cy, half, n) {
      const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: 'varying vec3 vWp; void main() { gl_FragColor = vec4(vWp, 1.0); }' }), rt = new THREE.WebGLRenderTarget(n, n, { type: THREE.FloatType, format: RGBA, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
      const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 9000), room = new THREE.Scene(), out = new Float32Array(n * n * 4), all = blocks(shape, used), mesh = new THREE.Mesh(all, mat); mesh.frustumCulled = false; room.add(mesh); let c = 0;
      for (let i = 0; i < used; i++) { const w = SIDE * list.s[i]; if (list.x[i] > cx + half || list.x[i] + w < cx - half || list.z[i] > -cy + half || list.z[i] + w < -cy - half) continue; all.attributes.block.array.set([list.x[i], list.z[i], list.s[i]], c++ * 3); } all.instanceCount = c;
      cam.position.set(cx, 4000, -cy); cam.up.set(0, 0, -1); cam.lookAt(cx, 0, -cy); cam.updateMatrixWorld(); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(room, cam); renderer.readRenderTargetPixels(rt, 0, 0, n, n, out); renderer.setRenderTarget(null); rt.dispose(); mat.dispose(); all.dispose(); return out;
    },
    dispose() { for (const t of Object.values(T)) t.dispose(); shadeMap.dispose(); for (const S of sets) { S.near.dispose(); S.rest.dispose(); } for (const m of [material, feet, plain, plainFeet, mask]) m.dispose(); light.U.uShadeOn.value = 0; },
  };
}

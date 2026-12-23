// Shadows of what stands round the walker: trees, stones, the things of the middle distance, waymarks, buildings. Seen from the sun they are drawn into two square
// maps, one sharp to about 50 m, one to 300 m (to 800 m when the eye is high above the ground); every shader reads them through aaSun() in light.js. Beyond that a coarse
// picture of all the woods darkens the ground they stand on. The hills' shadows are not in here (shade.js).
// A map holds no depths but how much of the light is taken and the height where the light leaves the thing again. So it can be
// blurred like any picture (its smaller copies are the blur), a thing never speckles itself, and four reads make a soft edge.
// Everything here stands still, so a map is drawn again only when the walker has gone some way or the sun has turned a little.
import * as THREE from '../../vendor/three.module.js';
import { hash } from '../gen/noise.js';
import { BIOMES, TREES } from '../colour.js';
import { KINDS } from './cover.js';
import { CAST_N, CAST_NEAR_M, CAST_FAR_M, CAST_HALF_M, BUILT_GLSL } from './light.js';
import { TREE_CELL_M, TREE_KINDS, STEM, HEIGHT_M, PLANT_TILE_M, PLANT_SHAPES, SHAPE_ROW, RANKS, rowOf } from './scatter.js';
import { toHalf } from './shade.js';

// slack: how far the eye may be from a map's middle (m); turn: how far the sun may turn (degrees: small, or edges jump where one tree's shadow lies over another's); rest: at least this many frames between two drawings of it
export const MAPS = [{ id: 'near', half: CAST_HALF_M[0], reach: CAST_NEAR_M[1], slack: 12, turn: 0.05, rest: 5 }, { id: 'far', half: CAST_HALF_M[1], reach: CAST_FAR_M[1], slack: 38, turn: 0.08, rest: 12 }];
// From high up the far map covers more ground, and coarser: [height above the ground from which on (m), how many times as much]
export const RISE = [[0, 1], [60, 1.7], [115, 2.75]];
export const levelAt = (up, now = 0) => { while (now < RISE.length - 1 && up > RISE[now + 1][0]) now++; while (now > 0 && up < RISE[now][0] * 0.85) now--; return now; };
export const SNAP = 32, BLOCK_CELLS = 16, BLOCK_M = BLOCK_CELLS * TREE_CELL_M, STONE_BLOCK_M = 64, STONE_M = 8, LEAST_STONE_M = 0.4, STRIDE = 16, LONGEST_M = 160, IN_FRONT_M = 260, BEHIND_M = 60, STONES_REACH_M = 78, BUSH_REACH_M = 48, THING_BLOCK_M = 96, FAR_THING_M = 1.5, GONE_M = 400;   // THING: from clutter.js; the far map takes those higher than FAR_THING_M, and clutter.js draws none beyond GONE_M
export const FOOT = { up: 0.25, along: 0.55 };                          // the light leaves a thing no lower than this above the ground, or no nearer to it than this along the light, whichever is lower (m)
const FAST_M_S = 34, HIGH_M = 60, LOAD_MS = 0.8, HURRY_MS = 8, RAD = Math.PI / 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Each kind's crown as a body turned round its trunk, in tree heights: a cone (1) or an egg (0), its radius for each variant, from, to;
// thick: how much light its leaves take (the share that gets through its middle is about e to the minus this); gaps: the size of its holes.
export const CROWN = {
  pine: { cone: 1, r: [0.262, 0.226, 0.288], from: 0.14, to: 1.01, thick: 3.6, gaps: 0.9 }, larch: { cone: 1, r: [0.238, 0.203, 0.266], from: 0.13, to: 1.0, thick: 1.7, gaps: 0.75 },
  birch: { cone: 0, r: [0.24, 0.24, 0.24], from: 0.3, to: [0.93, 0.98, 0.95], thick: 1.8, gaps: 0.8 }, leaf: { cone: 0, r: [0.385, 0.385, 0.385], from: 0.25, to: 1.0, thick: 3.0, gaps: 1.2 },
  dwarf: { cone: 0, low: true, r: [0.86, 0.86, 0.86], from: -0.5, to: 0.86, thick: 4.2, gaps: 0.6 }, juniper: { cone: 0, low: true, r: [0.36, 0.33, 0.9], from: -0.3, to: [1.0, 1.0, 0.39], thick: 3.6, gaps: 0.5 },
};
// Bushes that stand higher than the grass: radius in widths, from and to in heights; stem: a trunk's radius in heights, without which a young tree would stand apart from its shadow
export const BUSH = { sapling: { cone: 1, r: 0.46, from: 0.04, to: 1.06, thick: 2.8, gaps: 0.2, stem: 0.03 }, broom: { cone: 0, r: 0.78, from: -0.2, to: 1.08, thick: 1.5, gaps: 0.2 } }, LEAST_BUSH_M = 0.45;
const BUSHES = []; for (const id of Object.keys(BUSH)) for (let v = 0; v < (PLANT_SHAPES[id] ?? 0); v++) BUSHES[SHAPE_ROW[id] + v] = BUSH[id];
const crownOf = (id) => CROWN[id] ?? (TREES[id]?.round ? CROWN.leaf : CROWN.pine), at = (v, i) => Array.isArray(v) ? v[i] ?? v[0] : v;

// The map's axes for one sun: X level, to the right as the sun looks; Y up; S towards the sun. All three.js's (x east, y up, z south).
export function axesOf(d, out = { X: [1, 0, 0], Y: [0, 1, 0], S: [0, 0, 1] }) {
  const l = Math.hypot(d.x, d.y, d.z) || 1, x = d.x / l, y = d.y / l, z = d.z / l, f = Math.max(1e-6, Math.hypot(x, z));
  out.X[0] = z / f; out.X[1] = 0; out.X[2] = -x / f; out.Y[0] = -x * y / f; out.Y[1] = f; out.Y[2] = -z * y / f; out.S[0] = x; out.S[1] = y; out.S[2] = z; return out;
}
const dot3 = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z, NOWHERE = { x: 0, y: 0, z: 0 };
// A map's middle lies on a grid of SNAP texels, so that the same place falls on the same texel in every map with the same sun,
// also in the smaller copies: nothing crawls as you walk. The grid hangs on a place near the walker (from): hung on the middle of the
// world, kilometres off, it would sweep over the trees with every turn of the sun and each edge would twitch.
// The height a map counts from is a whole number of metres.
export function middleOf(axes, x, y, z, half, n = CAST_N, out = {}, from = NOWHERE) {
  const g = 2 * half / n * SNAP, u = dot3(axes.X, from.x, from.y, from.z), v = dot3(axes.Y, from.x, from.y, from.z);
  out.u = u + Math.round((dot3(axes.X, x, y, z) - u) / g) * g; out.v = v + Math.round((dot3(axes.Y, x, y, z) - v) / g) * g; out.low = Math.round(y / 4) * 4; out.w = dot3(axes.S, x, y, z); return out;
}
// Does a map still serve? eye: three.js's axes; sun: a unit vector. Returns 0 (yes), 1 (the sun has turned), 2 (the eye has left its middle)
export function stale(map, axes, eye, sun, slack = map.slack, turn = map.turn) {
  if (!map.drawn || Math.hypot(dot3(axes.X, eye.x, eye.y, eye.z) - map.at.u, dot3(axes.Y, eye.x, eye.y, eye.z) - map.at.v) > slack || Math.abs(dot3(axes.S, eye.x, eye.y, eye.z) - map.at.w) > Math.max(45, slack * 1.18)) return 2;
  return axes.S[0] * sun.x + axes.S[1] * sun.y + axes.S[2] * sun.z < Math.cos(turn * RAD) ? 1 : 0;
}

// What one tree casts, 16 numbers from k on: foot x, y, z, cone | radius, from, to (m above the foot), trunk's radius | lean x, z, slope x, z | thickness, seed, ground above the foot, gaps
export function castTree(o, gx, gy, A, k) {
  const id = TREE_KINDS[o.kind], C = crownOf(id), stem = STEM[id] ?? 0, low = !!C.low;
  A[k] = o.x; A[k + 1] = o.z; A[k + 2] = -o.y; A[k + 3] = C.cone; A[k + 4] = at(C.r, o.variant) * o.h * o.w; A[k + 5] = C.from * o.h; A[k + 6] = at(C.to, o.variant) * o.h; A[k + 7] = low ? 0 : stem * o.h * o.w;
  A[k + 8] = low ? 0 : o.leanX; A[k + 9] = low ? 0 : -o.leanY; A[k + 10] = gx; A[k + 11] = -gy; A[k + 12] = C.thick; A[k + 13] = o.rank; A[k + 14] = 0.04; A[k + 15] = C.gaps; return k + STRIDE;
}
export function castStone(o, A, k) {                                  // a solid egg, sunk in as far as the stone is
  const h = o.size * o.h; A[k] = o.x; A[k + 1] = o.z; A[k + 2] = -o.y; A[k + 3] = 0; A[k + 4] = 0.56 * o.size * o.w; A[k + 5] = -0.5 * h; A[k + 6] = 0.88 * h; A[k + 7] = 0; A[k + 8] = A[k + 9] = 0; A[k + 10] = o.gx; A[k + 11] = -o.gy; A[k + 12] = 99; A[k + 13] = o.rank; A[k + 14] = o.size * (0.14 + 0.1 * Math.hypot(o.gx, o.gy) + 0.12 * o.snow); A[k + 15] = 1; return k + STRIDE;
}
// One of the plants of scatter.plants(), if it's a bush: a: x, y, z (three.js's), turn; b: height, width, shape, rank
export function castBush(a, b, i, land, A, k) {
  const C = BUSHES[rowOf(b[i + 2])], h = b[i], w = b[i + 1]; if (!C || h < LEAST_BUSH_M) return k; const g = land.slope(a[i], -a[i + 2]);
  A[k] = a[i]; A[k + 1] = a[i + 1]; A[k + 2] = a[i + 2]; A[k + 3] = C.cone; A[k + 4] = C.r * w; A[k + 5] = C.from * h; A[k + 6] = C.to * h; A[k + 7] = (C.stem ?? 0) * h; A[k + 8] = A[k + 9] = 0; A[k + 10] = g.x; A[k + 11] = -g.y; A[k + 12] = C.thick; A[k + 13] = (a[i + 3] * 0.159) % 1; A[k + 14] = 0.05 * h; A[k + 15] = C.gaps; return k + STRIDE;
}
// The boulders, logs and dead trees of clutter.js come as upright round things, thing by thing: { x, y, z the foot, r, h }. Each one is an
// egg here, sunk in by half. A trunk or a wall comes as a row of them with gaps in it, which are filled up, or it would throw the
// shadow of a row of teeth: pieces are of one thing if they are alike or three of them lie in one line. Only what stands in the square
// from (x0, y0) on is taken. The tall ones come first; returns where they end and where all of them end.
const inLine = (a, b, c) => !!a && !!b && !!c && Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) < 0.002 * Math.hypot(c.x - a.x, c.y - a.y);
export function castThings(list, x0, y0, size, land, A) {
  let k = 0, tall = 0; const put = (x, y, z, r, h) => {
    if (k + STRIDE > A.length || x < x0 || y < y0 || x >= x0 + size || y >= y0 + size) return; const g = land.slope(x, y);
    A[k] = x; A[k + 1] = z; A[k + 2] = -y; A[k + 3] = 0; A[k + 4] = r; A[k + 5] = -0.5 * h; A[k + 6] = h; A[k + 7] = A[k + 8] = A[k + 9] = 0; A[k + 10] = g.x; A[k + 11] = -g.y; A[k + 12] = 99; A[k + 13] = 0; A[k + 14] = 0.04; A[k + 15] = 1; k += STRIDE;
  };
  for (const high of [true, false]) {
    for (let n = 0; n < list.length; n++) {
      const p = list[n], q = list[n + 1]; if (p.h > FAR_THING_M === high) put(p.x, p.y, p.z, p.r, p.h); if (!q) continue;
      const r = Math.min(p.r, q.r), h = Math.min(p.h, q.h), d = Math.hypot(q.x - p.x, q.y - p.y); if (h > FAR_THING_M !== high || d > 4.5 || !(p.r === q.r && p.h === q.h || inLine(list[n - 1], p, q) || inLine(p, q, list[n + 2]))) continue;
      for (let i = 1, m = Math.min(9, Math.ceil(d / r)); i < m; i++) { const x = p.x + (q.x - p.x) * i / m, y = p.y + (q.y - p.y) * i / m; put(x, y, land.height(x, y), r, h); }
    }
    if (high) tall = k;
  }
  return [tall, k];
}
// The squares of the land that can throw something onto a map: those round the eye, and those towards the sun as far as a shadow is long
export function blocksFor(x, z, sun, reach, size, visit, tall = 20, most = LONGEST_M) {
  const f = Math.max(1e-6, Math.hypot(sun.x, sun.z)), sx = sun.x / f, sz = sun.z / f, long = Math.min(most, tall * f / Math.max(sun.y, 0.02)), r = size * 0.7072, R = reach + long + size;
  for (let j = Math.floor((-z - R) / size); j <= Math.floor((-z + R) / size); j++) for (let i = Math.floor((x - R) / size); i <= Math.floor((x + R) / size); i++) {
    const dx = (i + 0.5) * size - x, dz = -(j + 0.5) * size - z, s = dx * sx + dz * sz, w = clamp(s, 0, long), ex = dx - sx * w, ez = dz - sz * w; if (ex * ex + ez * ez < (reach + r) * (reach + r)) visit(i, j, dx * dx + dz * dz);
  }
}

// Holes between leaves: soft clumps of three sizes on a square of 10 m that joins up with itself. Its values are spread evenly over
// 0..1, so a crown that lets a tenth of the light through has holes on exactly a tenth of its area.
export function gapPicture(N = 256, seed = 77) {
  const sum = new Float32Array(N * N), px = new Uint8Array(N * N);
  for (const [p, a] of [[8, 0.5], [17, 0.33], [37, 0.2]]) for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const x = c / N * p, y = r / N * p, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, U = u * u * (3 - 2 * u), V = v * v * (3 - 2 * v), h = (q, w) => hash((i + q) % p, (j + w) % p, seed + p); sum[r * N + c] += a * ((h(0, 0) * (1 - U) + h(1, 0) * U) * (1 - V) + (h(0, 1) * (1 - U) + h(1, 1) * U) * V); }
  const order = Uint32Array.from(sum, (_, i) => i).sort((a, b) => sum[a] - sum[b]); order.forEach((i, rank) => { px[i] = Math.min(255, rank / (N * N) * 256); }); return px;
}
// The woods of the whole land, in 8 m squares: how thick (0..1) and how high above the sea their tops are, as 16-bit floats. The rim is bare, for it's what is read beyond the land
export function woodsPicture(land, half) {
  const { n, top, cover } = land, M = (n - 1) / 2, out = new Uint16Array(M * M * 2), mix = cover?.mix, tall = KINDS.map((id) => { const h = HEIGHT_M[BIOMES[id]?.tree] ?? HEIGHT_M.pine; return h[0] * 0.4 + h[1] * 0.6; });
  for (let r = 0; r < M; r++) for (let c = 0; c < M; c++) { const i = (2 * r + 1) * n + 2 * c + 1, k = (r * M + c) * 2, T = mix && Math.min(r, c, M - 1 - r, M - 1 - c) > 1 ? mix[i * 4 + 2] / 255 : 0; out[k] = half(0.9 * smooth(0.04, 0.75, T)); out[k + 1] = half(top[i] + (T ? tall[mix[i * 4]] ?? 12 : 0)); }
  return { M, data: out };
}

const AXES = `vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), S = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);`;
// A tree is two flat pieces that face the sun: one over its crown, one along its trunk. Where the light enters the crown and where it
// leaves it is worked out for each texel, so it needs no more triangles than that.
// A solid thing (thickness 99) goes with its distance as clutter.js lets it go (reachOf), or its shadow would be left lying there alone.
const TREE_V = `${BUILT_GLSL}uniform float uTexel; uniform vec3 uEye; attribute vec4 aA, aB, aC, aD; varying vec3 vP; flat varying vec3 vS; flat varying vec4 vA, vB, vC, vD; flat varying float vWood; varying vec2 vQ;
void main() {
  if (aaBuilt(aA.xyz)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 B = aB; if (aD.x > 50.0) { float reach = clamp(100.0 + aB.z * 100.0, 150.0, ${GONE_M}.0); B.xz *= 1.0 - smoothstep(0.75 * reach, 0.97 * reach, distance(aA.xyz, uEye)); }
  if (uTexel > 0.2 && aD.x < 50.0 && B.y > 0.0) B.y *= 0.35;   /* in the far map a crown reaches nearly to the ground: from there a round blob with a thread to the foot looks like a tree in the air */
  ${AXES} vec3 axis = vec3(aC.x, 1.0, aC.y); float tall = 0.5 * (B.z - B.y), c = sqrt(1.0 - S.y * S.y); vA = aA; vB = B; vC = aC; vD = aD; vS = S; vWood = position.z;
  if (position.z < 0.5) { vP = aA.xyz + axis * 0.5 * (B.y + B.z) + X * position.x * (B.x * 1.04 + length(aC.xy) * tall) + Y * position.y * (tall * c + (B.x + length(aC.xy) * tall) * S.y) * 1.03; vQ = vec2(dot(vP - aA.xyz, X), dot(vP - aA.xyz, Y)); }
  else { float y = position.y > 0.0 ? 0.75 * B.z : -0.6; float r = B.w * (position.y > 0.0 ? 0.5 : 1.12), wide = max(r, max(0.8 * uTexel, min(1.1 * uTexel, 0.37))); if (position.y < 0.0 && uTexel > 0.2) wide = max(wide, min(1.9 * uTexel, 0.4 + r));   /* far off a trunk's shadow spreads at the foot, as its roots do: thinner, it would be lost between two dots and the crown's shadow lie alone */ vP = aA.xyz + axis * y + X * position.x * wide; vQ = vec2(clamp(2.6 * r / wide, 0.65, 1.0), 0.0); if (B.w <= 0.0) vP = vec3(0.0, -1e6, 0.0); } if (B.x < 0.05) vP = vec3(0.0, -1e6, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;
const TREE_F = `varying vec3 vP; flat varying vec3 vS; flat varying vec4 vA, vB, vC, vD; flat varying float vWood; varying vec2 vQ; uniform sampler2D uGaps; uniform float uLow, uDeep, uTexel;
void main() {
  float take = vWood < 0.5 ? 1.0 : vQ.x, t = vB.w / sqrt(1.0 - vS.y * vS.y);                // t: metres along the light, from this flat piece to where it leaves the thing
  if (vWood < 0.5) {
    vec3 o = vP - vA.xyz, d = -vS; o.xz -= vC.xy * o.y; d.xz -= vC.xy * d.y; float t0, a, b, c, h = vB.z - vB.y;
    if (vA.w > 0.5) { float k = vB.x / h; a = dot(d.xz, d.xz) - k * k * d.y * d.y; b = dot(o.xz, d.xz) + k * k * (vB.z - o.y) * d.y; c = dot(o.xz, o.xz) - k * k * (vB.z - o.y) * (vB.z - o.y); }
    else { vec3 s = vec3(1.0 / vB.x, 2.0 / h, 1.0 / vB.x), p = (o - vec3(0.0, 0.5 * (vB.y + vB.z), 0.0)) * s, q = d * s; a = dot(q, q); b = dot(p, q); c = dot(p, p) - 1.0; }
    float e = b * b - a * c; if (e <= 0.0) discard; e = sqrt(e); t0 = (-b - e) / a; t = (-b + e) / a; if (vA.w > 0.5) { t0 = max(t0, (o.y - vB.z) / vS.y); t = min(t, (o.y - vB.y) / vS.y); }
    // it leaves a thing a little above the ground (FOOT): light.js starts a shadow softly behind it, and the foot must be dark already. By a low sun less height will do, or a sapling's shadow would start a metre behind it
    float up = vP.y - vA.y - vD.z - dot(vC.zw, vP.xz - vA.xz), sink = vS.y - dot(vC.zw, vS.xz), down = t; if (sink > 0.02) { t = min(t, (up - min(${FOOT.up}, ${FOOT.along} * vS.y)) / sink); down = min(down, up / sink); } if ((vD.x < 50.0 ? down : t) <= t0) discard;   /* down: to the ground. What the light loses in a crown it loses on the whole way there, or a young tree would stand apart from its shadow */
    if (vD.x < 50.0) {                                                 // the outline: a conifer's boughs stand in tiers, each wider towards its foot; other crowns have lumps
      vec2 luck = vec2(vD.y * 7.31, vD.y * 3.77); float gap = texture2D(uGaps, vQ / (10.0 * vD.w) + luck).r, lump = texture2D(uGaps, vQ / 31.0 + luck.yx).r, out1, edge;
      if (vA.w > 0.5) { vec3 m = o + d * 0.5 * (t0 + down); float y = (vB.z - m.y) / h; out1 = length(m.xz) / max(y * vB.x, 0.01); edge = 0.6 + 0.42 * fract(y * 10.0 + 0.8 * lump + vD.y * 9.0) + 0.16 * (gap - 0.5); }
      else { out1 = sqrt(max(0.0, 1.0 - e * e / a)); edge = 0.88 + 0.3 * lump; }
      if (out1 > edge) discard; float full = (1.0 - exp(-vD.x * (down - t0) / (1.6 * vB.x))) * smoothstep(0.0, 0.12, edge - out1); take = 0.95 * smoothstep(-0.09, 0.09, full - gap); if (take < 0.3) discard; }
  }
  float foot = vWood < 0.5 ? 0.0 : (0.22 + (uTexel > 0.2 ? 2.2 : 0.3) * uTexel) * clamp(1.4 - (vP.y - vA.y), 0.0, 1.0);   // a trunk's light leaves it a little higher at the foot, so that its shadow starts there and not a step behind it. More in the far map: the ground out there is drawn coarsely and may lie half a metre above the true one
  gl_FragColor = vec4(take, take * (vP.y - vS.y * t + foot - uLow), 0.0, 1.0); gl_FragDepth = gl_FragCoord.z + t * uDeep;
}`;
// Waymarks and buildings are drawn as they are, pushed a little away from the sun, so that a wall that is drawn finer than it's cast
// here doesn't shade itself. aU.y is 7 where a waymark is made of leaves: holes there too.
const MESH_V = `uniform float uPush; varying vec3 vP; varying vec2 vQ;
#ifdef MARK
attribute vec2 aU; flat varying float vLeaf;
#endif
void main() { ${AXES} vP = (modelMatrix * vec4(position, 1.0)).xyz - S * uPush; vQ = vec2(dot(vP, X), dot(vP, Y));
#ifdef MARK
vLeaf = aU.y > 6.5 && aU.y < 7.5 ? 1.0 : 0.0;
#endif
gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }`;
const MESH_F = `varying vec3 vP; varying vec2 vQ; uniform sampler2D uGaps; uniform float uLow;
#ifdef MARK
flat varying float vLeaf;
#endif
void main() { float take = 1.0;
#ifdef MARK
if (vLeaf > 0.5) { take = 0.95 * smoothstep(-0.09, 0.09, 0.8 - texture2D(uGaps, vQ / 16.0).r); if (take < 0.3) discard; }
#endif
gl_FragColor = vec4(take, take * (vP.y - uLow), 0.0, 1.0); }`;

export function create(ctx) {
  const { light, land, renderer, bus } = ctx, U = light.U, scatter = ctx.parts.plants?.scatter ?? null, clutter = ctx.parts.clutter?.casters ? ctx.parts.clutter : null, gone = [], N = CAST_N;
  const target = new THREE.WebGLArrayRenderTarget(N, N, MAPS.length, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: true, stencilBuffer: false }); gone.push(target);
  const gapTex = new THREE.DataTexture(gapPicture(), 256, 256, THREE.RedFormat, THREE.UnsignedByteType); gapTex.wrapS = gapTex.wrapT = THREE.RepeatWrapping; gapTex.magFilter = THREE.LinearFilter; gapTex.minFilter = THREE.LinearMipmapLinearFilter; gapTex.generateMipmaps = true; gapTex.unpackAlignment = 1; gapTex.needsUpdate = true; gone.push(gapTex);
  const scene = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), shared = { uGaps: { value: gapTex }, uLow: { value: 0 }, uDeep: { value: 1 }, uTexel: { value: 0.1 }, uEye: { value: new THREE.Vector3() }, uBuilt: U.uBuilt, uBuiltAt: U.uBuiltAt }; scene.matrixWorldAutoUpdate = false; eye.matrixAutoUpdate = false; eye.matrixWorldAutoUpdate = false;
  const material = (vertexShader, fragmentShader, own = {}, defines = {}) => { const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, side: THREE.DoubleSide, blending: THREE.NoBlending, defines, uniforms: { ...shared, ...own } }); gone.push(m); return m; };
  const treeMat = material(TREE_V, TREE_F), blockMat = material(MESH_V, MESH_F, { uPush: { value: 0.12 } }), add = (g, m) => { const q = new THREE.Mesh(g, m); q.matrixAutoUpdate = q.matrixWorldAutoUpdate = false; scene.add(q); return q; };

  // TREES, STONES AND THE REST in squares of the land: worked out once, kept while they are near, one drawing each
  const flat = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1]), 3), corners = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]), 1);
  const kept = new Map(), room = new Float32Array(BLOCK_CELLS * BLOCK_CELLS * STRIDE), O = {}, missing = [], things = []; let k = 0;
  const put = (o) => { const g = land.slope(o.x, o.y); k = castTree(o, g.x, g.y, room, k); };
  const SIZE = [BLOCK_M, STONE_BLOCK_M, PLANT_TILE_M, THING_BLOCK_M], KEEP_M = [800, 200, 110, 700].map((v) => (level) => v < 300 ? v : v * RISE[level][1]), low = scatter?.plants ? { a: new Float32Array(16 * PLANT_TILE_M ** 2), b: new Float32Array(16 * PLANT_TILE_M ** 2), c: new Uint8Array(16 * PLANT_TILE_M ** 2), d: new Uint8Array(16 * PLANT_TILE_M ** 2), ends: new Uint16Array(RANKS) } : null;
  function make(key, i, j, sort) {                                    // sort: 0 trees, 1 stones, 2 bushes, 3 the things of the middle distance
    k = 0; let tall = -1; const size = SIZE[sort]; if (sort === 3) [tall, k] = castThings(clutter.casters((i + 0.5) * size, (j + 0.5) * size, size / 2 - 0.01, things), i * size, j * size, size, land, room);
    else if (sort === 1) { const q = size / STONE_M; for (let b = 0; b < q; b++) for (let a = 0; a < q; a++) if (scatter.stone(i * q + a, j * q + b, O) && O.size * O.h > LEAST_STONE_M) k = castStone(O, room, k); }
    else if (sort) { const n = scatter.plants(i, j, low); for (let q = 0; q < n && k < room.length; q++) k = castBush(low.a, low.b, q * 4, land, room, k); }
    else scatter.trees(i * BLOCK_CELLS, j * BLOCK_CELLS, (i + 1) * BLOCK_CELLS, (j + 1) * BLOCK_CELLS, put);
    const b = { i, j, sort, mesh: null, all: k / STRIDE, tall: tall < 0 ? k / STRIDE : tall / STRIDE }; kept.set(key, b); if (!k) return; let lo = 1e9, hi = -1e9; for (let q = 0; q < k; q += STRIDE) { if (room[q + 1] < lo) lo = room[q + 1]; if (room[q + 1] + room[q + 6] > hi) hi = room[q + 1] + room[q + 6]; }
    const g = new THREE.InstancedBufferGeometry(), buf = new THREE.InstancedInterleavedBuffer(room.slice(0, k), STRIDE); g.setAttribute('position', flat); g.setIndex(corners); ['aA', 'aB', 'aC', 'aD'].forEach((id, q) => g.setAttribute(id, new THREE.InterleavedBufferAttribute(buf, 4, q * 4))); g.instanceCount = k / STRIDE;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((i + 0.5) * size, (lo + hi) / 2, -(j + 0.5) * size), Math.hypot(size * 0.7072 + 6, (hi - lo) / 2 + 1)); b.mesh = add(g, treeMat);
  }
  // The corners belong to all squares, so they come off before one is freed: three.js would delete them, and the square drawn last would lose them for good
  const keyOf = (i, j, sort) => ((i + 512) * 1024 + j + 512) * 4 + sort, drop = (key, b) => { if (b.mesh) { const g = b.mesh.geometry; scene.remove(b.mesh); g.deleteAttribute('position'); g.setIndex(null); g.dispose(); } kept.delete(key); };
  let level = 0;                                                      // of RISE
  function look(x, z, sun, slow) {                                    // what is missing, the nearest last
    missing.length = 0; const want = (sort, reach, tall, most) => blocksFor(x, z, sun, reach, SIZE[sort], (i, j, d) => { if (!kept.has(keyOf(i, j, sort))) missing.push({ i, j, d, sort }); }, tall, most);
    const half = CAST_HALF_M[1] * RISE[level][1]; if (scatter) { want(0, half + 20); want(1, STONES_REACH_M); } if (clutter) want(3, Math.min(half, GONE_M) + 20, 8, 60); if (low && slow) { const r = Math.ceil(BUSH_REACH_M / PLANT_TILE_M), a = Math.floor(x / PLANT_TILE_M), b = Math.floor(-z / PLANT_TILE_M); for (let j = b - r; j <= b + r; j++) for (let i = a - r; i <= a + r; i++) { const d = ((i + 0.5) * PLANT_TILE_M - x) ** 2 + ((j + 0.5) * PLANT_TILE_M + z) ** 2; if (d < BUSH_REACH_M ** 2 && !kept.has(keyOf(i, j, 2))) missing.push({ i, j, d, sort: 2 }); } }
    missing.sort((a, b) => b.d - a.d); if (kept.size > 200) for (const [key, b] of kept) if (Math.hypot((b.i + 0.5) * SIZE[b.sort] - x, -(b.j + 0.5) * SIZE[b.sort] - z) > KEEP_M[b.sort](level)) drop(key, b);
  }
  function load(until) { while (missing.length) { const m = missing.pop(); make(keyOf(m.i, m.j, m.sort), m.i, m.j, m.sort); if (performance.now() > until) return; } }

  // WAYMARKS (their far shapes, once marks.js has them) AND BUILDINGS (their own shapes, shared)
  const others = new Map(); let shapes = 0;
  const standing = () => [...(ctx.parts.marks?.list ?? []), ...(ctx.parts.formations?.list ?? [])], arrived = () => { let c = 0; for (const o of standing()) if (o.solid) c++; return c; };   // the formations (src/formations/view.js) come the same way, with the very mesh you see
  function gather(x, z) {
    shapes = arrived();
    for (const o of standing()) if (o.solid && !others.has(o)) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(o.solid.position, 3)); g.setAttribute('aU', new THREE.BufferAttribute(o.solid.aU, 2)); g.setIndex(new THREE.BufferAttribute(o.solid.index, 1)); g.computeBoundingSphere(); others.set(o, { mesh: add(g, material(MESH_V, MESH_F, { uPush: { value: o.push ?? 0.08 + 0.04 * o.size } }, { MARK: 1 })), own: g, x: o.x, z: -o.y, r: o.reach ?? o.size }); }
    for (const m of ctx.parts.blocks?.meshes ?? []) if (!others.has(m)) { const s = m.geometry.boundingSphere ?? (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere), q = add(m.geometry, blockMat); m.updateMatrixWorld(); q.matrixWorld.copy(m.matrixWorld); others.set(m, { mesh: q, own: null, x: s.center.x + m.position.x, z: s.center.z + m.position.z, r: s.radius }); }
    for (const q of others.values()) q.mesh.visible = Math.hypot(q.x - x, q.z - z) < q.r + CAST_HALF_M[1] * RISE[level][1] + 175;
  }

  // THE MAPS
  const maps = MAPS.map((m, layer) => ({ ...m, layer, axes: axesOf({ x: 0, y: 0.5, z: 0.8 }), at: { u: 0, v: 0, w: 0, low: 0 }, from: { x: 1e9, y: 0, z: 0 }, drawn: false, old: false, frame: -1e9, level: 0, matrix: layer ? U.uCastFar.value : U.uCastNear.value })), back = new THREE.Color();
  function draw(m, x, y, z, sun) {
    if (m.layer && m.level !== level) { const o = MAPS[m.layer], k = RISE[level][1]; m.level = level; m.half = o.half * k; m.reach = o.reach * k; m.slack = o.slack * k; U.uCastReach.value.set(level ? m.reach * 0.4 : CAST_FAR_M[0], m.reach);   /* from the air they go slowly: a line where they stop is seen */ }
    const F = m.from; if (Math.hypot(x - F.x, y - F.y, z - F.z) > m.slack * 4) { F.x = x; F.y = y; F.z = z; }
    const { X, Y, S } = axesOf(sun, m.axes), a = middleOf(m.axes, x, y, z, m.half, N, m.at, F), h = m.half, front = h + IN_FRONT_M, deep = front + h + BEHIND_M, f = a.w + front;
    eye.matrixWorld.set(X[0], Y[0], S[0], X[0] * a.u + Y[0] * a.v + S[0] * f, X[1], Y[1], S[1], X[1] * a.u + Y[1] * a.v + S[1] * f, X[2], Y[2], S[2], X[2] * a.u + Y[2] * a.v + S[2] * f, 0, 0, 0, 1); eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    eye.left = -h; eye.right = h; eye.top = h; eye.bottom = -h; eye.near = 0; eye.far = deep; eye.updateProjectionMatrix(); shared.uLow.value = a.low; shared.uDeep.value = 1 / deep; shared.uTexel.value = 2 * h / N; shared.uEye.value.set(x, y, z);
    for (const b of kept.values()) if (b.sort === 3 && b.mesh) { const n = m.layer ? b.tall : b.all; b.mesh.geometry.instanceCount = n; b.mesh.visible = n > 0; }
    const was = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), alpha = renderer.getClearAlpha(), clears = renderer.autoClear; renderer.getClearColor(back);
    renderer.autoClear = false; renderer.setRenderTarget(target, m.layer); renderer.setClearColor(0x000000, 0); renderer.clear(true, true, false); renderer.render(scene, eye);
    renderer.setRenderTarget(was, face); renderer.setClearColor(back, alpha); renderer.autoClear = clears;
    const s = 0.5 / h; m.matrix.set(X[0] * s, X[1] * s, X[2] * s, 0.5 - a.u * s, Y[0] * s, Y[1] * s, Y[2] * s, 0.5 - a.v * s, 0, 1, 0, -a.low, 0, 0, 0, 1); m.drawn = true;
  }

  const away = (m, x, y, z) => m.drawn ? Math.hypot(dot3(m.axes.X, x, y, z) - m.at.u, dot3(m.axes.Y, x, y, z) - m.at.v) : 1e9;   // how far the eye is from its middle

  // THE WOODS far off
  { const w = woodsPicture(land, toHalf), t = new THREE.DataTexture(w.data, w.M, w.M, THREE.RGFormat, THREE.HalfFloatType);
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; gone.push(t); U.uCastWoods.value = t; }

  const blank = U.uCast.value; renderer.initRenderTarget(target); U.uCast.value = target.texture; U.uCastOn.value = 1;
  let hurry = true, frame = 0, shown = 0, lx = NaN, lz = NaN, speed = 0, askX = 1e9, askZ = 1e9, askS = 9, last = -1e9; const off = bus?.on('teleport', () => { hurry = true; shown = speed = 0; lx = lz = NaN; for (const m of maps) m.drawn = false; askX = 1e9; }) ?? (() => {});
  const count = [0, 0];
  return {
    maps, target, kept, others, count, missing, draw,
    update(s) {
      frame++; const sun = U.uSunDir.value, K = U.uCastK.value, x = s.x, z = -s.y, y = s.z + (s.eye ?? 1.7), high = smooth(0.012, 0.065, sun.y);
      if (s.dt > 0.001) { const v = Math.hypot(x - lx, z - lz) / s.dt; if (v < 200) speed += (v - speed) * Math.min(1, s.dt * 3); } lx = x; lz = z;
      K.y = 1 / Math.max(0.03, sun.y); if (high <= 0) { K.x = 0; return; }
      const P = { x, y, z }, up = y - land.base(s.x, s.y), far = speed > FAST_M_S || up > HIGH_M, rise = levelAt(up, level), turn = Math.atan2(sun.x, sun.z);   // from a plane nothing is near enough for the sharp map
      if (rise !== level) { level = rise; maps[1].old = true; askX = 1e9; }
      if ((x - askX) ** 2 + (z - askZ) ** 2 > 100 || Math.abs(turn - askS) > 0.06) { askX = x; askZ = z; askS = turn; look(x, z, sun, speed < 14 && !far); gather(x, z); }
      else if ((hurry || frame % 20 === 0) && arrived() !== shapes) { gather(x, z); for (const m of maps) m.old = true; }   // a waymark's shape has come
      if (missing.length) load(performance.now() + (hurry ? HURRY_MS : LOAD_MS));
      for (const m of maps) if (m.drawn && dot3(m.axes.S, sun.x, sun.y, sun.z) < 0.99) m.drawn = false;   // drawn for quite another sun (dawn, or the moon has taken over): better none than that
      if (hurry ? !missing.length : frame - last > 2) for (const m of maps) {
        const o = away(m, x, y, z); if (m.layer === 0 && far) { m.drawn = false; continue; }
        if (!m.old && !stale(m, m.axes, P, sun)) continue; if (!hurry && m.drawn && (frame - m.frame < m.rest || missing.length && o < m.slack * 1.4)) continue;
        draw(m, x, y, z, sun); m.old = false; m.frame = last = frame; count[m.layer]++; if (!hurry) break;
      }
      if (hurry && !missing.length) hurry = false;
      shown = hurry ? 0 : Math.min(1, shown + (s.dt > 0.001 ? s.dt * 2.5 : 1)); K.x = high * shown * (1 - 0.25 * U.uNight.value) * (1 - 0.15 * smooth(60, 170, up));
      for (const m of maps) { const spare = m.half - m.reach, w = 1 - smooth(spare, spare * 1.5, away(m, x, y, z)); if (m.layer) K.w = w; else K.z = w; }
      const T = U.uCastTurn.value, [a, b] = maps, turned = (V, m) => dot3(V, sun.x, sun.y, sun.z) * 0.5 / m.half; T.set(turned(a.axes.X, a), turned(a.axes.Y, a), turned(b.axes.X, b), turned(b.axes.Y, b));
    },
    settled: () => U.uSunDir.value.y < 0.012 || (!missing.length && !hurry && shown >= 1 && arrived() === shapes),
    dispose() { off(); U.uCastOn.value = 0; U.uCastK.value.set(0, 1, 0, 0); U.uCastReach.value.set(...CAST_FAR_M); U.uCast.value = blank; for (const [key, b] of kept) drop(key, b); for (const q of others.values()) q.own?.dispose(); for (const g of gone) g.dispose(); gone.length = 0; },
  };
}

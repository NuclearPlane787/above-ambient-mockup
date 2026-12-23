// Which rock lies where, and the colour of a stone that broke off it. The ground, loose stones, boulders, the things of the middle distance, waymarks and shores
// all ask here, so that a stone matches the cliff it came from. No DOM and no three.js: the scripted walker uses it too.
import { HALF_M, SIZE_M } from '../constants.js';
import { regionWeights } from '../climate.js';
import { nearestOnLine } from '../geometry.js';
import { geologyField } from '../colour.js';
import { noise2 } from '../gen/noise.js';
import { ROCKS, ROCK_IDS, GEO_IDS, GEO_ROCK, CLIFF_ROCK, rockOf, dim } from './ground-look.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// Which rock stands where: each region's own (by its share, with a little noise, so a border wanders), Windpan's sandstone in every mesa, and
// where the geology names a rock of its own, that one. -> f(x, y, geology's answer there), a place in ROCK_IDS
export function rockField(layout) {
  const S = 128, n = SIZE_M / S + 1, R = (layout.regions ?? []).filter((r) => r.polygon?.length > 2 && r.climate), k = R.length, W = new Float32Array(n * n * k), own = R.map((r) => rockOf(r)), id = (name) => Math.max(0, ROCK_IDS.indexOf(name)), mesas = (layout.features ?? []).filter((f) => f.kind === 'mesa');
  const cliffs = (layout.cliffs ?? []).filter((q) => CLIFF_ROCK[q.id]).map((q) => { const [name, far] = CLIFF_ROCK[q.id], X = q.points.map((p) => p[0]), Y = q.points.map((p) => p[1]); return { q, far, rock: id(name), x0: Math.min(...X) - far, x1: Math.max(...X) + far, y0: Math.min(...Y) - far, y1: Math.max(...Y) + far }; });
  if (k) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) regionWeights(layout, c * S - HALF_M, HALF_M - r * S, 1400).forEach((v, j) => { W[(r * n + c) * k + j] = v.w * own[j][1]; });
  return (x, y, geo) => {
    if (geo?.kind && GEO_ROCK[geo.kind] && geo.w > 0.4) return id(GEO_ROCK[geo.kind]);
    for (const m of mesas) if (Math.hypot(x - m.x, y - m.y) < (m.r * (m.stretch ?? 1) + (m.edge ?? 0)) * 1.3 + 30) return id('sandstone');
    for (const l of cliffs) if (x > l.x0 && x < l.x1 && y > l.y0 && y < l.y1 && nearestOnLine(l.q.points, x, y).d < l.far * (1 + 0.3 * noise2(x / 210, y / 210, 939))) return l.rock;
    if (!k) return 0; const u = clamp((x + HALF_M) / S, 0, n - 1.001), v = clamp((HALF_M - y) / S, 0, n - 1.001), c = u | 0, r = v | 0, a = u - c, b = v - r, i = (r * n + c) * k; let best = -9, q = 0;
    for (let j = 0; j < k; j++) { const w = (W[i + j] * (1 - a) + W[i + k + j] * a) * (1 - b) + (W[i + n * k + j] * (1 - a) + W[i + n * k + k + j] * a) * b, s = w > 0.02 ? w + 0.1 * noise2(x / 130, y / 130, 940 + j) : -1; if (s > best) { best = s; q = j; } }
    return id(own[q][0]);
  };
}

// The rock in every square of 16 m, for the ground and for the stones that lie on it, made once for each land. On level ground it is what the geology says. A cliff
// is one rock: a deposit in the ground below doesn't stain it, only what builds whole hills or a peak of its own shows in a wall, and of what is left the rock of most of the wall
// for some 100 m round takes the rest. -> rock, geo (GEO_IDS + 1, 0: none), share 0..1 and ash as geologyField() gives them, wall: 1 on and beside steep ground
export const CELL = 16, ROCK_N = SIZE_M / CELL + 1;
const maps = new WeakMap(), BUILDS = new Set(['volcanic', 'lava', 'iron_hill', 'dark_belt']), WHOLE = 1200, WALL = 0.66, N = ROCK_N;   // WHOLE: a hill of it, in squares: 0.3 km2
export function rockMap(land, layout = land.L) {
  let m = maps.get(land); if (m) return m;
  const G = geologyField(layout), own = rockField(layout), M = N * N, { n, top } = land, geo = new Uint8Array(M), share = new Float32Array(M), ash = new Float32Array(M), rock = new Uint8Array(M), wall = new Uint8Array(M), steep = new Uint8Array(M), whole = new Uint8Array(M), todo = new Int32Array(M);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const k = r * N + c, g = G(c * CELL - HALF_M, HALF_M - r * CELL); geo[k] = g.kind ? GEO_IDS.indexOf(g.kind) + 1 : 0; share[k] = g.w; ash[k] = g.ash ?? 0; let s = 0;
    for (let v = -2; v <= 2; v += 2) for (let u = -2; u <= 2; u += 2) { const i = clamp(r * 4 + v, 1, n - 2) * n + clamp(c * 4 + u, 1, n - 2), a = top[i + 1] - top[i - 1], b = top[i + n] - top[i - n]; s = Math.max(s, a * a + b * b); }
    steep[k] = s > (2 * land.step * WALL) ** 2 ? 1 : 0;
  }
  for (let k = 0; k < M; k++) if (geo[k] && !whole[k] && BUILDS.has(GEO_IDS[geo[k] - 1])) {   // how large is this field of it? 1: too small, 2: a hill
    let a = 0, b = 0; todo[b++] = k; whole[k] = 1; while (a < b) { const i = todo[a++], c = i % N; for (const j of [c ? i - 1 : -1, c < N - 1 ? i + 1 : -1, i - N, i + N]) if (j >= 0 && j < M && !whole[j] && geo[j] === geo[k]) { whole[j] = 1; todo[b++] = j; } }
    if (b >= WHOLE) for (let q = 0; q < b; q++) whole[todo[q]] = 2;
  }
  const cellAt = (x, y) => clamp(Math.round((HALF_M - y) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF_M) / CELL), 0, N - 1);
  const peaks = (layout.features ?? []).filter((f) => f.r > 0 && ['horn', 'dome', 'stack'].includes(f.kind)).map((f) => ({ x: f.x, y: f.y, r: 0.9 * f.r, geo: geo[cellAt(f.x, f.y)] })).filter((p) => p.geo);   // a peak that stands on a deposit is made of it: the White Tooth is quartz
  const here = { kind: null, w: 0 }, on = new Set();
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const k = r * N + c; for (let v = Math.max(0, r - 1); v <= Math.min(N - 1, r + 1); v++) for (let u = Math.max(0, c - 1); u <= Math.min(N - 1, c + 1); u++) wall[k] |= steep[v * N + u];
    const x = c * CELL - HALF_M, y = HALF_M - r * CELL; here.kind = geo[k] && (!wall[k] || whole[k] === 2 || peaks.some((p) => p.geo === geo[k] && Math.hypot(x - p.x, y - p.y) < p.r)) ? GEO_IDS[geo[k] - 1] : null; here.w = share[k]; rock[k] = own(x, y, here); if (wall[k]) on.add(rock[k]);
  }
  const most = new Float32Array(M).fill(-1), best = rock.slice(), v = new Float32Array(M), t = new Float32Array(M), R = 4;
  if (on.size > 1) for (const id of on) {                            // a vote among the squares of the walls: running means, twice each way
    for (let k = 0; k < M; k++) v[k] = wall[k] && rock[k] === id ? 1 : 0;
    for (let pass = 0; pass < 4; pass++) { const s = pass & 1 ? N : 1, l = pass & 1 ? 1 : N; for (let a = 0; a < N; a++) { let q = 0; const o = a * l; for (let b = -R; b <= R; b++) q += b < 0 ? 0 : v[o + b * s]; for (let b = 0; b < N; b++) { t[o + b * s] = q; q += (b + R + 1 < N ? v[o + (b + R + 1) * s] : 0) - (b - R >= 0 ? v[o + (b - R) * s] : 0); } } v.set(t); }
    for (let k = 0; k < M; k++) if (wall[k] && v[k] > most[k]) { most[k] = v[k]; best[k] = id; }
  }
  maps.set(land, m = { rock: best, geo, share, ash, wall }); return m;
}

// The colour of loose stone at a place, in linear light, between its rock's two colours: stones(k, x, y, out), k as land.kind() gives it. Made once for each land;
// the rock is looked up once for each square of 16 m.
const faded = (c) => { const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], s = clamp((0.28 - Math.min(...c) / Math.max(...c)) * 2.4, 0, 0.4); const dust = 0.8 * Math.max(0, 0.095 - l); return c.map((v, i) => (v + (l - v) * s) * (1 - 0.5 * s) + dust * [1.04, 1, 0.94][i]); };   // a loose stone has lain in the weather: the strongest colour has gone out of it (red iron glowed on the grass like embers), and dust and lichen lie on the black ones (they looked like holes)
const made = new WeakMap(), COLOURS = ROCK_IDS.map((id) => [faded(dim(ROCKS[id].c)), faded(dim(ROCKS[id].d))]);
export function stonesOf(land) {
  let f = made.get(land); if (f) return f; const map = land.L && land.top ? rockMap(land) : null;
  f = (k, x, y, out = [0, 0, 0]) => {
    const i = clamp(Math.round((HALF_M - y) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF_M) / CELL), 0, N - 1), own = k.geology && !map?.wall[i] ? ROCK_IDS.indexOf(GEO_ROCK[k.geology]) : -1, [c, d] = COLOURS[own >= 0 ? own : map?.rock[i] ?? 0], v = clamp(0.5 + 0.7 * noise2(x / 11, y / 11, 945), 0, 1); for (let j = 0; j < 3; j++) out[j] = c[j] + (d[j] - c[j]) * v; return out;
  };
  made.set(land, f); return f;
}

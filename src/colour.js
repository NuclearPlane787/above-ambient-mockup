// What the ground looks like: snow, frost and plants follow temperature and slope; rock and soil follow the geology.
import { HALF_M, LAPSE_C_PER_M } from './constants.js';
import { climateField } from './climate.js';
import { noise2, fbm } from './gen/noise.js';
import { inPolygon, nearestOnLine } from './geometry.js';
import { fillPolygon, stampLine } from './gen/raster.js';
import { flowLine } from './gen/landforms.js';

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
// What grows where: each kind of country sits at a mean temperature (t, C) and wetness (m, 0..1) and takes the ground nearest to it.
// ground, second ground (slopes: the second one lies on slopes), bare rock, trees (0..1) and which kind, how much snow the air has to give (0..1)
export const TREES = {                                        // height in m (least, most), width to height, crown colour in the 3D view, and from above
  pine: { h: [9, 18], w: 1, c: [0.035, 0.075, 0.05], top: hex('#263a2e') }, dwarf: { h: [1, 2.8], w: 2.4, c: [0.05, 0.1, 0.055], top: hex('#33483a') },
  larch: { h: [9, 17], w: 0.95, c: [0.42, 0.21, 0.035], top: hex('#97692f') }, birch: { h: [8, 14], w: 0.85, round: true, c: [0.36, 0.33, 0.05], top: hex('#a39a45') },
  leaf: { h: [8, 14], w: 1.35, round: true, c: [0.075, 0.17, 0.035], top: hex('#3f6b30') }, juniper: { h: [1.3, 4.2], w: 1.3, round: true, c: [0.07, 0.11, 0.065], top: hex('#566650') },
};
// map: its colour on the biome map. full: one of the complete sets of art; the others borrow from two neighbours and have one plant of their own.
export const BIOMES = {
  blue_ice:     { name: 'Ice and dark rock', t: -24, m: 0.5, a: hex('#4a4b52'), b: hex('#3a3b44'), rock: hex('#33343c'), trees: 0, snow: 0.75, map: '#d6eefa', full: true, own: 'none: ice, frost shards and black rock' },
  fellfield:    { name: 'Stony heath', t: -17, m: 0.5, a: hex('#87826f'), b: hex('#6d6f62'), rock: hex('#63636a'), trees: 0, snow: 0.8, map: '#8d90a0', from: ['blue_ice', 'pine_valley'], own: 'pink cushion flowers' },
  pine_valley:  { name: 'Snowy pine valley', t: -12, m: 0.55, a: hex('#7d7a66'), b: hex('#62684f'), rock: hex('#77757a'), trees: 1, tree: 'pine', snow: 1, map: '#2d5f50', full: true, own: 'tall snowy pines' },
  dwarf_pine:   { name: 'Dwarf pine slopes', t: -7.5, m: 0.5, a: hex('#6f7350'), b: hex('#5a6347'), rock: hex('#77757a'), trees: 0.75, tree: 'dwarf', snow: 1, map: '#6fa07c', from: ['pine_valley', 'tundra'], own: 'dwarf pine' },
  tundra:       { name: 'Windy tundra', t: -5, m: 0.34, a: hex('#8f8a68'), b: hex('#6c7059'), rock: hex('#7a787a'), trees: 0.02, tree: 'dwarf', snow: 0.58, map: '#bdb58c', full: true, own: 'cotton grass and pale lichen' },
  russet:       { name: 'Russet heath', t: -2.6, m: 0.44, a: hex('#86614c'), b: hex('#6d5747'), rock: hex('#7b767a'), trees: 0.12, tree: 'dwarf', snow: 1, map: '#ad4a30', from: ['tundra', 'larch'], own: 'red bearberry' },
  bleached:     { name: 'Bleached grass', t: 2.2, m: 0.31, a: hex('#ad9d79'), b: hex('#8d8061'), rock: hex('#827b74'), trees: 0.05, tree: 'larch', snow: 1, map: '#cfae93', from: ['tundra', 'gold_grass'], own: 'winter grass lying flat, old snow in the hollows' },
  birch:        { name: 'Birch woods', t: 0.2, m: 0.67, a: hex('#a59a5c'), b: hex('#858a52'), rock: hex('#85827f'), trees: 0.62, tree: 'birch', snow: 1, map: '#e6d873', from: ['larch', 'green_cliffs'], own: 'white birches' },
  larch:        { name: 'Larch woods', t: 1, m: 0.48, a: hex('#9e8155'), b: hex('#776c49'), rock: hex('#7d7772'), trees: 0.5, tree: 'larch', snow: 1, map: '#dd8b26', full: true, own: 'golden larches' },
  sage:         { name: 'Sage flats', t: -5.2, m: 0.17, a: hex('#a9a78a'), b: hex('#8d937c'), rock: hex('#a48f7c'), trees: 0.1, tree: 'juniper', snow: 0.4, map: '#9fbfae', from: ['cold_desert', 'tundra'], own: 'grey sagebrush' },
  cold_desert:  { name: 'Cold desert', t: -8, m: 0.02, a: hex('#c9b08c'), b: hex('#b39a7c'), rock: hex('#a8917c'), trees: 0, snow: 0.16, map: '#f1dcb8', full: true, own: 'dead twigs between dark stones' },
  heather:      { name: 'Heather moor', t: 3.4, m: 0.72, belt: 900, a: hex('#776a62'), b: hex('#68694d'), rock: hex('#8d8784'), trees: 0.04, tree: 'birch', snow: 1, map: '#94609f', from: ['birch', 'green_cliffs'], own: 'purple heather' },
  green_cliffs: { name: 'Green cliff coast', t: 6, m: 0.86, a: hex('#6f8f53'), b: hex('#5a7a49'), rock: hex('#b4aca0'), trees: 0.3, tree: 'leaf', snow: 1, map: '#36a144', full: true, own: 'deep wet grass with white flowers' },
  meadow:       { name: 'Flower meadows', t: 6.8, m: 0.64, a: hex('#94a45f'), b: hex('#7a9155'), rock: hex('#a8a090'), trees: 0.14, tree: 'leaf', snow: 1, map: '#a9dc63', from: ['green_cliffs', 'gold_grass'], own: 'poppies and cornflowers' },
  steppe:       { name: 'Feather-grass steppe', t: 6.4, m: 0.3, a: hex('#c3b984'), b: hex('#a7a56c'), rock: hex('#978a76'), trees: 0.04, tree: 'birch', snow: 1, map: '#dfd6a6', from: ['gold_grass', 'larch'], own: 'silver feather grass' },
  gold_grass:   { name: 'Dry golden grassland', t: 11, m: 0.2, a: hex('#c4a463'), b: hex('#ab8950'), rock: hex('#a08a6c'), trees: 0.05, tree: 'leaf', snow: 1, map: '#f3bb3f', full: true, own: 'tall golden grass' },
  gallery:      { name: 'Riverside woods', t: 11, m: 0.48, a: hex('#a59a4c'), b: hex('#7f8c45'), rock: hex('#a08a6c'), trees: 0.55, tree: 'leaf', snow: 1, map: '#71862a', from: ['gold_grass', 'green_cliffs'], own: 'broad trees over bracken' },
  cinder:       { name: 'Cinder slopes', t: 8.5, m: 0.26, geo: ['lava', 'volcanic'], a: hex('#4d423c'), b: hex('#3d3532'), rock: hex('#3a3331'), trees: 0.03, tree: 'juniper', snow: 0.8, map: '#6d4a44', from: ['gold_grass', 'black_shore'], own: 'yellow broom on black ash' },
  black_shore:  { name: 'Coastal plain, black beaches', t: 6, m: 0.5, sea: 900, slopes: true, a: hex('#a29c6f'), b: hex('#5a564f'), rock: hex('#5b585c'), trees: 0.03, tree: 'juniper', snow: 1, map: '#3d3e48', full: true, own: 'black sand with sea thrift' },
  dune_grass:   { name: 'Dune grass', t: 11, m: 0.36, sea: 420, a: hex('#d9c793'), b: hex('#b3ad74'), rock: hex('#a08a6c'), trees: 0.02, tree: 'juniper', snow: 1, map: '#f8ecab', from: ['gold_grass', 'black_shore'], own: 'marram on pale dunes' },
  cold_shore:   { name: 'Shingle shore', t: -5, m: 0.5, sea: 260, a: hex('#8d8f8c'), b: hex('#6f7472'), rock: hex('#6b6b72'), trees: 0, snow: 0.7, map: '#6d93a8', from: ['tundra', 'blue_ice'], own: 'washed-up kelp on grey stones' },
};
// ground colour, how strongly it tints soil (s) and bare rock (r), and how far it shows through snow (w)
export const GEOLOGY = {
  forest: { name: 'Timber forest', c: hex('#42563c'), s: 0.3, r: 0, w: 0 },
  alluvium: { name: 'River and lake beds', c: hex('#b39d78'), s: 0.45, r: 0.2, w: 0.1 },
  limestone: { name: 'Limestone', c: hex('#ded7c2'), s: 0.25, r: 0.9, w: 0 },
  volcanic: { name: 'Old lava', c: hex('#3f3835'), s: 0.55, r: 0.9, w: 0.3 },
  iron_hill: { name: 'Iron hill', c: hex('#875340'), s: 0.7, r: 0.9, w: 0.5 },
  coal_measures: { name: 'Coal measures', c: hex('#4a4a4c'), s: 0.35, r: 0.8, w: 0.1 },
  old_seabed: { name: 'Old seabed', c: hex('#8d7089'), s: 0.35, r: 0.42, w: 0.1 },
  dark_belt: { name: 'Dark rock belt', c: hex('#2c3029'), s: 0.6, r: 0.95, w: 0.35 },
  basin_beds: { name: 'Basin beds', c: hex('#c8a75f'), s: 0.0, r: 0.3, w: 0 },
  salt_dome: { name: 'Salt', c: hex('#f1ebe6'), s: 0.85, r: 0.9, w: 0 },
  salt_flat: { name: 'Salt flats', c: hex('#efe6da'), s: 0.9, r: 0.6, w: 0 },
  red_soil: { name: 'Red soil', c: hex('#97603f'), s: 0.7, r: 0.5, w: 0.1 },
  limestone_granite_contact: { name: 'Limestone meets granite', c: hex('#b49aa8'), s: 0.3, r: 0.8, w: 0 },
  granite: { name: 'Granite', c: hex('#a3938f'), s: 0.12, r: 0.85, w: 0 },
  lava: { name: 'Lava flow', c: hex('#2d292a'), s: 0.9, r: 0.95, w: 0.45 },
  sandstone: { name: 'Sandstone', c: hex('#c98a58'), s: 0.35, r: 0.9, w: 0 },
  dry_lake: { name: 'Dry lake bed', c: hex('#f3efe2'), s: 0.95, r: 0.9, w: 0 },
  quartz_veins: { name: 'Quartz veins', c: hex('#efeaf0'), s: 0.35, r: 0.75, w: 0 },
  black_sand: { name: 'Black sand', c: hex('#434247'), s: 0.92, r: 0.8, w: 0.3 },
};
const GK = Object.keys(GEOLOGY), BEDS = GK.indexOf('alluvium') + 1;                                                 // gravel beside a river comes and goes
const st = (a, b, v) => { const t = (v - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };

// The kind of rock at a point and how much of it shows: { kind, w }, with wavering, fading edges
export function geologyField(L) {
  const cell = 16, n = 505, g = new Uint8Array(n * n), cov = new Float32Array(n * n), m = new Float32Array(n * n), t = new Float32Array(n * n), R = 3;
  const flows = (L.features || []).filter((f) => f.kind === 'flow').map((f) => ({ kind: f.rock === undefined ? 'lava' : f.rock, flow: f }));
  for (const q of [...L.geology || [], ...flows]) {
    const k = GK.indexOf(q.kind) + 1; if (!k || !(q.flow || q.polygon?.length > 2)) continue;
    m.fill(0); if (q.flow) stampLine(flowLine(q.flow), Math.max(...q.flow.points.map((p) => p[2])) * 1.2, n, cell, (i, d, w) => { if (d < w * 1.12) m[i] = 1; }); else fillPolygon(q.polygon, n, cell, (i) => { m[i] = 1; });
    for (let pass = 0; pass < 2; pass++) { const st = pass ? n : 1, ln = pass ? 1 : n; for (let a = 0; a < n; a++) { let s = 0; const at = (b) => m[a * ln + Math.min(n - 1, Math.max(0, b)) * st]; for (let b = -R; b <= R; b++) s += at(b); for (let b = 0; b < n; b++) { t[a * ln + b * st] = s / (2 * R + 1); s += at(b + R + 1) - at(b - R); } } m.set(t); }
    for (let i = 0; i < m.length; i++) if (m[i] > 0.02 && m[i] >= cov[i] - 0.001) { cov[i] = m[i]; g[i] = k; }
  }
  // ash: thick beside the lava, thinning out over some 300 m of the country around it
  const ash = new Float32Array(n * n), A = new Set([GK.indexOf('lava') + 1, GK.indexOf('volcanic') + 1]); for (let i = 0; i < g.length; i++) ash[i] = A.has(g[i]) ? cov[i] : 0;
  for (let pass = 0; pass < 4; pass++) { const st = pass & 1 ? n : 1, ln = pass & 1 ? 1 : n, B = 9; for (let a = 0; a < n; a++) { let s = 0; const at = (b) => ash[a * ln + Math.min(n - 1, Math.max(0, b)) * st]; for (let b = -B; b <= B; b++) s += at(b); for (let b = 0; b < n; b++) { t[a * ln + b * st] = s / (2 * B + 1); s += at(b + B + 1) - at(b - B); } } ash.set(t); }
  const ashAt = (x, y) => { const u = Math.min(n - 1.001, Math.max(0, (x + HALF_M) / cell)), v = Math.min(n - 1.001, Math.max(0, (HALF_M - y) / cell)), c = u | 0, r = v | 0, a = u - c, b = v - r, i = r * n + c; return (ash[i] * (1 - a) + ash[i + 1] * a) * (1 - b) + (ash[i + n] * (1 - a) + ash[i + n + 1] * a) * b; };
  // how much of rock k there is at a point, read between the cells: no steps in its edge
  const share = (x, y, k) => { const u = Math.min(n - 1.001, Math.max(0, (x + HALF_M) / cell)), v = Math.min(n - 1.001, Math.max(0, (HALF_M - y) / cell)), c = u | 0, r = v | 0, a = u - c, b = v - r, i = r * n + c, q = (j) => g[j] === k ? cov[j] : 0; return (q(i) * (1 - a) + q(i + 1) * a) * (1 - b) + (q(i + n) * (1 - a) + q(i + n + 1) * a) * b; };
  const o = { kind: null, w: 0, ash: 0 };
  return (x, y) => {
    const e = noise2(x / 34, y / 34, 502), a = x + 50 * noise2(x / 120, y / 120, 501) + 14 * e, b = y + 50 * noise2(x / 120, y / 120, 503) + 14 * e;
    const c = Math.round((a + HALF_M) / cell), r = Math.round((HALF_M - b) / cell); o.kind = null; o.w = 0; { const q = ashAt(x, y); o.ash = q > 0.01 ? st(0.03, 0.42, q + 0.17 * (1.5 * fbm((x * 0.8 + y * 0.6) / 62, (y * 0.8 - x * 0.6) / 62, 505, 3) + noise2(x / 150, y / 150, 504)) * st(0.01, 0.1, q)) : 0; }
    if (c < 0 || r < 0 || c >= n || r >= n) return o; const i = r * n + c; if (g[i]) { o.kind = GK[g[i] - 1]; o.w = st(0.2, 0.75, share(a, b, g[i]) + 0.22 * e + (g[i] === BEDS ? 0.75 * noise2(x / 210, y / 210, 507) - 0.22 : 0)); } return o;
  };
}
// Where no trees stand though the climate would let them: layout.clearings [{ polygon }], as a share 0..1 with soft edges
function clearingField(L) {
  const P = (L.clearings || []).filter((c) => c.polygon?.length > 2).map((c) => c.polygon.map((p) => [p[0], p[1]])); if (!P.length) return () => 0;
  const X = P.flat().map((p) => p[0]), Y = P.flat().map((p) => p[1]), x0 = Math.min(...X) - 60, x1 = Math.max(...X) + 60, y0 = Math.min(...Y) - 60, y1 = Math.max(...Y) + 60;
  return (x, y) => { if (x < x0 || x > x1 || y < y0 || y > y1) return 0; const a = x + 26 * noise2(x / 55, y / 55, 505), b = y + 26 * noise2(x / 55, y / 55, 506); let m = 0; for (const q of P) m = Math.max(m, inPolygon(q, a, b) ? 1 : st(34, 0, nearestOnLine(q, a, b, true).d)); return m; };
}
// Shares and look of the ground at one point. slope is a tangent. Used for the map, and for where 3D trees stand.
export function groundSampler(L) {
  const F = climateField(L), G = geologyField(L), open = clearingField(L), K = Object.entries(BIOMES).map(([id, q]) => ({ id, ...q })), W = new Float64Array(K.length), Q = F.regions.map((r) => (BIOMES[r.biome] || BIOMES.gold_grass).rock), o = { c: [0, 0, 0], bare: [0, 0, 0], snow: 0, trees: 0, tree: 'pine', mean: 0, wet: 0, rock: 0, geo: null, biome: null, kind: 0, shares: W, total: 1 };   // shares[i] / total: how much of kind i is here
  const HOME = F.regions.map((r) => r.biome === 'pine_valley');
  return (x, y, h, slope) => {
    const m = F.sample(x, y), mean = m.mean - LAPSE_C_PER_M * (h - m.ref), fine = 1.5 * fbm((x * 0.8 + y * 0.6) / 40, (y * 0.8 - x * 0.6) / 40, 612, 3), wx = 70 * noise2(x / 90, y / 90, 613) + 18 * fine, wy = 70 * noise2(x / 90, y / 90, 614) - 18 * fine, big = fbm((x + wx) / 300, (y + wy) / 300, 611, 3);
    let r = 0, g = 0, b = 0, rr = 0, rg = 0, rb = 0, trees = 0, wet = 0; const v = Math.min(1, Math.max(0, 0.5 + big * 0.9));
    // which country: nearest in temperature and wetness, both wavering, so the kinds reach into each other like fingers
    const T0 = mean + 2.1 * fbm((x + wx) / 210, (y + wy) / 210, 621, 3) + 0.8 * noise2((x - wy) / 430, (y + wx) / 430, 627) + 0.5 * fine, M0 = m.wet + 0.13 * fbm((x + wy) / 260, (y - wx) / 260, 622, 3); let near = 1e9, t = 0, best = 0;
    const gf = G(x, y), gw = gf.w, gk = gw > 0.5 ? gf.kind : null, coast = 0.42 * noise2(x / 760, y / 760, 625) + 0.16 * noise2(x / 230, y / 230, 626);
    for (let i = 0; i < K.length; i++) {
      const q = K[i]; let d = (T0 - q.t) * (T0 - q.t) / 11 + (M0 - q.m) * (M0 - q.m) / 0.02;
      if (q.sea) d += 9 * st(q.sea * 0.55, q.sea * 1.1, m.sea + q.sea * coast) - 1.1;                  // shores reach inland in tongues
      if (q.belt) { const near = (1 - st(q.belt * 1.15, q.belt * 1.45, m.sea + q.belt * coast)) * st(5.4, 4.2, T0) * st(0.9, 2, T0); d -= near * (0.9 * (M0 - q.m) * (M0 - q.m) / 0.02 + 1.1); }   // heath wherever a cool coast is too warm for larch and too cold for the black shore
      if (T0 > 11 && q.t > 10.5) d -= (T0 - q.t) * (T0 - q.t) / 11;
      if (q.id === 'black_shore' && gf.kind === 'black_sand') d -= 9 * st(0.3, 0.8, gw) * st(9.6, 8.2, T0);   // black sand is the black shore, but not in the yellow grass's own heat
      if (q.geo) d = q.geo.includes(gf.kind) ? d + 7 - 13 * st(0.3, 0.8, gw + 0.2 * big) : 1e6;         // ash and lava decide for themselves
      W[i] = d; if (d < near) { near = d; best = i; }
    }
    for (let i = 0; i < K.length; i++) { const w = Math.exp((near - W[i]) * 5); W[i] = w < 0.01 ? 0 : w; t += W[i]; } o.total = t; o.kind = best;
    for (let i = 0; i < K.length; i++) {
      const w = W[i] / t; if (!w) continue; const q = K[i];
      const u = q.slopes ? Math.min(1, Math.max(0, 0.45 * v + 3 * (slope - 0.06))) : v;
      r += w * (q.a[0] + (q.b[0] - q.a[0]) * u); g += w * (q.a[1] + (q.b[1] - q.a[1]) * u); b += w * (q.a[2] + (q.b[2] - q.a[2]) * u);
      trees += w * q.trees; wet += w * q.snow;
    }
    for (let i = 0; i < Q.length; i++) { const w = m.w[i], q = Q[i]; if (w > 0.002) { rr += w * q[0]; rg += w * q[1]; rb += w * q[2]; } }                       // bare rock keeps to its region
    let own = 0; for (let i = 0; i < HOME.length; i++) if (HOME[i]) own += m.w[i];
    const kind = K[best].tree === 'pine' && own < 0.45 ? 'dwarf' : K[best].tree || 'pine', top = TREES[kind].top;                               // tall spruces belong to the snowy valley; the same cold elsewhere grows dwarf pine
    const ge = gf.kind && GEOLOGY[gf.kind], patch = 0.72 + 0.4 * v; let through = 0;
    if (ge) { const s = Math.min(1, ge.s * gw * patch), k = ge.r * gw; r += (ge.c[0] - r) * s; g += (ge.c[1] - g) * s; b += (ge.c[2] - b) * s; rr += (ge.c[0] - rr) * k; rg += (ge.c[1] - rg) * k; rb += (ge.c[2] - rb) * k; through = ge.w * gw * patch; }
    if (gf.ash > 0) { const s = 0.62 * gf.ash * (1 - gw * (gf.kind === 'lava' || gf.kind === 'volcanic' ? 1 : 0)); r += (72 - r) * s; g += (64 - g) * s; b += (60 - b) * s; }                     // fallen ash darkens the soil around the volcano
    const rock = st(0.55, 0.95, slope + fine * 0.12);
    // trees: not on steep, bare or very cold ground; the forest beds are thick with them
    let T = trees * st(-17.5, -13, mean) * st(0.78, 0.5, slope) * st(-0.25, 0.2, big + (gk === 'forest' ? 0.6 : 0) + 0.05);
    if (gk === 'forest') T = Math.max(T, 0.95 * st(0.85, 0.6, slope)); else if (gk && gk !== 'granite' && gk !== 'limestone' && gk !== 'coal_measures') T *= 0.25;
    if (kind === 'dwarf' && K[best].tree === 'pine') T *= 0.6; T *= 1 - open(x, y);
    r += (rr - r) * rock; g += (rg - g) * rock; b += (rb - b) * rock;
    { const j = 1 + fine * 0.05; o.bare[0] = Math.min(255, r * j); o.bare[1] = Math.min(255, g * j); o.bare[2] = Math.min(255, b * j); }   // the ground itself, before trees and snow
    if (T > 0) { const k = 0.82 * T * (1 - rock) * (0.75 + 0.25 * fine); r += (top[0] - r) * k; g += (top[1] - g) * k; b += (top[2] - b) * k; }
    let snow = wet * st(-0.5, -9.5, mean + big * 4.2 + fine * 0.9) * (1 - 0.9 * st(0.7, 1.08, slope + fine * 0.14)) * (1 - through) * (1 - 0.72 * T);
    if (wet < 0.5) snow *= st(-0.1, 0.45, big + fine * 0.2) * 2.4; snow = Math.min(1, snow);
    r += (228 - r) * snow; g += (234 - g) * snow; b += (242 - b) * snow;
    const j = 1 + fine * 0.05; o.c[0] = r * j; o.c[1] = g * j; o.c[2] = b * j; o.snow = snow; o.trees = T; o.tree = gk === 'forest' && !(K[best].trees > 0.2) ? (mean < -6 ? 'pine' : mean < 3 ? 'larch' : 'leaf') : kind; o.mean = mean; o.wet = M0; o.rock = rock; o.geo = gk; o.biome = K[best].id;
    return o;
  };
}
export function paint(L, world, { shade = true, water = true, kinds = null } = {}) {   // kinds: a Uint8Array that takes each sample's kind of country
  const { n, step, h, waterKind, waterLevel, frozen, ice } = world, out = new Uint8ClampedArray(n * n * 4), at = groundSampler(L);
  const lx = -0.55, ly = 0.55, lz = 0.63;                              // light from the north-west
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c, x = c * step - HALF_M, y = HALF_M - r * step, k = i * 4;
    const w = c ? i - 1 : i, e = c < n - 1 ? i + 1 : i, no = r ? i - n : i, so = r < n - 1 ? i + n : i;
    const H = (j) => water && waterKind[j] ? waterLevel[j] : h[j];
    const gx = (H(e) - H(w)) / ((e - w) * step), gy = (H(no) - H(so)) / ((so - no) / n * step), slope = Math.sqrt(gx * gx + gy * gy);
    let R, G, B;
    if (water && waterKind[i]) {
      const d = waterLevel[i] - h[i]; if (kinds) kinds[i] = at(x, y, h[i], slope).kind;
      if (frozen[i]) { const q = noise2(x / 60, y / 60, 21) * 7 + fbm(x / 240, y / 240, 22, 3) * 16, cr = Math.abs(noise2(x / 130, y / 130, 23)) < 0.025 ? 18 : 0; R = 196 + q - cr; G = 217 + q - cr; B = 229 + q * 0.6 - cr * 0.5; } else { const t = 1 - 1 / (1 + d / 9); R = 92 - 76 * t; G = 150 - 100 * t; B = 158 - 70 * t; }
    } else {
      const o = at(x, y, h[i], slope); R = o.c[0]; G = o.c[1]; B = o.c[2]; if (kinds) kinds[i] = o.kind;
      if (ice[i]) { const q = Math.min(1, slope * 1.25 - 0.3) + 0.3 * fbm(x / 130, y / 60, 24, 3) + 0.22 * st(620, 260, h[i]); const t = Math.min(1, Math.max(0, q)); R = 232 - 128 * t; G = 240 - 74 * t; B = 244 - 24 * t; }
    }
    if (shade) {
      const z = 1.6, l = Math.sqrt(gx * gx * z * z + gy * gy * z * z + 1), s = (-gx * z * lx - gy * z * ly + lz) / l, q = 0.42 + 0.92 * Math.max(0, s);
      R = R * q * (s < 0.5 ? 0.97 : 1); G *= q; B = B * q + (s < 0.6 ? (0.6 - s) * 14 : 0);
    }
    out[k] = R; out[k + 1] = G; out[k + 2] = B; out[k + 3] = 255;
  }
  return out;
}

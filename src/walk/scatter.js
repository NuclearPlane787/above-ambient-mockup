// What stands where: trees, ground plants and stones, worked out from the place alone. Pure: no DOM, no three.js, and no
// memory of what was asked before, so a tree is the same tree from 5 m, from 5 km and in the tests.
import { HALF_M } from '../constants.js';
import { BIOMES, TREES } from '../colour.js';
import { siteFrame, siteDistance } from '../geometry.js';
import { hash, noise2 } from '../gen/noise.js';
import { markGap } from '../marks.js';
import { builtGround } from './rides.js';
import { stonesOf } from './rocks.js';
import { rockGap } from '../formations/solids.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// a trunk's thickness (half, at the foot) for each metre of the tree's height: the same as `stem` in trees.js
export const STEM = { pine: 0.0155, larch: 0.0135, birch: 0.0115, leaf: 0.029 };
export const TREE_CELL_M = 8, TREE_KINDS = Object.keys(TREES), VARIANTS = 3;
export const PLANT_TILE_M = 20, STONE_TILE_M = 96, RANKS = 8;         // RANKS: a tile's things lie in this many shuffled groups, so far tiles can draw fewer
// how far trees keep away from things, in metres; slope is a tangent (39 degrees); sea: how high above it they start (below lie the salt and mud flats behind the beaches)
export const CLEAR = { sea: 0.9, slope: 0.81, site: 15, rail: 7, river: 5, water: 3, hut: 6, built: 5, trail: 0.8, rock: 4 };
// Heights here, least and most. A wood has young trees and a few old giants among the rest; a dwarf pine is a mound to look over
export const HEIGHT_M = { ...Object.fromEntries(TREE_KINDS.map((id) => [id, [TREES[id].h[0] * 0.5, TREES[id].h[1] * 1.1]])), dwarf: [1, 2.8], juniper: [1.3, 4.2] };

// The shapes ground plants come in, and how many of each trees.js makes. Their order is their row in the shape picture.
export const PLANT_SHAPES = { grass: 3, tall: 2, plume: 2, dune: 2, stubble: 3, heather: 4, shrub: 4, fern: 3, reed: 2, cushion: 2, sage: 2, flower: 4, cotton: 3, lichen: 2, litter: 2, stone: 3, shard: 2, log: 2, twig: 2, sapling: 3, broom: 4, straw: 2 };
export const SHAPE_ROW = {}; { let r = 0; for (const [id, v] of Object.entries(PLANT_SHAPES)) { SHAPE_ROW[id] = r; r += v; } }
export const STONE_SHAPES = 5;
// A thing's shape row and the slope it lies on share one number, so flat things can lie along a hillside
export const packShape = (row, gx, gy) => row + 64 * (Math.round(clamp(gx, -1, 1) * 127 + 128) + 256 * Math.round(clamp(gy, -1, 1) * 127 + 128)), rowOf = (v) => v % 64;

const st = (a, b, v) => { const t = (v - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };
const lin = (v) => ((v / 255) ** 2.2), hex = (s) => [lin(parseInt(s.slice(1, 3), 16)), lin(parseInt(s.slice(3, 5), 16)), lin(parseInt(s.slice(5, 7), 16))];

// WHAT GROWS IN EACH KIND OF COUNTRY, one line for each plant:
// [shape, how many on 100 m2, height in m, spread of heights 0..1, colour at the root (null: the ground's own), colour at the tip, { patch: grows in patches this many metres wide,
//  drift: only in drifts this many metres wide, about an eighth of the ground, thick there and none between; bury: how much of it snow hides 0..1; kinds: only these of the
//  shape's kinds (for a flower 0 open, 1 spikes, 2 cups, 3 flat heads) }]
export const PLANTS = {
  blue_ice: [['stone', 46, 0.17, 1, null, null, { patch: 13 }], ['shard', 7, 0.3, 0.9, '#7fa9c2', '#d3e6ef', { patch: 18, bury: 0 }], ['lichen', 12, 0.05, 0.4, '#26272c', '#44483a']],
  fellfield: [['stone', 90, 0.15, 1, null, null, { patch: 10 }], ['cushion', 34, 0.1, 0.6, '#46552f', '#7f8f4a', { patch: 9 }], ['flower', 22, 0.09, 0.4, '#4c5a34', '#ae8092', { patch: 9, kinds: [0] }], ['lichen', 80, 0.07, 0.5, '#8d907a', '#aeb19b'], ['stubble', 44, 0.18, 0.9, '#7a7052', '#b0a47c', { patch: 8, bury: 0.4 }]],
  pine_valley: [['stubble', 64, 0.34, 1.1, '#6d6147', '#aa9d7c', { patch: 7, bury: 0.35 }], ['shrub', 36, 0.26, 0.8, '#33352a', '#5c5038', { patch: 11, bury: 0.8 }], ['stone', 16, 0.2, 1, null, null], ['twig', 14, 0.14, 0.5, '#4a3a2b', '#6b5641', { bury: 0.7 }], ['sapling', 1.6, 0.95, 0.8, '#22352a', '#466648', { bury: 0.1 }]],
  dwarf_pine: [['shrub', 100, 0.2, 0.7, '#30372a', '#5b6142', { patch: 8 }], ['lichen', 80, 0.08, 0.5, '#8c907b', '#abae97', { patch: 6 }], ['stubble', 50, 0.21, 0.9, '#7b7350', '#aea278', { patch: 7, bury: 0.4 }], ['stone', 36, 0.17, 0.9, null, null]],
  tundra: [['grass', 200, 0.18, 0.5, null, '#b8ab70', { bury: 0.7 }], ['cotton', 15, 0.28, 0.9, '#7f7d4e', '#d0cdbe', { drift: 12, bury: 0.5 }], ['cushion', 26, 0.09, 0.5, '#4d5a33', '#8a9050'], ['lichen', 60, 0.07, 0.4, '#90927c', '#adae98', { patch: 6 }], ['stone', 16, 0.16, 0.9, null, null]],
  russet: [['shrub', 100, 0.2, 0.9, '#3f2b20', '#754a37', { patch: 6, bury: 0.8 }], ['shrub', 60, 0.24, 0.8, '#45341f', '#745638', { patch: 8, bury: 0.8 }], ['shrub', 26, 0.2, 0.6, '#33391f', '#5d6338', { patch: 10, bury: 0.8 }], ['grass', 90, 0.26, 0.6, '#8a6a44', '#c39a62', { patch: 7 }], ['lichen', 26, 0.07, 0.4, '#8f8b78', '#aeaa96'], ['stone', 14, 0.17, 0.9, null, null]],
  birch: [['grass', 200, 0.26, 0.5, null, '#b3ab66', { bury: 0.8 }], ['fern', 24, 0.4, 0.6, '#555d30', '#8c8a48', { patch: 9 }], ['litter', 50, 0.045, 0.5, '#8a7234', '#a98f45'], ['flower', 18, 0.19, 0.5, '#5e683c', '#cfccbe', { drift: 8, kinds: [0, 3] }], ['stone', 5, 0.16, 0.9, null, null]],
  larch: [['grass', 210, 0.32, 0.6, null, '#cfa65c', { bury: 0.8 }], ['shrub', 14, 0.3, 1.1, '#4c3d26', '#8a5c34', { drift: 10 }], ['shrub', 6, 0.2, 1, '#4c3d26', '#85603a', { patch: 17 }], ['shrub', 9, 0.22, 0.9, '#3f3c22', '#6f6a3a', { drift: 13 }], ['litter', 24, 0.04, 0.5, '#7d5228', '#9c6c35'], ['flower', 12, 0.24, 0.5, '#5f6034', '#bfa552', { patch: 6, kinds: [0, 3] }], ['stone', 9, 0.18, 0.9, null, null]],
  bleached: [['straw', 230, 0.25, 0.5, '#8b7850', '#cdb98a'], ['stubble', 22, 0.34, 0.4, '#7c6b49', '#b7a37a', { patch: 7 }], ['shrub', 7, 0.3, 0.5, '#575448', '#8c897a', { patch: 12 }], ['stone', 5, 0.14, 0.9, null, null]],
  sage: [['sage', 32, 0.62, 0.6, '#5f6250', '#8f9a84'], ['grass', 80, 0.22, 0.5, '#978f6c', '#cdc49a', { patch: 6 }], ['stone', 34, 0.11, 0.9, null, null]],
  cold_desert: [['stone', 95, 0.07, 1, null, null], ['stone', 5, 0.17, 1, '#46382f', '#6b5748'], ['twig', 3.4, 0.34, 0.5, '#6f6252', '#a3937c', { patch: 20 }], ['cushion', 3, 0.09, 0.5, '#74705a', '#a09a7a', { patch: 20 }]],
  heather: [['heather', 300, 0.3, 0.7, '#35371f', '#786070', { bury: 0.7 }], ['grass', 80, 0.34, 0.5, '#6a6844', '#a9a066', { patch: 6 }], ['cushion', 18, 0.08, 0.5, '#3d4a26', '#6f8340'], ['cotton', 4, 0.34, 0.8, '#6d6d46', '#b3ae96', { drift: 13 }], ['stone', 5, 0.18, 0.9, null, null]],
  green_cliffs: [['grass', 310, 0.34, 0.5, null, '#94a45e', { bury: 0.8 }], ['fern', 24, 0.4, 0.6, '#3c5230', '#748b50', { patch: 10 }], ['flower', 20, 0.28, 0.5, '#51673d', '#d0cec0', { drift: 10, kinds: [0, 3, 3] }], ['flower', 9, 0.24, 0.5, '#51673d', '#c4ac56', { drift: 8, kinds: [0, 2] }], ['stone', 3, 0.2, 0.9, null, null]],
  meadow: [['grass', 250, 0.33, 0.6, null, '#aaa866', { bury: 0.8 }], ['stubble', 34, 0.42, 0.5, '#8d8650', '#cfc08a', { patch: 6 }], ['flower', 26, 0.4, 0.5, '#5f6a40', '#d0cdc0', { drift: 11, kinds: [0, 3, 3] }], ['flower', 13, 0.38, 0.5, '#5f6a40', '#a35043', { drift: 9, kinds: [2] }], ['flower', 17, 0.42, 0.5, '#5f6a40', '#6f719c', { drift: 12, kinds: [1, 1, 2] }], ['flower', 15, 0.32, 0.5, '#5f6a40', '#c2a852', { drift: 8, kinds: [0, 3] }]],
  steppe: [['plume', 120, 0.5, 0.9, '#94854c', '#d0c28a', { patch: 9 }], ['grass', 170, 0.26, 0.5, null, '#d2c991'], ['stone', 5, 0.15, 0.9, null, null]],
  gold_grass: [['tall', 270, 0.7, 0.5, '#8a682c', '#e2bd68'], ['grass', 60, 0.28, 0.5, '#94702f', '#d2ab58'], ['shrub', 2.4, 0.5, 0.4, '#5e5530', '#8d8a48', { patch: 20 }], ['stone', 3, 0.17, 0.9, null, null]],
  gallery: [['grass', 220, 0.36, 0.5, null, '#a9a460', { bury: 0.8 }], ['fern', 30, 0.42, 0.6, '#525a33', '#848c50', { patch: 8 }], ['litter', 50, 0.05, 0.5, '#7a5a2c', '#b08a44'], ['flower', 10, 0.32, 0.5, '#5a6438', '#827da0', { drift: 8, kinds: [1, 0] }], ['stone', 4, 0.16, 0.9, null, null]],
  cinder: [['broom', 1.8, 1, 1.1, '#3d4728', '#a08d46', { drift: 15, bury: 0.3 }], ['grass', 44, 0.24, 0.8, null, '#a09878', { patch: 6 }], ['lichen', 70, 0.05, 0.5, '#5f6052', '#85866f', { patch: 5 }], ['stone', 80, 0.12, 0.9, '#262121', '#4b4240'], ['stone', 30, 0.15, 1, '#30241f', '#55392f', { patch: 13 }]],
  black_shore: [['grass', 150, 0.42, 0.6, '#62623f', '#a9ae76', { patch: 6 }], ['flower', 36, 0.18, 0.5, '#55653f', '#b18797', { patch: 7, kinds: [0, 0, 1] }], ['stone', 60, 0.1, 0.9, '#323237', '#5a5960']],
  dune_grass: [['dune', 150, 0.78, 0.5, '#8f8f58', '#d9d59b', { patch: 7 }], ['sage', 7, 0.36, 0.4, '#6f8a93', '#b2c9cd', { patch: 9 }], ['litter', 16, 0.03, 0.6, '#d9ccb4', '#fbf6ea'], ['stubble', 26, 0.3, 0.5, '#a89a68', '#dccb98']],
  cold_shore: [['stone', 290, 0.11, 0.7, null, null], ['litter', 18, 0.05, 0.6, '#262417', '#4d4529', { patch: 5 }], ['grass', 24, 0.16, 0.5, '#58634a', '#8f9a76', { patch: 9 }]],
};
// What lies under trees instead, by the kind of tree, as far as the wood is thick
export const FLOOR = {
  pine: [['stubble', 40, 0.24, 0.5, '#7a6a45', '#b8a274', { bury: 0.3 }], ['shrub', 70, 0.24, 0.8, '#2d2f22', '#514a34', { patch: 7, bury: 0.8 }], ['twig', 24, 0.16, 0.6, '#43342a', '#64503d', { bury: 1 }], ['cushion', 34, 0.1, 0.5, '#2a3a1e', '#506630', { patch: 5, bury: 0.9 }], ['sapling', 3, 0.95, 0.8, '#22352a', '#466648', { bury: 0.1 }]],
  dwarf: [['shrub', 100, 0.2, 0.4, '#2f3c27', '#546a3c'], ['lichen', 60, 0.08, 0.5, '#8c907b', '#a9ac96'], ['twig', 20, 0.14, 0.5, '#4a3c30', '#6b5846']],
  larch: [['litter', 90, 0.04, 0.5, '#7d5228', '#9f6f38', { bury: 1 }], ['grass', 90, 0.3, 0.5, null, '#c89d55'], ['shrub', 60, 0.28, 0.5, '#4a4428', '#8d5a2e', { patch: 7 }], ['twig', 16, 0.15, 0.5, '#54412e', '#75604a']],
  birch: [['litter', 100, 0.045, 0.5, '#8a7234', '#ab9348', { bury: 1 }], ['grass', 130, 0.3, 0.5, null, '#b9b566'], ['fern', 36, 0.42, 0.6, '#4b572a', '#828a44', { patch: 8 }], ['flower', 26, 0.18, 0.5, '#566a34', '#cfccbe', { patch: 5, kinds: [0, 3] }]],
  leaf: [['fern', 58, 0.44, 0.6, '#364b2a', '#657b44', { patch: 9 }], ['litter', 100, 0.045, 0.5, '#5e4322', '#96703a', { bury: 1 }], ['grass', 100, 0.26, 0.5, '#465430', '#86915a', { patch: 6 }], ['cushion', 26, 0.1, 0.5, '#33452a', '#56693c'], ['twig', 14, 0.16, 0.5, '#463626', '#66503a']],
  juniper: [['grass', 90, 0.25, 0.5, null, '#b9b98a'], ['stone', 20, 0.15, 0.9, null, null]],
};
// Other things by place: at the edge of still water, and on a sea beach
const REEDS = ['reed', 260, 1.5, 0.5, '#59622f', '#a39a55', { patch: 12, bury: 0 }], REEDS_DEAD = ['reed', 200, 1.25, 0.5, '#8f7b4c', '#d2b983', { patch: 12, bury: 0 }], WOOD = ['log', 0.9, 0.24, 0.9, '#7d756a', '#b8afa2', { bury: 0.4 }], WRACK = ['litter', 40, 0.05, 0.6, '#29251a', '#51472b', { patch: 5, bury: 1 }];
const BARE = { salt_dome: 0.1, salt_flat: 0.04, dry_lake: 0.03, black_sand: 0.12, volcanic: 0.5, iron_hill: 0.5, dark_belt: 0.55, red_soil: 0.6, quartz_veins: 0.7 };   // share of the plants that manage on this ground
const SALTY = ['salt_dome', 'salt_flat', 'dry_lake'];                 // a pan is bare; trees stand at its rim
const BOULDERS = { blue_ice: 0.05, fellfield: 0.07, pine_valley: 0.02, dwarf_pine: 0.035, tundra: 0.016, russet: 0.014, cold_desert: 0.022, sage: 0.016, heather: 0.01, steppe: 0.007, gold_grass: 0.005, cold_shore: 0.03, black_shore: 0.006, green_cliffs: 0.006 };   // chance of a big stone on each 8 m square of open ground

const GRASSY = ['grass', 'tall', 'plume', 'dune', 'stubble', 'straw'], LATER = { cotton: 2, broom: 2 };   // LATER: kinds that came later; without them in the sum below, the patches of all other plants would have moved
const entry = ([shape, per, h, spread, root, tip, o = {}], i = 0) => ({ shape, row: SHAPE_ROW[shape], vars: PLANT_SHAPES[shape], per: per / 100, h, spread, root: root && hex(root), tip: tip && hex(tip), patch: o.patch ?? 0, drift: o.drift ?? 0, bury: o.bury ?? 0.95, kinds: o.kinds ?? null, stony: shape === 'stone', grassy: GRASSY.includes(shape), seed: 650 + SHAPE_ROW[shape] - Object.keys(LATER).reduce((a, id) => a + (SHAPE_ROW[id] < SHAPE_ROW[shape] ? LATER[id] : 0), 0) + 61 * i });
const SETS = Object.fromEntries(Object.entries(PLANTS).map(([id, l]) => [id, l.map(entry)])), FLOORS = Object.fromEntries(Object.entries(FLOOR).map(([id, l]) => [id, l.map(entry)])), REED = entry(REEDS), REED_DEAD = entry(REEDS_DEAD), LOG = entry(WOOD), KELP = entry(WRACK);
// The ground's own colour as ground.js draws it, from the map's colour there (sRGB bytes at i): a little greyer, green less pure
const own = (A, i, out) => { const r = lin(A[i]), g = lin(A[i + 1]), b = lin(A[i + 2]), l = 0.3 * r + 0.55 * g + 0.15 * b, green = clamp((g - Math.max(r, b)) / (g + 1e-3), 0, 1), k = 0.06 + 0.3 * green, f = 0.95 * (1 - 0.5 * st(0.24, 0.72, l)) * (1 - 0.12 * green); out[0] = (r + (l - r) * k) * f; out[1] = (g + (l - g) * k) * f; out[2] = (b + (l - b) * k) * f; return out; };
// A kind the table doesn't know yet grows what its nearest neighbour in warmth and wetness grows, in the ground's own colours
export function plantsOf(k) {
  if (SETS[k.id]) return SETS[k.id]; const q = BIOMES[k.id], t = q?.t ?? k.mean, m = q?.m ?? k.wet; let best = null, near = 1e9;
  for (const id of Object.keys(SETS)) { const p = BIOMES[id]; if (!p || !!p.sea !== !!q?.sea) continue; const d = (t - p.t) * (t - p.t) / 11 + (m - p.m) * (m - p.m) / 0.02; if (d < near) { near = d; best = id; } }
  const list = (SETS[best] ?? SETS.steppe).map((e) => { if (e.stony || !q || !e.tip) return e; const g = q.a.map(lin), mix = (c, w) => c.map((v, i) => v + (g[i] * 1.25 - v) * w); return { ...e, root: null, tip: ['grass', 'tall', 'plume', 'dune', 'shrub', 'stubble', 'straw'].includes(e.shape) ? mix(e.tip, 0.6) : e.tip }; });
  return q ? (SETS[k.id] = list) : list;
}
// A plant's rank (0..1, in 256 steps) and the colour of the ground it stands on, in one number a float holds exactly
export const packRank = (rank, r, g, b) => Math.min(255, rank * 256 | 0) + 256 * (Math.round(31 * Math.sqrt(clamp(r, 0, 1))) + 32 * (Math.round(63 * Math.sqrt(clamp(g, 0, 1))) + 64 * Math.round(31 * Math.sqrt(clamp(b, 0, 1)))));
// Distance to the nearest of some lines, less half its width; Infinity when none is within `reach`
function lineIndex(list, reach = 24, cell = 64) {
  const n = Math.ceil(2 * HALF_M / cell) + 1, B = new Array(n * n), at = (v) => clamp(Math.floor((v + HALF_M) / cell), 0, n - 1);
  for (const { line, half } of list) for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], m = half + reach, s = [a[0], a[1], b[0] - a[0], b[1] - a[1], half];
    for (let r = at(Math.min(a[1], b[1]) - m); r <= at(Math.max(a[1], b[1]) + m); r++) for (let c = at(Math.min(a[0], b[0]) - m); c <= at(Math.max(a[0], b[0]) + m); c++) (B[r * n + c] ??= []).push(s);
  }
  return (x, y) => {
    const l = B[at(y) * n + at(x)]; let best = Infinity; if (!l) return best;
    for (let i = 0; i < l.length; i++) { const s = l[i], q = s[2] * s[2] + s[3] * s[3], px = x - s[0], py = y - s[1], t = q ? clamp((px * s[2] + py * s[3]) / q, 0, 1) : 0, dx = px - t * s[2], dy = py - t * s[3], d = Math.sqrt(dx * dx + dy * dy) - s[4]; if (d < best) best = d; }
    return best;
  };
}

export function createScatter(land) {
  const { L, W, cover } = land, stoneAt = stonesOf(land), n = W.n, step = W.step, mix = cover?.mix ?? null, standing = builtGround(land);   // standing: metres to the nearest building or paving
  const rail = lineIndex((W.geometry?.routes || []).filter((r) => r.kind === 'rail' && r.line?.length > 1).map((r) => ({ line: r.line, half: 0 })));
  const river = lineIndex((W.geometry?.rivers || []).filter((r) => r.points?.length > 1).map((r) => ({ line: r.points, half: Math.max(r.width || 0, 2 * 0.71 * step) / 2 })));
  const trail = lineIndex((L.trails || []).filter((t) => t.points?.length > 1).map((t) => ({ line: t.points, half: (t.width_m || 1) / 2 })));   // metres to the edge of the nearest trodden path, below 0 on it
  const sites = (L.sites || []).map((s) => { const f = siteFrame(s); return { s, f, r: Math.sqrt(f.hl * f.hl + f.hw * f.hw) } }), home = sites.find((q) => q.s.id === 'station')?.s ?? L.start ?? null;
  const siteGap = (x, y) => { let best = Infinity; for (const q of sites) { const dx = x - q.s.x, dy = y - q.s.y, m = q.r + 40; if (dx * dx + dy * dy < m * m) best = Math.min(best, siteDistance(q.s, x, y, q.f)); } return best; };
  const markOff = markGap(L.marks), rockOff = rockGap(land);         // metres to the nearest waymark, and to the rock of the nearest formation: they stand clear of trees and stones
  const sample = (x, y) => clamp(Math.round((HALF_M - y) / step), 0, n - 1) * n + clamp(Math.round((x + HALF_M) / step), 0, n - 1);
  const wetNear = (x, y, d) => !!(W.waterKind[sample(x, y)] || W.waterKind[sample(x + d, y)] || W.waterKind[sample(x - d, y)] || W.waterKind[sample(x, y + d)] || W.waterKind[sample(x, y - d)]);

  // May a tree stand here at all? (Its country has already said it likes to.)
  function clear(x, y) {
    if (Math.abs(x) > HALF_M - 4 || Math.abs(y) > HALF_M - 4 || land.slope(x, y).tan > CLEAR.slope || land.base(x, y) < CLEAR.sea) return false;
    if (W.ice[sample(x, y)] || wetNear(x, y, CLEAR.water) || rail(x, y) < CLEAR.rail || river(x, y) < CLEAR.river || trail(x, y) < CLEAR.trail || siteGap(x, y) < CLEAR.site || markOff(x, y) < 2.5 || standing(x, y) < CLEAR.built || rockOff(x, y) < CLEAR.rock) return false;
    return !(home && Math.abs(x - home.x) < CLEAR.hut + 3 && Math.abs(y - home.y) < CLEAR.hut + 3);
  }
  // The chance that one 8 m square holds a tree. A wood has glades and thin places; trees in open country stand in twos and threes.
  function chance(T, x, y, low) {                                    // low: dwarf pine and juniper grow in thickets with open ground between, or a hillside of them is a field of dots
    const open = st(0.3, 0.1, T), glade = 0.05 + 0.98 * st(-0.62, -0.36, noise2(x / 44, y / 44, 641)), group = open ? 0.25 + 3.2 * st(0.12, 0.62, noise2(x / 21, y / 21, 642)) : 0, uneven = 0.6 + 0.66 * st(-0.5, -0.05, noise2(x / 15, y / 15, 645));
    return Math.min(0.97, T * (low ? 0.1 + 2.3 * st(-0.1, 0.3, noise2(x / 23, y / 23, 647)) : (glade * uneven + (group - glade * uneven) * open) * (T > 0.5 ? 1 : 1 + 0.12 * (1 - open))));
  }
  // The tree of one square, written into o; false when it has none
  function tree(ix, iy, o) {
    const x = (ix + 0.5 + (hash(ix, iy, 31) - 0.5) * 0.74) * TREE_CELL_M, y = (iy + 0.5 + (hash(ix, iy, 32) - 0.5) * 0.74) * TREE_CELL_M;
    if (Math.abs(x) > HALF_M - 4 || Math.abs(y) > HALF_M - 4 || (mix && !mix[sample(x, y) * 4 + 2])) return false;   // the 4 m samples know where nothing grows
    const k = land.kind(x, y); if (k.ice || SALTY.includes(k.geology) || !(k.trees > 0.002) || hash(ix, iy, 33) >= chance(k.trees, x, y, !STEM[k.tree]) || !clear(x, y)) return false;
    const a = hash(ix, iy, 34), b = hash(ix, iy, 35), c = hash(ix, iy, 36), d = hash(ix, iy, 37), stand = noise2(x / 64, y / 64, 643), young = hash(ix, iy, 44) < 0.2 + 0.3 * st(0, -0.4, stand), size = clamp(young ? 0.02 + 0.36 * a : 0.38 + 0.3 * stand + 0.62 * a * a, 0, 1);
    o.x = x; o.y = y; o.kind = Math.max(0, TREE_KINDS.indexOf(k.tree)); o.variant = Math.min(VARIANTS - 1, (b * VARIANTS) | 0);
    const H = HEIGHT_M[k.tree] ?? HEIGHT_M.pine; o.h = H[0] + (H[1] - H[0]) * size; o.w = 0.88 + 0.3 * c - 0.1 * (size - 0.5); o.yaw = d * 6.2831853;
    const lean = 0.05 * hash(ix, iy, 38) * (1 + 1.6 * land.slope(x, y).tan), way = hash(ix, iy, 39) * 6.2831853; o.leanX = lean * Math.cos(way); o.leanY = lean * Math.sin(way); if (!STEM[k.tree]) { const hill = land.slope(x, y); o.leanX = hill.x; o.leanY = hill.y; }   // a low mound lies along the hillside instead
    const light = 0.86 + 0.3 * hash(ix, iy, 40) + 0.08 * stand, warm = (hash(ix, iy, 41) - 0.5) * 0.24; o.r = light * (1 + warm); o.g = light; o.b = light * (1 - 0.8 * warm);
    o.snow = st(-2.5, -9.5, k.mean) * st(0.08, 0.3, k.wet) * (0.55 + 0.45 * hash(ix, iy, 42)) * (0.3 + 0.7 * st(0.1, 0.65, k.snow)); o.wood = k.trees; o.rank = hash(ix, iy, 43);
    o.ground = 0; if (!STEM[k.tree]) { const g = cover ? own(cover.albedo, sample(x, y) * 4, under) : under; o.ground = packRank(0, g[0], g[1], g[2]) / 256; }   // the colour of its ground: a low mound melts into that far off
    o.z = land.height(x, y) - 0.04; return true;
  }
  const T0 = {}, under = [0.14, 0.15, 0.08];
  // Every tree whose square lies in ix0 <= ix < ix1, iy0 <= iy < iy1, always in the same order
  function trees(ix0, iy0, ix1, iy1, visit) { let count = 0; for (let iy = iy0; iy < iy1; iy++) for (let ix = ix0; ix < ix1; ix++) if (tree(ix, iy, T0)) { count++; visit(T0); } return count; }

  // GROUND PLANTS of one tile. The country is read every 2 m; each 0.5 m square holds at most one thing.
  const G = PLANT_TILE_M / 2, CELLS = PLANT_TILE_M * 2, ROOM = CELLS * CELLS, SQ = 0.5, MOST = 14, sets = Array.from({ length: G * G }, () => []), cum = new Float32Array(G * G * MOST), info = new Float32Array(G * G * 6), cols = new Float32Array(G * G * 6), mine = [0, 0, 0], tmp = { a: new Float32Array(ROOM * 4), b: new Float32Array(ROOM * 4), c: new Uint8Array(ROOM * 4), d: new Uint8Array(ROOM * 4), g: new Uint8Array(ROOM) }, rock = [0, 0, 0];
  const pack = (v) => Math.round(255 * Math.sqrt(clamp(v, 0, 1)));   // colours are stored as square roots, so dark ones keep their steps
  function read(tx, ty) {                                             // the country at the tile's points, 2 m apart; false when nothing grows on it at all
    let any = 0;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const p = j * G + i, x = tx * PLANT_TILE_M + (i + 0.5) * 2, y = ty * PLANT_TILE_M + (j + 0.5) * 2, list = sets[p]; list.length = 0; let sum = 0; const turf = 1.16 * st(-0.62, -0.2, 0.7 * noise2(x / 2.7, y / 2.7, 664) + 0.5 * noise2(x / 6.3, y / 6.3, 665));   // grass leaves bare spots a step or two wide
      const add = (e, w) => { if (w <= 0 || list.length >= MOST) return; const q = e.drift ? 7.5 * st(0.26, 0.5, noise2(x / e.drift, y / e.drift, e.seed) + 0.12 * noise2(x / 2.3, y / 2.3, e.seed + 7)) : e.patch ? 2.1 * st(-0.12, 0.42, noise2(x / e.patch, y / e.patch, e.seed)) : 1; if (q <= 0) return; sum += e.per * w * q * (e.grassy ? turf : 1); cum[p * MOST + list.length] = sum; list.push(e); };
      if (!land.inside(x, y, 1) || rockOff(x, y, true) < -0.9) continue;   // nothing grows inside a formation
      const w = land.water(x, y), k = land.kind(x, y), hill = land.slope(x, y), s = hill.tan, z = land.height(x, y), snow = k.snow, dry = 1 - k.rock, poor = (k.id === 'cinder' ? 1 : BARE[k.geology] ?? 1) * dry * st(1.15, 0.7, s) * (z < 0.9 && s < 0.1 ? 0.15 : 1), T = clamp(k.trees * 1.1, 0, 1), bury = (e) => 1 - snow * e.bury;
      const q = BIOMES[k.id] ?? BIOMES.gold_grass, v = 0.5 + 0.5 * noise2(x / 9, y / 9, 660); if (cover) own(cover.albedo, sample(x, y) * 4, mine); else for (let c = 0; c < 3; c++) mine[c] = lin(q.a[c] + (q.b[c] - q.a[c]) * v); for (let c = 0; c < 3; c++) cols[p * 6 + c] = mine[c]; stoneAt(k, x, y, rock); cols[p * 6 + 3] = rock[0]; cols[p * 6 + 4] = rock[1]; cols[p * 6 + 5] = rock[2];
      info[p * 6] = snow; info[p * 6 + 1] = s; info[p * 6 + 2] = hill.x; info[p * 6 + 3] = hill.y;
      if (!w && !k.ice) {
        for (const e of plantsOf(k)) add(e, e.stony ? (0.5 + 1.6 * k.rock) * bury(e) * st(0.95, 0.55, s) : poor * bury(e) * (1 - 0.8 * T));
        if (T > 0.1) for (const e of FLOORS[k.tree] ?? FLOORS.leaf) add(e, st(0.08, 0.5, T) * Math.max(T, 0.5) * poor * bury(e));   // not under a few lone trees
        if (z < 4.5 && s < 0.3) { const near = [10, 24].some((d) => [[d, 0], [-d, 0], [0, d], [0, -d]].some(([a, b]) => land.water(x + a, y + b)?.kind === 3)); if (near) { add(LOG, 1); if (z < 2.2) add(KELP, 1); } }
      } else if (k.ice) { const ice = SETS.blue_ice; add(ice[0], 0.25); add(ice[1], 0.8); }
      // reeds stand on both sides of a lake's edge, brown where it freezes
      const edge = w ? w.kind === 1 && w.depth < 0.7 || w.frozen : true;
      if (edge && s < 0.4 && k.mean > -15) { let lake = 0, land4 = 0; for (const [a, b] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) { const m = land.water(x + a, y + b); if (m?.kind === 1) lake = m.level; else if (!m) land4 = 1; } if (w ? land4 && w.kind === 1 : lake && z < lake + 0.8) { const e = k.mean < -1 ? REED_DEAD : REED; add(e, 1); } }
      info[p * 6 + 4] = sum; any += sum;
    }
    return any > 0;
  }
  // out: { a, b, c, d } typed arrays of 4 numbers for each thing, and `ends`: how many lie in the first 1, 2 .. RANKS groups
  // a: x, height, -y, turn. b: height scale, width scale, shape row, rank. c: root colour + snow. d: tip colour + how much it sways.
  function plants(tx, ty, out) {
    out.ends.fill(0); if (!read(tx, ty)) return 0; const { a: A, b: B, c: C, d: D, g: K } = tmp, x0 = tx * PLANT_TILE_M, y0 = ty * PLANT_TILE_M; let m = 0;
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
      const cx = tx * CELLS + i, cy = ty * CELLS + j, h0 = hash(cx, cy, 51), h1 = hash(cx, cy, 52), h2 = hash(cx, cy, 53), x = x0 + (i + h1) * SQ, y = y0 + (j + h2) * SQ;
      const p = clamp((y - y0) / 2 + (h1 - 0.5) * 0.9 | 0, 0, G - 1) * G + clamp((x - x0) / 2 + (h2 - 0.5) * 0.9 | 0, 0, G - 1), list = sets[p], all = info[p * 6 + 4]; if (!list.length) continue;
      const pick = h0 / (SQ * SQ) * Math.max(1, all * SQ * SQ); if (pick >= all) continue; let e = 0; while (e < list.length - 1 && cum[p * MOST + e] <= pick) e++;
      const q = list[e], h3 = hash(cx, cy, 54), h4 = hash(cx, cy, 55), h5 = hash(cx, cy, 56), snow = info[p * 6], slope = info[p * 6 + 1]; if (rail(x, y) < 2.6 || standing(x, y) < 0.4) continue; const path = trail(x, y); if (path < -0.05 && h4 < 0.97) continue;
      const lush = q.grassy ? (q.shape === 'straw' ? 0.85 : 0.5) + (q.shape === 'straw' ? 0.4 : 0.95) * st(-0.55, 0.6, 0.65 * noise2(x / 3.1, y / 3.1, 662) + 0.5 * noise2(x / 6.4, y / 6.4, 663)) : 1, H = q.h * lush * (1 - 0.5 * q.spread + q.spread * h3 * (q.stony ? h4 * 1.6 : 1)),   // grass stands higher here, lower there, in patches of 2 to 6 m
         tall = q.shape === 'log' ? 1 : 0.85 + 0.35 * h4, k = m * 4, trod = path < 0.6 ? st(0.15 + 0.5 * Math.min(H, 0.8), -0.05, path) : 0; if (h4 < 0.97 * trod || path < CLEAR.trail && (q.shape === 'sapling' || q.shape === 'log' || q.stony && H > 0.15)) continue; A[k] = x; A[k + 1] = land.height(x, y) - 0.02 - H * (q.stony ? 0.24 + 0.16 * snow : 0.05) - Math.min(0.12, slope * H * 0.1) - snow * 0.05; A[k + 2] = -y; A[k + 3] = q.shape === 'straw' ? 0.9 + 1.1 * (h5 - 0.5) + 0.7 * noise2(x / 38, y / 38, 666) : h5 * 6.2831853;   // straw lies the way the winter storms left it
      B[k] = H * (1 - 0.45 * trod); B[k + 1] = H * tall * (1 - 0.3 * trod);   // on a path hardly anything, and that low; the wider a plant, the further from it
      const lie = q.shape === 'sapling' ? 0.2 : 1; B[k + 2] = packShape(q.row + (q.kinds ? q.kinds[(hash(cx, cy, 57) * q.kinds.length) | 0] : Math.min(q.vars - 1, (hash(cx, cy, 57) * q.vars) | 0)), info[p * 6 + 2] * lie, info[p * 6 + 3] * lie); const rank = hash(cx, cy, 58), g6 = p * 6; B[k + 3] = packRank(rank, cols[g6], cols[g6 + 1], cols[g6 + 2]);
      const l = 0.8 + 0.4 * h3 + 0.12 * noise2(x / 5, y / 5, 661), warm = (h4 - 0.5) * 0.16;
      for (let c = 0; c < 3; c++) { const ground = cols[p * 6 + (q.stony ? 3 : 0) + c], f = l * (c === 0 ? 1 + warm : c === 2 ? 1 - warm : 1); C[k + c] = pack((q.root ? q.root[c] : ground * (q.stony ? 0.8 : 0.72)) * f); D[k + c] = pack((q.tip ? q.tip[c] : ground * 1.12) * f); }
      C[k + 3] = Math.round(255 * snow * (q.bury < 0.1 ? 0.3 : 1)); D[k + 3] = q.shape === 'sapling' ? 200 : q.stony ? 100 : q.shape === 'log' || q.shape === 'twig' || q.shape === 'litter' || q.shape === 'shard' || q.shape === 'cushion' || q.shape === 'lichen' ? 0 : 255; K[m] = Math.min(RANKS - 1, rank * RANKS | 0); out.ends[K[m]]++; m++;
    }
    const at = new Uint16Array(RANKS); for (let r = 1; r < RANKS; r++) at[r] = at[r - 1] + out.ends[r - 1];
    for (let i = 0; i < m; i++) { const t = at[K[i]]++ * 4, k = i * 4; for (let c = 0; c < 4; c++) { out.a[t + c] = A[k + c]; out.b[t + c] = B[k + c]; out.c[t + c] = C[k + c]; out.d[t + c] = D[k + c]; } }
    for (let r = 1; r < RANKS; r++) out.ends[r] += out.ends[r - 1];
    return m;
  }

  // BIG STONES of one 96 m tile: at the foot of cliffs, on bare rock, beside rivers, and now and then in the open
  const Q = 8, NQ = STONE_TILE_M / Q;
  function stone(ix, iy, o) {
    const x = (ix + 0.5 + (hash(ix, iy, 71) - 0.5) * 0.9) * Q, y = (iy + 0.5 + (hash(ix, iy, 72) - 0.5) * 0.9) * Q; if (!land.inside(x, y, 6)) return false;
    const s = land.slope(x, y); if (s.tan > 0.85) return false; const luck = hash(ix, iy, 73); if (luck > 0.62) return false;
    let steep = 0; if (s.tan > 0.04) for (const d of [12, 26]) { const u = land.slope(x + s.x / s.tan * d, y + s.y / s.tan * d).tan; if (u > steep) steep = u; }
    const foot = 0.6 * st(0.85, 1.35, steep) * st(0.85, 0.5, s.tan), i = sample(x, y); if (!foot && luck > 0.34) return false;
    const k = land.kind(x, y), w = W.waterKind[i], by = river(x, y); if (w && (w !== 2 || W.waterLevel[i] - land.height(x, y) > 0.5)) return false;
    const p = Math.max(foot * (0.55 + 0.6 * noise2(x / 30, y / 30, 671)), 0.34 * st(0.2, 0.85, k.rock) * st(0.85, 0.55, s.tan), by < 5 ? 0.16 : 0, k.ice ? 0.012 : (BOULDERS[k.id] ?? 0.008) * (1 - 0.6 * k.trees) * (0.4 + 1.6 * st(-0.1, 0.5, noise2(x / 60, y / 60, 672))));
    if (luck >= p || siteGap(x, y) < 8 || markOff(x, y) < 1 || rockOff(x, y) < 2.6 || rail(x, y) < 7 || standing(x, y) < 4 || (home && Math.abs(x - home.x) < 14 && Math.abs(y - home.y) < 14)) return false;
    const a = hash(ix, iy, 74), b = hash(ix, iy, 75), big = foot > 0.15 ? 1.5 : by < 5 ? 0.5 : 1; o.size = (0.4 + 2.3 * a * a * a) * big; o.x = x; o.y = y; o.w = 0.85 + 0.6 * b; o.h = 0.6 + 0.45 * hash(ix, iy, 76); o.yaw = hash(ix, iy, 77) * 6.2831853; o.shape = Math.min(STONE_SHAPES - 1, hash(ix, iy, 78) * STONE_SHAPES | 0); o.rank = hash(ix, iy, 79);
    stoneAt(k, x, y, rock); const l = 0.72 + 0.45 * hash(ix, iy, 80); o.r = rock[0] * l; o.g = rock[1] * l; o.b = rock[2] * l; o.snow = Math.max(k.snow, 0.7 * st(-6, -13, k.mean)); o.moss = st(0.35, 0.7, k.wet) * st(-9, -2, k.mean) * 0.8; o.gx = s.x; o.gy = s.y; if (trail(x, y) < CLEAR.trail + 0.5 * o.size * o.w) return false; const z = land.height(x, y), wet = land.water(x, y); if (wet && wet.level - z > 0.35 * o.size * o.h) return false;   // a stone in a stream stands out of it
    let drop = 0; for (let e = 0; e < 6; e++) { const g = e * 1.0472, dx = Math.cos(g) * o.size * o.w * 0.75, dy = Math.sin(g) * o.size * o.w * 0.75; drop = Math.max(drop, z + s.x * dx + s.y * dy - land.height(x + dx, y + dy)); }
    const tall = o.size * o.h; o.z = z - tall * Math.min(0.62, 0.33 + 0.1 * s.tan + 0.12 * o.snow + drop / tall); return true;   // sunk to where it is widest, or its round underside shows; on uneven ground down to the lowest under its edge
  }
  const S0 = {};
  function stones(tx, ty, out) {                                      // same layout as plants(); c: colour + snow, d: moss
    out.ends.fill(0); let m = 0;
    for (let j = 0; j < NQ; j++) for (let i = 0; i < NQ; i++) if (stone(tx * NQ + i, ty * NQ + j, S0)) {
      const o = S0, k = m++ * 4; out.a[k] = o.x; out.a[k + 1] = o.z; out.a[k + 2] = -o.y; out.a[k + 3] = o.yaw; out.b[k] = o.size * o.h; out.b[k + 1] = o.size * o.w; out.b[k + 2] = packShape(o.shape, o.gx, o.gy); out.b[k + 3] = o.rank;
      out.c[k] = pack(o.r); out.c[k + 1] = pack(o.g); out.c[k + 2] = pack(o.b); out.c[k + 3] = 255 * o.snow; out.d[k] = 255 * o.moss; out.d[k + 1] = 0; out.d[k + 2] = 0; out.d[k + 3] = 0;
    }
    out.ends.fill(m); return m;
  }
  // Trunks and boulders within reach of a place, as the boxes body.js knows: { x, y, z0, z1, hx, hy, heading }. Bushes give
  // way. The boxes in the list are used again, so ask with the same list as the walker moves on. Each box turns a corner to the
  // place (5 degrees off, so that nobody walks squarely into its edge): he slides past on one side or the other. Corner to corner
  // a trunk's box is at most the trunk and 0.1 m.
  function solids(x, y, reach, list = []) {
    let m = 0; const put = (bx, by, z0, z1, half) => { const b = list[m] ?? (list[m] = {}); m++; b.x = bx; b.y = by; b.z0 = z0; b.z1 = z1; b.hx = b.hy = half; b.heading = Math.atan2(x - bx, y - by) * 57.29578 + 50; }, near = (o) => Math.abs(o.x - x) <= reach && Math.abs(o.y - y) <= reach, i0 = (v, size) => Math.floor((v - reach) / size), i1 = (v, size) => Math.floor((v + reach) / size) + 1;
    trees(i0(x, TREE_CELL_M), i0(y, TREE_CELL_M), i1(x, TREE_CELL_M), i1(y, TREE_CELL_M), (o) => { const r = STEM[TREE_KINDS[o.kind]]; if (r && near(o)) put(o.x, o.y, o.z - 1, o.z + o.h, (r * o.h * o.w + 0.05) * 0.7071); });
    for (let iy = i0(y, Q); iy < i1(y, Q); iy++) for (let ix = i0(x, Q); ix < i1(x, Q); ix++) if (stone(ix, iy, S0) && S0.size * S0.h > 0.55 && near(S0)) put(S0.x, S0.y, S0.z - 1, S0.z + S0.size * S0.h * 0.9, S0.size * S0.w * 0.6);
    list.length = m; return list;
  }
  return { solids, tree, trees, plants, stone, stones, clear, chance, rail, river, trail, siteGap, standing, rockOff };
}

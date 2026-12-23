// Trees, plants and stones of the walk: the same place gives the same things, they keep off where they must, and there are as
// many as the tables say. The distances are measured here with other code than the scatter's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { buildCover } from '../src/walk/cover.js';
import { createLand } from '../src/walk/land.js';
import { createLight } from '../src/walk/light.js';
import { BIOMES, TREES } from '../src/colour.js';
import { nearestOnLine, siteDistance } from '../src/geometry.js';
import { hash } from '../src/gen/noise.js';
import { createScatter, plantsOf, packRank, PLANTS, PLANT_SHAPES, SHAPE_ROW, rowOf, TREE_CELL_M, PLANT_TILE_M, TREE_KINDS, VARIANTS, RANKS, STEM, HEIGHT_M } from '../src/walk/scatter.js';
import { builtGround } from '../src/walk/rides.js';
import { treeShapes, plantShapes, stoneShapes, facing, packFoot, CORNER, LITE, PLANT_TRIS, STONE_TRIS } from '../src/walk/trees.js';

const L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url))), W = generate(L, { step: 4 }), land = createLand(L, W, buildCover(L, W)), scatter = createScatter(land);
const line = (o) => [o.x, o.y, o.z, o.kind, o.variant, o.h, o.w, o.yaw, o.leanX, o.leanY, o.r, o.g, o.b, o.snow, o.wood, o.rank].join(' ');
const TILE = PLANT_TILE_M, MOST = 4 * TILE * TILE, tile = (n = MOST) => ({ a: new Float32Array(n * 4), b: new Float32Array(n * 4), c: new Uint8Array(n * 4), d: new Uint8Array(n * 4), ends: new Uint16Array(RANKS) });
// 2,000 different 128 m chunks (16 x 16 squares), by hashed order
const chunks = []; { const all = []; for (let j = -31; j < 31; j++) for (let i = -31; i < 31; i++) all.push([hash(i, j, 9), i * 16, j * 16]); all.sort((a, b) => a[0] - b[0]); for (const [, i, j] of all.slice(0, 2000)) chunks.push([i, j]); }

test('the same place gives the same trees, whatever is built first', () => {
  const x0 = -368, y0 = 256, S = 64, whole = []; scatter.trees(x0, y0, x0 + S, y0 + S, (o) => whole.push(line(o))); assert.ok(whole.length > 300, `${whole.length} trees`);
  const parts = []; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) parts.push([hash(i, j, 3), i * 8, j * 8]); parts.sort((a, b) => a[0] - b[0]);
  const other = createScatter(land), pieces = []; for (const [, i, j] of parts) { other.trees(x0 + i, y0 + j, x0 + i + 8, y0 + j + 8, (o) => pieces.push(line(o))); other.plants(i, j, tile()); }
  assert.deepEqual(pieces.sort(), whole.sort());
});
test('the same place gives the same ground plants and stones', () => {
  const a = tile(), b = tile(), other = createScatter(land); let any = 0;
  for (const [x, y] of [[-2740, 2280], [-300, 60], [-2200, -500], [1500, 850]]) { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), n = scatter.plants(tx, ty, a); other.plants(tx + 3, ty - 5, b); assert.equal(other.plants(tx, ty, b), n); any += n; for (const k of ['a', 'b', 'c', 'd']) assert.deepEqual(b[k].subarray(0, n * 4), a[k].subarray(0, n * 4)); assert.deepEqual(b.ends, a.ends); assert.equal(a.ends[RANKS - 1], n); assert.ok(n <= MOST); const m = scatter.stones(tx >> 3, ty >> 3, a); assert.equal(other.stones(tx >> 3, ty >> 3, b), m); assert.deepEqual(b.a.subarray(0, m * 4), a.a.subarray(0, m * 4)); }
  assert.ok(any > 1000, `${any} plants on four tiles`);
});

const boxed = (pts, half, gap) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const out = []; for (let i = 0; i + 1 < pts.length; i += 12) { const p = pts.slice(i, i + 13); x0 = Math.min(...p.map((q) => q[0])) - half - gap; x1 = Math.max(...p.map((q) => q[0])) + half + gap; y0 = Math.min(...p.map((q) => q[1])) - half - gap; y1 = Math.max(...p.map((q) => q[1])) + half + gap; out.push({ p, x0, x1, y0, y1 }); } return (x, y) => { let d = Infinity; for (const b of out) if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) d = Math.min(d, nearestOnLine(b.p, x, y).d - half); return d; }; };
const rails = W.geometry.routes.filter((r) => r.kind === 'rail').map((r) => boxed(r.line, 0, 12)), rivers = W.geometry.rivers.map((r) => boxed(r.points, r.width / 2, 12)), station = L.sites.find((s) => s.id === 'station');
test('trees and big stones keep off slopes, ice, water, sites, railways, rivers and the hut', () => {
  let n = 0, stones = 0; const why = {}, bad = (k, o) => { why[k] ??= []; why[k].push([Math.round(o.x), Math.round(o.y)]); }, S = {};
  for (const [i, j] of chunks) {
    scatter.trees(i, j, i + 16, j + 16, (o) => {
      n++; const e = 0.5, gx = (land.base(o.x + e, o.y) - land.base(o.x - e, o.y)) / (2 * e), gy = (land.base(o.x, o.y + e) - land.base(o.x, o.y - e)) / (2 * e);
      if (Math.sqrt(gx * gx + gy * gy) > Math.tan(40 * Math.PI / 180)) bad('slope', o); if (land.water(o.x, o.y)) bad('water', o); if (land.kind(o.x, o.y).ice) bad('ice', o);
      for (const s of L.sites) if (siteDistance(s, o.x, o.y) < 15) bad('site', o); for (const f of rails) if (f(o.x, o.y) < 7) bad('rail', o); for (const f of rivers) if (f(o.x, o.y) < 5) bad('river', o);
      if (Math.abs(o.x - station.x) < 9 && Math.abs(o.y - station.y) < 9) bad('hut', o); if (Math.abs(o.x) > 4032 || Math.abs(o.y) > 4032) bad('map', o);
      const H = HEIGHT_M[TREE_KINDS[o.kind]]; if (o.h < H[0] || o.h > H[1]) bad('height', o); if (o.z > land.height(o.x, o.y)) bad('floats', o);
    });
    for (let a = i; a < i + 16; a++) for (let b = j; b < j + 16; b++) if (scatter.stone(a, b, S)) { stones++; for (const s of L.sites) if (siteDistance(s, S.x, S.y) < 8) bad('stone on a site', S); for (const f of rails) if (f(S.x, S.y) < 7) bad('stone on a railway', S); if (S.z > land.height(S.x, S.y)) bad('stone floats', S); }
  }
  assert.deepEqual(why, {}); assert.ok(n > 10000, `${n} trees looked at`); assert.ok(stones > 2000, `${stones} stones looked at`);
});
test('woods are as thick as the country says', () => {
  const by = {}; let thick = 0, inThick = 0;                          // by how thick the country says, in tenths; ground a tree can't stand on left out
  for (const [i, j] of chunks) for (let a = i; a < i + 16; a++) for (let b = j; b < j + 16; b++) {
    const x = (a + 0.5) * 8, y = (b + 0.5) * 8, T = land.kind(x, y).trees; if (T < 0.02 || !scatter.clear(x, y)) continue; const has = scatter.tree(a, b, {}) ? 1 : 0, k = Math.min(9, Math.floor(T * 10)), q = by[k] ??= { squares: 0, want: 0, got: 0 }; q.squares++; q.want += T; q.got += has; if (T > 0.9) { thick++; inThick += has; }
  }
  const each = thick * 64 / inThick; assert.ok(each > 60 && each < 100, `one tree on ${each.toFixed(0)} m2 in thick woods`);
  for (const [k, q] of Object.entries(by)) if (q.want > 60) assert.ok(q.got / q.want > 0.7 && q.got / q.want < 1.35, `where ${k} tenths are wooded: ${q.got} trees for ${q.want.toFixed(0)} asked`);
});
test('each kind of country has its own ground plants, about as many as its table says', () => {
  const name = []; for (const [id, r] of Object.entries(SHAPE_ROW)) for (let v = 0; v < PLANT_SHAPES[id]; v++) name[r + v] = id;
  const got = {}, o = tile(); let tiles = 0;
  for (const [i, j] of chunks) { const tx = Math.floor((i * 8 + 50) / TILE), ty = Math.floor((j * 8 + 40) / TILE), X = tx * TILE, Y = ty * TILE, k = land.kind(X + TILE / 2, Y + TILE / 2); if (k.snow > 0.05 || k.rock > 0.05 || k.trees > 0.05 || k.geology || k.ice) continue; let same = true; for (const [a, b] of [[1, 1], [TILE - 1, 1], [1, TILE - 1], [TILE - 1, TILE - 1], [TILE / 2, 1], [1, TILE / 2]]) { const q = land.kind(X + a, Y + b); if (q.id !== k.id || q.snow > 0.05 || q.trees > 0.05 || q.geology || land.water(X + a, Y + b) || land.slope(X + a, Y + b).tan > 0.5) same = false; } if (!same || !PLANTS[k.id]) continue; tiles++; const n = scatter.plants(tx, ty, o), g = got[k.id] ??= { tiles: 0, n: 0, of: {} }; g.tiles++; g.n += n; for (let m = 0; m < n; m++) { const id = name[rowOf(o.b[m * 4 + 2])]; g.of[id] = (g.of[id] ?? 0) + 1; } }
  assert.ok(tiles > 100, `${tiles} plain tiles`); let kinds = 0;
  for (const [id, g] of Object.entries(got)) { if (g.tiles < 6) continue; kinds++; const want = Math.min(400, PLANTS[id].reduce((t, e) => t + e[1] * (e[0] === 'stone' ? 0.5 : 1), 0)), is = g.n / g.tiles / (TILE * TILE / 100); assert.ok(is > want * 0.55 && is < want * 1.5, `${id}: ${is.toFixed(0)} things on 100 m2, the table says ${want}`); assert.ok(g.of[PLANTS[id][0][0]] > 0, `${id} has its first plant`); }
  assert.ok(kinds >= 6, `${kinds} kinds measured`);
});
test('a kind of country the table does not know still gets plants', () => {
  for (const id of Object.keys(BIOMES)) assert.ok(plantsOf({ id, mean: 0, wet: 0.5, snow: 0 }).length > 0, id);
  const list = plantsOf({ id: 'a_kind_from_tomorrow', mean: 11, wet: 0.2, snow: 0 }); assert.ok(list.some((e) => e.shape === 'tall' || e.shape === 'grass'));
});
test('shapes: sound numbers, few triangles, and each tree fits into the box its picture is taken of', () => {
  const s = treeShapes(), ok = (v) => v.every(Number.isFinite), size = CORNER * 3; assert.equal(s.rows, TREE_KINDS.length * VARIANTS);
  for (let r = 0; r < s.rows; r++) {
    const id = TREE_KINDS[Math.floor(r / VARIANTS)], v = s.near[r], [wide, low, high, form] = s.box[r], T = TREES[id]; assert.ok(ok(v) && ok(s.box[r]) && ok(s.tone[r]) && ok(s.bark[r]), id); assert.ok(v.length / size < 1300, `${id}: ${v.length / size} triangles`);
    let top = 0, foot = 0, out = 0; for (let i = 0; i < v.length; i += CORNER) { top = Math.max(top, v[i + 1]); foot = Math.min(foot, v[i + 1]); out = Math.max(out, Math.hypot(v[i], v[i + 2])); } const mat = id === 'juniper' && r % VARIANTS === 2; assert.ok(top > (mat ? 0.25 : 0.7) && top < (mat ? 0.5 : 1.2) && foot < 0, `${id} is ${top.toFixed(2)} high and starts at ${foot.toFixed(2)}`);
    assert.ok(out <= wide + 1e-6 && top <= high + 1e-6 && low < -0.03, `${id}: ${out.toFixed(2)} wide in a box of ${wide.toFixed(2)}`); assert.equal(form, STEM[id] ? T.round ? 1 : 0 : 2); T.c.forEach((c, i) => assert.ok(s.tone[r][i] > 0.35 * c && s.tone[r][i] < 1.6 * c, `${id}: colour ${i} is ${s.tone[r][i].toFixed(3)}, the country says ${c}`));
  }
  const p = plantShapes(), q = stoneShapes(); assert.ok(ok(p.data) && ok(q.data)); assert.equal(p.rows, Object.values(PLANT_SHAPES).reduce((a, b) => a + b, 0)); assert.ok(p.rows <= 64, 'a row has six bits'); assert.equal(p.data.length, p.rows * PLANT_TRIS * size); assert.equal(q.data.length, q.rows * STONE_TRIS * size);
  for (let i = 0; i < q.data.length; i += CORNER) { const face = Math.floor(q.data[i + 3] / 32 + 0.001); if (q.data[i + 7] || q.data[i + 5]) assert.ok(face >= 1 && face <= 3, `a stone's face looks ${face}`); }
  for (let k = 1; k <= 62; k++) assert.ok(Math.abs(Math.hypot(...facing(k)) - 1) < 1e-9);
});
test('woods are not a fence: young trees and giants side by side, some squares thick, some thin', () => {
  let uneven = 0, woods = 0; const H = [];
  for (const [i, j] of chunks) { let T = 0; for (const [a, b] of [[2, 2], [13, 2], [2, 13], [13, 13], [8, 8]]) T += land.kind((i + a) * 8, (j + b) * 8).trees / 5; if (T < 0.6) continue; const h = [], n = new Array(16).fill(0); scatter.trees(i, j, i + 16, j + 16, (o) => { if (!STEM[TREE_KINDS[o.kind]]) return; h.push(o.h); n[(Math.floor(o.x / 32) - i / 4) + 4 * (Math.floor(o.y / 32) - j / 4)]++; }); if (h.length < 48) continue; woods++; h.sort((a, b) => a - b); H.push(h[Math.floor(h.length * 0.9)] / h[Math.floor(h.length * 0.1)]); if (Math.max(...n) > 1.6 * Math.max(1, Math.min(...n))) uneven++; }
  H.sort((a, b) => a - b); assert.ok(woods > 20, `${woods} woods`); assert.ok(H[H.length >> 1] > 1.9, `a tall tree is ${H[H.length >> 1].toFixed(2)} times a small one`); assert.ok(uneven > woods * 0.8, `${uneven} of ${woods} woods have thick and thin places`);
});
test('trodden paths stay open: no trees, saplings or bigger stones beside them, hardly a plant on them', () => {
  const paths = L.trails ?? [], o = tile(), S = {}; if (!paths.length) return; let on = 0, over = 0, near = 0, plants = 0;
  for (const p of paths) for (let i = 0; i < p.points.length; i += 2) {
    const [x, y] = p.points[i], line1 = [].concat(p.points.slice(Math.max(0, i - 6), i + 7)), off = (a, b) => nearestOnLine(line1, a, b).d - p.width_m / 2;
    scatter.trees(Math.floor(x / 8) - 1, Math.floor(y / 8) - 1, Math.floor(x / 8) + 2, Math.floor(y / 8) + 2, (t) => { if (off(t.x, t.y) < 0.79) near++; }); for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (scatter.stone(Math.floor(x / 8) + a, Math.floor(y / 8) + b, S) && off(S.x, S.y) < 0.79) near++;
    if (i % 8) continue; const n = scatter.plants(Math.floor(x / TILE), Math.floor(y / TILE), o); for (let m = 0; m < n; m++) { const d = off(o.a[m * 4], -o.a[m * 4 + 2]), row = rowOf(o.b[m * 4 + 2]), H = o.b[m * 4]; if (Math.hypot(o.a[m * 4] - x, -o.a[m * 4 + 2] - y) > 12) continue; if (d < 0) on++; else if (d < 3) plants++; if (H > 0.25 && d < 0.3 * H) over++; if (d < 0.79 && (row === SHAPE_ROW.sapling || (row >= SHAPE_ROW.stone && row < SHAPE_ROW.stone + PLANT_SHAPES.stone && H > 0.151))) near++; }
  }
  assert.equal(near, 0, 'things in the way'); assert.ok(plants > 100 && on < plants * 0.12 && over < plants * 0.03, `${on} plants on the paths, ${over} high ones hanging over them, ${plants} beside them`);
});
test('in the thickest wood: under 175 draw calls, 480,000 triangles and 1.5 ms of work a frame', async () => {
  const THREE = await import('../vendor/three.module.js'), { create } = await import('../src/walk/plants.js'); let best = null, most = 0;
  for (const [i, j] of chunks) { let n = 0; scatter.trees(i, j, i + 16, j + 16, () => n++); if (n > most) { most = n; best = [i * 8 + 64, j * 8 + 64]; } }
  const camera = new THREE.PerspectiveCamera(62, 1.6, 0.1, 40000), s = { x: best[0], y: best[1], z: land.height(...best), eye: 1.7, yaw: 0, pitch: 0 }; camera.rotation.order = 'YXZ';
  const part = create({ land, light: createLight(), state: s, camera, bus: { on: () => () => {} } }); for (let i = 0; i < 4000 && !part.settled(); i++) part.update(s); assert.ok(part.settled());
  let calls = 0, tris = 0; for (s.yaw = 0; s.yaw < 360; s.yaw += 30) {
    part.update(s); camera.position.set(s.x, s.z + s.eye, -s.y); camera.rotation.set(0, -s.yaw * Math.PI / 180, 0); camera.updateMatrixWorld(); let c = 0, t = 0;
    for (const [near, far] of [[26, 40000], [0.08, 26.5]]) { camera.near = near; camera.far = far; camera.updateProjectionMatrix(); const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); for (const m of part.object.children) { if (!m.visible || (far < 100 && m.layers.mask === 2)) continue; m.onBeforeRender(null, null, camera); const g = m.geometry; if (!g.instanceCount || (m.frustumCulled && !view.intersectsSphere(g.boundingSphere))) continue; c++; t += Math.min((g.index ?? g.attributes.position).count, g.drawRange.count) / 3 * g.instanceCount; } }
    calls = Math.max(calls, c); tris = Math.max(tris, t);
  }
  assert.ok(calls < 175, `${calls} draw calls`); assert.ok(tris < 480e3, `${Math.round(tris)} triangles`);
  const T = []; for (let i = 0; i < 1200; i++) { s.x += 0.13 * Math.sin(i / 200); s.y += 0.13 * Math.cos(i / 200); s.z = land.height(s.x, s.y); s.yaw += 0.2; const a = performance.now(); part.update(s); T.push(performance.now() - a); } T.sort((a, b) => a - b); assert.ok(T[1140] < 1.5, `19 frames of 20 take under ${T[1140].toFixed(2)} ms`); part.dispose();
});

test('trunks and boulders as solid boxes: every trunk near a place, none far away, the same list used again', () => {
  const list = []; let most = 0, seen = 0;
  for (let i = 0; i < 200; i++) {
    const x = (hash(i, 1, 991) - 0.5) * 7600, y = (hash(i, 2, 991) - 0.5) * 7600, R = 12, want = []; scatter.solids(x, y, R, list);
    scatter.trees(Math.floor((x - 30) / TREE_CELL_M), Math.floor((y - 30) / TREE_CELL_M), Math.ceil((x + 30) / TREE_CELL_M), Math.ceil((y + 30) / TREE_CELL_M), (o) => { if (!['dwarf', 'juniper'].includes(TREE_KINDS[o.kind]) && Math.abs(o.x - x) <= R && Math.abs(o.y - y) <= R) want.push(o.x); });
    for (const tx of want) assert.ok(list.some((b) => b.x === tx), 'a trunk is missing');
    for (const b of list) { assert.ok(Math.abs(b.x - x) <= R && Math.abs(b.y - y) <= R && b.z1 > b.z0 + 1 && b.hx > 0.02 && b.hx < 5 && Number.isFinite(b.heading), JSON.stringify(b)); assert.ok(b.z0 < land.height(b.x, b.y) && b.z1 > land.height(b.x, b.y)); }
    most = Math.max(most, list.length); seen += list.length;
  }
  assert.ok(seen > 100 && most < 40, `${seen} boxes seen, at most ${most} at once`);
});
test('a trunk\'s box turns a corner to the walker and is no wider than the trunk and 0.1 m', () => {
  let n = 0;
  for (let i = 0; i < 300; i++) {
    const x = (hash(i, 3, 991) - 0.5) * 7600, y = (hash(i, 4, 991) - 0.5) * 7600, trees = new Map(), list = scatter.solids(x, y, 12, []);
    scatter.trees(Math.floor((x - 30) / TREE_CELL_M), Math.floor((y - 30) / TREE_CELL_M), Math.ceil((x + 30) / TREE_CELL_M), Math.ceil((y + 30) / TREE_CELL_M), (o) => trees.set(o.x, 2 * (STEM[TREE_KINDS[o.kind]] ?? 0) * o.h * o.w));
    for (const b of list) { const to = Math.atan2(x - b.x, y - b.y) * 180 / Math.PI, off = ((b.heading - to) % 90 + 90) % 90; assert.ok(Math.abs(off - 45) < 6, `${off.toFixed(1)} degrees between a side and the walker`); if (trees.has(b.x)) { n++; const corner = 2 * Math.hypot(b.hx, b.hy); assert.ok(corner <= trees.get(b.x) + 0.1001 && corner > trees.get(b.x), `box ${corner.toFixed(2)} m from corner to corner, trunk ${trees.get(b.x).toFixed(2)} m`); } }
  }
  assert.ok(n > 60, `${n} trunks looked at`);
});
test('trees stand at least 1.6 m apart, trunk to trunk, so nobody is shut in', () => {
  let least = 1e9, n = 0;
  for (const [i, j] of chunks.slice(0, 700)) { const at = new Map(); for (let b = j; b < j + 16; b++) for (let a = i; a < i + 16; a++) { const o = {}; if (!scatter.tree(a, b, o)) continue; n++; const r = (STEM[TREE_KINDS[o.kind]] ?? 0) * o.h * o.w; for (const [p, q] of [[-1, 0], [-1, -1], [0, -1], [1, -1]]) { const t = at.get((a + p) * 1e5 + b + q); if (t) least = Math.min(least, Math.hypot(t.x - o.x, t.y - o.y) - t.r - r); } at.set(a * 1e5 + b, { x: o.x, y: o.y, r }); } }
  assert.ok(n > 5000, `${n} trees`); assert.ok(least >= 1.6, `${least.toFixed(2)} m of room between two trunks`);
});
test('nothing grows in buildings, on their paving or on the runway', () => {
  const built = builtGround(land), o = tile(), S = {}, places = []; let beside = 0, inside = 0, trees = 0;
  for (const s of L.sites) { const r = Math.min(s.id === 'station' ? 30 : 90, Math.max(...s.flat_m) / 2); places.push([s.x, s.y, r]); if (s.id === 'runway') for (const k of [-1200, -600, 600, 1200]) places.push([s.x + k, s.y, 60]); }
  for (const r of W.geometry.routes) if (r.kind === 'ropeway') places.push([...r.line[0], 40], [...r.line[r.line.length - 1], 40]);
  for (const [x, y, r] of places) {
    for (let ty = Math.floor((y - r) / TILE); ty <= Math.floor((y + r) / TILE); ty++) for (let tx = Math.floor((x - r) / TILE); tx <= Math.floor((x + r) / TILE); tx++) { const n = scatter.plants(tx, ty, o); for (let m = 0; m < n; m++) { const d = built(o.a[m * 4], -o.a[m * 4 + 2]); if (d < 0.39) inside++; else if (d < 3) beside++; } }
    scatter.trees(Math.floor((x - r) / 8), Math.floor((y - r) / 8), Math.ceil((x + r) / 8), Math.ceil((y + r) / 8), (t) => { if (built(t.x, t.y) < 5) trees++; });
    for (let a = Math.floor((x - r) / 8); a < (x + r) / 8; a++) for (let b = Math.floor((y - r) / 8); b < (y + r) / 8; b++) if (scatter.stone(a, b, S) && built(S.x, S.y) < 4) trees++;
  }
  assert.equal(inside, 0, 'plants inside'); assert.equal(trees, 0, 'trees or big stones against a wall'); assert.ok(beside > 100, `${beside} plants within 3 m of a wall: they do grow round the buildings`);
});
test('black ash country has broom in small groups, pale grass, lichen and two kinds of stones of its own', () => {
  const has = PLANTS.cinder.map((e) => e[0]); assert.deepEqual([...new Set(has)].sort(), ['broom', 'grass', 'lichen', 'stone']); assert.equal(has.filter((id) => id === 'stone').length, 2);
  const o = tile(), rows = Array.from({ length: PLANT_SHAPES.broom }, (_, i) => SHAPE_ROW.broom + i); let tiles = 0, none = 0, most = 0, all = 0;
  for (let i = 0; i < 9000; i++) { const x = (hash(i, 6, 5) - 0.5) * 7900, y = (hash(i, 7, 5) - 0.5) * 7900, k = land.kind(x, y); if (k.id !== 'cinder' || k.trees > 0.1 || land.slope(x, y).tan > 0.5) continue; tiles++; const n = scatter.plants(Math.floor(x / TILE), Math.floor(y / TILE), o); let c = 0; for (let m = 0; m < n; m++) if (rows.includes(rowOf(o.b[m * 4 + 2]))) c++; all += c; if (!c) none++; most = Math.max(most, c); }
  const pale = PLANTS.bleached.map((e) => e[0]); assert.ok(pale[0] === 'straw' && !pale.includes('flower'), 'bleached grass has straw and no flowers');
  assert.ok(tiles > 50, `${tiles} tiles`); assert.ok(most >= 8, `at most ${most} bushes on a tile`); assert.ok(none > tiles * 0.2 && none < tiles * 0.95, `${none} of ${tiles} tiles have none`); assert.ok(all / tiles > 0.5, `${(all / tiles).toFixed(1)} bushes a tile`);
});
test('a plant\'s rank and the colour of its ground fit in one float', () => {
  for (const [rank, ...c] of [[0, 0, 0, 0], [0.999, 1, 1, 1], [0.5, 0.2, 0.31, 0.04]]) { const v = packRank(rank, ...c), far = Math.floor(v / 256); assert.equal(Math.fround(v), v); assert.equal(v % 256, Math.floor(rank * 256)); [far % 32 / 31, Math.floor(far / 32) % 64 / 63, Math.floor(far / 2048) / 31].forEach((q, i) => assert.ok(Math.abs(q * q - c[i]) < 0.04, `${q * q} for ${c[i]}`)); }
});
// p1.w of a ground plant's corner, taken apart again as the shader does it: the place of its root, and how much snow it catches
const foot = (v) => { const at = Math.floor(v / 16); return [at % 1024 / 64 - 8, Math.floor(at / 1024) / 64 - 8, v % 16 / 15]; };
test('on a slope a plant\'s roots follow the ground and the rest of it grows upwards, all of a blade together', () => {
  for (const [x, z, snow] of [[0, 0, 0], [-1.37, 2.4, 1], [0.52, -0.03, 0.4], [-7.9, 7.9, 0.7]]) { const v = packFoot(x, z, snow), [a, b, c] = foot(v); assert.equal(Math.fround(v), v, 'does not fit in a float'); assert.ok(Math.abs(a - x) < 0.01 && Math.abs(b - z) < 0.01 && Math.abs(c - snow) < 0.04, `${a} ${b} ${c}`); }
  const p = plantShapes(), upright = ['grass', 'tall', 'plume', 'dune', 'stubble', 'heather', 'broom', 'flower', 'cotton', 'straw', 'reed'], S = CORNER * 3, H = 0.8;   // H: a slope of 39 degrees. A sapling leans as a whole, by a fifth of it. upper: the upper pieces of a bent blade, whose tip may touch the ground; half of the straw lies on it
  for (const id of upright) for (let r = SHAPE_ROW[id]; r < SHAPE_ROW[id] + PLANT_SHAPES[id]; r++) for (let t = 0; t < PLANT_TRIS; t++) {
    const i = (r * PLANT_TRIS + t) * S, c = [0, 1, 2].map((k) => { const j = i + k * CORNER, f = foot(p.data[j + 7]); return { y: p.data[j + 1], at: p.data[j], p: p.data.subarray(j, j + 3), f }; }); if (!p.data.subarray(i, i + 3).some(Boolean) && !p.data.subarray(i + CORNER, i + CORNER + 3).some(Boolean)) continue;
    const upper = [7, 8, 12, 13].includes(Math.floor(p.data[i + 3] / 2) % 16), lift = c.map((q) => H * q.f[0]), low = c.reduce((a, q, k) => c[a].y <= q.y ? a : k, 0), long = Math.max(...[[0, 1], [1, 2], [2, 0]].map(([a, b]) => Math.hypot(...c[a].p.map((v, k) => v - c[b].p[k]))));
    if (c[low].y < 0 && !upper) assert.ok(c[low].y + Math.abs(lift[low] - H * c[low].at) < 0.01, `${id}: a root ${-c[low].y.toFixed(2)} deep is ${Math.abs(lift[low] - H * c[low].at).toFixed(2)} off its ground`); assert.ok(Math.max(...lift) - Math.min(...lift) < (id === 'straw' ? 0.6 : 0.25) * long + 0.02, `${id}: a blade ${long.toFixed(2)} long is pulled apart by ${(Math.max(...lift) - Math.min(...lift)).toFixed(2)}`);
  }
});
test('from some way off half a plant is drawn: as high and nearly as wide as the whole', () => {
  const p = plantShapes(), S = CORNER * 3, size = (r, n) => { let top = 0, out = 0; for (let i = r * PLANT_TRIS * S; i < (r * PLANT_TRIS + n) * S; i += CORNER) { top = Math.max(top, p.data[i + 1]); out = Math.max(out, Math.hypot(p.data[i], p.data[i + 2])); } return [top, out]; };
  for (const [id, n] of Object.entries(PLANT_SHAPES)) for (let r = SHAPE_ROW[id]; r < SHAPE_ROW[id] + n; r++) { const [a, b] = size(r, LITE), [c, d] = size(r, PLANT_TRIS); assert.ok(a > 0.72 * c && b > 0.55 * d, `${id} ${r - SHAPE_ROW[id]}: ${a.toFixed(2)} of ${c.toFixed(2)} high, ${b.toFixed(2)} of ${d.toFixed(2)} wide`); }
});
test('a young tree stands on a stem that goes into the ground', () => {
  const p = plantShapes(), S = CORNER * 3; for (let r = SHAPE_ROW.sapling; r < SHAPE_ROW.sapling + PLANT_SHAPES.sapling; r++) { let stem = 0; for (let t = 0; t < PLANT_TRIS; t++) { const i = (r * PLANT_TRIS + t) * S, c = [0, 1, 2].map((k) => p.data.subarray(i + k * CORNER, i + k * CORNER + 3)); if (c.every((q) => Math.hypot(q[0], q[2]) < 0.09) && Math.min(...c.map((q) => q[1])) < -0.02 && Math.max(...c.map((q) => q[1])) > 0.3) stem++; } assert.ok(stem >= 2, `sapling ${r - SHAPE_ROW.sapling}: ${stem} faces of a stem`); }
});
test('a low mound carries the colour of its ground, which it melts into far off; other trees carry none', () => {
  let low = 0; const n = W.n, at = (v) => Math.min(n - 1, Math.max(0, Math.round(v / W.step)));
  for (const [i, j] of chunks) scatter.trees(i, j, i + 16, j + 16, (o) => { if (STEM[TREE_KINDS[o.kind]]) return void assert.equal(o.ground, 0); low++; const v = o.ground, k = (at(4000 - o.y) * n + at(o.x + 4000)) * 4, seen = [v % 32 / 31, Math.floor(v / 32) % 64 / 63, Math.floor(v / 2048) / 31].map((q) => q * q), light = seen[0] + seen[1] + seen[2]; assert.ok(Number.isInteger(v) && v < 65536, `${v}`); assert.ok(light > 0.02 && light < 2.8, `ground of ${seen.map((q) => q.toFixed(2))} at ${k}`); });
  assert.ok(low > 500, `${low} low mounds`);
});
test('of a flower only the kinds that the table names, in more than one shape', () => {
  const o = tile(), want = new Set(PLANTS.meadow.filter((e) => e[0] === 'flower').flatMap((e) => e[6].kinds)), seen = new Set(); for (const e of Object.values(PLANTS).flat()) if (e[6]?.kinds) for (const k of e[6].kinds) assert.ok(Number.isInteger(k) && k >= 0 && k < PLANT_SHAPES[e[0]], `${e[0]} has no kind ${k}`);
  for (const [id, table] of Object.entries(PLANTS)) { const flowers = table.filter((e) => e[0] === 'flower'); if (!flowers.length || flowers.some((e) => !e[6]?.kinds)) continue; const may = new Set(flowers.flatMap((e) => e[6].kinds)); if (id === 'meadow') assert.deepEqual(may, want);
    for (let i = 0, left = 6; i < 40000 && left; i++) { const x = (hash(i, 6, 15) - 0.5) * 7900, y = (hash(i, 7, 15) - 0.5) * 7900, tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); if (![[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]].every(([a, b]) => { const k = land.kind((tx + a) * TILE, (ty + b) * TILE); return k.id === id && !(k.trees > 0.01); })) continue; left--;
      const m = scatter.plants(tx, ty, o); for (let q = 0; q < m; q++) { const k = rowOf(o.b[q * 4 + 2]) - SHAPE_ROW.flower; if (k >= 0 && k < PLANT_SHAPES.flower) { seen.add(k); assert.ok(may.has(k), `${id} has a flower of kind ${k}`); } } } }
  assert.ok(seen.size >= 3, `only ${seen.size} kinds of flower seen`);
});
test('no tree stands on salt, nor on the flats just above the sea; a few stand at the rim of a pan', () => {
  const salty = ['salt_dome', 'salt_flat', 'dry_lake'], pans = L.geology.filter((g) => salty.includes(g.kind)); let on = 0, low = 0, rim = 0, n = 0; assert.ok(pans.length >= 3);
  for (const p of pans) { const X = p.polygon.map((q) => q[0]), Y = p.polygon.map((q) => q[1]), at = (v, m) => Math.floor((v + m) / TREE_CELL_M); scatter.trees(at(Math.min(...X), -90), at(Math.min(...Y), -90), at(Math.max(...X), 90), at(Math.max(...Y), 90), (o) => { n++; if (salty.includes(land.kind(o.x, o.y).geology)) on++; else if ([[30, 0], [-30, 0], [0, 30], [0, -30]].some(([a, b]) => salty.includes(land.kind(o.x + a, o.y + b).geology))) rim++; }); }
  for (const [i, j] of chunks) scatter.trees(i, j, i + 16, j + 16, (o) => { if (land.base(o.x, o.y) < 0.85) low++; });
  assert.equal(on, 0, 'trees on salt'); assert.equal(low, 0, 'trees on the flats behind the beaches'); assert.ok(rim > 5, `${rim} of ${n} trees round the pans stand at a rim`);
});
test('the boughs of a larch and a spruce are many small sprays: none wide, none lies across the trunk', () => {
  const s = treeShapes(), S = CORNER * 3; for (const id of ['pine', 'larch']) for (let v = 0; v < VARIANTS; v++) {
    const a = s.near[TREE_KINDS.indexOf(id) * VARIANTS + v], H = (HEIGHT_M[id][0] + HEIGHT_M[id][1]) / 2, wide = []; let across = 0, sheets = 0;
    for (let i = 0; i < a.length; i += S) { const code = Math.floor(a[i + 3] / 2) % 16, P = [0, 1, 2].map((k) => a.subarray(i + k * CORNER, i + k * CORNER + 3)), long = Math.max(...[[0, 1], [1, 2], [2, 0]].map(([p, q]) => Math.hypot(...P[p].map((c, k) => c - P[q][k])))) * H; if (code !== 3) { if (a[i + 11] < 0.3 && long > 1.2) sheets++; continue; } wide.push(Math.hypot(...P[1].map((c, k) => c - P[2][k])) * H);
      const side = [[0, 1], [1, 2], [2, 0]].map(([p, q]) => Math.sign(P[p][0] * P[q][2] - P[p][2] * P[q][0])); if (side[0] === side[1] && side[1] === side[2]) across++; }
    wide.sort((p, q) => p - q); assert.ok(wide.length > 500, `${id}: ${wide.length} sprays`); assert.ok(wide[wide.length >> 1] < 0.5 && wide[wide.length - 1] < 0.85, `${id}: sprays ${wide[wide.length >> 1].toFixed(2)} m wide, at most ${wide[wide.length - 1].toFixed(2)}`); assert.equal(sheets, 0, `${id}: a sheet`); assert.ok(across <= wide.length * 0.02, `${id}: ${across} of ${wide.length} sprays lie round the trunk`);
  }
});
test('brooms are of several habits: tall and thin, low and wide, one blown over to a side', () => {
  const p = plantShapes(), S = CORNER * 3 * PLANT_TRIS, R = Array.from({ length: PLANT_SHAPES.broom }, (_, k) => { const a = p.data.subarray((SHAPE_ROW.broom + k) * S, (SHAPE_ROW.broom + k + 1) * S); let top = 0, out = 0, x = 0, n = 0; for (let i = 0; i < a.length; i += CORNER) { if (!a[i] && !a[i + 1] && !a[i + 2]) continue; top = Math.max(top, a[i + 1]); out = Math.max(out, Math.hypot(a[i], a[i + 2])); x += a[i]; n++; } return [top, out, x / n]; }), most = (k, sign = 1) => sign * Math.max(...R.map((r) => sign * r[k]));
  assert.ok(R.length >= 4); assert.ok(most(0) > 1.25 * most(0, -1), `heights ${R.map((r) => r[0].toFixed(2))}`); assert.ok(most(1) > 1.4 * most(1, -1), `half widths ${R.map((r) => r[1].toFixed(2))}`); assert.ok(most(2) > 0.1, `leans ${R.map((r) => r[2].toFixed(2))}`);
});
test('the needles of the low conifers point outwards or up: sprays that narrow to a tip, no blades that widen', () => {
  const s = treeShapes(), S = CORNER * 3; for (const id of ['dwarf', 'juniper']) for (let v = 0; v < VARIANTS; v++) { const a = s.near[TREE_KINDS.indexOf(id) * VARIANTS + v]; let n = 0, out = 0; for (let i = 0; i < a.length; i += S) { if (Math.floor(a[i + 3] / 2) % 16 !== 3) continue; const far = [0, 1, 2].map((k) => Math.hypot(a[i + k * CORNER], a[i + k * CORNER + 1], a[i + k * CORNER + 2])); n++; if (far[0] > Math.max(far[1], far[2]) || a[i + 1] > Math.max(a[i + CORNER + 1], a[i + 2 * CORNER + 1])) out++; } assert.ok(n > 500 && out > 0.95 * n, `${id} ${v}: ${out} of ${n} point outwards`); }
});

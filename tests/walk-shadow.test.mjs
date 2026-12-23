// The shadows of trees, stones, waymarks and buildings, as far as they can be tested without a graphics card: where the maps lie,
// when they're drawn again, what is taken into them, and that the casting shapes are the size of the things they stand for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.js';
import { hash } from '../src/gen/noise.js';
import { createLight, CAST_N, CAST_NEAR_M, CAST_FAR_M, CAST_HALF_M, LIGHT_GLSL } from '../src/walk/light.js';
import { TREE_KINDS, VARIANTS, STEM, HEIGHT_M, SHAPE_ROW, PLANT_SHAPES, packShape } from '../src/walk/scatter.js';
import { treeShapes, plantShapes, stoneShapes, CORNER } from '../src/walk/trees.js';
import { FADE_M, reachOf } from '../src/walk/clutter.js';
import { MAPS, RISE, GONE_M, levelAt, SNAP, STRIDE, FOOT, BLOCK_M, THING_BLOCK_M, FAR_THING_M, CROWN, BUSH, LEAST_BUSH_M, axesOf, middleOf, stale, castTree, castStone, castBush, castThings, blocksFor, gapPicture, woodsPicture, create } from '../src/walk/shadow.js';

const sunAt = (alt, az) => { const a = alt * Math.PI / 180, b = az * Math.PI / 180; return { x: Math.sin(b) * Math.cos(a), y: Math.sin(a), z: -Math.cos(b) * Math.cos(a) }; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], near = (a, b, d, s) => assert.ok(Math.abs(a - b) <= d, `${s}: ${a} against ${b}`);
const suns = [sunAt(32, 200), sunAt(14, 130), sunAt(3, 235), sunAt(35, 90), sunAt(20, 0), sunAt(89, 10)];

test('the axes of a map are square to each other, one is level and one points at the sun', () => {
  for (const s of suns) { const { X, Y, S } = axesOf(s); for (const v of [X, Y, S]) near(dot(v, v), 1, 1e-9, 'length'); near(dot(X, Y), 0, 1e-9, 'X, Y'); near(dot(X, S), 0, 1e-9, 'X, S'); near(dot(Y, S), 0, 1e-9, 'Y, S'); assert.equal(X[1], 0); near(dot(S, [s.x, s.y, s.z]), 1, 1e-9, 'sun'); assert.ok(Y[1] > 0, 'up is up'); near(X[1] * Y[2] - X[2] * Y[1], S[0], 1e-9, 'right-handed'); }
});

test('a map moves in whole steps of 32 texels, so a place always falls on the same texel', () => {
  for (const s of suns) for (const m of MAPS) {
    const axes = axesOf(s), step = 2 * m.half / CAST_N * SNAP; let was = null;
    for (let i = 0; i < 200; i++) {
      const x = 900 + i * 0.37, y = 120 + Math.sin(i / 9) * 6, z = -300 + i * 0.21, a = middleOf(axes, x, y, z, m.half); for (const [k, V] of [['u', axes.X], ['v', axes.Y]]) { near(a[k] / step, Math.round(a[k] / step), 1e-6, 'whole step'); assert.ok(Math.abs(a[k] - dot(V, [x, y, z])) <= step / 2 + 1e-9, 'the eye is in the middle'); }
      if (was) for (const k of ['u', 'v']) { const texels = (a[k] - was[k]) / (2 * m.half / CAST_N); near(texels, Math.round(texels), 1e-4, 'whole texels'); near(texels % SNAP, 0, 1e-3, 'also in the smaller copies'); } was = a;
    }
  }
});

test('standing still, a small turn of the sun moves the texels under a near tree by only a part of one', () => {
  const q = stage(), at = { x: 3000, y: -2500, z: 40 }, sun = q.light.U.uSunDir.value, tree = [3009, 45, 2488], texel = (m, layer) => { const p = new THREE.Vector4(...tree, 1).applyMatrix4(m); return [p.x * CAST_N, p.y * CAST_N, layer]; }; Object.assign(q.s, at); Object.assign(sun, sunAt(24, 150));
  for (let i = 0; i < 400 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); const ms = [q.light.U.uCastNear.value, q.light.U.uCastFar.value], was = ms.map(texel), part = (v) => Math.abs(v - Math.round(v)); let most = 0, moved = 0;
  for (const turn of [0.053, 0.117, 0.171, 0.26, 0.319, 0.402, 0.463, 0.55]) { Object.assign(sun, sunAt(24, 150 + turn)); for (let i = 0; i < 30; i++) q.part.update(q.s); ms.map(texel).forEach((t, i) => { for (const k of [0, 1]) { const d = part(t[k] - was[i][k]); most = Math.max(most, d); moved += d; } was[i] = t; }); }
  assert.ok(moved > 0, 'the maps were drawn again'); assert.ok(most < 0.3, `moved by ${most.toFixed(2)} of a texel`);
  // walking on, the grid stays where it is: whole steps, until the walker is far from the place it hangs on
  const from = { ...q.part.maps[0].from }, steps = new Set(); for (let i = 0; i < 260; i++) { q.s.x += 0.13; q.part.update(q.s); const t = texel(ms[0], 0); for (const k of [0, 1]) near(part((t[k] - was[0][k]) / SNAP), 0, 0.01, 'whole steps'); steps.add(Math.round(t[0])); } assert.ok(steps.size > 2, 'the map has moved'); assert.deepEqual(q.part.maps[0].from, from);
  for (let i = 0; i < 400; i++) { q.s.x += 0.13; q.part.update(q.s); } assert.notDeepEqual(q.part.maps[0].from, from); assert.ok(Math.hypot(q.part.maps[0].from.x - q.s.x, q.part.maps[0].from.z + q.s.y) < 60);
});

test('all that is read from a map is inside it, also just before it is drawn again', () => {
  assert.equal(MAPS[0].reach, CAST_NEAR_M[1]); assert.equal(MAPS[1].reach, CAST_FAR_M[1]); assert.ok(CAST_NEAR_M[0] >= 40 && CAST_FAR_M[1] >= 250 && CAST_FAR_M[1] <= 320);
  for (const [i, m] of MAPS.entries()) { const step = 2 * m.half / CAST_N * SNAP; assert.equal(m.half, CAST_HALF_M[i]); assert.ok(m.reach + m.slack + step / 2 * Math.SQRT2 < m.half, `${m.id}: ${m.reach} + ${m.slack} + ${step / 2} in ${m.half}`); }
});

test('a map is drawn again when the eye has gone too far or the sun has turned, and not before', () => {
  for (const m of MAPS) {
    const s = sunAt(20, 150), axes = axesOf(s), map = { ...m, drawn: true, at: middleOf(axes, 100, 50, -200, m.half) }, eye = (dx, dy = 0) => ({ x: 100 + dx, y: 50 + dy, z: -200 }), slip = 2 * m.half / CAST_N * SNAP;
    assert.equal(stale({ ...map, drawn: false }, axes, eye(0), s), 2); assert.equal(stale(map, axes, eye(0), s), 0); assert.equal(stale(map, axes, eye(m.slack - slip), s), 0);
    let gone = 0; while (stale(map, axes, eye(gone), s) === 0) gone += 0.25; assert.ok(gone > m.slack - slip && gone < 2.5 * m.slack + slip, `${m.id} after ${gone} m`);
    assert.equal(stale(map, axes, eye(0), sunAt(20 + m.turn * 0.9, 150)), 0); assert.equal(stale(map, axes, eye(0), sunAt(20 + m.turn * 1.1, 150)), 1); assert.equal(stale(map, axes, eye(0), sunAt(20, 150 + m.turn * 1.3)), 1);
  }
});

test('every tree whose shadow can fall within reach is taken, and few others', () => {
  for (const s of suns) for (const reach of [75, 365]) {
    const got = new Set(), x = 137, z = -412; let n = 0; blocksFor(x, z, s, reach, BLOCK_M, (i, j) => { assert.ok(!got.has(`${i} ${j}`), 'once each'); got.add(`${i} ${j}`); n++; });
    const f = Math.hypot(s.x, s.z), long = Math.min(150, 18 * f / Math.max(s.y, 0.02)); let missed = 0;
    for (let k = 0; k < 6000; k++) { const tx = x + (hash(k, 1, 5) - 0.5) * 1400, tz = z + (hash(k, 2, 5) - 0.5) * 1400; let hit = false; for (let q = 0; q <= 20 && !hit; q++) { const w = long * q / 20; hit = Math.hypot(tx - s.x / f * w - x, tz - s.z / f * w - z) < reach; } if (hit && !got.has(`${Math.floor(tx / BLOCK_M)} ${Math.floor(-tz / BLOCK_M)}`)) missed++; }
    assert.equal(missed, 0); const all = (2 * (reach + long + BLOCK_M) / BLOCK_M + 2) ** 2; assert.ok(n < all, `${n} squares of ${all}`);
  }
});

// the outline of a model tree in tree heights: how far out its leaves reach (most of them), and between which heights
function outline(v, wood = false) { const r = [], y = []; for (let i = 0; i < v.length; i += CORNER) { if (!wood && v[i + 11] >= 0.99) continue; r.push(Math.hypot(v[i], v[i + 2])); y.push(v[i + 1]); } const sort = (l) => l.sort((a, b) => a - b), at = (l, p) => l[Math.min(l.length - 1, Math.floor(p * l.length))]; sort(r); sort(y); return { r: at(r, 0.97), most: r.at(-1), low: at(y, 0.03), top: y.at(-1) }; }
test('the casting shapes are as big as the trees they stand for', () => {
  const T = treeShapes(), A = new Float32Array(STRIDE);
  TREE_KINDS.forEach((id, kind) => { for (let variant = 0; variant < VARIANTS; variant++) {
    const h = 10, o = outline(T.near[kind * VARIANTS + variant]); assert.equal(castTree({ x: 1, y: 2, z: 3, kind, variant, h, w: 1, leanX: 0, leanY: 0, rank: 0.5 }, 0, 0, A, 0), STRIDE);
    const r = A[4] / h, top = A[6] / h, low = A[5] / h, say = `${id} ${variant}: cast r ${r.toFixed(2)} ${low.toFixed(2)} to ${top.toFixed(2)}, tree r ${o.r.toFixed(2)} (${o.most.toFixed(2)}) ${o.low.toFixed(2)} to ${o.top.toFixed(2)}`;
    assert.ok(r > 0.72 * o.r && r < 1.3 * o.most, say); assert.ok(top > 0.8 * o.top && top < 1.15 * o.top + 0.03, say); if (!CROWN[id]?.low) assert.ok(Math.abs(low - o.low) < 0.2, say);
    near(A[7], (CROWN[id]?.low ? 0 : STEM[id]) * h, 1e-5, `${id}: trunk`); assert.deepEqual([A[0], A[1], A[2]], [1, 3, -2], 'east, up, south');
  } });
});
test('a stone casts an egg of its own size, sunk in as deep', () => {
  const A = new Float32Array(STRIDE), o = { x: 5, y: 6, z: 7, size: 2, w: 1.2, h: 0.8, gx: 0.1, gy: 0.2, rank: 0.3, snow: 0 }; castStone(o, A, 0); assert.ok(A[4] > 0.45 * 2.4 && A[4] < 0.65 * 2.4); near(A[6], 1.6 * 0.88, 0.1, 'top'); assert.ok(A[5] < 0, 'under the ground'); assert.equal(A[12], 99, 'no holes'); assert.ok(stoneShapes().rows > 0);
});
test('saplings and brooms cast, at their own size; grass, flowers and the smallest do not', () => {
  const A = new Float32Array(STRIDE), P = plantShapes(), land = { slope: () => ({ x: 0.1, y: -0.2, tan: 0.22 }) }, one = (id, h, w) => castBush([10, 5, -20, 1.5], [h, w, packShape(SHAPE_ROW[id], 0.1, -0.2), 7], 0, land, A, 0);
  for (const id of Object.keys(PLANT_SHAPES)) assert.equal(one(id, 1.2, 1), BUSH[id] ? STRIDE : 0, id); assert.equal(one('sapling', LEAST_BUSH_M - 0.01, 1), 0);
  for (const id of Object.keys(BUSH)) { one(id, 2, 1.5); const o = outline(P.list[SHAPE_ROW[id]], true); assert.ok(A[4] / 1.5 > 0.7 * o.r && A[4] / 1.5 < 1.3 * o.most, `${id}: r ${A[4] / 1.5} against ${o.r} (${o.most})`); near(A[6] / 2, o.top, 0.15, `${id}: top`); assert.deepEqual([A[0], A[1], A[2]], [10, 5, -20]); near(A[10], 0.1, 1e-6, 'slope'); near(A[11], 0.2, 1e-6, 'slope'); for (const v of A) assert.ok(Number.isFinite(v)); }
});
test('a shadow starts at the foot of a small thing, also by a low sun, and is dark there', () => {
  const ramp = LIGHT_GLSL.match(/smoothstep\(0\.03, ([\d.]+), \(g\.g \/ g\.r - y\) \* uCastK\.y\)/); assert.ok(ramp, 'the ramp in light.js'); const full = Number(ramp[1]);
  for (let alt = 3; alt < 40; alt += 0.5) { const a = alt * Math.PI / 180, low = Math.min(FOOT.up, FOOT.along * Math.sin(a)); assert.ok(low / Math.sin(a) > full * 1.5, `${alt} degrees: dark at the foot`); assert.ok(low / Math.tan(a) < 0.56, `${alt} degrees: starts ${(low / Math.tan(a)).toFixed(2)} m behind a thin thing`); }
  const q = stage(); for (let i = 0; i < 400 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); assert.ok([...q.part.kept.values()].find((b) => b.mesh).mesh.material.fragmentShader.includes(`(up - min(${FOOT.up}, ${FOOT.along} * vS.y)) / sink`));
});

test('boulders and logs of the middle distance: each once, in its own size, the tall ones first, and a trunk is no row of teeth', () => {
  const land = { slope: () => ({ x: 0.1, y: -0.05 }), height: (x, y) => 50 + 0.1 * x - 0.05 * y }, A = new Float32Array(256 * STRIDE), e = (x, y, r, h) => ({ x, y, z: land.height(x, y), r, h }), size = THING_BLOCK_M;
  const list = [e(10, 10, 2, 2.5), e(30, 12, 0.8, 1), e(40, 40, 0.73, 1.52), e(41.7, 40.6, 0.3, 0.91), e(43.1, 40 + 0.6 / 1.7 * 3.1, 0.28, 0.74), ...[0, 1, 2, 3].map((i) => e(60 + i * 0.9, 70 + i * 0.3, 0.42, 1.1)), e(80, 80, 1.2, 1.6), e(82.5, 80, 1.1, 1.55), e(-3, 5, 1, 2)];   // two boulders, a trunk with its roots up, a wall, two bushes side by side, and one in the next square
  const [tall, all] = castThings(list, 0, 0, size, land, A), rows = Array.from({ length: all / STRIDE }, (_, i) => Array.from(A.subarray(i * STRIDE, (i + 1) * STRIDE))), at = (x, y, d = 1.2) => rows.filter((q) => Math.hypot(q[0] - x, -q[2] - y) < d); assert.equal(all % STRIDE, 0);
  rows.forEach((q, i) => { assert.ok(q.every(Number.isFinite)); assert.equal(q[6] > FAR_THING_M, i < tall / STRIDE, 'the tall ones first'); assert.equal(q[3], 0); assert.equal(q[12], 99, 'solid'); near(q[1], land.height(q[0], -q[2]), 0.02, 'on the ground'); near(q[10], 0.1, 1e-6, 'slope east'); near(q[11], 0.05, 1e-6, 'slope south'); });
  const [rock] = at(10, 10); assert.equal(at(10, 10).length, 1); near(rock[4], 2, 1e-6, 'radius'); near(rock[6], 2.5, 1e-6, 'height'); const mid = (rock[5] + rock[6]) / 2, half = (rock[6] - rock[5]) / 2; assert.ok(rock[4] * Math.sqrt(1 - (mid / half) ** 2) > 0.9 * 2, 'as wide at the foot'); assert.equal(at(80, 80, 6).length, 2, 'nothing between two bushes');
  for (const [x, y, d, w] of [[41.6, 40.55, 2.2, 0.3], [61.35, 70.45, 2, 0.42]]) { const xs = at(x, y, d).map((q) => q[0]).sort((a, b) => a - b); assert.ok(xs.length > 5); for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] <= w * 1.01, `a gap of ${xs[i] - xs[i - 1]} m`); }
  assert.equal(castThings(list, -size, 0, size, land, A)[1], STRIDE); near(A[0], -3, 1e-6, 'the one in the next square'); assert.equal(castThings([], 0, 0, size, land, A)[1], 0); assert.ok(castThings(Array.from({ length: 400 }, (_, i) => e(1 + i % 90, 1 + i / 5, 0.5, 1 + i % 2)), 0, 0, size, land, A)[1] <= A.length, 'no more than there is room for');
});

test('no casting shape has a number that is none, whatever the tree', () => {
  const A = new Float32Array(STRIDE * 4000); let k = 0; for (let i = 0; i < 4000; i++) { const kind = i % TREE_KINDS.length, H = HEIGHT_M[TREE_KINDS[kind]]; k = castTree({ x: hash(i, 0, 1) * 8000 - 4000, y: hash(i, 1, 1) * 8000 - 4000, z: hash(i, 2, 1) * 900, kind, variant: i % VARIANTS, h: H[0] + (H[1] - H[0]) * hash(i, 3, 1), w: 0.88 + 0.3 * hash(i, 4, 1), leanX: hash(i, 5, 1) - 0.5, leanY: hash(i, 6, 1) - 0.5, rank: hash(i, 7, 1) }, hash(i, 8, 1) - 0.5, hash(i, 9, 1) - 0.5, A, k); }
  assert.equal(k, A.length); for (let i = 0; i < A.length; i += STRIDE) { for (let q = 0; q < STRIDE; q++) assert.ok(Number.isFinite(A[i + q])); assert.ok(A[i + 4] > 0.2 && A[i + 6] > A[i + 5], 'has a crown'); }
});

test('the holes between leaves cover just as much as they should, and the picture joins up with itself', () => {
  const N = 128, p = gapPicture(N), bins = new Array(8).fill(0); for (const v of p) bins[v >> 5]++; for (const b of bins) near(b / p.length, 1 / 8, 0.01, 'evenly spread'); let seam = 0, inside = 0; for (let i = 0; i < N; i++) { seam += Math.abs(p[i * N] - p[i * N + N - 1]) + Math.abs(p[i] - p[(N - 1) * N + i]); inside += Math.abs(p[i * N + 40] - p[i * N + 41]) + Math.abs(p[40 * N + i] - p[41 * N + i]); } assert.ok(seam < 1.6 * inside, `${seam} at the seam, ${inside} inside`);
});
test('far woods: thick where the cover has trees, bare where it has none, with their tops above the ground', () => {
  const n = 65, top = new Float32Array(n * n).map((_, i) => 100 + i % n), mix = new Uint8Array(n * n * 4); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) mix[(r * n + c) * 4 + 2] = c < 32 ? 255 : 0;
  const w = woodsPicture({ n, top, cover: { mix } }, (v) => { assert.ok(Number.isFinite(v)); return Math.round(v * 10); }); assert.equal(w.M, 32); assert.equal(w.data.length, 32 * 32 * 2); const at = (r, c, k) => w.data[(r * 32 + c) * 2 + k] / 10; assert.ok(at(5, 4, 0) > 0.5 && at(5, 4, 0) <= 1); assert.equal(at(5, 28, 0), 0); near(at(5, 28, 1), 100 + 57, 0.11, 'bare ground'); assert.ok(at(5, 4, 1) - (100 + 9) > 6, 'tops of trees'); for (let i = 0; i < 32; i++) for (const [r, c] of [[0, i], [31, i], [i, 0], [i, 31]]) assert.equal(at(r, c, 0), 0, 'a bare rim'); assert.equal(woodsPicture({ n, top }, (v) => v).data[0], 0, 'no cover, no woods');
});

// The whole part with a renderer that only counts
function stage({ trees = true, things = false } = {}) {
  const light = createLight(), asked = [], log = [], state = { target: null, face: 0, colour: new THREE.Color(0.1, 0.2, 0.3), alpha: 0.7, autoClear: false };
  const renderer = { get autoClear() { return state.autoClear; }, set autoClear(v) { state.autoClear = v; }, getRenderTarget: () => state.target, getActiveCubeFace: () => state.face, setRenderTarget(t, f = 0) { state.target = t; state.face = f; }, getClearColor: (c) => c.copy(state.colour), getClearAlpha: () => state.alpha, setClearColor(c, a = 1) { state.colour.set(c); state.alpha = a; }, clear() {}, render(scene, eye) { log.push({ layer: state.face, objects: scene.children.filter((q) => q.visible).length, counts: scene.children.filter((q) => q.visible).map((q) => q.geometry.instanceCount), eye: eye.matrixWorld.toArray() }); }, initRenderTarget() {} };
  const land = { n: 65, top: new Float32Array(65 * 65), cover: { mix: new Uint8Array(65 * 65 * 4) }, slope: (x, y, o = {}) => { o.x = o.y = o.tan = 0; return o; }, base: () => 0, height: () => 0 };
  const scatter = { trees(i0, j0, i1, j1, visit) { visit({ x: (i0 + 8) * 8, y: (j0 + 8) * 8, z: 0, kind: 0, variant: 0, h: 14, w: 1, leanX: 0, leanY: 0, rank: 0.4 }); }, stone: () => false, plants(tx, ty, out) { asked.push([tx, ty]); out.a.set([tx * 20 + 5, 0, -(ty * 20 + 5), 1]); out.b.set([1.2, 1, SHAPE_ROW.sapling, 3]); return 1; } };
  const casters = (x, y, reach, list) => { let m = 0; for (let j = Math.floor((y - reach) / 48); j <= Math.floor((y + reach) / 48); j++) for (let i = Math.floor((x - reach) / 48); i <= Math.floor((x + reach) / 48); i++) for (const [d, r, h] of [[12, 1, 3], [30, 0.8, 1]]) { const e = list[m] ?? (list[m] = {}); m++; e.x = i * 48 + d; e.y = j * 48 + d; e.z = 0; e.r = r; e.h = h; } list.length = m; return list; };   // two things in each 48 m, 3 m and 1 m high
  const heard = {}, ctx = { light, land, renderer, cover: land.cover, bus: { on: (k, f) => { heard[k] = f; return () => { delete heard[k]; }; } }, parts: { plants: trees ? { scatter } : undefined, clutter: things ? { casters } : null } }, s = { x: 0, y: 0, z: 0, eye: 1.7, dt: 1 / 60, t: 0 }; Object.assign(light.U.uSunDir.value, sunAt(30, 180));
  return { ctx, light, asked, log, renderer, state, heard, s, part: create(ctx) };
}
test('it starts by itself, says so in uCastOn, leaves the renderer as it was and takes everything back in the end', () => {
  const q = stage(), { U } = q.light; assert.equal(U.uCastOn.value, 1); assert.ok(!q.part.settled()); let i = 0; for (; i < 400 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); assert.ok(q.part.settled(), `after ${i} frames`); assert.ok(q.log.some((l) => l.layer === 0) && q.log.some((l) => l.layer === 1), 'both maps'); assert.ok(q.log.at(-1).objects > 20, 'with trees in them');
  assert.equal(q.state.target, null); assert.equal(q.state.alpha, 0.7); assert.equal(q.state.autoClear, false); near(q.state.colour.r, 0.1, 1e-6, 'clear colour'); const K = U.uCastK.value; near(K.x, 1, 0.01, 'dark'); near(K.y, 2, 0.01, 'metres along the light for a metre up'); assert.equal(K.z, 1); assert.equal(K.w, 1);
  for (const m of [U.uCastNear.value, U.uCastFar.value]) { const p = new THREE.Vector4(0, 1.7, 0, 1).applyMatrix4(m); near(p.x, 0.5, 0.03, 'the eye is in the middle'); near(p.y, 0.5, 0.03, 'the eye is in the middle'); near(p.z, 1.7, 4.01, 'height'); for (const e of m.elements) assert.ok(Number.isFinite(e)); }
  q.part.dispose(); assert.equal(U.uCastOn.value, 0); assert.equal(K.x, 0); assert.equal(q.heard.teleport, undefined);
});
test('the things of the middle distance: all of them in the near map, the tall ones in the far one, each once, with or without plants', () => {
  for (const trees of [true, false]) {
    const q = stage({ trees, things: true }); for (let i = 0; i < 900 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); assert.ok(q.part.settled()); const seen = new Set(); let low = 0;
    for (const b of q.part.kept.values()) if (b.sort === 3) { const { array, stride } = b.mesh.geometry.attributes.aA.data; for (let k = 0; k < array.length; k += stride) { const id = `${array[k]},${array[k + 2]}`; assert.ok(!seen.has(id), 'none twice'); seen.add(id); if (array[k + 6] <= FAR_THING_M) low++; } }
    let want = 0; for (let i = -7; i < 7; i++) for (let j = -7; j < 7; j++) for (const d of [12, 30]) if (Math.hypot(i * 48 + d, j * 48 + d) < CAST_FAR_M[1]) { want++; assert.ok(seen.has(`${i * 48 + d},${-(j * 48 + d)}`), 'none is missing'); } assert.ok(want > 200); assert.equal(low * 2, seen.size);
    const last = (layer) => q.log.filter((l) => l.layer === layer).at(-1).counts; assert.ok(last(0).includes(8) && !last(0).includes(4), 'near: all'); assert.ok(last(1).includes(4) && !last(1).includes(8), 'far: the tall ones');
    q.s.x = 300; q.heard.teleport(); q.part.update(q.s); for (let i = 0; i < 900 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); assert.ok(q.part.settled()); q.part.dispose();
  }
});
test('walking, riding and flying: never two maps in frames that follow each other, and in the air only the far one', () => {
  for (const [v, up, most] of [[8, 0, 90], [22, 0, 200], [70, 150, 120]]) {
    const q = stage(); for (let i = 0; i < 400 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); const first = q.log.length, frames = []; let nears = 0; assert.ok(q.asked.length > 8, 'bushes round the walker'); if (up) q.asked.length = 0;
    for (let i = 0; i < 3600; i++) { q.s.x += v / 60; q.s.z = up; const c = q.log.length; q.part.update(q.s); assert.ok(q.log.length - c <= 1, 'one a frame'); if (q.log.length > c) { frames.push(i); if (i > 300 && q.log.at(-1).layer === 0) nears++; } }
    for (let i = 1; i < frames.length; i++) assert.ok(frames[i] - frames[i - 1] > 2, `frames ${frames[i - 1]} and ${frames[i]} at ${v} m/s`); assert.ok(q.log.length - first < most && frames.length > 3, `${frames.length} maps in a minute at ${v} m/s`); if (up) { assert.equal(nears, 0); assert.ok(q.asked.length < 80, `${q.asked.length} squares of bushes from the air`); } else assert.ok(nears > 5);
  }
});
test('high above the ground the far map covers more, back on the ground as much as before, and the shaders are told', () => {
  assert.equal(levelAt(0), 0); assert.equal(levelAt(59), 0); assert.equal(levelAt(61), 1); assert.equal(levelAt(170), 2); assert.equal(levelAt(55, 1), 1, 'it does not go back and forth at the edge'); assert.equal(levelAt(50, 1), 0); assert.equal(levelAt(5, 2), 0); assert.equal(RISE[0][1], 1); for (const [, k] of RISE) assert.ok(MAPS[1].half * k * 2 / CAST_N < 1, 'no coarser than a metre');
  const q = stage({ things: true }), R = q.light.U.uCastReach.value, far = q.part.maps[1], go = (z) => { q.s.z = z; for (let i = 0; i < 2500 && (i < 90 || !q.part.settled()); i++) q.part.update(q.s); }, trees = () => { let d = 0; for (const b of q.part.kept.values()) if (b.sort === 0 && b.mesh) d = Math.max(d, Math.hypot((b.i + 0.5) * BLOCK_M - q.s.x, (b.j + 0.5) * BLOCK_M - q.s.y)); return d; };
  assert.deepEqual(R.toArray(), CAST_FAR_M); go(0); assert.deepEqual(R.toArray(), CAST_FAR_M); assert.equal(far.half, CAST_HALF_M[1]); assert.ok(trees() < 700); go(170); assert.ok(q.part.settled()); assert.ok(R.y > 780 && R.y < far.half && R.x < 0.7 * R.y, `from ${R.x} to ${R.y} m`); near(far.matrix?.elements[0] ?? far.half, q.light.U.uCastFar.value.elements[0], 1e-9, 'the matrix is the one drawn with'); assert.ok(trees() > 780, `trees out to ${trees()} m`); assert.equal(q.light.U.uCastK.value.z, 0, 'no near map');
  for (const b of q.part.kept.values()) if (b.sort === 3 && b.mesh) assert.ok(Math.hypot((b.i + 0.5) * THING_BLOCK_M - q.s.x, (b.j + 0.5) * THING_BLOCK_M - q.s.y) < GONE_M + 260, 'none of the things that nobody draws'); go(0); assert.deepEqual(R.toArray(), CAST_FAR_M); assert.equal(far.half, CAST_HALF_M[1]); assert.ok(q.part.maps[0].drawn); q.part.dispose();
});
test('foot and shadow hang together: a young tree has a trunk, and its crown darkens all the way to the ground', () => {
  const A = new Float32Array(STRIDE), land = { slope: () => ({ x: 0, y: 0, tan: 0 }) }; castBush([0, 0, 0, 0], [1, 0.6, packShape(SHAPE_ROW.sapling, 0, 0), 0], 0, land, A, 0); assert.ok(A[7] > 0.015 && A[7] < 0.06, `a trunk ${A[7]} m thick for each metre`); assert.ok(A[5] < 0.1, 'boughs near the ground'); assert.equal(BUSH.broom.stem, undefined);
  const q = stage(); for (let i = 0; i < 400 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); const { vertexShader: V, fragmentShader: F } = [...q.part.kept.values()].find((b) => b.mesh).mesh.material; q.part.dispose();
  assert.ok(F.includes('down = min(down, up / sink)') && F.includes('exp(-vD.x * (down - t0)'), 'what a crown takes is counted down to the ground, not to where the light is said to leave it'); assert.ok(F.includes('(vD.x < 50.0 ? down : t) <= t0'), 'a solid thing still ends above the ground, or its sunny foot would lie in its own shade');
  assert.match(V, /uTexel > 0\.2 && aD\.x < 50\.0 && B\.y > 0\.0\) B\.y \*= 0\.\d+/, 'in the far map crowns reach lower');
});
test('a trunk is wide enough to be seen in every map, and a thing that is no longer drawn throws no shadow', () => {
  const q = stage(); for (let i = 0; i < 400 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); const V = [...q.part.kept.values()].find((b) => b.mesh).mesh.material.vertexShader, w = V.match(/wide = max\(r, max\(([\d.]+) \* uTexel, min\(([\d.]+) \* uTexel, ([\d.]+)\)\)\)/); assert.ok(w); assert.ok(Number(w[1]) >= 0.75 && Number(w[2]) >= Number(w[1]), 'half of one and a half texels, or more');
  const m = V.match(/reach = clamp\(([\d.]+) \+ aB\.z \* ([\d.]+), ([\d.]+), ([\d.]+)\)/).slice(1).map(Number); assert.equal(GONE_M, FADE_M[1]); for (const h of [0.3, 0.8, 1.5, 2.4, 3, 6]) assert.equal(Math.min(m[3], Math.max(m[2], m[0] + m[1] * h)), reachOf(h), `clutter.js draws a thing of ${h} m as far`); q.part.dispose();
});
test('a square that is left behind is freed, without the corners that all squares share', () => {
  const q = stage({ things: true }); for (let i = 0; i < 900 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); let freed = 0, shared = 0; const seen = new Set(), corners = [...q.part.kept.values()].find((b) => b.mesh).mesh.geometry.attributes.position;
  const watch = () => { for (const b of q.part.kept.values()) if (b.mesh && !seen.has(b)) { seen.add(b); const g = b.mesh.geometry; assert.equal(g.attributes.position, corners); assert.ok(g.index); g.addEventListener('dispose', () => { freed++; if (g.attributes.position || g.index) shared++; assert.ok(g.attributes.aA, 'its own numbers go with it'); }); } };
  for (let i = 0; i < 2600; i++) { watch(); q.s.x += 1; q.part.update(q.s); } assert.ok(freed > 50, `${freed} squares freed`); assert.equal(shared, 0); assert.ok(q.part.kept.size < 420, `${q.part.kept.size} squares kept`);
});
test('a jump draws both maps before it shows anything, a low sun fades them out, and a page without trees works', () => {
  const q = stage(), { U } = q.light; for (let i = 0; i < 400 && !q.part.settled(); i++) q.part.update({ ...q.s, dt: 0.0001 }); q.s.x = 2000; q.s.y = -900; q.heard.teleport(); q.part.update(q.s); const K = U.uCastK.value; for (let i = 0; i < 400 && !q.part.settled(); i++) { if (K.x > 0) assert.ok(q.part.maps.every((m) => m.drawn)); q.part.update({ ...q.s, dt: 0.0001 }); } assert.ok(q.part.settled() && K.x > 0.9);
  let was = 2; for (const alt of [6, 4, 3, 2, 1.2, 0.6, 0, -0.9]) { Object.assign(U.uSunDir.value, sunAt(alt, 180)); for (let i = 0; i < 40; i++) q.part.update(q.s); assert.ok(K.x <= was + 1e-9 && Number.isFinite(K.x) && Number.isFinite(K.y)); was = K.x; } assert.equal(was, 0); assert.ok(q.part.settled());
  // the moon takes over from another side: the old maps are not used for a single frame
  const moon = stage(), k = moon.light.U.uCastK.value; for (let i = 0; i < 400 && !moon.part.settled(); i++) moon.part.update({ ...moon.s, dt: 0.0001 }); Object.assign(moon.light.U.uSunDir.value, sunAt(25, 60)); for (let i = 0; i < 60; i++) { moon.part.update(moon.s); for (const [j, w] of [[0, k.z], [1, k.w]]) if (w > 0) assert.ok(dot(moon.part.maps[j].axes.S, Object.values(sunAt(25, 60))) > 0.999, 'drawn for the moon'); } assert.equal(k.z, 1); assert.equal(k.w, 1);
  const bare = stage({ trees: false }); for (let i = 0; i < 100 && !bare.part.settled(); i++) bare.part.update({ ...bare.s, dt: 0.0001 }); assert.ok(bare.part.settled());
});

test('without the part a page looks as it did: uCastOn is 0 and the sun function asks only the hills', () => {
  const { U } = createLight(); assert.equal(U.uCastOn.value, 0); assert.match(LIGHT_GLSL, /if \(uCastOn < 0\.5\) return aaHills\(wp\)/); assert.match(LIGHT_GLSL, /float aaCastHere\(vec3 wp\) \{ return uCastOn \*/); for (const k of ['uCast', 'uCastWoods', 'uCastNear', 'uCastFar', 'uCastK']) assert.ok(U[k].value, `${k} is never empty`);
  assert.doesNotMatch(readFileSync(new URL('../src/walk/shadow.js', import.meta.url), 'utf8'), /Math\.random/);
});

// The formations in the walk: what stops you and what lets you through, how a mesh becomes a thing in the scene, who keeps clear of them,
// and that your guesses with them are counted apart. node --test tests/formations-walk.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from '../vendor/three.module.js';
import { generate } from '../src/gen/generate.js';
import { createLand } from '../src/walk/land.js';
import { createBody } from '../src/walk/body.js';
import { createLight } from '../src/walk/light.js';
import { createScatter, TREE_CELL_M as C } from '../src/walk/scatter.js';
import { buildShape, LOOK } from '../src/formations/kit.js';
import { all, hasMesh, footOf, groundAt, toMap, SYMBOLS } from '../src/formations/list.js';
import { cutting, boxesOf, fieldOf, rockGap, climbs, SHAPES, NO_CLIMB, WALL_M } from '../src/formations/solids.js';
import { create, dressed, roofed, PAINT, PAINTED, AHEAD_M } from '../src/formations/view.js';
import { FRAGMENT } from '../src/walk/marks.js';
import { namedPlaces } from '../src/walk/hud.js';
import * as G from '../src/walk/guess.js';
import { readLog } from '../src/walk/keep.js';

const L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url))), land = createLand(L, generate(L, { step: 4 })), F = new Map(all(L).map((f) => [f.id, f])), made = new Map();
const flat = { n: 2017, step: 4, top: new Float32Array(2017 * 2017), W: { waterKind: {}, waterLevel: [0], frozen: [0] }, height: () => 0, base: () => 0, detail: () => 0, slope: () => ({ x: 0, y: 0, tan: 0 }), ground: () => 0 };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what ?? ''} ${a} should be ${b} ± ${tol}`);
// ---- made-up meshes: boxes of triangles, their faces outwards, as buildShape gives them
function blocks(...list) { const P = [], I = []; for (const [x0, y0, z0, x1, y1, z1] of list) { const a = P.length / 3; for (let i = 0; i < 8; i++) P.push(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0); for (const q of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) I.push(a + q[0], a + q[1], a + q[2], a + q[0], a + q[2], a + q[3]); } return { position: new Float32Array(P), index: new Uint32Array(I) }; }
const placed = (mesh, more = {}, at = { x: 100, y: 200, yaw_deg: 0 }) => fieldOf(boxesOf(mesh, more), at, more.z ?? 0);
const stand = (id) => { if (!made.has(id)) { const p = F.get(id), g = groundAt(land.base, p), mesh = buildShape(id, SHAPES[id], g); made.set(id, { p, mesh, field: fieldOf(boxesOf(mesh, { ground: g, climb: climbs(id, SHAPES[id]) }), p, footOf(land.base, p)) }); } return made.get(id); };
// somebody walks straight at a place: { left: metres that were left, z, top: the highest he stood }
function walk(ground, field, from, to, { secs = 40, jump = false } = {}) {
  const b = createBody(ground, { x: from[0], y: from[1] }); let at = [1e9, 1e9], left = 1e9, top = -1e9;
  for (let t = 0; t < secs; t += 1 / 60) { if (Math.hypot(b.x - at[0], b.y - at[1]) > 4) { b.solids.length = 0; field.solids(b.x, b.y, 12, b.solids); if (at[0] > 1e8) b.put(from[0], from[1]); at = [b.x, b.y]; } b.step(1 / 60, { fwd: 1, side: 0, sprint: false, jump, yaw: Math.atan2(to[0] - b.x, to[1] - b.y) * 180 / Math.PI }); left = Math.min(left, Math.hypot(to[0] - b.x, to[1] - b.y)); if (b.onGround) top = Math.max(top, b.z); if (left < 1) break; }
  return { left, z: b.z, top, x: b.x, y: b.y };
}
const over = (() => { let b = null, last = null; return (from, to) => { const s = stand('bridge'), m = toMap(s.p), a = m(...from), z = m(...to); if (!b) { b = createBody(land, { x: a[0], y: a[1] }); s.field.solids(...a, 12, b.solids); b.put(...a); last = a; } let d = 1e9; for (let k = 0; k < 60 * 20 && d > 0.8; k++) { if (Math.hypot(b.x - last[0], b.y - last[1]) > 4) { b.solids.length = 0; s.field.solids(b.x, b.y, 12, b.solids); last = [b.x, b.y]; } b.step(1 / 60, { fwd: 1, side: 0, yaw: Math.atan2(z[0] - b.x, z[1] - b.y) * 180 / Math.PI }); d = Math.hypot(z[0] - b.x, z[1] - b.y); } assert.ok(d <= 0.8, `over the Bridge to ${to}: ${d.toFixed(1)} m short`); if (Math.abs(to[0]) < 21) assert.ok(b.z - land.height(b.x, b.y) > 20, 'high over the gorge'); return to; }; })();
const through = (id, from, to, more) => { const s = stand(id), m = toMap(s.p); return walk(land, s.field, m(...from), m(...to), more); };

test('into a wall you bump, from every side, and it is as thick as it looks', () => {
  for (const yaw_deg of [0, 33, 90, 200]) { const f = placed(blocks([-6, -2, -1, 6, 5, 1]), {}, { x: 100, y: 200, yaw_deg }), m = toMap({ x: 100, y: 200, yaw_deg }); for (const v of [-9, 9]) { const r = walk(flat, f, m(0, v), m(0, -v), { secs: 6 }); near(Math.hypot(r.x - 100, r.y - 200), 1.3, 0.5, `yaw ${yaw_deg}: the feet stop`); assert.ok(r.top < 0.01, 'and stay on the ground'); } assert.ok(walk(flat, f, m(8, -9), m(8, 9), { secs: 8 }).left < 1, 'beside it the way is free'); }
});
test('under an arch you walk, against its legs you do not', () => {
  const f = placed(blocks([-6, -2, -2, -3, 6, 2], [3, -2, -2, 6, 6, 2], [-6, 5, -2, 6, 8, 2])); assert.ok(walk(flat, f, [100, 190], [100, 210], { secs: 8 }).left < 1); assert.ok(walk(flat, f, [104.5, 190], [104.5, 210], { secs: 8 }).left > 7);
  const low = placed(blocks([-6, 1.2, -2, 6, 3, 2])); assert.ok(walk(flat, low, [100, 190], [100, 210], { secs: 8 }).left > 7, 'not under a slab 1.2 m up');
});
test('on a low block you step, on a waist-high one you jump, on a high one you never stand', () => {
  const at = (h, jump) => walk(flat, placed(blocks([-3, -2, -3, 3, h, 3])), [100, 190], [100, 200], { secs: 8, jump }); near(at(0.35, false).top, 0.35, 0.06, 'a step'); assert.ok(at(0.9, false).top < 0.01); near(at(0.9, true).top, 0.9, 0.12, 'a jump'); assert.ok(at(2.6, true).top < 0.2);
});
test('nobody climbs what shuts the valley: its boxes go far over its top', () => {
  const f = placed(blocks([-6, -2, -6, 6, 0.8, 6]), { climb: false }); assert.ok(f.boxes.length && f.boxes.every((b) => b.z1 >= 0.8 + WALL_M - 0.01)); assert.ok(walk(flat, f, [100, 185], [100, 200], { secs: 10, jump: true }).top < 0.2); for (const id of NO_CLIMB) { assert.ok(SHAPES[id], id); assert.ok(!climbs(id, SHAPES[id]), id); }
});
test('a hole you could not leave is filled or fenced: nobody ends in a pit', () => {
  const ring = (h) => placed(blocks([-7, -2, -7, 7, h, -5], [-7, -2, 5, 7, h, 7], [-7, -2, -5, -5, h, 5], [5, -2, -5, 7, h, 5])); for (const h of [1.4, 2.2]) { const f = ring(h), inside = f.solids(100, 200, 1, []); const b = createBody(flat, { x: 100, y: 185 }); b.solids.push(...f.solids(100, 200, 20, [])); b.put(100, 185); let deep = false; for (let k = 0; k < 60 * 20; k++) { b.step(1 / 60, { fwd: 1, side: 0, sprint: true, jump: k % 30 < 3, yaw: Math.atan2(100 - b.x, 200 - b.y) * 180 / Math.PI }); if (b.onGround && b.z < h - 0.5 && Math.hypot(b.x - 100, b.y - 200) < 4) deep = true; } assert.ok(!deep, `rim ${h} m, ${inside.length} boxes`); }
});
test('only what is within reach is handed out, the same boxes each time, behind what is in the list already', () => {
  const f = placed(blocks(...Array.from({ length: 12 }, (_, i) => [-60 + 10 * i, -2, -2, -56 + 10 * i, 3 + i, 2]))), out = [1]; f.solids(100, 200, 5, out); assert.equal(out[0], 1); assert.ok(out.length > 1 && out.length < f.boxes.length); const again = f.solids(100, 200, 5, []); assert.deepEqual(new Set(again), new Set(out.slice(1))); assert.ok(again.every((b) => f.boxes.includes(b))); assert.deepEqual(f.solids(100, 260, 12, []), []);
  for (const b of f.boxes) assert.ok([b.x, b.y, b.z0, b.z1, b.hx, b.hy, b.heading].every(Number.isFinite) && b.z1 > b.z0 && b.hx > 0 && b.hy > 0);
});
test('cut in many helpings, and a broken corner spoils nothing', () => {
  const m = stand('fold').mesh; let n = 0; const c = cutting(m, {}); while (!c.next().done) n++; assert.ok(n > 20, `${n} helpings`); const g = blocks([-6, -2, -1, 6, 5, 1], [0, 0, 0, 1, 1, 1]); g.position[24] = NaN; assert.ok(boxesOf(g).length > 0); assert.deepEqual(boxesOf({ position: new Float32Array(0), index: new Uint32Array(0) }), []);
});

test('through the Tent, both lanes of the Quarters, the Cleft, up the gap in the Giant Steps, and under the Hood, the Bridge and the Table', () => {
  for (const [id, a, b] of [['tent', [0, -30], [0, 30]], ['quarters', [2.5, -40], [2.5, 38]], ['quarters', [-40, -1.5], [40, -1.5]], ['cleft', [-43, -55], [-43, 55]], ['giant_steps', [-0.5, -48], [-0.5, 42]], ['bridge', [4, -35], [4, 38]], ['table', [4, -32], [4, 32]]]) { const r = through(id, a, b); assert.ok(r.left < 1, `${id}: ${r.left.toFixed(1)} m short`); }
  let at = [-29, 50]; for (const to of [[-29, 30], [-28, 12], [-22, 1.5], [0, 1], [20, 1], [30, 6], [36, 20]]) at = over(at, to);     // out on one spur of the Bridge, over the bow, back on the other
  assert.ok(through('hood', [12, -30], [6, 8]).left < 1, 'into the Hood'); assert.ok(through('tent', [-30, 0], [30, 0], { secs: 20 }).left > 8, 'but not through a slab of the Tent'); assert.ok(through('table', [-23, -30], [-23, 30], { secs: 20 }).left > 8, 'nor through a leg of the Table');
});
test('every shape gives sound boxes, and those that nobody may climb have no way up', () => {
  for (const f of F.values()) if (hasMesh(f) && NO_CLIMB.includes(f.id)) { const { field, mesh } = stand(f.id); let top = -1e9; for (let i = 1; i < mesh.position.length; i += 3) top = Math.max(top, mesh.position[i]); assert.ok(field.boxes.length > 20, f.id); assert.ok(field.boxes.every((b) => b.z1 > field.boxes[0].z1 - 1e-6 || b.z1 > top + 30), f.id); }
});

test('a mesh in the scene: turned and lifted, colours as square roots, the ground on its foot, dark under a roof', () => {
  const g = blocks([-5, 0, -5, 5, 1, 5], [-5, 9, -5, 5, 10, 5]), n = g.position.length / 3, m = { ...g, normal: new Float32Array(n * 3).map((_, i) => i % 3 === 0 ? 1 : 0), color: new Float32Array(n * 3).fill(0.25), more: new Float32Array(n * 4).map((_, i) => [LOOK.granite, 1, 0.5, 0][i % 4]) };
  const d = dressed(m, { x: 100, y: 200, z: 50, yaw_deg: 90, shift: 3 }, () => 0, () => [0.9, 0, 0]), at = (i) => [...d.position.slice(i * 3, i * 3 + 3)];
  const want = toMap({ x: 100, y: 200, yaw_deg: 90 })(5, 5); near(at(5)[0], want[0], 1e-3); near(at(5)[2], -want[1], 1e-3); near(at(5)[1], 50, 1e-3); near(d.aN[0], 0, 1); near(d.aN[2], 127, 1, 'its right side looks south when it looks east');
  assert.ok(d.aC[0] > d.aC[1] + 40, 'red earth on the foot'); near(d.aC[12 * 4], 255 * 0.5, 40, 'and its own colour higher up'); assert.equal(d.aU[1], LOOK.granite); near(d.aU[12 * 2], 9, 1e-3); assert.ok(roofed(m)(0, 1, 0, 0, 0) > 0.9 && roofed(m)(0, 10, 0, 0, 0) === 0); assert.ok(PAINTED && PAINT !== FRAGMENT, 'every swap in the waymarks\' shader took: no snow under a roof, no sparkle far off');
});
const files = () => { const was = globalThis.fetch, asked = []; globalThis.fetch = async (u) => { asked.push(`${u}`); try { const b = readFileSync(fileURLToPath(u)); return { ok: true, arrayBuffer: async () => new Uint8Array(b).buffer }; } catch { return { ok: false, status: 404 }; } }; return [asked, () => { globalThis.fetch = was; }]; };
const context = (at, layout = L) => { const state = { x: at[0], y: at[1], z: land.height(...at), dt: 1 / 60, riding: null }, go = { fwd: 0, side: 0, yaw: 0 }; return { THREE, land, light: createLight(), layout, state, parts: {}, go, input: { read: () => go }, camera: new THREE.PerspectiveCamera(62, 1.6, 0.1, 1000), canvas: { height: 900 } }; };
const rest = async (p, s, n = 4000) => { while (!p.settled() && n--) { p.update(s); await new Promise((f) => setImmediate(f)); } assert.ok(p.settled(), 'it comes to rest'); };
test('the part: every mesh stands in its place, what is near has its boxes, and all is given back', async () => {
  const [asked, back] = files(); try {
    const t = F.get('tent'), ctx = context([t.x + 60, t.y]), p = await create(ctx); ctx.body = createBody(land, ctx.state); await rest(p, ctx.state); const want = [...F.values()].filter(hasMesh); assert.equal(p.list.length, want.length); assert.equal(asked.length, want.length); assert.equal(p.object.children.length, want.length + 3, 'the meshes, and the smoke of the three Chimneys');
    for (const o of p.list) { assert.ok(o.solid && o.mesh.geometry.boundingSphere.radius > 5, o.id); near(o.mesh.geometry.boundingSphere.center.x, o.x, 60, o.id); near(-o.mesh.geometry.boundingSphere.center.z, o.y, 60, o.id); assert.ok(o.solid.position.every(Number.isFinite), o.id); }
    assert.ok(p.list.find((o) => o.id === 'tent').field); assert.ok(!p.list.some((o) => o.field && Math.hypot(o.x - ctx.state.x, o.y - ctx.state.y) > AHEAD_M + 100)); assert.ok(p.solids(t.x, t.y, 12, []).length > 10); p.dispose(); assert.equal(ctx.body.solids.length, 0);
  } finally { back(); }
});
test('the part without its files builds the shape itself, once warned; no layout, no trouble', async () => {
  const was = globalThis.fetch, warn = console.warn; let said = 0; globalThis.fetch = async () => ({ ok: false, status: 404 }); console.warn = () => said++; try {
    const one = { ...L, formations: L.formations.filter((f) => f.id === 'anvil') }, a = all(one)[0], ctx = context([a.x + 40, a.y], one), p = await create(ctx); ctx.body = createBody(land, ctx.state); await rest(p, ctx.state); assert.equal(p.unbaked, 1); assert.equal(said, 1); assert.ok(p.list[0].field && p.list[0].solid); p.dispose();
    for (const formations of [undefined, [], [{ id: 'nothing', x: 0, y: 0 }]]) { const c = context([0, 0], { ...L, formations }), q = await create(c); await rest(q, c.state); assert.deepEqual(q.solids(0, 0, 12, []), []); q.dispose(); }
  } finally { globalThis.fetch = was; console.warn = warn; }
});
test('nobody stays stuck: who pushes in a notch between slope and rock is put on open ground, who leans on a wall is left alone', async () => {
  const [, back] = files(); try {
    const f = F.get('trunk'), at = toMap(f)(-21.2, 15.1), one = { ...L, formations: L.formations.filter((q) => q.id === 'trunk') }, ctx = context(at, one), p = await create(ctx), b = ctx.body = createBody(land, ctx.state); await rest(p, ctx.state);
    const go = (secs, x, y, yaw) => { b.solids.length = 0; p.solids(x, y, 12, b.solids); b.put(x, y); let moved = 0; for (let k = 0; k < secs * 60; k++) { b.step(1 / 60, Object.assign(ctx.go, { fwd: 1, yaw: yaw ?? k * 7 })); Object.assign(ctx.state, { x: b.x, y: b.y, z: b.z }); p.update(ctx.state); moved = Math.max(moved, Math.hypot(b.x - ctx.state.x, b.y - ctx.state.y)); } return moved; };
    const m = go(8, ...at); assert.ok(m > 0.5, `moved ${m.toFixed(1)} m`); const wall = toMap(f)(0, -30); assert.ok(go(8, ...wall, Math.atan2(f.x - wall[0], f.y - wall[1]) * 180 / Math.PI) < 0.01, 'left alone at the wall'); p.dispose();
  } finally { back(); }
});

test('trees, stones and plants keep clear of the rock itself, not of the way through it', () => {
  const gap = rockGap(land), t = F.get('tent'), m = toMap(t), s = createScatter(land); for (const v of [-10, 0, 10]) assert.ok(gap(...m(0, v), true) > 1, `the lane of the Tent at ${v}`); assert.ok(gap(...toMap(F.get('egg'))(0, 0)) < -4); assert.equal(gap(0, 3900), Infinity); assert.ok(gap(...m(-14, 0)) < 0, 'its slab');
  let n = 0; for (const f of F.values()) { const [x, y] = [f.x / C, f.y / C].map(Math.round); s.trees(x - 12, y - 12, x + 12, y + 12, (o) => { n++; assert.ok(gap(o.x, o.y) > 3, `a tree in ${f.id}`); }); } assert.ok(n > 100, `and there are trees near them: ${n}`); const dune = F.get('dune'); assert.ok(gap(dune.x, dune.y) < 0 && gap(dune.x, dune.y, true) > 14, 'none on the Great Dune, though you may walk there'); for (const f of F.values()) if (hasMesh(f) && gap(f.x, f.y) < -1) assert.ok(!s.clear(f.x, f.y), f.id);
});
test('every formation has a sign for the map, inside its box and none like another, and is a place you can walk to', () => {
  const seen = new Set();
  for (const f of F.values()) { const d = SYMBOLS[f.id]; assert.ok(d, `no sign for ${f.id}`); assert.match(d, /^M[-0-9.,MLHVCQSTAZ ]+$/i, f.id); assert.ok((d.match(/-?\d*\.?\d+/g) ?? []).map(Number).every((v) => Math.abs(v) <= 9), f.id); assert.ok(!seen.has(d), f.id); seen.add(d); }
  const places = namedPlaces(L), names = places.map((p) => p.name); assert.equal(new Set(names).size, names.length, 'no name twice'); for (const f of F.values()) assert.deepEqual(places.find((p) => p.name === f.name), { name: f.name, x: f.x, y: f.y, what: 'formation', wide: f.width_m });
});
test('guesses with the formations are kept apart from those without, and an old save opens whole', () => {
  const [a, b] = [L.regions[0], L.regions[1]], old = [{ ...G.judge(a.id, { x: 0, y: 0 }, { x: 0, y: 3000 }, 20, 1), map: L.id }, { ...G.judge(b.id, { x: 0, y: 0 }, { x: 0, y: 1500 }, 20, 2), map: L.id }], now = [{ ...G.judge(a.id, { x: 0, y: 0 }, { x: 0, y: 200 }, 20, 3), map: L.id, set: G.FORMATIONS }];
  const read = readLog({ trips: [], guesses: [...old, ...now, { ...old[0], set: 'other' }], trail: [] }, L.id).guesses; assert.deepEqual(read.slice(0, 2), old, 'old ones as they were, with no mark'); assert.deepEqual(read[2], now[0]); assert.ok(!('set' in read[3]));
  const t = G.sideBySide(read.slice(0, 3), L); assert.equal(t.was.n, 2); assert.equal(t.now.n, 1); near(t.was.median_m, 2250, 1); near(t.now.median_m, 200, 1e-6); const row = t.rows.find((r) => r.id === a.id); assert.equal(row.was.n, 1); assert.equal(row.now.n, 1); assert.equal(t.rows.find((r) => r.id === b.id).now, null); assert.deepEqual(G.sideBySide([], L).rows, []);
});

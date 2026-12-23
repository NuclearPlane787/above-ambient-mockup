// node --test tests/play-sim-whole.test.mjs: the sim with everybody's real parts: build.js, tool.js, rooms.js and heat.js, on level land.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/play/numbers.js';
import * as rooms from '../src/play/rooms.js';
import * as heat from '../src/play/heat.js';
import { createBuild } from '../src/play/build.js';
import { createTool } from '../src/play/tool.js';
import { createSim } from '../src/play/sim.js';
import { newGame, save, load, YARD } from '../src/play/saves.js';
import { mass } from '../src/play/goods.js';
import { dayCurve } from '../src/climate.js';

const station = { x: -2740, y: 2280, z: 176 }, X = station.x, Y = station.y, land = { height: () => 176 }, valley = (hour) => -12 + 8 * dayCurve(hour), deposits = [{ resource: 'rubiginite', x: X + 120, y: Y - 60, radius_m: 30, kind: 'rich' }];
function game({ G = newGame(N, { station }), outdoors = valley } = {}) {
  let sim = null; const build = createBuild(G, N, land, { pay: (...a) => sim.pay(...a), give: (...a) => sim.give(...a) }); sim = createSim({ G, N, build, rooms, heat, outdoors, land, deposits }); const tool = createTool({ G, N, build, sim, land }), events = [];
  for (const n of ['say', 'message', 'slow', 'stop', 'hot', 'closed', 'opened', 'hole', 'made', 'order', 'night', 'era', 'panel']) sim.on(n, (e) => events.push([n, e])); return { G, build, sim, tool, events, of: (n) => events.filter((e) => e[0] === n).map((e) => e[1]), go(s) { for (let t = 0; t < s - 1e-9; t += 0.25) sim.advance(0.25); } };
}
const rich = (g) => { const S = g.G.stores[0].goods; for (const [k, n] of Object.entries({ timber: 5000, rod: 500, crushed: 2000, charcoal: 2000, rubiginite: 1000 })) { g.G.dug_kg += (n - (S[k] ?? 0)) * N.ITEMS[k].kg; S[k] = n; } return g; }, I = X + YARD.free.i + 1, J = Y - 8, H = 5;
// Foundations, walls, a roof and a door, 8 x 12 x 5 m, in the free ground beside the store
function hut(g) {
  const { build } = g, must = (p, what) => { assert.ok(p.ok, `${what}: ${p.why}`); const ids = build.place(p); assert.ok(ids.length, what); return ids; }, a = (z) => ({ x: I + 0.05, y: J + 0.05, z }), b = (z) => ({ x: I + 7.95, y: J + 11.95, z }); must(build.plan('foundation', a(176), b(176), { mat: 'timber', lift: 0, turn: 0 }), 'foundations'); const z = g.G.frames[0].z, o = { mat: 'timber', height: H, lift: 0, turn: 0 };
  const walls = must(build.plan('wall', a(z), b(z), o), 'walls'), roof = must(build.plan('roof', a(z + H), b(z + H), o), 'roof'), [door] = must(build.plan('door', { x: I + 4.5, y: J, z: z + 0.5 }, null, o), 'door'); return { z, walls, roof, door };
}
const put = (g, kind, u, v, z) => { const p = g.build.plan(kind, { x: I + u + 0.5, y: J + v + 0.5, z }, null, { turn: 0, lift: 0 }); assert.ok(p.ok, `${kind}: ${p.why}`); const [id] = g.sim.place(p); assert.ok(id); return g.sim.at(id); };
const eye = (x, y, z) => ({ x, y, z }), to = (a, b) => { const d = [b.x - a.x, b.y - a.y, b.z - a.z], l = Math.hypot(...d); return { x: d[0] / l, y: d[1] / l, z: d[2] / l }; };

test('a hut of real pieces is a room at once, warms by its bloomery, and its door is opened by E', () => {
  const g = rich(game()), m0 = mass(g.G), h = hut(g); assert.ok(Math.abs(mass(g.G) - m0) < 1e-6, 'what was paid is in the walls'); const b = put(g, 'bloomery', 1, 8, h.z), c = put(g, 'crusher', 1, 1, h.z); g.go(0.25); assert.deepEqual(g.of('closed').map((e) => e.text), ['Closed: 8 × 12 × 5 m']); g.go(400); assert.ok(b.temp > g.sim.outside + 15, `${b.temp} in there, ${g.sim.outside} outside`); assert.equal(c.temp, b.temp);
  const from = eye(I + 4.5, J - 2, 177.7), look = g.build.ray(from, to(from, { x: I + 4.5, y: J, z: h.z + 1 }), 5); assert.equal(look.kind, 'piece'); assert.equal(look.id, h.door); assert.deepEqual(g.sim.describe(look), { title: 'Door', lines: ['Shut'], keys: [['E', 'open it']] }); const T = b.temp; g.sim.use(look); assert.deepEqual(g.sim.describe(look).lines, ['Open']); g.go(60); assert.ok(b.temp < T - 5, `${T} to ${b.temp}`); assert.equal(g.sim.rooms.length, 1, 'an open door still closes the room');
  const S = g.G; assert.ok(load(save(S, g.sim)), 'it can be saved'); const before = JSON.parse(save(S, g.sim)), k = game({ G: load(save(S, g.sim)) }); g.go(200); k.go(200); assert.deepEqual(JSON.parse(save(k.G, k.sim)), JSON.parse(save(g.G, g.sim)), 'and goes on the same'); assert.notDeepEqual(before, JSON.parse(save(g.G, g.sim)));
});
test('a wall taken out: no longer closed, and where the hole is; put back, closed again', () => {
  const g = rich(game()), h = hut(g); g.go(0.25); g.sim.ray(eye(I + 4, J + 6, h.z + 1.7), { x: 0, y: 1, z: 0 }, 5); g.build.remove(h.walls[2]); g.go(0.25); assert.equal(g.of('opened').length, 1); const [e] = g.of('hole'); assert.match(e.text, /gap/); assert.ok(g.sim.hole); assert.equal(g.sim.rooms.length, 0); assert.equal(g.build.undo().slice(0, 8), 'Put back'); g.go(0.25); assert.equal(g.of('closed').length, 2); assert.equal(g.sim.hole, null);
});
test('machines set up, undone and taken down by the tool: the crate is back, and nothing is lost', () => {
  const g = game(), { tool, G } = g, m0 = mass(G); tool.pick('crusher'); const from = eye(I - 1, J - 4, 177.7); tool.aim(from, to(from, { x: I + 3, y: J, z: 176 })); assert.ok(tool.ghost.ok, tool.ghost.why); tool.click(); assert.equal(G.machines.length, 1); assert.equal(G.crates.crusher, 0); g.go(2); assert.equal(G.machines[0].doing, 'crushed');
  assert.match(g.build.undo(), /crusher/i); assert.equal(G.machines.length, 0); assert.equal(G.crates.crusher, 1); assert.equal(G.stores[0].goods.rubiginite, N.START.store.rubiginite); assert.equal(mass(G), m0); tool.pick('crusher'); tool.aim(from, to(from, { x: I + 3, y: J, z: 176 })); tool.click(); tool.pick(null); if (!tool.taking) tool.take(); const m = G.machines[0]; tool.aim(from, to(from, { x: m.i + 1, y: m.j + 1, z: 177 })); tool.click(); assert.equal(G.machines.length, 0); assert.equal(G.crates.crusher, 1); assert.equal(mass(G), m0);
});
test('put back by undo, a thing is itself again: its id, its number and its recipe, so the steps before it still find it', () => {
  const g = rich(game()), { G, sim, tool, build } = g, m0 = mass(G); tool.pick('foundation'); const from = eye(I - 1, J - 4, 177.7); tool.aim(from, to(from, { x: I + 0.1, y: J + 0.1, z: 176 })); tool.click(); tool.aim(from, to(from, { x: I + 3.9, y: J + 3.9, z: 176.15 })); tool.click(); assert.ok(G.pieces.length);
  tool.pick('kiln'); tool.aim(from, to(from, { x: I + 2, y: J + 2, z: G.frames[0].z })); assert.ok(tool.ghost?.ok, tool.ghost?.why); tool.click(); const [k] = G.machines, id = k.id; sim.setRecipe(id, 'bricks'); tool.pick(null); tool.take(); tool.aim(from, to(from, { x: k.i + k.w / 2, y: k.j + k.d / 2, z: k.z + 1 })); tool.click(); assert.equal(G.machines.length, 0); tool.take();
  assert.match(build.undo(), /^Put back: kiln/); assert.equal(G.machines[0].id, id); assert.equal(G.machines[0].recipe, 'bricks'); assert.equal(G.machines[0].no, 1); assert.match(build.undo(), /^Undone: kiln/); assert.equal(G.machines.length, 0); assert.match(build.undo(), /^Undone/); assert.equal(G.pieces.length, 0, 'nothing is left on the foundation to hold it'); assert.equal(G.undo.length, 0); assert.ok(Math.abs(mass(G) - m0) < 1e-6);
});
test('set up anew by hand in the same place, a kiln waits for its recipe again and is switched on', () => {
  const g = rich(game()), { sim, G } = g, m = put(g, 'kiln', 6, 6, 176); sim.setRecipe(m.id, 'bricks'); sim.switch(m.id); sim.takeDown(m.id); const k = put(g, 'kiln', 6, 6, 176); assert.deepEqual([k.i, k.j, k.recipe, k.on], [m.i, m.j, null, true]); g.go(1); assert.deepEqual(sim.describe({ kind: 'machine', id: k.id }).lines, ['No recipe chosen']); assert.equal(G.machines.length, 1);
});
test('a store put back is the one its belt went to', () => {
  const g = rich(game()), { G, sim, build } = g, p = build.plan('store', { x: I + 6, y: J + 6, z: 176 }, null, { turn: 0, lift: 0 }); assert.ok(p.ok, p.why); const [id] = sim.place(p), s = sim.at(id), { name } = s, look = { kind: 'deposit', id: 0, item: 'rubiginite', x: X + 110, y: Y - 55, z: 176, dist: 3 }; for (let t = 0; t < 15; t += 0.25) sim.hold(look, 0.25, 'q'); const h = G.heaps[0];
  const q = build.plan('belt', { x: h.x, y: h.y, z: 176 }, { x: s.i + 1, y: s.j + 1, z: 177 }, { to: id }); assert.ok(q.ok, q.why); const [b] = sim.place(q); assert.equal(G.belts[0].to, id); const bare = ({ machine = null, store = null, belt = null }) => ({ ok: true, pieces: [], machine, store, belt }), line = { ...G.belts[0], item: 'rubiginite' }, box = { i: s.i, j: s.j, z: s.z, turn: s.turn, w: s.w, d: s.d, h: s.h };
  sim.takeDown(b); sim.takeDown(id); assert.equal(G.stores.length, 1); assert.deepEqual([...sim.place(bare({ store: box }))], [id]); assert.equal(sim.at(id).name, name); assert.deepEqual([...sim.place(bare({ belt: line }))], [b]); assert.equal(G.belts[0].to, id); const other = sim.place(bare({ store: box })); assert.equal(other.length, 0); assert.match(other.said, /stands there/);
});
test('a heap and a belt home: what the plan costs is what is paid, and the ore arrives', () => {
  const g = rich(game()), { G, sim, build } = g, look = { kind: 'deposit', id: 0, item: 'rubiginite', x: X + 110, y: Y - 55, z: 176, dist: 3 }, m0 = mass(G); for (let t = 0; t < 15; t += 0.25) sim.hold(look, 0.25, 'q'); const h = G.heaps[0]; assert.equal(h.n, N.HAND.heap_kg);
  const s = G.stores[0], p = build.plan('belt', { x: h.x, y: h.y, z: 176 }, { x: s.i + 1, y: s.j + 1, z: 177 }, {}); assert.ok(p.ok, p.why); const timber = s.goods.timber, [id] = sim.place(p); assert.ok(id); assert.equal(timber - s.goods.timber, p.cost.timber); const ore = s.goods.rubiginite; g.go(60); assert.ok(Math.abs(s.goods.rubiginite - ore - N.BELT.kg_min) < 1e-6); assert.ok(Math.abs(mass(G) - m0) < 1e-6);
  const from = eye(h.x - 10, h.y + 4, 177.7), l = sim.ray(from, to(from, { x: (G.belts[0].line[0][0] + G.belts[0].line[1][0]) / 2, y: (G.belts[0].line[0][1] + G.belts[0].line[1][1]) / 2, z: 176 }), 200); assert.equal(l?.kind, 'belt'); assert.match(sim.describe(l).lines[0], /120 kg a minute/); sim.takeDown(id); assert.equal(s.goods.timber, timber); assert.ok(Math.abs(mass(G) - m0) < 1e-6);
});
test('the first night in the open, and the second in a hut: failed, then passed', () => {
  const g = rich(game()), { G, sim } = g; for (const [kind, u, v] of [['bloomery', 1, 8], ['crusher', 1, 1], ['press', 5, 5], ['assembler', 4, 1]]) put(g, kind, u, v, 176); g.go(1500); const first = G.nights[0].result; assert.equal(first.pass, false); assert.match(first.why, /^No iron from 17:30|Press: /); assert.equal(G.era, 1);
  for (const id of G.machines.map((m) => m.id)) sim.takeDown(id); const h = hut(g); for (const [kind, u, v] of [['bloomery', 1, 8], ['crusher', 1, 1], ['press', 5, 5], ['assembler', 4, 1]]) put(g, kind, u, v, h.z); g.go(2400); const second = G.nights[1].result; assert.ok(second.pass, second.why); assert.equal(G.era, 2); assert.ok(G.spent_kg + (G.stores[0].goods.frame ?? 0) > 0, 'frames were made');
});
test('the machines are solid, you stand beside them, and nothing is set up on the board, the crates or the store', () => {
  const g = rich(game()), { G, sim, build } = g, h = hut(g), m = put(g, 'press', 3, 3, h.z), list = sim.solids(m.i + 1, m.j + 1, 4); assert.ok(list.some((b) => b.x === m.i + 1 && b.y === m.j + 1 && b.z1 === m.z + m.h)); for (const q of [G.stores[0], G.board, G.yard]) { const p = build.plan('stove', { x: q.i + q.w / 2, y: q.j + q.d / 2, z: 176 }, null, { turn: 0, lift: 0 }); const on = p.machine && p.machine.i < q.i + q.w && p.machine.i + p.machine.w > q.i && p.machine.j < q.j + q.d && p.machine.j + p.machine.d > q.j; assert.ok(!p.ok || !on, `${p.why}`); }
});
// A workshop with everything in it: a hut, five machines, a heap with its belt, and one undo step of every kind
function works() {
  const g = rich(game()), { G, sim, tool, build } = g, h = hut(g); for (const [kind, u, v] of [['bloomery', 1, 8], ['crusher', 1, 1], ['press', 5, 5], ['assembler', 4, 1]]) put(g, kind, u, v, h.z);
  for (let t = 0; t < 15; t += 0.25) sim.hold({ kind: 'deposit', id: 0, item: 'rubiginite', x: X + 110, y: Y - 55, z: 176, dist: 3 }, 0.25, 'q'); const s = G.stores[0]; sim.place(build.plan('belt', { x: G.heaps[0].x, y: G.heaps[0].y, z: 176 }, { x: s.i + 1, y: s.j + 1, z: 177 }, {}));
  const aim = (x, y, z) => { const e = eye(x - 4, y - 3, 178); tool.aim(e, to(e, { x, y, z })); }; tool.pick('stove'); aim(I + 14, J + 4, 176); tool.click(); tool.pick(null); tool.take(); const q = G.machines.at(-1); assert.equal(q.kind, 'stove'); aim(q.i + 0.5, q.j + 0.5, q.z + 1); tool.click(); tool.take(); build.remove(h.walls[0]); return g;
}
test('the same game however the frames fall, with the real parts, a door opened and fast-forward on the way', () => {
  const play = (frame) => { const g = works(), { G, sim, build } = g, door = G.pieces.find((p) => p.type === 'door').id; let n = 0, k = 0; const until = (steps) => { while (n < steps) { const most = (steps - n) * 0.25 / G.rate; n += sim.advance(Math.min(most, frame(k++))); } }; until(300); build.undo(); until(700); build.setOpen(door, true); until(900); build.setOpen(door, false); until(5200); return JSON.parse(save(G, sim)); };
  const a = play(() => 0.25), rand = (k) => 0.004 + 0.09 * Math.abs(Math.sin(k * 12.9898) * 43758.5453 % 1); assert.equal(a.nights.length, 1); assert.equal(a.machines.length, 4); assert.equal(a.t, 1300); assert.ok(Object.values(a.nights[0].strips).some((s) => s.v.some((v) => v > 0))); for (const frame of [() => 1 / 60, () => 1 / 144, rand]) assert.deepEqual(play(frame), a);
});
test('two thousand damaged saves: turned away, or played on without a stumble or a lost gram', () => {
  const g = works(); g.go(1700); assert.deepEqual([...new Set(g.G.undo.map((s) => s.did))].sort(), ['lifted', 'placed', 'set', 'taken'], 'a step of every kind'); const base = JSON.parse(save(g.G, g.sim)), leaves = [], BAD = [undefined, null, 0, -1, 1.5, 1e300, 'x', '', [], {}, true, [null], { a: null }, 999999, [1, 2, 3]]; assert.ok(load(JSON.stringify(base)));
  (function walk(v, path) { if (path.length) leaves.push(path); if (v && typeof v === 'object') for (const k of Object.keys(v)) { if (path.at(-1) === 'v' && Array.isArray(v) && +k > 2) break; walk(v[k], [...path, k]); } })(base, []); let ran = 0;
  for (let n = 0; n < 2000; n++) {
    const c = structuredClone(base), path = leaves[(n * 7919) % leaves.length], bad = BAD[(n * 31 + (n >> 4)) % BAD.length], key = path.at(-1); let p = c; for (const k of path.slice(0, -1)) p = p[k]; if (bad !== undefined) p[key] = bad; else if (Array.isArray(p)) p.splice(+key, 1); else delete p[key]; const what = `${path.join('.')} = ${JSON.stringify(bad)}`; let G = null; assert.doesNotThrow(() => { G = load(JSON.stringify(c)); }, what); if (!G) continue;
    const k = game({ G }), m0 = mass(G); ran++; try { k.go(5); for (let u = 0; u < 8; u++) k.build.undo(); k.go(1); save(G, k.sim); } catch (e) { assert.fail(`${what}: ${e.message}`); } assert.ok(Math.abs(mass(G) - m0) <= Math.max(1e-6, Math.abs(m0) * 1e-12), what); for (const m of G.machines) assert.ok([m.temp, m.v, m.left].every(Number.isFinite), what);
  }
  assert.ok(ran > 300, `${ran} were played on`); for (const f of [(q) => { q.pieces[3].j = 999999; }, (q) => { q.pieces[3].i += 700; }, (q) => { q.pieces[3].k = 1e6; }]) { const q = structuredClone(base); f(q); assert.equal(load(JSON.stringify(q)), null, 'a building a thousand kilometres wide'); }
});

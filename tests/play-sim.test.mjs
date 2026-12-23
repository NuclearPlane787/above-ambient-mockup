// node --test tests/play-sim.test.mjs: the clock, goods, machines, orders, the night's test and saves, with the real rooms and the real heat.
// The walls come from a stand-in for build.js (faces only), so that these tests say something about the sim alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as REAL from '../src/play/numbers.js';
import * as rooms from '../src/play/rooms.js';
import * as heat from '../src/play/heat.js';
import { createSim } from '../src/play/sim.js';
import { newGame, save, load, YARD } from '../src/play/saves.js';
import { mass, weigh, pay, amount, degrees, listed } from '../src/play/goods.js';
import { pace, run, states, minutes } from '../src/play/machines.js';
import { hourAt, dayAt, hhmm, judge, whenIs, SLOT_S, nightLength, giveOrder } from '../src/play/era1.js';
import { dayCurve } from '../src/climate.js';

// The game's numbers are there to be tuned: what these tests count with stands still
const N = { ...REAL, MORNING: null, START: { store: { timber: 1000, rubiginite: 260, crushed: 80, charcoal: 150, rod: 24 }, crates: { bloomery: 1, crusher: 1, press: 1, assembler: 1, kiln: 1, stove: 1 } },
  MACHINES: { ...REAL.MACHINES, stove: { ...REAL.MACHINES.stove, heat_kw: 10, fuel_kw: 10 }, kiln: { ...REAL.MACHINES.kiln, heat_kw: 20, fuel_kw: 20 }, bloomery: { ...REAL.MACHINES.bloomery, heat_kw: 60 }, crusher: { ...REAL.MACHINES.crusher, cost: { frame: 2, plate: 2 } } },
  RECIPES: { ...REAL.RECIPES, charcoal: { ...REAL.RECIPES.charcoal, in: { timber: 100 }, out: { charcoal: 25 }, air: 75, s: 120 }, bricks: { ...REAL.RECIPES.bricks, in: { clay: 30 }, out: { brick: 9 }, air: 3, s: 300 }, crushed: { ...REAL.RECIPES.crushed, in: { rubiginite: 50 }, out: { crushed: 50 }, air: 0, s: 20 }, bloom: { ...REAL.RECIPES.bloom, in: { crushed: 40, charcoal: 20 }, out: { bloom: 1, slag: 16 }, air: 27, s: 240 }, bars: { ...REAL.RECIPES.bars, in: { bloom: 1 }, out: { bar: 2, slag: 2 }, air: 0, s: 90 }, plates: { ...REAL.RECIPES.plates, in: { bar: 1 }, out: { plate: 1, rod: 5 }, air: 0, s: 60 } },
  STORE: { ...REAL.STORE, reach_m: 40, cost: { timber: 60, rod: 4 } }, BELT: { ...REAL.BELT, kg_min: 120, cost_m: { timber: 1, rod: 0.1 } }, HAND: { pack_kg: 100, fill_s: 5, heap_kg: 500, heap_s: 15, reach_m: 5 }, TEST: { from: 17.5, to: 7.5, speed: 0.8, iron_share: 0.97 },
  ORDERS: [{ id: 'iron', era: 1, text: 'Make iron.', want: { bloom: 1 }, keep: true }, { id: 'ten', era: 1, text: 'Ten frames, for the relay masts.', want: { frame: 10 }, gift: { crates: { bloomery: 1, press: 1 }, store: { timber: 600 } } }, { id: 'twenty', era: 1, text: 'Twenty more frames by tomorrow evening.', want: { frame: 20 }, by: ['evening', 1], gift: { store: { timber: 600, rod: 40 } } }] };
const station = { x: -2740, y: 2280, z: 176 }, X = station.x, Y = station.y, land = { height: () => 176 };
const valley = (hour) => -12 + 8 * dayCurve(hour), DEPOSITS = [{ resource: 'rubiginite', x: X + 200, y: Y, radius_m: 40, kind: 'rich' }, { resource: 'timber', x: X - 200, y: Y, radius_m: 40, kind: 'rich' }, { resource: 'clay', x: X, y: Y + 200, radius_m: 40, kind: 'rich' }, { resource: 'coal', x: X, y: Y - 200, radius_m: 40, kind: 'rich' }];

// Faces and openings as build.js keeps them, nothing else
function standIn(G) {
  const b = { version: 1, G, get frames() { return G.frames; }, faces: new Map(), under: () => ({ z: 176, on: 'land' }), setOpen(id, open) { const p = G.pieces.find((q) => q.id === id); p.open = open; b.refresh(); } };
  const over = { door: 1, big_door: 1, roof_vent: 1, wall_vent: 1 };
  b.refresh = () => { b.faces.clear(); for (const p of [...G.pieces].sort((a, c) => (over[a.type] ?? 0) - (over[c.type] ?? 0))) for (let u = 0; u < p.w; u++) for (let v = 0; v < p.h; v++) { const [i, j, k] = p.dir === 'z' ? [p.i + u, p.j + v, p.k] : p.dir === 'x' ? [p.i, p.j + u, p.k + v] : [p.i + u, p.j, p.k + v]; b.faces.set(`${p.frame}:${p.dir}:${i},${j},${k}`, { id: p.id, type: p.type, mat: p.mat, open: !!p.open }); } b.version++; };
  b.put = (type, dir, i, j, k, w, h, mat = 'timber', open = false) => { const p = { id: G.next++, type, mat, frame: 1, dir, i, j, k, w, h, open, paid: {} }; G.pieces.push(p); b.refresh(); return p.id; };
  // A closed box on foundations, w x d x h m, with a door in its west side and a vent in its roof, both shut
  b.box = (i, j, w, d, h, mat = 'timber') => { if (!G.frames.length) G.frames.push({ id: 1, z: 176.15 }); b.put('foundation', 'z', i, j, 0, w, d); b.put('roof', 'z', i, j, h, w, d, mat); for (const x of [i, i + w]) b.put('wall', 'x', x, j, 0, d, h, mat); for (const y of [j, j + d]) b.put('wall', 'y', i, y, 0, w, h, mat); return { door: b.put('door', 'x', i, j + 2, 0, 1, 2), vent: b.put('roof_vent', 'z', i + 2, j + 2, h, 2, 1) }; };
  b.refresh(); return b;
}
function game({ outdoors = valley, G = newGame(N, { station, seed: 1 }), deposits = DEPOSITS, numbers = N } = {}) {
  const build = standIn(G), sim = createSim({ G, N: numbers, build, rooms, heat, outdoors, land, deposits }), events = [];
  for (const n of ['say', 'message', 'slow', 'stop', 'hot', 'closed', 'opened', 'hole', 'made', 'order', 'night', 'era', 'panel']) sim.on(n, (e) => events.push([n, e]));
  return { G, build, sim, events, of: (n) => events.filter((e) => e[0] === n).map((e) => e[1]), go(s, frame = 0.25) { const r = G.rate; for (let t = 0; t < s - 1e-9; t += frame) sim.advance(frame); return r; } };
}
const plan = (kind, i, j, z = 176) => ({ ok: true, machine: { kind, i, j, z, turn: 0, w: N.MACHINES[kind].size[0], d: N.MACHINES[kind].size[1], h: N.MACHINES[kind].size[2] } }), near = (a, b, e, text) => assert.ok(Math.abs(a - b) <= e, `${text ?? ''} ${a}, not ${b}`);
const set = (g, kind, i, j, z) => { const [id] = g.sim.place(plan(kind, X + 10 + i, Y + j, z)); assert.ok(id, `${kind} stands`); return g.sim.at(id); }, warm = () => 10;

// ---- the clock ----
test('a day is 2,400 s from 16:30 on day 1, and the hours follow from t', () => {
  const g = game(); assert.equal(g.G.t, 0); assert.equal(g.G.hour, 16.5); assert.equal(g.G.day, 1); assert.equal(hhmm(0, N.CLOCK), '16:30');
  g.go(100); assert.equal(g.G.hour, 17.5); g.go(650); assert.equal(g.G.hour, 0); assert.equal(g.G.day, 2); g.go(1650); assert.equal(g.G.t, 2400); assert.equal(g.G.hour, 16.5); assert.equal(g.G.day, 2);
  assert.equal(whenIs(1, 17.5, N.CLOCK), 100); assert.equal(whenIs(2, 7.5, N.CLOCK), 1500); assert.equal(dayAt(1500, N.CLOCK), 2); assert.equal(hourAt(1500, N.CLOCK), 7.5);
});
test('steps are 0.25 s, what is left over waits, and at 8x there are eight times as many', () => {
  const g = game({ outdoors: warm }); assert.equal(g.sim.advance(0.1), 0); assert.equal(g.sim.advance(0.1), 0); assert.equal(g.sim.advance(0.1), 1); assert.equal(g.G.t, 0.25); assert.equal(g.sim.advance(1), 4); g.G.rate = 8; assert.equal(g.sim.advance(1), 32); assert.equal(g.sim.advance(0), 0); assert.equal(g.sim.advance(NaN), 0);
});

// ---- the speed rule ----
test('full speed from -5 to 70 °C, straight down to nothing at -20 and 90, on again past -15 and 50', () => {
  const K = N.TEMPER, v = (T, off = false) => pace(T, off, K); for (const T of [-5, 0, 30, 70]) assert.deepEqual(v(T), { v: 1, off: false, why: null });
  near(v(-12.5).v, 0.5, 1e-12); assert.equal(v(-12.5).why, 'cold'); near(v(80).v, 0.5, 1e-12); assert.equal(v(80).why, 'hot'); near(v(-10).v, 2 / 3, 1e-12);
  assert.deepEqual(v(-20), { v: 0, off: 'cold', why: 'cold' }); assert.deepEqual(v(90), { v: 0, off: 'hot', why: 'hot' });
  for (const T of [-19, -16, -15]) assert.equal(v(T, 'cold').v, 0, `still off at ${T}`); near(v(-14.9, 'cold').v, 5.1 / 15, 1e-12); for (const T of [89, 60, 50]) assert.equal(v(T, 'hot').v, 0); assert.equal(v(49.9, 'hot').v, 1);
});
test('hardy machines work at -40 and at 200 °C, the others stop there', () => {
  for (const [T, why] of [[-40, 'cold'], [200, 'hot']]) { const g = game({ outdoors: () => T }), b = set(g, 'bloomery', 0, 0), c = set(g, 'crusher', 4, 0); g.go(1); assert.equal(b.v, 1); assert.equal(b.why, null); assert.equal(c.v, 0); assert.ok(c.off); assert.equal(c.why, why); }
});

// ---- recipes ----
test('no recipe makes or loses a gram', () => { for (const [id, r] of Object.entries(REAL.RECIPES)) near(weigh(r.in), weigh(r.out) + r.air, 1e-9, id); });
test('a bloomery takes a whole batch, works 240 s and gives a bloom and slag; half as fast at -12.5 °C goes for the crusher', () => {
  const g = game({ outdoors: () => -12.5 }), b = set(g, 'bloomery', 0, 0), S = g.G.stores[0]; g.G.stores[0].goods.crushed = 40; delete S.goods.rubiginite; g.go(0.25); assert.equal(b.doing, 'bloom'); assert.equal(S.goods.crushed, undefined); assert.equal(S.goods.charcoal, 130); g.go(239.5); assert.equal(S.goods.bloom, undefined); g.go(0.25); assert.equal(S.goods.bloom, 1); assert.equal(S.goods.slag, 16); assert.equal(g.G.air_kg, 27);
  g.go(1); assert.equal(b.why, 'goods'); assert.equal(b.v, 0); assert.equal(g.sim.describe({ kind: 'machine', id: b.id }).lines[0], 'Waiting for crushed ore');
  const h = game({ outdoors: () => -12.5 }), c = set(h, 'crusher', 0, 0); h.go(39.75); assert.equal(h.G.stores[0].goods.crushed, 80); h.go(0.25); assert.equal(h.G.stores[0].goods.crushed, 130); near(c.v, 0.5, 1e-9);
});
test('a kiln waits for the choice, then burns 20 kW of timber; a stove burns 10 kW', () => {
  const g = game({ outdoors: warm }), k = set(g, 'kiln', 0, 0), S = g.G.stores[0].goods; g.go(2); assert.equal(g.sim.describe({ kind: 'machine', id: k.id }).lines[0], 'No recipe chosen'); assert.equal(S.timber, 1000);
  g.sim.setRecipe(k.id, 'charcoal'); g.go(120); assert.equal(S.charcoal, 175); near(S.timber, 900 - 20 / 6.9 * 2, 1e-6, 'fuel'); near(k.burnt, 20 / 6.9 * 2, 1e-6);
  const h = game({ outdoors: warm }), s = set(h, 'stove', 0, 0); h.go(60); near(h.G.stores[0].goods.timber, 1000 - 10 / 6.9, 1e-6); assert.equal(s.v, 1); assert.equal(h.sim.describe({ kind: 'machine', id: s.id }).lines[0], 'Burning');
  delete h.G.stores[0].goods.timber; h.go(60); near(h.G.stores[0].goods.charcoal, 150 - 10 / 13.9, 1e-6); delete h.G.stores[0].goods.charcoal; h.go(1); assert.equal(s.why, 'fuel');
});
test('a press left to itself makes bars first, then plates; a recipe chosen by hand is kept', () => {
  const g = game({ outdoors: warm }), p = set(g, 'press', 0, 0), S = g.G.stores[0].goods; S.bloom = 1; g.go(1); assert.equal(p.doing, 'bars'); g.go(89); assert.equal(S.bar, 2); g.go(1); assert.equal(p.doing, 'plates'); g.go(120); assert.equal(S.plate, 2); assert.equal(S.rod, 34);
  g.sim.setRecipe(p.id, 'wire'); g.go(1); assert.equal(p.why, 'goods'); assert.equal(g.sim.describe({ kind: 'machine', id: p.id }).lines[0], 'Waiting for soft copper');
});
test('a change of recipe gives the batch back; switched off, the batch waits', () => {
  const g = game({ outdoors: warm }), k = set(g, 'kiln', 0, 0), S = g.G.stores[0].goods, m0 = mass(g.G); S.clay = 60; g.G.dug_kg += 60; g.sim.setRecipe(k.id, 'bricks'); g.go(10); assert.equal(S.clay, 30); g.sim.switch(k.id); const left = k.left; g.go(30); assert.equal(k.left, left); assert.equal(k.why, 'switched off'); g.sim.setRecipe(k.id, 'charcoal'); assert.equal(S.clay, 60); assert.equal(k.doing, null); g.sim.switch(k.id); g.go(1); assert.equal(k.doing, 'charcoal'); near(mass(g.G), m0, 1e-6);
});
test('out of reach of every store it says so, and a finished batch waits for one', () => {
  const g = game({ outdoors: warm }), b = set(g, 'crusher', 60, 0); g.go(1); assert.equal(b.why, 'no store'); assert.equal(g.sim.describe({ kind: 'machine', id: b.id }).lines[0], 'No store within 40 m');
  g.G.stores[0].goods.timber = 1000; const [s] = g.sim.place({ ok: true, store: { i: X + 40, j: Y, z: 176, turn: 0, w: 2, d: 2, h: 2 } }); assert.ok(s); g.sim.at(s).goods.rubiginite = 50; g.G.dug_kg += 50; const m0 = mass(g.G); g.go(5); assert.equal(b.doing, 'crushed'); g.sim.takeDown(s); g.go(30); assert.equal(b.doing, 'crushed'); assert.equal(b.why, 'no store'); near(mass(g.G), m0, 1e-6);
});

// ---- the hands ----
test('E fills the pack with 100 kg in 5 s, E at the store empties it, and Q digs 500 kg in 15 s', () => {
  const g = game(), look = { kind: 'deposit', id: 0, item: 'rubiginite', x: X + 200, y: Y, z: 176, dist: 3 }, m0 = mass(g.G); g.sim.use(look); let p = 0; for (let t = 0; t < 2.5 - 1e-9; t += 1 / 60) p = g.sim.hold(look, 1 / 60); near(p, 0.5, 0.01); near(g.G.pack.n, 50, 5); for (let t = 0; t < 2.6; t += 1 / 60) p = g.sim.hold(look, 1 / 60); assert.equal(p, 1); assert.equal(g.G.pack.n, 100); assert.equal(g.G.pack.item, 'rubiginite');
  const other = { ...look, id: 1, item: 'timber' }; assert.match(g.sim.use(other).said, /You carry 100 kg rubiginite/); assert.equal(g.sim.hold(other, 1), 0);
  const store = { kind: 'store', id: 1 }; assert.deepEqual(g.sim.describe(store).keys, [['E', 'put down 100 kg rubiginite']]); g.sim.use(store); assert.equal(g.G.stores[0].goods.rubiginite, 360); assert.equal(g.G.pack.n, 0); g.sim.use(store); assert.deepEqual(g.of('panel').at(-1), { name: 'store', id: 1 });
  for (let t = 0; t < 15 - 1e-9; t += 0.05) g.sim.hold(look, 0.05, 'Q'); assert.equal(g.G.heaps.length, 1); assert.equal(g.G.heaps[0].n, 500); near(mass(g.G), m0, 1e-6);
  const heap = { kind: 'heap', id: g.G.heaps[0].id, item: 'rubiginite', x: X + 200, y: Y, z: 176, dist: 3 }; for (let t = 0; t < 5.01; t += 0.05) g.sim.hold(heap, 0.05); assert.equal(g.G.heaps[0].n, 400); assert.equal(g.G.pack.n, 100); near(mass(g.G), m0, 1e-6);
  g.sim.use(store); g.sim.take(1, 'rod'); assert.equal(g.G.pack.item, 'rod'); assert.equal(g.G.pack.n, 24); g.sim.take(1, 'timber'); assert.equal(g.G.pack.item, 'timber'); assert.equal(g.G.stores[0].goods.rod, 24); near(mass(g.G), m0, 1e-6);
});
test("only this era's resources can be dug", () => { const g = game(), look = { kind: 'deposit', id: 3, item: 'coal', x: X, y: Y - 200, z: 176, dist: 3 }; assert.equal(g.sim.use(look).said, 'Coal: not before Era 2'); assert.equal(g.sim.hold(look, 1), 0); assert.equal(g.G.pack.item, null); assert.deepEqual(g.sim.describe(look).lines, ['Not before Era 2']); });
test('a belt brings 120 kg a minute until the heap is used up, and the heap can be dug again', () => {
  const g = game(), look = { kind: 'deposit', id: 0, item: 'rubiginite', x: X + 180, y: Y, z: 176, dist: 3 }; for (let t = 0; t < 15 - 1e-9; t += 0.25) g.sim.hold(look, 0.25, 'Q'); const h = g.G.heaps[0], m0 = mass(g.G);
  const [id] = g.sim.place({ ok: true, belt: { item: 'rubiginite', from: { x: h.x, y: h.y }, to: 1, line: [[h.x, h.y], [X + 8, Y]], m: 172 } }); assert.ok(id); assert.deepEqual(g.G.belts[0].paid, { timber: 172, rod: 18 }); near(mass(g.G), m0, 1e-6, 'its price'); g.go(60); assert.equal(h.n, 380); assert.equal(g.G.stores[0].goods.rubiginite, 380); g.go(200); assert.equal(h.n, 0); assert.equal(g.G.stores[0].goods.rubiginite, 760); assert.ok(g.G.heaps.includes(h)); assert.match(g.of('say').at(-1).text, /used up/);
  g.sim.hold({ ...look, kind: 'heap', id: h.id }, 1.5, 'Q'); assert.equal(h.n, 50); g.go(10); near(mass(g.G), m0, 1e-6); g.sim.takeDown(id); assert.equal(g.G.belts.length, 0); near(mass(g.G), m0, 1e-6);
});

// ---- setting up and taking down ----
test('a crate costs nothing, without one the price is paid, and everything comes back', () => {
  const g = game({ outdoors: warm }), S = g.G.stores[0].goods, m0 = mass(g.G), c = set(g, 'crusher', 0, 0); assert.equal(g.G.crates.crusher, 0); assert.equal(c.paid, null); const no = g.sim.place(plan('crusher', X + 14, Y)); assert.equal(no.length, 0); assert.match(no.said, /0 frames of 2, 0 iron plates of 2/);
  S.frame = 2; S.plate = 2; g.G.dug_kg += 34; const d = set(g, 'crusher', 4, 0); assert.equal(S.frame, undefined); assert.equal(d.no, 2); assert.equal(g.sim.describe({ kind: 'machine', id: d.id }).title, 'Crusher 2'); g.go(5); assert.equal(c.doing, 'crushed'); assert.equal(S.rubiginite, 160); near(mass(g.G), m0, 1e-6);
  g.sim.takeDown(c.id); assert.equal(g.G.crates.crusher, 1); assert.equal(S.rubiginite, 210); const back = g.sim.takeDown(d.id); assert.deepEqual(back, { rubiginite: 50, frame: 2, plate: 2 }); assert.equal(S.rubiginite, 260); assert.equal(S.frame, 2); near(mass(g.G), m0, 1e-6);
});
test('a store taken down hands its goods to the next one; the station keeps its own', () => { const g = game(), m0 = mass(g.G), [id] = g.sim.place({ ok: true, store: { i: X + 30, j: Y, z: 176, turn: 0, w: 2, d: 2, h: 2 } }); assert.equal(g.G.stores[0].goods.timber, 940); g.G.stores[1].goods.clay = 70; g.G.dug_kg += 70; g.sim.takeDown(id); assert.equal(g.G.stores.length, 1); assert.equal(g.G.stores[0].goods.clay, 70); assert.equal(g.G.stores[0].goods.timber, 1000); near(mass(g.G), m0, 1e-6); g.sim.takeDown(1); assert.equal(g.G.stores.length, 1); });
test('paying takes from the nearest store first, and all of it or nothing', () => { const g = game(), [id] = g.sim.place({ ok: true, store: { i: X + 30, j: Y, z: 176, turn: 0, w: 2, d: 2, h: 2 } }), s = g.sim.at(id); s.goods.timber = 50; assert.equal(g.sim.pay(X + 31, Y, { timber: 60 }), true); assert.equal(s.goods.timber, undefined); assert.equal(g.G.stores[0].goods.timber, 930); assert.equal(g.sim.pay(X + 31, Y, { timber: 10, brick: 1 }), false); assert.equal(g.G.stores[0].goods.timber, 930); assert.equal(g.sim.pay(X + 500, Y, { timber: 1 }), false); });

// ---- rooms and heat ----
test('a machine in a closed room feels its heat; the watts are those of what runs', () => {
  const g = game({ outdoors: () => -10 }), box = g.build.box(X + 20, Y, 8, 8, 4); const b = set(g, 'bloomery', 12, 2, 176.15), c = set(g, 'crusher', 15, 2, 176.15), out = set(g, 'press', 0, 10); g.go(1); assert.deepEqual(g.of('closed').map((e) => e.text), ['Closed: 8 × 8 × 4 m']); assert.equal(g.sim.rooms.length, 1);
  const r = g.sim.rooms[0]; near(g.sim.heat.info(r.id).source, 1000 * (60 + N.MACHINES.crusher.heat_kw * c.v), 1e-6); near(out.temp, -10, 1e-9); g.go(60); assert.ok(b.temp > 40, `${b.temp}`); assert.equal(b.temp !== out.temp, true); assert.equal(g.sim.room(X + 21, Y + 1, 177).id, r.id); near(g.sim.tempAt(X + 21, Y + 1, 177), g.sim.heat.T(r.id), 1e-12); assert.equal(g.sim.tempAt(X, Y, 177), -10);
  g.G.rate = 8; g.go(200); assert.ok(g.of('hot').length === 1, 'said once'); assert.equal(g.G.rate, 1); assert.ok(c.v < 1); assert.match(g.sim.describe({ kind: 'machine', id: c.id }).lines[0], /(\d+% · too hot, \d+ °C|Stopped · too hot, \d+ °C)/);
  g.sim.use({ kind: 'piece', id: box.door }); assert.equal(g.G.pieces.find((p) => p.id === box.door).open, true); assert.equal(g.sim.describe({ kind: 'piece', id: box.door }).lines[0], 'Open'); g.sim.use({ kind: 'piece', id: box.vent }); const T0 = c.temp; g.go(120); assert.ok(c.temp < T0 - 40, `${T0} to ${c.temp}`);
  g.G.pieces = g.G.pieces.filter((p) => p.type !== 'roof' && p.type !== 'roof_vent'); g.build.refresh(); g.go(1); assert.equal(g.sim.rooms.length, 0); assert.equal(g.of('opened').length, 1); near(b.temp, -10, 1e-9);
});

// ---- fast-forward ----
test('fast-forward ends when a machine slows, stops, or a message comes, and what is left of the frame goes on at normal speed', () => {
  let T = 0; const g = game({ outdoors: () => T }), c = set(g, 'crusher', 0, 0); g.G.stores[0].goods.rubiginite = 5000; g.go(1); g.G.rate = 8; g.go(5); assert.equal(g.G.rate, 8); T = -8; assert.equal(g.sim.advance(1), 1 + 3, 'one at 8x, and the rest of the second at normal speed'); assert.equal(g.G.rate, 1); assert.equal(g.of('slow').length, 1); assert.equal(g.sim.describe({ kind: 'machine', id: c.id }).lines[0], '80% · too cold, −8 °C');
  g.G.rate = 8; g.go(5); assert.equal(g.G.rate, 8, 'known already'); T = -11; g.sim.advance(0.25); assert.equal(g.G.rate, 1, 'below what the test asks'); assert.equal(g.of('slow').length, 2); g.G.rate = 8; g.go(5); assert.equal(g.G.rate, 8); T = -21; g.sim.advance(0.25); assert.equal(g.G.rate, 1); assert.equal(g.of('stop').length, 1); assert.equal(g.sim.describe({ kind: 'machine', id: c.id }).lines[0], 'Stopped · too cold, −21 °C'); g.G.rate = 8; g.go(5); assert.equal(g.G.rate, 8);
  T = 0; g.go(5); T = -8; g.go(1); assert.equal(g.of('slow').length, 3); assert.equal(g.G.rate, 1);
  const h = game({ outdoors: warm }); set(h, 'bloomery', 0, 0); h.G.rate = 8; h.go(31); assert.equal(h.G.stores[0].goods.bloom, 1); assert.equal(h.G.rate, 1); assert.equal(h.of('order').length, 1);
});

// ---- orders ----
test('the orders one after the other: what stays, what goes with the survey, what it sends', () => {
  const g = game({ outdoors: warm }), G = g.G, S = G.stores[0].goods, m0 = mass(G); assert.equal(G.said[0].text, N.ORDERS[0].text); g.go(0.25); assert.equal(g.of('message').length, 1); set(g, 'bloomery', 0, 0); g.go(240); assert.equal(G.orders.at, 1); assert.equal(S.bloom, 1, 'the first bloom stays'); assert.match(G.said.at(-1).text, /Ten frames, for the relay masts/); near(mass(G), m0, 1e-6);
  S.frame = 7; G.dug_kg += 84; g.go(1); assert.equal(G.orders.made.frame, 7); S.frame = 11; G.dug_kg += 48; const timber = S.timber; g.go(0.25); assert.equal(G.orders.at, 2); assert.equal(S.frame, 1); assert.equal(G.spent_kg, 120); assert.equal(S.timber, timber + 600); assert.equal(G.crates.bloomery, 1); assert.equal(G.crates.press, 2); near(mass(G), m0, 1e-6); assert.equal(hhmm(G.orders.due, N.CLOCK), '17:30'); assert.equal(dayAt(G.orders.due, N.CLOCK), G.day + 1);
  g.go(G.orders.due - G.t - 0.25); assert.equal(G.orders.at, 2); g.go(0.25); assert.equal(G.orders.at, 3); assert.equal(S.frame, 1, 'what there is stays'); assert.match(G.said.map((m) => m.text).join('|'), /The survey party has left. 1 of 20 frames were ready/); assert.deepEqual(G.orders.done.map((d) => d.met), [true, true, false]); near(mass(G), m0, 1e-6);
});

// ---- the night ----
const stocked = (g) => Object.assign(g.G.stores[0].goods, { crushed: 5000, charcoal: 5000, rubiginite: 5000, bloom: 50 });
test('a night of iron at full speed passes and opens Era 2', () => {
  const g = game({ outdoors: warm }); stocked(g); set(g, 'bloomery', 0, 0); const c = set(g, 'crusher', 4, 0); g.go(100); assert.equal(g.G.nights.length, 1); assert.equal(g.G.nights[0].result, null); g.go(1399.75); assert.equal(g.G.nights[0].result, null); g.go(0.25); const n = g.G.nights[0]; assert.equal(g.G.t, 1500); assert.ok(n.result.pass, n.result.why); assert.equal(n.result.iron, 1); assert.equal(n.result.slowest, 1); assert.equal(g.G.era, 2); assert.deepEqual(g.of('era'), [{ era: 2 }]); assert.equal(g.of('night').length, 1);
  assert.equal(n.strips[c.id].v.length, nightLength(N) / SLOT_S); assert.ok(n.strips[c.id].v.every((v) => v === 1)); assert.match(g.G.said.at(-1).text, /Night 1, 17:30 to 07:30\. Iron all night.*passed it/); g.go(1000); assert.equal(g.G.nights.length, 2); assert.equal(g.G.nights[1].day, 2);
});
test('a cold press fails it, and the text says which, when and how slow', () => {
  const g = game(); stocked(g); set(g, 'bloomery', 0, 0); const p = set(g, 'press', 4, 0); g.go(1500); const r = g.G.nights[0].result; assert.equal(r.pass, false); assert.equal(r.iron, 1); assert.equal(r.slowest, 0); assert.equal(g.G.era, 1); assert.match(r.why, /^Press: stood still at 0[45]:\d\d, too cold at −(19|20) °C\. Slow from 19:\d\d\.$/); assert.ok(p.id in g.G.nights[0].strips);
  assert.doesNotMatch(r.why, /wall|door|vent|shelter|indoors|roof|warm|should|must|try/i);
});
test('the sledge comes every morning, whatever the night was like, and its timber counts as coming from outside', () => {
  const M = { ...N, MORNING: { timber: 600 } }, g = game({ numbers: M }), had = g.G.stores[0].goods.timber, dug = g.G.dug_kg; g.go(1499.75); assert.equal(g.G.stores[0].goods.timber, had); g.go(0.25); assert.equal(g.G.nights[0].result.pass, false);
  assert.equal(g.G.stores[0].goods.timber, had + 600); assert.equal(g.G.dug_kg, dug + 600); assert.equal(g.G.said.at(-1).text, 'The morning sledge has left 600 kg timber at the station.'); g.go(2400); assert.equal(g.G.stores[0].goods.timber, had + 1200);
});
test('an order with hours to do it in is due at the first evening or morning at least so far away', () => {
  const by = (t, hours) => { const M = { ...N, ORDERS: [{ id: 'x', era: 1, text: '', want: { frame: 1 }, by: { hours } }] }, G = newGame(N, { station, seed: 1 }); G.t = t; giveOrder(G, M, 0); return [dayAt(G.orders.due, N.CLOCK), hhmm(G.orders.due, N.CLOCK)]; };
  assert.deepEqual(by(0, 30), [3, '07:30']); assert.deepEqual(by(whenIs(2, 11, N.CLOCK), 30), [3, '17:30']); assert.deepEqual(by(whenIs(2, 11.5, N.CLOCK), 30), [3, '17:30']); assert.deepEqual(by(whenIs(2, 12, N.CLOCK), 30), [4, '07:30']); assert.deepEqual(by(whenIs(3, 3.5, N.CLOCK), 30), [4, '17:30']);
});
test('a night without iron fails, but a machine that merely has no goods is not slow', () => {
  const g = game({ outdoors: warm }), S = g.G.stores[0].goods; for (const k of Object.keys(S)) delete S[k]; S.crushed = 80; S.charcoal = 40; set(g, 'bloomery', 0, 0); const c = set(g, 'assembler', 4, 0); g.go(1500); const n = g.G.nights[0]; assert.equal(n.result.pass, false); assert.equal(n.result.slowest, 1); assert.ok(n.strips[c.id].v.every((v) => v === null)); near(n.result.iron, 380 / 1400, 1e-9); assert.equal(n.result.why, 'No iron from 21:18 to 07:30: the bloomery was waiting for crushed ore.');
  const h = game({ outdoors: warm }); h.go(1500); assert.equal(h.G.nights[0].result.why, 'No iron all night: no bloomery was set up.');
});
test('a short pause is allowed: 97% of the night', () => { const n = { from_t: 100, to_t: 1500, iron_s: 1400 * 0.97, strips: {}, gaps: [{ from: 200, to: 242, why: null }] }; assert.equal(judge(n, N).pass, true); n.iron_s -= 1; assert.equal(judge(n, N).pass, false); });

// ---- the same every time ----
const evening = (frame, more = () => {}) => {                         // a first evening, the same actions at the same steps, frames of any length
  const g = game(), G = g.G; let i = 0; const upTo = (t) => { while (G.t < t - 1e-9) { g.sim.advance(Math.min(frame(i++), Math.max(1e-4, (t - G.t) / G.rate))); more(g); } };
  upTo(10); set(g, 'bloomery', 0, 0); set(g, 'crusher', 4, 0); upTo(20); set(g, 'press', 0, 4); set(g, 'assembler', 4, 4); const k = set(g, 'kiln', 8, 0); g.sim.setRecipe(k.id, 'charcoal'); upTo(60); g.build.box(X + 10, Y - 1, 12, 10, 5); upTo(80); G.rate = 8; upTo(500); G.rate = 1; g.sim.use({ kind: 'piece', id: G.pieces.find((p) => p.type === 'door').id }); upTo(520); G.rate = 8; upTo(1600); G.rate = 1; return g;
};
test('the same game whatever the frames', () => {
  const all = [() => 0.25, () => 1 / 60, () => 1 / 7, (i) => [0.004, 0.1, 0.033, 0.017, 0.09][i % 5]].map((f) => { const g = evening(f); return JSON.stringify({ ...g.G, heat: g.sim.heat.save() }); }); for (const a of all) assert.equal(a, all[0]);
});
test('a save in the middle goes on as if nothing had happened', () => {
  const a = evening(() => 0.25), g = evening(() => 0.25), G2 = load(save(g.G, g.sim)); assert.ok(G2); const h = game({ G: G2 }); h.build.version = 1; a.G.rate = h.G.rate = 8; for (const q of [a, h]) for (let t = 0; t < 100; t++) q.sim.advance(0.5); const x = JSON.parse(save(a.G, a.sim)), y = JSON.parse(save(h.G, h.sim)); near(x.heat.rooms[0].T, y.heat.rooms[0].T, 1e-9); x.heat = y.heat = null; assert.deepEqual(y, x);
});
test('an hour with everything going on, and not a milligram made or lost', () => {
  const g = game({ numbers: REAL, G: newGame(REAL, { station }) }), G = g.G, { sim } = g, m0 = mass(G), dep = (i) => ({ kind: 'deposit', id: i, item: DEPOSITS[i].resource, x: DEPOSITS[i].x, y: DEPOSITS[i].y, z: 176, dist: 3 }); let worst = 0, n = 0; const check = () => { worst = Math.max(worst, Math.abs(mass(G) - m0)); };
  const ids = ['bloomery', 'crusher', 'press', 'assembler', 'kiln', 'stove'].map((k, i) => set(g, k, i * 4, 0).id); sim.setRecipe(ids[4], 'charcoal'); g.build.box(X + 9, Y - 1, 27, 6, 5);
  for (let round = 0; G.t < 3600; round++) {
    for (const i of [0, 1, 2]) for (let k = 0; k < 40; k++) { sim.hold(dep(i), 0.4, k < 30 ? 'q' : 'e'); if (k === 39) sim.use({ kind: 'store', id: 1 }); check(); }
    if (round === 0) for (const h of [...G.heaps]) { G.stores[0].goods.timber += 400; G.stores[0].goods.rod = (G.stores[0].goods.rod ?? 0) + 60; G.dug_kg += 430; assert.ok(sim.place({ ok: true, belt: { item: h.item, from: { x: h.x, y: h.y }, to: 1, line: [[h.x, h.y], [X + 8, Y]], m: 200 } }).length); check(); }
    sim.setRecipe(ids[4], ['charcoal', 'bricks', 'charcoal', 'quicklime'][round % 4]); if (round % 3 === 1) { const id = ids[1 + (round % 3)]; const m = sim.at(id); sim.takeDown(id); check(); ids[1 + (round % 3)] = sim.place({ ok: true, machine: { ...m } })[0]; } if (round % 2) sim.switch(ids[2]);
    if (G.stores.length < 3 && round % 4 === 2) sim.place({ ok: true, store: { i: X + 40 + round, j: Y + 9, z: 176, turn: 0, w: 2, d: 2, h: 2 } }); else if (G.stores.length > 1 && round % 4 === 0) sim.takeDown(G.stores.at(-1).id); if (sim.pay(X, Y, { timber: 20 })) { G.pieces.push({ id: G.next++, type: 'stairs', mat: 'timber', frame: 1, dir: 'n', i: X, j: Y, k: 0, w: 2, h: 1, open: false, paid: { timber: 20 } }); }
    for (let k = 0; k < 400; k++) { sim.advance(0.25); if (++n % 8 === 0) check(); G.rate = 8; }
  }
  assert.ok(worst < 1e-6, `${worst} kg off`); assert.ok(G.stores[0].goods.slag > 0 && G.air_kg > 100, 'it did work'); assert.ok(mass(load(save(G, sim))) - m0 < 1e-6);
});

// ---- saves ----
test('a new game: 16:30 on day 1, its things clear of the hut, level ground free beside them', () => {
  const G = newGame(N, { station, seed: 3 }), hut = [X - 8.66, Y + 5]; assert.equal(G.hour, 16.5); assert.ok(G.stores[0].home); assert.deepEqual(G.stores[0].goods, N.START.store); assert.deepEqual(G.crates, N.START.crates); assert.notEqual(G.crates, N.START.crates); assert.ok(YARD.free.w >= 30 && YARD.free.d >= 30);
  for (const q of [G.stores[0], G.board, G.yard]) { const dx = Math.max(q.i - hut[0], hut[0] - q.i - q.w, 0), dy = Math.max(q.j - hut[1], hut[1] - q.j - q.d, 0); assert.ok(Math.hypot(dx, dy) >= 8 + 4.4, `${Math.hypot(dx, dy)}`); assert.ok(q.i + q.w <= X + YARD.free.i); } const s = G.stores[0], f = YARD.free; for (const [x, y] of [[f.i, f.j], [f.i + f.w, f.j], [f.i, f.j + f.d], [f.i + f.w, f.j + f.d]]) assert.ok(Math.hypot(X + x - s.i - 1, Y + y - s.j - 1) <= N.STORE.reach_m, 'in reach of the store');
  assert.deepEqual(JSON.parse(JSON.stringify(G)), G, 'plain data');
});
test('bad or old texts give null and never throw', () => {
  const G = newGame(N, { station }), t = save(G); assert.deepEqual(load(t), G); for (const bad of [null, undefined, '', '{}', '[]', 'null', '7', '{"v":0}', t.slice(0, -5), t.replace('"v":1', '"v":2'), t.replace('"timber":1000', '"timber":-5'), t.replace('"timber":1000', '"timber":null'), t.replace('"timber":1000', '"gold":1000'), t.replace('"stores":[', '"stores":[7,'), t.replace('"nights":[]', '"nights":[{}]'), t.replace('"machines":[]', '"machines":[{"id":1,"kind":"rocket"}]'), t.replace('"t":0', '"t":"0"'), t.replace('"pack":{"item":null', '"pack":{"item":"__proto__"'), {}, 5]) assert.equal(load(bad), null, String(bad).slice(0, 40));
  for (let i = 0; i < 400; i++) { const cut = Math.floor(i / 400 * t.length); assert.doesNotThrow(() => load(t.slice(0, cut) + t.slice(cut + 3))); }
});

// ---- words ----
test('short lines, with a real minus sign', () => {
  assert.equal(degrees(-10.4), '−10 °C'); assert.equal(degrees(21, true), '+21 °C'); assert.equal(degrees(-0.2), '0 °C'); assert.equal(minutes(130), '2:10'); assert.equal(amount('rod', 1), '1 iron rod'); assert.equal(amount('rod', 4), '4 iron rods'); assert.equal(amount('timber', 1250.4), '1,250 kg timber'); assert.equal(amount('wire', 5), '5 copper wire'); assert.equal(listed({ bar: 2, slag: 2 }), '2 iron bars and 2 kg slag');
  const m = { kind: 'bloomery', on: true, doing: 'bloom', left: 130, v: 1, why: null, off: false, temp: 5, recipe: 'bloom', no: 1 }; assert.deepEqual(states(m, {}, N), ['Working · iron bloom, 2:10 left']); assert.deepEqual(states({ ...m, kind: 'crusher', doing: 'crushed', recipe: 'crushed', left: 14, v: 0.7, why: 'cold', temp: -9.6 }, {}, N), ['70% · too cold, −10 °C', 'Crushed ore, 0:20 left']);
});
test('looks meet machines, the store, the board, heaps, a deposit, in that order of distance', () => {
  const g = game(), eye = { x: X, y: Y - 1, z: 177.7 }, east = { x: 1, y: 0, z: 0 }, s = g.sim.ray(eye, east, 20); assert.equal(s.kind, 'store'); near(s.dist, 6, 1e-9); assert.equal(g.sim.ray(eye, east, 5), null); assert.equal(g.sim.ray({ ...eye, y: Y + 4 }, east, 20).kind, 'board'); assert.equal(g.sim.ray({ ...eye, y: Y - 6 }, east, 20).kind, 'crates'); const m = set(g, 'stove', -7, -1); assert.equal(g.sim.ray(eye, east, 20).id, m.id);
  const d = g.sim.ray({ x: X + 190, y: Y, z: 177.7 }, { x: 0.8, y: 0, z: -0.6 }, 5); assert.equal(d.kind, 'deposit'); assert.equal(d.item, 'rubiginite'); near(d.z, 176, 0.01); assert.equal(g.sim.ray({ x: X + 190, y: Y, z: 177.7 }, east, 5).kind, 'deposit'); assert.equal(g.sim.ray({ x: X + 90, y: Y, z: 177.7 }, east, 5), null);
  const list = g.sim.solids(X + 7, Y - 1, 3); assert.ok(list.some((b) => b.x === X + 7 && b.y === Y - 1 && b.hx === 1 && b.hy === 1 && b.z1 === 178));
});
test('no hint about cold or heat in anything the sim can say', async () => {
  const { readFileSync } = await import('node:fs'); for (const f of ['sim', 'machines', 'era1', 'goods', 'saves']) { const t = readFileSync(new URL(`../src/play/${f}.js`, import.meta.url), 'utf8').split('\n').map((l) => l.replace(/\s\/\/.*$/, '').replace(/^\/\/.*$/, '')).join('\n'); for (const q of t.match(/'[^'\n]*'|`[^`\n]*`/g) ?? []) assert.doesNotMatch(q, /\b(insulat|shelter|ventilat|cool it|warm it|close the door|open the door|you should|you need|build a|too draughty)/i, `${f}: ${q}`); }
});
test('a step with 30 machines and 5 rooms takes less than 0.15 ms', () => {
  const g = game({ outdoors: () => -10 }), G = g.G; g.G.frames.push({ id: 1, z: 176.15 }); for (let r = 0; r < 5; r++) g.build.box(X + 10 + (r % 3) * 12, Y - 20 + Math.floor(r / 3) * 12, 12, 12, 6, r % 2 ? 'brick' : 'timber'); stocked(g); Object.assign(G.stores[0].goods, { timber: 1e6, plate: 1e4, rod: 1e5 }); G.crates = { bloomery: 10, crusher: 10, press: 10, assembler: 10, kiln: 9, stove: 9 };
  for (let k = 0; k < 30; k++) { const r = k % 5, m = set(g, ['bloomery', 'crusher', 'press', 'assembler', 'kiln', 'stove'][k % 6], (r % 3) * 12 + 1 + (k % 6 % 3) * 3, -19 + Math.floor(r / 3) * 12 + Math.floor(k % 6 / 3) * 4, 176.15); if (m.kind === 'kiln') g.sim.setRecipe(m.id, 'charcoal'); }
  g.go(20); assert.equal(g.sim.rooms.length, 5); let best = Infinity; for (let k = 0; k < 20; k++) { const t = process.hrtime.bigint(); for (let q = 0; q < 400; q++) { G.rate = 1; g.sim.advance(0.25); } best = Math.min(best, Number(process.hrtime.bigint() - t) / 4e8); } console.log(`# ${best.toFixed(4)} ms a step, 30 machines, 5 rooms`); assert.ok(best < 0.15, `${best} ms`);
});

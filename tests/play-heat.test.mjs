// The physics of rooms: src/play/heat.js against both tables of briefs/GAME-BRIEF.md ("Heat in the mockup"), its formulas, and itself.
// node --test tests/play-heat.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/play/numbers.js';
import { createHeat, openness } from '../src/play/heat.js';
import { findRooms } from '../src/play/rooms.js';

const DT = 0.25, K0 = 273.15, G = 9.81, near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a.toFixed(3)}, not ${b.toFixed(3)} ± ${by}`);
// −20 °C at 05:00, −4 °C at 14:00, half a cosine each way
const outdoors = (hour) => { const h = ((hour % 24) + 24) % 24; return h >= 5 && h < 14 ? -12 - 8 * Math.cos(Math.PI * (h - 5) / 9) : -12 + 8 * Math.cos(Math.PI * ((h - 14 + 24) % 24) / 15); };
const DOOR = { id: 1, type: 'door', area: 2, height: 2, z: 1, open: true, to: 'out' }, VENT = { id: 2, type: 'roof_vent', area: 2, height: 1, z: 6, open: true, to: 'out' };
const room = (w, l, h, mat, openings = [], id = 'a') => ({ id, volume: w * l * h, ground: w * l, walls: [{ mat, area: 2 * (w + l) * h + w * l, to: 'out' }], openings });
const run = (heat, s, To, watts, dt = DT) => { const at = typeof To === 'function' ? To : () => To; for (let n = 0; n < s / dt; n++) heat.step(dt, at(n * dt), watts); return heat; };
const made = (rooms, To) => { const heat = createHeat(N); heat.rebuild(rooms, To); return heat; };

test('the first table: settled at −20 °C outside, shut and open', () => {
  const settled = (r, W) => run(made([r], -20), 20000, -20, new Map([['a', W]])).T('a');
  for (const [mat, shut, open] of [['brick', 17, -8], ['timber', 20, -7], ['steel', -7, -12], ['panel', 146, -5]]) { near(settled(room(6, 6, 4, mat), 1e4), shut, 2, `${mat} hut`); near(settled(room(6, 6, 4, mat, [DOOR]), 1e4), open, 2, `${mat} hut, door open`); }
  for (const [kw, shut, open] of [[60, 48, -4], [120, 116, 7]]) { near(settled(room(12, 12, 6, 'brick'), kw * 1e3), shut, 2, `workshop, ${kw} kW`); near(settled(room(12, 12, 6, 'brick', [DOOR, VENT]), kw * 1e3), open, 2, `workshop, ${kw} kW, door and vent`); }
});
test('the second table: the first night, stove lit at 17:00', () => {
  for (const [mat, open, want] of [['timber', [], [18, 28, 22]], ['brick', [], [9, 15, 18]], ['steel', [], [6, 0, -7]], ['brick', [DOOR], [3, 1, -5]]]) {
    const heat = made([room(6, 6, 4, mat, open)], outdoors(17)), W = new Map([['a', 1e4]]); let t = 0;
    [100, 500, 1200].forEach((end, n) => { for (; t < end; t += DT) heat.step(DT, outdoors(17 + t / 100), W); near(heat.T('a'), want[n], 2, `${mat}${open.length ? ', door open' : ''} at ${['18:00', '22:00', '05:00'][n]}`); });
  }
});
test('a second bloomery in a settled brick workshop passes 90 °C after 13, 6 and 2 minutes at −20, −12 and −4 °C outside', () => {
  for (const [To, min] of [[-20, 13], [-12, 6], [-4, 2]]) { const heat = run(made([room(12, 12, 6, 'brick')], To), 20000, To, new Map([['a', 6e4]])); let t = 0; while (heat.T('a') < 90 && t < 6000) { heat.step(DT, To, new Map([['a', 12e4]])); t += DT; } near(t / 60, min, 0.6, `outside ${To}`); }
});
test('air: a door by its own height, a low and a high opening by the draught alone, however the pairs lie', () => {
  const H = N.HEAT, door = (A, h) => 0.2 * A * Math.sqrt(G * h), draught = (a, b, h) => 0.6 * a * b / Math.hypot(a, b) * Math.sqrt(2 * G * h), at = (area, z, height = 1) => ({ area, z, height });
  near(openness([at(2, 1, 2)], H), door(2, 2), 1e-12, 'one door'); near(openness([at(2, 1, 2), at(2, 1, 2)], H), 2 * door(2, 2), 1e-12, 'two doors side by side'); assert.equal(openness([], H), 0);
  for (const [a, b, h] of [[2, 2, 5], [1, 3, 2.5], [2, 1, 4.5]]) near(openness([at(a, 1), at(b, 1 + h)], H), draught(a, b, h), 1e-9, `${a} and ${b} m², ${h} m apart`);
  near(openness([at(1, 0.5), at(1, 0.5), at(2, 5.5)], H), draught(2, 2, 5), 1e-9, 'two low ones count as one of their size'); near(openness([at(16, 2, 4), at(1, 2.5)], H), door(16, 4) + door(1, 1), 1e-9, 'a small vent beside a big door leaves the door its own exchange');
  const three = openness([at(2, 1, 2), at(1, 3.5), at(2, 6)], H); assert.ok(three > openness([at(2, 1, 2), at(2, 6)], H) && three < draught(3, 3, 5), 'one between them adds a little');
  const heat = run(made([room(12, 12, 6, 'brick', [DOOR, VENT])], -20), 20000, -20, new Map([['a', 12e4]])), T = heat.T('a'); near(heat.air('a'), draught(2, 2, 5) * Math.sqrt((T + 20) / ((T - 20) / 2 + K0)), 1e-6, 'air');
  const shut = made([room(12, 12, 6, 'brick', [{ ...DOOR, open: false }])], -20); run(shut, 60, -20, new Map([['a', 6e4]])); assert.equal(shut.air('a'), 0);
});
test('colder inside than out: the draught runs the other way, warms the room and never overshoots', () => {
  const heat = made([room(12, 12, 6, 'brick', [DOOR, VENT])], -20); let last = -20; for (let n = 0; n < 4000; n++) { heat.step(DT, 5, null); const T = heat.T('a'); assert.ok(T >= last - 1e-12 && T <= 5, `${T} after ${last}`); last = T; } assert.ok(heat.air('a') > 0 && heat.info('a').vent < 0 && last > -5, `${last}`);
});
test('any step is stable, and ends at the same temperature', () => {
  for (const mat of ['timber', 'brick', 'steel', 'panel']) { const ends = [0.05, 0.25, 2, 30, 1000].map((dt) => run(made([room(4, 4, 3, mat, [DOOR])], -20), 40000, -20, new Map([['a', 2e4]]), dt).T('a')); for (const T of ends) near(T, ends[0], 0.01, mat); }
  for (const mat of ['timber', 'brick', 'steel', 'panel']) { const [fine, game] = [0.01, 0.25].map((dt) => { const h = made([room(6, 6, 4, mat)], -20), out = []; for (const s of [5, 20, 60, 300]) { run(h, s, -20, new Map([['a', 1e4]]), dt); out.push(h.T('a')); } return out; }); game.forEach((T, n) => near(T, fine[n], 0.25, `${mat}, against steps of 10 ms`)); }
});

// ---- two rooms ----
const U = (mat, inner) => { const w = N.WALLS[mat]; return 1 / (0.13 + w.d / w.k + (inner ? 0.13 : 0.04)); };
const TWO = (gate) => { const door = { id: 9, type: 'door', area: 2, height: 2, z: 1, open: gate }; return [
  { id: 'a', volume: 256, ground: 64, walls: [{ mat: 'brick', area: 160, to: 'out' }, { mat: 'timber', area: 32, to: 'b' }], openings: [{ ...door, to: 'b' }] }, { id: 'b', volume: 192, ground: 48, walls: [{ mat: 'brick', area: 128, to: 'out' }, { mat: 'timber', area: 32, to: 'a' }], openings: [{ ...door, to: 'a' }] }]; };
test('rooms side by side: warmth through the wall they share and through an open door, by the formulas', () => {
  for (const gate of [false, true]) {
    const heat = run(made(TWO(gate), -20), 30000, -20, new Map([['a', 3e4]])), a = heat.T('a'), b = heat.T('b'), m = (a + b) / 2 + K0, flow = gate ? 0.2 * 2 * Math.sqrt(G * 2 * (a - b) / m) * 353 / m * 1005 : 0;
    const across = (U('timber', true) * 32 + flow) * (a - b); near((U('brick') * 160 + 0.3 * 64) * (a + 20) + across, 3e4, 3, 'what leaves the first'); near((U('brick') * 128 + 0.3 * 48) * (b + 20), across, 3, 'what reaches the second'); assert.ok(b > -20 && a > b);
    const p = heat.info('a'), q = heat.info('b'); near(p.wall + p.vent + p.ground + p.air, p.source, 1e-6, 'the first adds up'); near(q.wall + q.vent + q.ground + q.air, 0, 1e-6, 'the second adds up'); near(p.vent, -q.vent, 1e-9, 'the door gives what it takes');
  }
});
test('energy adds up over a day: given = lost + held, within 0.1%', () => {
  for (const [what, rooms, W] of [['a hut', [room(6, 6, 4, 'timber')], { a: 1e4 }], ['a workshop, door and vent open', [room(12, 12, 6, 'brick', [DOOR, VENT])], { a: 12e4 }], ['two rooms', TWO(true), { a: 5e4, b: 2e3 }], ['a steel shed', [room(8, 8, 4, 'steel')], { a: 6e4 }]]) {
    const heat = made(rooms, -10), was = heat.sums(); for (let n = 0; n < 9600; n++) heat.step(DT, outdoors(17 + n * DT / 100), new Map(Object.entries(W).map(([id, w]) => [id, n % 1600 < 1000 ? w : w / 4]))); const { given, lost, held } = heat.sums(); near((lost + held - was.held) / given, 1, 0.001, what);
  }
});
test('save and load: the same numbers to the last digit, also after rooms are found afresh', () => {
  const rooms = [...TWO(true), { ...room(5, 5, 3, 'panel', [DOOR, VENT], 'c') }], W = new Map([['a', 3e4], ['c', 5e3]]), heat = made(rooms, -13.7); run(heat, 300, (t) => outdoors(17 + t / 100), W); const text = JSON.stringify({ heat: heat.save() });
  const twice = createHeat(N, JSON.parse(text).heat), third = createHeat(N, JSON.parse(text).heat), texts = createHeat(N, JSON.stringify(heat.save())); third.rebuild(rooms, -99); for (const h of [heat, twice, third, texts]) run(h, 500, (t) => outdoors(20 + t / 100), W);
  for (const h of [twice, third, texts]) { for (const id of ['a', 'b', 'c']) assert.equal(h.T(id), heat.T(id)); assert.equal(JSON.stringify(h.save()), JSON.stringify(heat.save())); }
});
test('a damaged save gives a cold room, never NaN', () => {
  const r = room(6, 6, 4, 'timber', [DOOR]), good = run(made([r], -10), 60, -10, new Map([['a', 1e4]])).save(), bad = [{}, { rooms: [] }, { ...good, To: null }, { ...good, rooms: [{ id: 'a', T: null }] }, { ...good, walls: [{ ...good.walls[0], T: [1, null, 3] }] }, { ...good, walls: undefined, links: undefined }, { ...good, walls: [{ ...good.walls[0], a: 7 }], links: [{ a: 7, b: -1, open: null }] }];
  for (const b of bad) { const text = JSON.stringify(b), heat = createHeat(N, JSON.parse(text)); heat.step(DT, -10, null); heat.rebuild([r], -10); run(heat, 10, -10, new Map([['a', 1e4]])); assert.ok(Number.isFinite(heat.T('a')) && heat.T('a') > -10, text.slice(0, 80)); }
  assert.equal(createHeat(N, null).T('a'), 0); assert.equal(createHeat(N, undefined).info('a'), null);
});

// ---- after a change, with rooms.js and real pieces ----
const SIZE = { door: [1, 2], roof_vent: [2, 1] }; let next = 1;
const stand = (pieces) => { const faces = new Map(); for (const over of [false, true]) for (const p of pieces) if (!!SIZE[p.type] === over) for (let v = 0; v < p.h; v++) for (let u = 0; u < p.w; u++) faces.set(`1:${p.dir}:${p.dir === 'z' ? [p.i + u, p.j + v, p.k] : p.dir === 'x' ? [p.i, p.j + u, p.k + v] : [p.i + u, p.j, p.k + v]}`, p); return { version: 1, faces, frames: [{ id: 1, z: 0 }] }; };
const piece = (type, mat, dir, i, j, k, w, h, open = false) => ({ id: next++, type, mat, dir, i, j, k, w, h, open });
const house = (i, w, d, h, mat, west = true) => [piece('foundation', 'timber', 'z', i, 0, 0, w, d), ...(west ? [piece('wall', mat, 'x', i, 0, 0, d, h)] : []), piece('wall', mat, 'x', i + w, 0, 0, d, h), piece('wall', mat, 'y', i, 0, 0, w, h), piece('wall', mat, 'y', i, d, 0, w, h), piece('roof', mat, 'z', i, 0, h, w, d)];
const layers = (heat, a, b, mat) => { const s = heat.save(), id = (n) => (n < 0 ? 'out' : s.rooms[n].id), w = s.walls.find((q) => q.mat === mat && ((id(q.a) === a && id(q.b) === b) || (id(q.a) === b && id(q.b) === a))); return w && (id(w.a) === a ? w.T : [...w.T].reverse()); };
test('after a change what stays keeps its warmth, and what is new is as cold as outdoors', () => {
  const hall = house(0, 12, 8, 4, 'brick'), rooms = findRooms(stand(hall)), id = rooms[0].id, heat = made(rooms, -15); run(heat, 600, -15, new Map([[id, 4e4]])); const T = heat.T(id), wall = layers(heat, id, 'out', 'brick'); assert.ok(T > 20);
  heat.rebuild(findRooms(stand(hall)), -15); assert.equal(heat.T(id), T); assert.deepEqual(layers(heat, id, 'out', 'brick'), wall);                                        // nothing changed
  const far = findRooms(stand([...hall, ...house(40, 4, 4, 3, 'timber')])), other = far.find((r) => r.id !== id).id; heat.rebuild(far, -15); assert.equal(heat.T(id), T); assert.equal(heat.T(other), -15);          // a house elsewhere
  const split = findRooms(stand([...hall, piece('wall', 'timber', 'x', 4, 0, 0, 8, 4)])); assert.equal(split.length, 2); heat.rebuild(split, -15); for (const r of split) { assert.equal(heat.T(r.id), T); assert.deepEqual(layers(heat, r.id, 'out', 'brick'), wall); } assert.deepEqual([...new Set(layers(heat, split[0].id, split[1].id, 'timber'))], [-15]);      // a wall put in
  run(heat, 200, -15, new Map([[split[0].id, 3e4]])); const [a, b] = split.map((r) => heat.T(r.id)), [p, q] = split.map((r) => layers(heat, r.id, 'out', 'brick')), [m, n] = split.map((r) => r.volume); assert.ok(a > b + 5);
  heat.rebuild(rooms, -15); near(heat.T(id), (a * m + b * n) / (m + n), 1e-9, 'the air of two rooms mixes'); const [r0, r1] = split.map((r) => r.walls.find((w) => w.to === 'out').area); layers(heat, id, 'out', 'brick').forEach((x, l) => near(x, (p[l] * r0 + q[l] * r1) / (r0 + r1), 1e-9, `layer ${l}`));      // and taken out again
});
test('a room built on: the wall that was outside is warm from the right side, and the new air is cold', () => {
  const hall = house(0, 8, 8, 4, 'brick'), rooms = findRooms(stand(hall)), id = rooms[0].id, heat = made(rooms, -15); run(heat, 900, -15, new Map([[id, 4e4]])); const T = heat.T(id), wall = layers(heat, id, 'out', 'brick'); assert.ok(wall[0] > wall[9] + 10);
  for (const i of [8, -6]) { const h = createHeat(N, heat.save()); h.rebuild(rooms, -15); const more = findRooms(stand([...hall, ...house(i, 6, 8, 4, 'timber').filter((p) => !(p.dir === 'x' && p.i === (i > 0 ? 8 : 0)))])), annex = more.find((r) => r.id !== id); assert.equal(more.length, 2); h.rebuild(more, -15); assert.equal(h.T(id), T); assert.equal(h.T(annex.id), -15); assert.deepEqual(layers(h, id, annex.id, 'brick'), wall); assert.deepEqual(layers(h, id, 'out', 'brick'), wall); }
  heat.rebuild(findRooms(stand(hall.filter((p) => p.type !== 'roof'))), -15); assert.equal(heat.T(id), -15, 'without a roof it is as warm as outdoors'); assert.equal(heat.air(id), 0); assert.equal(heat.info(id), null); heat.step(DT, -14, new Map([[id, 4e4]])); assert.equal(heat.T(id), -14); assert.equal(heat.T(null), -14);
});
test('it is quick: a step for five rooms takes less than 0.1 ms', () => {
  const pieces = [0, 1, 2, 3, 4].flatMap((n) => house(n * 8, 8, 8, 4, n % 2 ? 'timber' : 'brick', n === 0)), rooms = findRooms(stand([...pieces, piece('door', 'timber', 'x', 8, 3, 0, 1, 2, true), piece('door', 'timber', 'x', 0, 3, 0, 1, 2, true), piece('roof_vent', 'timber', 'z', 2, 2, 4, 2, 1, true)])), W = new Map([[rooms[0].id, 6e4]]), heat = made(rooms, -20); assert.equal(rooms.length, 5);
  const t = []; for (let r = 0; r < 21; r++) { const a = performance.now(); run(heat, 50, -20, W); t.push((performance.now() - a) / 200); } const ms = t.sort((a, b) => a - b)[10]; assert.ok(ms < 0.1, `${ms.toFixed(4)} ms`);
});

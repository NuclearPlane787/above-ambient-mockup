// node --test tests/play-verify-player.test.mjs: the scripted player (player.mjs) on level ground, so that a change of numbers or rules that
// breaks the way through Era 1 is seen at once. What it holds to are the aims of briefs/V0-3-0.md, part 6.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as V from './play-verify.mjs';
import { STYLES, createGame, createPlayer, flatLand, hutAir, numbers, play } from './player.mjs';
import { whenIs } from '../src/play/era1.js';

const world = flatLand(), N = numbers(), by = (day, hour) => whenIs(day, hour, N.CLOCK), games = Object.fromEntries(STYLES.map((style) => [style, play(N, world, { style }, by(3, 7.6))]));

test('whatever it does, everything it tries works and no kilogram is made or lost', () => { for (const [style, g] of Object.entries(games)) { assert.deepEqual(g.log.failed ?? [], [], style); assert.ok(Math.abs(g.lost_kg) < 1e-6, `${style}: ${g.lost_kg} kg`); assert.ok(g.log.did.length > 10, style); } });
test('the first iron within five minutes of arriving', () => { for (const [style, g] of Object.entries(games)) assert.ok(g.log.at.bloom.min <= 5, `${style}: ${g.log.at.bloom.min} min`); });
test('machines left in the open fail every night and make less than half the frames by morning', () => {
  const { open, sheltered } = games; assert.deepEqual(open.log.nights.map((n) => n.pass), [false, false]); assert.ok(open.log.nights[0].slowest < 0.2 && open.log.nights[0].iron > 0.97, 'cold is what fails it, not the iron');
  assert.ok(open.player.framesBy(by(2, 7.5)) * 2 <= sheltered.player.framesBy(by(2, 7.5)), `${open.player.framesBy(by(2, 7.5))} against ${sheltered.player.framesBy(by(2, 7.5))}`);
});
test('a hut on the first evening passes the first night; who learns from the first passes the second', () => {
  assert.equal(games.sheltered.log.nights[0].pass, true, games.sheltered.log.nights[0].why); const [a, b] = games.learner.log.nights; assert.equal(a.pass, false); assert.equal(b.pass, true, b.why); assert.equal(games.learner.game.G.era, 2); assert.match(games.learner.log.closed.text, /^Closed: 8 × 8 × 4 m$/);
});
test('with fast-forward the learner still passes the second night, in half the real time', () => { const g = play(N, world, { style: 'learner', fast: true }, by(3, 7.6)), n = g.log.nights[1]; assert.equal(n.pass, true, n.why); assert.ok(n.real_min < n.min / 2, `${n.real_min} real minutes of ${n.min}`); });
test('the same game twice is the same game', () => { const g = play(N, world, { style: 'learner' }, by(3, 7.6)); assert.deepEqual(g.game.G, games.learner.game.G); assert.deepEqual(g.log, games.learner.log); });
test('bigger huts, other heat and everything by hand: still played through to a night that passes', () => {
  for (const [sets, opts] of [[['MACHINES.bloomery.heat_kw=60'], {}], [['MACHINES.bloomery.heat_kw=15'], { size: 10 }], [[], { size: 12 }], [[], { belts: false }], [[], { think: 6 }]]) { const g = play(numbers(sets), world, { style: 'learner', ...opts }, by(4, 7.6)), what = `${sets} ${JSON.stringify(opts)}`; assert.deepEqual(g.log.failed ?? [], [], what); assert.ok(g.log.nights.some((n) => n.pass), what); assert.ok(Math.abs(g.lost_kg) < 1e-6, what); }
});
test('the table of huts agrees with my own balance: 05:00 and 14:00 within 5 °C', () => {
  const DOOR = { area: 2, height: 2, z: 1 }, VENT = { area: 2, height: 1, z: 4 };
  for (const [size, kw, n, open] of [[8, 20, 1, 0], [8, 20, 1, 1], [8, 20, 1, 2], [10, 25, 1, 0], [10, 25, 2, 1], [8, 60, 1, 1]]) {
    const g = hutAir(numbers([`MACHINES.bloomery.heat_kw=${kw}`]), world, { size, kw, n, open }), box = V.box(size, size, 4, 'timber', [DOOR, VENT].slice(0, open)), K = N.MACHINES, press = K.press.heat_kw * (N.RECIPES.bars.s + 2 * N.RECIPES.plates.s) / N.RECIPES.bloom.s, frame = K.assembler.heat_kw * N.RECIPES.frame.s / N.RECIPES.bloom.s, crush = K.crusher.heat_kw * N.RECIPES.crushed.s * N.RECIPES.bloom.in.crushed / N.RECIPES.crushed.out.crushed / N.RECIPES.bloom.s; box.walls[0].area -= 2 * open;
    for (const [i, To] of [[2, -20], [3, -4]]) { const T = V.settle([box], To, { 1: 1e3 * n * (kw + press + frame + crush) })[1]; assert.ok(T > 70 || Math.abs(T - g.round[i].mean) < 5, `${size} m, ${n} x ${kw} kW, ${g.open}, ${To} °C outside: ${g.round[i].mean.toFixed(1)}, mine ${T.toFixed(1)}`); }
  }
});
test('--set changes a number for one run and no other; a name that is not there is an error', () => { assert.equal(numbers(['MACHINES.bloomery.heat_kw=41']).MACHINES.bloomery.heat_kw, 41); assert.deepEqual(numbers(['ORDERS.2.by=["morning",2]']).ORDERS[2].by, ['morning', 2]); assert.deepEqual(numbers(), N); assert.throws(() => numbers(['MACHINES.blomery.heat_kw=1']), /no such thing/); });
test('its hands go through the public functions: a door shut behind it, a vent it built and opened', () => {
  const g = createGame(N, world), p = createPlayer(g, { style: 'sheltered', think: 0 }); p.floor(); p.setUp('bloomery'); p.shell(); assert.equal(g.sim.rooms.length, 1); const door = g.build.piece(p.hut.door); assert.equal(door.open, false); p.setUp('kiln'); assert.equal(door.open, false, 'shut again behind it'); assert.equal(g.sim.roomOf(g.G.machines.find((m) => m.kind === 'kiln').id), null, 'the kiln is outside'); p.move(true); p.move(true); assert.ok(door.open && g.build.piece(p.hut.vent).open); p.pass(1); assert.ok(g.sim.heat.air(g.sim.rooms[0].id) > 0); p.move(false); assert.equal(g.build.piece(p.hut.vent).open, false);
});
test('a night with a bloomery and a crusher in the open and nothing else is no pass: the test wants frames too', () => {
  const g = play(N, world, { style: 'open', only: ['bloomery', 'crusher'], ahead: 2 }, by(2, 7.6)), n = g.log.nights[0]; assert.ok(n.iron > 0.97 && n.slowest > 0.8, 'iron all night and nothing slow'); assert.equal(n.pass, false); assert.match(n.why, /^0 frames made, of 3\.$/); assert.equal(g.game.G.era, 1);
});

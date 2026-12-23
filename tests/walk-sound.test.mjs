// node --test tests/walk-sound.test.mjs: what is heard where and how loud (src/walk/sound-mix.js), and the material it is
// played with (src/walk/sound.js). How it sounds together is measured in a browser; no test here needs one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { createLand } from '../src/walk/land.js';
import { windAt } from '../src/climate.js';
import { lightAt } from '../src/walk/sun.js';
import { BIOMES } from '../src/colour.js';
import { createRides } from '../src/walk/rides.js';
import { createMix, createShores, groundOf, strideAt, streamLevel, streamBright, callerAt, surf, LAYERS, STEPS, STEP, LIGHT, MOST, STRIDE_M, RAIL_M, AXLES_M, PAUSE_S, RIVER, SEA } from '../src/walk/sound-mix.js';
import { create, LOOPS, SINGLES, LOUD, RATE, START_VOLUME, KEY, rms, loudest } from '../src/walk/sound.js';

const L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url))), W = generate(L, { step: 16 }), land = createLand(L, W, null), rides = createRides(L, W, [], land), geo = W.geometry;
const GOLD = [-2200, -500], SNOW = [-2700, 2150], TABLE = [1850, -900], OFF = { clear: 0, blizzard: -9, heat: 14, coldnight: -14 }, FPS = 60;
const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a}, wanted ${b} within ${d}`), sum = (m) => Math.sqrt(LAYERS.reduce((t, k) => t + m.layers[k].level ** 2, 0));
const gust = (t) => Math.min(1, Math.max(0, 0.5 + 0.28 * Math.sin(t * 0.61) + 0.2 * Math.sin(t * 1.37 + 1.3) + 0.14 * Math.sin(t * 2.9 + 0.4)));
// A walker on the real land, with the wind that weather.js would blow. go(seconds, each frame) -> the names of all events
function walker([x, y], { hour = 12, weather = 'clear', speed = 0, yaw = 0, fps = FPS, parts = {} } = {}) {
  const U = { uWind: { value: { x: 0, y: 1, z: 0, w: 0 } }, uDay: { value: 1 } }, mix = createMix({ land, light: { U }, layout: L, world: W, parts });
  const s = { x, y, z: Math.max(land.height(x, y), land.water(x, y)?.level ?? -1e9), eye: 1.7, yaw, pitch: 0, speed, moving: speed > 0.3, onGround: true, hour, t: 0, dt: 1 / fps, paused: false, riding: null, weather, temp: 0, kind: null };
  return { s, mix, out: mix.out, go(seconds, each = null) {
    const events = []; for (let i = 0, n = Math.round(seconds * fps); i < n; i++) {
      s.t += s.dt; s.x += Math.sin(1.57) * s.speed * s.dt; if (s.speed) s.z = land.height(s.x, s.y); each?.(s, i);
      if (i % 15 === 0 || !s.kind) { s.kind = land.kind(s.x, s.y); s.temp = land.temperature(s.x, s.y, s.hour) + OFF[s.weather]; }
      const w = windAtOnce(s), g = gust(s.t), b = s.weather === 'blizzard', still = s.weather === 'heat' || s.weather === 'coldnight' ? 0 : 1; U.uWind.value.z = b ? 18 * (0.8 + 0.5 * g) : w * (0.7 + 0.6 * g) * still; U.uWind.value.w = b ? g : g * still; U.uDay.value = lightAt(s.hour).day;
      const m = mix.step(s); for (let j = 0; j < m.count; j++) events.push({ ...m.events[j], t: s.t });
    } return events; } };
}
let windX = NaN, windY = NaN, wind = 0; const windAtOnce = (s) => { if (!(Math.hypot(s.x - windX, s.y - windY) < 60)) { windX = s.x; windY = s.y; wind = windAt(L, s.x, s.y).m_s; } return wind; };
const bank = (id, k = 0.6) => { const r = geo.rivers.find((q) => q.id === id), p = r.points[Math.floor(r.points.length * k)]; return [p[0] + r.width / 2 + 1, p[1]]; };
const coast = geo.sea[0].polygon.filter((p) => Math.abs(p[0]) < 3800 && Math.abs(p[1]) < 3800).sort((a, b) => Math.hypot(a[0] - 1600, a[1] + 3150) - Math.hypot(b[0] - 1600, b[1] + 3150))[0], shore = [coast[0], coast[1] + 4];
const isStep = (e) => e.name in STEPS;

test('steps keep time with the walk, at any frame rate, and stand still when you do', () => {
  for (const [speed, stride] of [[4.5, STRIDE_M.walk], [8, STRIDE_M.sprint]]) for (const fps of [20, 60, 144]) {
    const w = walker(GOLD, { speed, fps }), e = w.go(30).filter(isStep); near(e.length, 30 * speed / stride, 30 * speed / stride * 0.02 + 1, `steps in 30 s at ${speed} m/s and ${fps} frames`);
    const at = e.map((q) => q.t + q.at), gaps = at.slice(1).map((t, i) => t - at[i]); for (const g of gaps) near(g, stride / speed, stride / speed * 0.07 + 0.002, 'from step to step'); assert.ok(new Set(gaps.map((g) => g.toFixed(4))).size > 5, 'not like a clock'); assert.ok(e.every((q) => q.at >= 0 && q.at <= 1 / fps), 'inside its frame');
  }
  assert.equal(walker(GOLD).go(20).filter(isStep).length, 0); assert.ok(strideAt(6) > STRIDE_M.walk && strideAt(6) < STRIDE_M.sprint); assert.equal(strideAt(2), STRIDE_M.walk);
});
test('no steps in the air, one heavy step when you land', () => {
  const w = walker(GOLD, { speed: 4.5 }), before = w.go(2).filter(isStep); w.s.onGround = false; assert.equal(w.go(0.9).filter(isStep).length, 0); w.s.onGround = true; const [e, ...rest] = w.go(1 / FPS).filter(isStep);
  assert.ok(e && !rest.length); assert.ok(e.level > 1.15 * Math.max(...before.map((q) => q.level)) && e.rate < 0.95, 'heavier and deeper');
  w.s.speed = 0; w.s.moving = false; w.s.onGround = false; w.go(0.05); w.s.onGround = true; assert.equal(w.go(0.5).filter(isStep).length, 0, 'a bump is no landing');
});
test('each ground has its own step', () => {
  const k = (id, more = {}) => ({ id, trees: 0, snow: 0, rock: 0, mean: BIOMES[id]?.t ?? 0, wet: BIOMES[id]?.m ?? 0.5, geology: null, ice: false, ...more });
  for (const id of Object.keys(BIOMES)) assert.ok(groundOf(k(id), 0) in STEPS, id);
  assert.equal(groundOf(k('pine_valley', { snow: 0.9 }), -14), 'coldsnow'); assert.equal(groundOf(k('pine_valley', { snow: 0.9 }), -2), 'snow'); assert.equal(groundOf(k('blue_ice', { ice: true }), -20), 'ice'); assert.equal(groundOf(k('gold_grass'), 12), 'grass');
  assert.equal(groundOf(k('heather'), 5), 'floor'); assert.equal(groundOf(k('larch', { trees: 0.8 }), 5), 'floor'); assert.equal(groundOf(k('cinder'), 9), 'cinder'); assert.equal(groundOf(k('gold_grass', { rock: 0.9 }), 9), 'rock'); assert.equal(groundOf(k('black_shore', { geology: 'black_sand' }), 9), 'sand');
  assert.equal(groundOf(k('new_steppe', { mean: 9, wet: 0.1 }), 9), 'grass'); assert.equal(groundOf(k('new_bog', { mean: 2, wet: 0.8 }), 2), 'floor'); assert.equal(groundOf(null), 'floor');
  const thin = Array.from({ length: 100 }, (_, i) => groundOf(k('tundra', { snow: 0.45 }), -9, i / 100)); assert.ok(thin.includes('coldsnow') && thin.includes('floor'), 'thin snow lies in patches');
  const deeper = (t) => { const w = walker(SNOW, { speed: 4.5 }); return w.go(4, (s) => { s.kind = k('pine_valley', { snow: 1 }); s.temp = t; }).filter((e) => e.name === 'coldsnow'); }, mean = (a) => a.reduce((t, e) => t + e.rate, 0) / a.length; assert.ok(mean(deeper(-30)) < 0.92 * mean(deeper(-9)), 'deeper when colder');
  const tarn = geo.lakes.find((l) => l.id === 'tarn').polygon.reduce((a, p, i, q) => [a[0] + p[0] / q.length, a[1] + p[1] / q.length], [0, 0]); assert.ok(land.water(...tarn)?.frozen); assert.ok(walker(tarn, { speed: 1 }).go(3).filter(isStep).every((e) => e.name === 'ice'), 'the frozen lake');
});
test('water: louder and brighter where it is steep, on its own side, gone far away, and never a jump', () => {
  assert.ok(streamLevel(3, 0.1) > 1.8 * streamLevel(3, 0.005) && streamLevel(7, 0.01) > streamLevel(1, 0.01) && streamBright(0.1) > 2 * streamBright(0.002));
  const line = { rivers: [{ width: 8, flow_m3_s: 3, points: Array.from({ length: 101 }, (_, i) => [0, 1000 - 20 * i, 200 - 0.4 * i]) }] }, S = createShores(line), at = (x, y = 0) => { const o = S.hear(x, y, 180)[RIVER]; return { ...o, level: Math.sqrt(o.sum) }; }, on = streamLevel(3, 0.02);
  near(at(5).level, on, 0.2 * on, 'on the bank'); let was = at(4).level; for (let x = 5; x < 460; x += 1) { const q = at(x); assert.ok(q.level < was + 1e-9 && was - q.level < 0.12 * on, `at ${x} m`); was = q.level; assert.ok(q.east < 0 && Math.abs(q.north) < 0.2); } assert.ok(at(60).level < 0.35 * on && at(400).level < 0.02 * on); assert.equal(at(700).sum, 0); near(at(30).d, 26, 1, 'from the bank');
  for (let y = -300; y < 300; y += 1) near(at(12, y).level, at(12, y + 1).level, 0.06 * on, 'along the bank');
  const [x, y] = bank('valley_water'), w = walker([x, y], { yaw: 0 }); w.go(1); const north = w.out.layers.river; assert.ok(north.level > 0.004, `on the bank of Valley Water: ${north.level}`); const pan = north.pan; w.s.yaw = 180; w.go(1); near(w.out.layers.river.pan, -pan, 0.05, 'turned round'); assert.ok(Math.abs(pan) > 0.15, `pan ${pan}`);
});
test('which layers are on where', () => {
  const heard = (at, o, s = 12) => { const w = walker(at, o); w.go(s); return { ...Object.fromEntries(LAYERS.map((k) => [k, w.out.layers[k].level])), all: sum(w.out), out: w.out }; };
  const snow = heard(SNOW, { hour: 0 }), gold = heard(GOLD), dusk = heard(GOLD, { hour: 18.7 }), hot = heard(GOLD, { weather: 'heat' }), table = heard(TABLE), sea = heard(shore), storm = heard(TABLE, { weather: 'blizzard' }), cold = heard(SNOW, { hour: 1, weather: 'coldnight' }), peak = heard([1650, 2750]);
  assert.ok(snow.all < 0.0017 && snow.wind > 0, `the snow valley at night: ${snow.all}`); assert.ok(gold.wind > 3 * snow.wind && gold.rustle > 0 && !gold.crickets && !gold.shimmer && !gold.whistle && !gold.sea && !gold.river && !gold.roar);
  assert.ok(dusk.crickets > 0.002 && !hot.crickets && hot.shimmer > 0.001 && !hot.wind); assert.ok(table.whistle > 0.0005 && table.wind > 2 * gold.wind, 'the tableland whistles'); assert.ok(peak.wind > 1.5 * gold.wind, 'louder up high'); assert.ok(sea.sea > 0.004 && !sea.river);
  assert.ok(storm.roar > 0.02 && storm.whistle > table.whistle && storm.out.muffle > 0.99); assert.equal(cold.all, 0, 'the very cold night is silent'); assert.ok(!table.sea && !table.crickets);
  const run = walker(SNOW, { hour: 0, speed: 8 }); run.go(3); assert.ok(run.out.layers.wind.level > 2 * snow.wind, 'your own speed makes wind');
  const change = walker(TABLE); change.go(3); change.s.weather = 'blizzard'; let was = 0; change.go(7, () => { const r = change.out.layers.roar.level; assert.ok(r >= 0 && Math.abs(r - was) < 0.004, 'it comes up over seconds'); was = r; }); assert.ok(change.out.storm === 1 && was > 0.02);
});
test('every level is in range everywhere, and nothing but the blizzard and the rides is louder than your steps', () => {
  const softest = Math.min(...Object.values(STEPS)) * STEP * Math.sqrt((1 + LIGHT ** 2) / 2); assert.ok(MOST < softest, `${MOST} against ${softest}`);
  let k = 0; for (let y = -3900; y <= 3900; y += 1300) for (let x = -3900; x <= 3900; x += 1300) for (const weather of ['clear', 'blizzard', 'heat', 'coldnight']) {
    const w = walker([x, y], { hour: (k++ * 5) % 24, weather, speed: k % 3 ? 0 : 8, yaw: k * 40, fps: 10 }), e = w.go(3); for (const n of LAYERS) { const l = w.out.layers[n]; assert.ok(l.level >= 0 && l.level <= (weather === 'blizzard' ? 0.04 : n === 'roar' ? 0 : MOST), `${n} at ${x}, ${y} in ${weather}: ${l.level}`); assert.ok(Math.abs(l.pan) <= 0.9 && l.freq > 60 && l.freq < 9000 && l.rate > 0.5 && l.rate < 1.5, `${n}: ${JSON.stringify(l)}`); }
    for (const q of e) assert.ok(q.level > 0 && q.level < 0.075 && q.rate > 0.6 && q.rate < 1.3 && Math.abs(q.pan) <= 0.9, JSON.stringify(q));
  }
  for (let t = 0; t < 60; t += 0.05) { const v = surf(t); assert.ok(v >= 0 && v <= 1 && Math.abs(v - surf(t + 0.05)) < 0.08, `surf at ${t}`); }
});
test('paused: silence, no events, and it comes back', () => {
  const w = walker(bank('valley_water'), { speed: 4.5 }); w.go(2); assert.ok(sum(w.out) > 0.004); w.s.paused = true; assert.equal(w.go(3).length, 0); assert.equal(sum(w.out), 0); assert.ok(w.out.quiet); w.s.paused = false; assert.ok(w.go(1).length > 0); assert.ok(sum(w.out) > 0.004 && !w.out.quiet);
});
test('rides: rail joints in time with the speed, a rattle at each tower, an engine that rises at take-off, and no steps', () => {
  const ride = (r, seconds, from = 0, each = null) => { const w = walker([0, 0], { parts: { rides: { list: rides } } }), p = {}; let t = from; const e = w.go(seconds, (s) => { t += s.dt; const d = r.travelled(t), a = r.at(d, false, p); s.x = a.x; s.y = a.y; s.z = a.z; s.speed = 0; s.moving = false; s.riding = { id: r.id, kind: r.kind, s: d, length_m: r.length_m, speed: r.speed }; each?.(w); }); return { w, e }; };
  const train = rides.find((r) => r.kind === 'rail' && r.length_m > 1500), { w, e } = ride(train, 40, 10); near(e.filter((q) => q.name === 'joint').length, 40 * 22 / RAIL_M * AXLES_M.length, 5, 'joints in 40 s'); assert.equal(e.filter(isStep).length, 0); near(w.out.layers.train.level, 0.027, 0.004, 'rumble'); assert.ok(w.out.layers.wind.level > 0.005);
  const slow = ride(train, 0.6).w.out.layers.train; assert.ok(slow.level < 0.5 * w.out.layers.train.level && slow.freq < w.out.layers.train.freq, 'it starts softly');
  const rope = rides.find((r) => r.kind === 'ropeway'), cable = ride(rope, rope.time_s); near(cable.e.filter((q) => q.name === 'rattle').length, rope.rope.towers.length, 0, 'towers'); assert.ok(rope.rope.towers.length > 1 && cable.w.out.layers.rope.level > 0.005);
  const plane = rides.find((r) => r.kind === 'air'), revs = [], fly = ride(plane, 30, 0, (q) => revs.push(q.out.layers.plane.rate)); assert.ok(revs[FPS * 12] > 1.25 * revs[20] && revs[FPS * 12] <= 1.1, `revs ${revs[20]} to ${revs[FPS * 12]}`); assert.ok(fly.w.out.layers.plane.level > 0.02 && fly.e.length === 0);
});
test('a train that passes is heard from its side, comes and goes', () => {
  const moving = [{ x: GOLD[0] - 600, y: GOLD[1] + 25, z: 120, speed: 22 }], w = walker(GOLD, { yaw: 0, parts: { rides: { moving } } }), heard = []; const e = w.go(54, (s) => { moving[0].x += 22 * s.dt; heard.push([moving[0].x - s.x, w.out.layers.train.level, w.out.layers.train.pan]); }), by = (x) => heard.find((h) => h[0] >= x);
  assert.ok(by(0)[1] > 4 * by(-300)[1] && by(0)[1] > 4 * by(300)[1]); assert.ok(by(-100)[2] < -0.5 && by(100)[2] > 0.5 && Math.abs(by(0)[2]) < 0.2); assert.ok(e.filter((q) => q.name === 'joint').length > 20); assert.ok(heard.at(-1)[1] < 0.06 * by(0)[1], 'gone');
});
test('calls: one at a time, long silences, each wood its own, nothing on the ice or in a storm', () => {
  const day = { day: 1, storm: 0, still: 0, seaM: Infinity, iceM: Infinity, temp: 5, up: 0 }, k = (id, tree, trees, more) => ({ id, tree, trees, snow: 0, ice: false, ...more });
  for (const t of ['pine', 'dwarf', 'larch', 'birch', 'leaf', 'juniper']) { assert.equal(callerAt({ ...day, kind: k('larch', t, 0.6) }), t); assert.ok(SINGLES[`bird_${t}`]); } assert.equal(callerAt({ ...day, kind: k('meadow', 'leaf', 0) }), 'meadow'); assert.equal(callerAt({ ...day, kind: k('black_shore', 'juniper', 0), seaM: 40 }), 'gull');
  for (const more of [{ day: 0 }, { storm: 1 }, { still: 1 }, { up: 200 }]) assert.equal(callerAt({ ...day, ...more, kind: k('larch', 'larch', 0.6) }), null, JSON.stringify(more)); assert.equal(callerAt({ ...day, kind: k('blue_ice', 'pine', 0) }), null); assert.equal(callerAt({ ...day, day: 0, temp: -25, iceM: 100, kind: k('pine_valley', 'pine', 0.5) }), 'boom');
  const life = walker(shore, { fps: 20 }).go(600).filter((e) => !isStep(e)); assert.ok(life.length > 8 && life.length < 40, `${life.length} calls in ten minutes`); for (let i = 1; i < life.length; i++) assert.ok(life[i].t - life[i - 1].t > PAUSE_S.gull[0] + 2, 'a long silence'); assert.ok(life.some((e) => e.name === 'gull'));
  const night = walker(SNOW, { hour: 1, weather: 'coldnight', fps: 20 }).go(600); assert.ok(night.length >= 2 && night.length < 12 && night.every((e) => e.name === 'boom'), `${night.length} booms in ten minutes`); assert.equal(walker([1650, 2750], { fps: 20 }).go(300).length, 0, 'nothing in the ice');
});
test('the same walk sounds the same, and costs next to nothing', () => {
  const run = () => { const w = walker(bank('valley_water'), { speed: 4.5 }), e = w.go(20); return JSON.stringify([e, w.out.layers]); }; assert.equal(run(), run());
  const w = walker(shore, { speed: 4.5 }); w.go(1); const a = performance.now(); for (let i = 0; i < 6000; i++) { w.s.t += w.s.dt; w.mix.step(w.s); } const us = (performance.now() - a) / 6; assert.ok(us < 60, `${us.toFixed(1)} microseconds a frame`);
});
test('the material: loops without a seam, single sounds that start and end at nothing, all equally loud', () => {
  const most = (a) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0), jump = (a) => { let m = 0; for (let i = 1; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - a[i - 1])); return m; };
  for (const [k, f] of Object.entries(LOOPS)) { const c = f(); near(Math.sqrt(c.reduce((t, a) => t + rms(a) ** 2, 0) / c.length), LOUD, 0.002, k); for (const a of c) { assert.ok(a.every(Number.isFinite), k); assert.ok(Math.abs(a[0] - a[a.length - 1]) <= jump(a), `${k} joins up`); assert.ok(a.length >= 3.9 * RATE); } }
  for (const [k, [n, f]] of Object.entries(SINGLES)) { assert.ok(n >= 2, `${k}: more than one`); for (let v = 0; v < n; v++) { const a = f(v); assert.ok(a.every(Number.isFinite), k); assert.ok(a[0] === 0 && Math.abs(a[a.length - 1]) < 1e-6 && Math.abs(a[a.length - 30]) < 0.01, `${k}: ends`); near(loudest(a), LOUD, 0.003, k); assert.ok(most(a) < 0.42, `${k}: peak ${most(a)}`); } }
  for (const k of [...Object.keys(STEPS), 'joint', 'rattle', 'gull', 'boom']) assert.ok(SINGLES[k], k);
});
// As much of Web Audio as sound.js uses, only counting: which nodes live, and what the parameters are told
function fakeAudio(at) {
  const live = new Set(), param = (value) => ({ value, told: [], setValueAtTime(v, t) { this.value = v; this.told.push(['set', v, t]); }, linearRampToValueAtTime(v, t) { this.told.push(['line', v, t]); this.end = v; }, setTargetAtTime(v, t, k) { assert.ok(Number.isFinite(v) && Number.isFinite(t) && k > 0); this.value = v; this.told.push(['to', v, t]); }, cancelScheduledValues(t) { this.told = this.told.filter((e) => e[2] < t); } });
  class Node { constructor(a, o = {}) { live.add(this); for (const k of ['gain', 'frequency', 'pan', 'playbackRate', 'Q']) this[k] = param(o[k] ?? 1); this.buffer = o.buffer; this.loop = !!o.loop; } connect(n) { assert.ok(n); return n; } disconnect() { live.delete(this); } start(t, from = 0) { assert.ok(t >= at.t - 1e-9 && from >= 0 && this.buffer); this.began = t; at.playing.push(this); } stop() { this.stopped = true; } }
  class Buffer { constructor({ numberOfChannels, length, sampleRate }) { Object.assign(this, { numberOfChannels, length, sampleRate, duration: length / sampleRate }); } copyToChannel(a) { assert.equal(a.length, this.length); } }
  class Context { constructor() { this.destination = {}; this.state = 'running'; at.made++; } get currentTime() { return at.t; } async suspend() { this.state = 'suspended'; } async resume() { this.state = 'running'; } async close() { this.state = 'closed'; at.closed++; } }
  return { live, all: { AudioContext: Context, AudioBuffer: Buffer, GainNode: Node, BiquadFilterNode: Node, AudioBufferSourceNode: Node, StereoPannerNode: Node } };
}
test('played: made only after a key, never over 40 nodes, all let go again, faded within 0.2 s when it stops', async () => {
  const at = { t: 0, made: 0, closed: 0, playing: [] }, { live, all } = fakeAudio(at), old = {}; for (const [k, v] of Object.entries(all)) { old[k] = globalThis[k]; globalThis[k] = v; } const handlers = new Map(), bus = { on(k, f) { (handlers.get(k) ?? handlers.set(k, new Set()).get(k)).add(f); return () => handlers.get(k).delete(f); }, emit(k, v) { for (const f of handlers.get(k) ?? []) f(v); } };
  try {
    const U = { uWind: { value: { x: 0, y: 1, z: 20, w: 1 } }, uDay: { value: 1 } }, [x, y] = bank('valley_water'), s = { ...walker([x, y], { speed: 8, weather: 'blizzard' }).s, dt: 1 / 60, kind: land.kind(x, y) }, a = create({ land, layout: L, world: W, light: { U }, state: s, bus, store: null, parts: {} }), step = (n) => { for (let i = 0; i < n; i++) { at.t += 1 / 60; s.t += 1 / 60; for (const p of at.playing) if (!p.loop && !p.ended && at.t > p.began + p.buffer.duration) { p.ended = true; p.onended(); } a.update(s); assert.ok(live.size <= 40 && live.size === a.nodes, `${live.size} nodes, ${a.nodes} counted`); } };
    step(60); assert.equal(at.made, 0, 'nobody has touched anything yet'); a.mute(true); a.mute(false); assert.equal(at.made, 1); step(300); assert.ok(a.nodes > 15 && a.mostNodes <= 40);
    const up = [...live].filter((n) => n.gain.told.some((e) => e[0] === 'to' && e[1] > 0)).length, heard = Object.values(a.layers).filter((l) => l.level).length; assert.ok(heard >= 4 && up === heard, `${up} gains opened for ${heard} layers`);
    const gate = [...live][1].gain; s.weather = 'coldnight'; s.speed = 0; s.moving = false; U.uWind.value.z = 0; step(60 * 14); assert.ok(a.nodes <= 9, `silence lets go of everything but the way out: ${a.nodes}`);
    s.paused = true; bus.emit('pause', true); const end = gate.told.at(-1); assert.ok(end[0] === 'line' && end[1] === 0 && end[2] <= at.t + 0.2, `the end: ${end}`); const n = at.playing.length; step(60); assert.equal(at.playing.length, n); s.paused = false; step(20); assert.equal(gate.end, 0); assert.ok(gate.told.some((e) => e[0] === 'line' && e[1] === 1) || gate.value === 1, 'and back');
    bus.emit('key', 'KeyN'); assert.ok(gate.told.at(-1)[1] === 0 && gate.told.at(-1)[2] <= at.t + 0.2); a.dispose(); await new Promise((r) => setTimeout(r, 400)); assert.equal(at.closed, 1);
  } finally { for (const k of Object.keys(all)) if (old[k] === undefined) delete globalThis[k]; else globalThis[k] = old[k]; }
});
test('N turns it off and on; the choice and the volume are kept; no Web Audio, no trouble', async () => {
  const handlers = new Map(), bus = { on(k, f) { (handlers.get(k) ?? handlers.set(k, new Set()).get(k)).add(f); return () => handlers.get(k).delete(f); }, emit(k, v) { for (const f of handlers.get(k) ?? []) f(v); } }, kept = {}, s = walker(GOLD).s, make = (store) => create({ land, layout: L, world: W, light: null, state: s, bus, store, parts: {} });
  const a = make({ get: (k) => kept[k] ?? null, set(k, v) { kept[k] = v; return true; } }); assert.equal(a.muted, false); assert.equal(a.volume, START_VOLUME); assert.equal(a.settled(), true); s.kind = land.kind(s.x, s.y); a.update(s); bus.emit('key', 'KeyN'); assert.equal(a.muted, true); bus.emit('key', 'KeyM'); assert.equal(a.muted, true); a.set(3); assert.equal(a.volume, 1); a.set(0.3); a.set('x'); assert.deepEqual(kept[KEY], { v: 1, muted: true, volume: 0.3 }); assert.deepEqual(Object.keys(a.layers), LAYERS); a.dispose(); a.dispose(); assert.equal(handlers.get('key').size, 0);
  const b = make({ get: async (k) => kept[k], set: async () => { throw new Error('full'); } }); await null; await null; assert.equal(b.muted, true); assert.equal(b.volume, 0.3); b.mute(false); assert.equal(b.muted, false); b.dispose(); for (const junk of [7, 'x', { muted: 'yes', volume: NaN }, []]) { const c = make({ get: () => junk }); assert.equal(c.muted, false); assert.equal(c.volume, START_VOLUME); c.dispose(); }
  const c = make(null); c.mute(true); c.dispose(); await new Promise((r) => setTimeout(r, 5));
});

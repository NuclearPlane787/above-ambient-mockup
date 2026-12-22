import test from 'node:test';
import assert from 'node:assert/strict';
import { runChecks, walkField, pathTo, railProfile, railNetwork, tightestCurve, measure, lineOfSight, reachByEra } from '../src/checks.js';
import { RESOURCES, REQUIRED_SITES } from '../src/constants.js';
import { track } from '../src/geometry.js';

// A small world from height and water functions. water(x, y) -> null or { kind, level, frozen }.
function world(size, step, height, water = () => null, geometry = {}) {
  const n = size / step + 1, h = new Float32Array(n * n), waterKind = new Uint8Array(n * n), waterLevel = new Float32Array(n * n), frozen = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c, x = c * step - size / 2, y = size / 2 - r * step, w = water(x, y); h[i] = height(x, y);
    if (w) { waterKind[i] = w.kind; waterLevel[i] = w.level; frozen[i] = w.frozen ? 1 : 0; }
  }
  return { n, step, h, waterKind, waterLevel, frozen, ice: new Uint8Array(n * n), geometry: { rivers: [], lakes: [], sea: [], glaciers: [], routes: [], ...geometry } };
}
const flat = (size = 2000, z = 100) => world(size, 4, () => z);
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const check = (layout, w, id) => runChecks(layout, w).checks.find((c) => c.id === id);
const box = (x, y, r) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];
const failing = (c) => c.items.filter((i) => !i.ok).map((i) => i.text).join('\n');

test('walk: open ground gives the straight length in any direction', () => {
  const f = walkField(flat(), -700, -500);
  for (const [x, y] of [[500, -500], [500, 700], [700, -200], [333, 611], [-701, 640]]) { const p = pathTo(f, x, y); near(p.length_m, Math.hypot(x + 700, y + 500), 0.5); assert.deepEqual(p.line[0], [-700, -500]); assert.deepEqual(p.line.at(-1), [x, y]); }
});
test('walk: round the end of a wall', () => {
  // the blocked squares end at |x| = 12, y = 300
  const w = world(2000, 4, (x, y) => (Math.abs(x) <= 8 && y < 300 ? 200 : 100)), best = 2 * Math.hypot(388, 300) + 24, L = pathTo(walkField(w, -400, 0), 400, 0).length_m;
  assert.ok(L >= best - 0.01 && L < best * 1.01, `${L} against ${best}`);
});
test('walk: 34 degrees passes and 36 does not, straight up or zigzag', () => {
  const ramp = (deg) => world(800, 4, (x) => Math.tan(deg * Math.PI / 180) * Math.max(0, Math.min(200, x)));
  const p = pathTo(walkField(ramp(34), -200, 0), 300, 0); near(p.plan_m, 500, 0.5); near(p.length_m, 300 + 200 / Math.cos(34 * Math.PI / 180), 0.5);
  assert.equal(pathTo(walkField(ramp(36), -200, 0), 300, 0), null);
});
test('walk: deep water stops it; ice carries it at the water level, whatever the bed', () => {
  const w = (level, frozen, bed = 0) => world(800, 4, (x) => (Math.abs(x) < 40 ? bed : 0), (x) => (Math.abs(x) < 40 ? { kind: 1, level, frozen } : null)), go = (v) => pathTo(walkField(v, -200, 0), 200, 0);
  assert.equal(go(w(1.3, false)), null); assert.ok(go(w(1.1, false))); assert.ok(go(w(1.3, true)));
  near(go(w(0, true, -30)).length_m, 400, 0.5); assert.equal(go(w(0, false, -30)), null); assert.equal(go(w(-10, true, -30)), null); // ice 10 m below a sheer bank
});
test('walk: an 8 m gap in a wall is not lost on the 8 m grid', () => {
  const w = world(800, 4, (x, y) => (Math.abs(x) < 6 && !(y >= 0 && y <= 8) ? 80 : 0));
  assert.ok(pathTo(walkField(w, -200, 0), 200, 0));
});

test('rail: a steady slope needs cut/fill only above the grade', () => {
  const line = [[-500, 0], [500, 0]], slope = (g) => world(2000, 4, (x) => 100 + g * x);
  near(railProfile(slope(0.025), line).need_m, 0, 0.01);
  near(railProfile(slope(0.035), line).need_m, 5, 0.02); assert.ok(railProfile(slope(0.035), line).ok); // 10 m over in 1,000 m, half each end
  const p = railProfile(slope(0.04), line); near(p.need_m, 7.5, 0.02); assert.equal(p.ok, false);
  near(p.worst.high.ground - p.worst.low.ground, 40, 0.05);
});
test('rail: a step of 12 m just fits 6 m of cut and fill; the profile keeps to both limits', () => {
  const step = (d) => world(2000, 4, (x) => (x < 0 ? 100 : 100 + d)), line = [[-500, 1], [500, 1]];
  const p = railProfile(step(12), line); near(p.need_m, 5.95, 0.01); assert.ok(p.ok); assert.equal(railProfile(step(12.5), line).ok, false);
  for (let i = 1; i < p.s.length; i++) { assert.ok(Math.abs(p.z[i] - p.z[i - 1]) <= 0.025 * (p.s[i] - p.s[i - 1]) + 1e-6); assert.ok(Math.abs(p.z[i] - p.ground[i]) <= 6 + 1e-6); }
});
test('rail: over water the track clears the surface by 1 m and has no other limit', () => {
  const w = (level) => world(2000, 4, (x) => (Math.abs(x) < 100 ? 40 : 100), (x) => (Math.abs(x) < 100 ? { kind: 2, level } : null)), line = [[-500, 0], [500, 0]];
  assert.ok(railProfile(w(98), line).ok); near(railProfile(w(98), line).need_m, 0, 0.01);
  const p = railProfile(w(108), line); near(p.need_m, 8.9, 0.02); assert.equal(p.ok, false); // 109 m at x = 96, bank at 100
});
test('rail: a fixed start height is kept, or reported when it cannot be', () => {
  const line = [[-500, 0], [500, 0]]; near(railProfile(flat(), line, { start_z: 104 }).z[0], 104, 1e-6); assert.ok(railProfile(flat(), line, { start_z: 104 }).ok);
  near(railProfile(flat(), line, { start_z: 109 }).need_m, 9, 0.01); near(railProfile(flat(), line, { start_z: 91 }).need_m, 9, 0.01);
});
test('rail: tightest curve', () => {
  const pts = [[-500, 0], [0, 0], [0, 500]];
  for (const r of [120, 150, 220]) near(tightestCurve(track(pts, r)).radius, r, r * 0.02);
  assert.ok(tightestCurve(pts).radius < 60); assert.equal(tightestCurve([[0, 0], [100, 0], [900, 0]]).radius, Infinity);
});

const steel = { id: 'steelworks', x: -800, y: 0, z: 100, flat_m: [300, 300] };
const rail = (id, points, more) => ({ id, name: id, kind: 'rail', era: 4, points, ...more });
test('rail: a branch shares its height with the trunk', () => {
  const L = { sites: [steel], routes: [rail('trunk', [[-800, 0], [800, 0]]), rail('branch', [[0, 0], [0, 800]])] }, ok = check(L, flat(), 'rail');
  assert.ok(ok.items.some((i) => i.ok && /Junctions/.test(i.text))); const net = railNetwork(L, flat()); near(net[1].from, 800, 1e-6); assert.equal(net[1].parent, net[0]);
  // At the junction a 100 m knob: the trunk beside it at 89 (needs 5.5), the branch's bank at 111 (needs 5.5). Together 22 m: 11.
  const c = check(L, world(2000, 4, (x, y) => (Math.abs(y) <= 4 ? (Math.abs(x) < 8 ? 100 : 89) : 111)), 'rail');
  assert.match(failing(c), /Junctions/); assert.doesNotMatch(failing(c), /^(trunk|branch): needs/m); near(c.items.find((i) => /Junctions/.test(i.text)).value, 11, 0.3);
});
test('rail: joined, reversed and unjoined routes; railheads and ropeways', () => {
  const site = (id, x, y) => ({ id, x, y, z: 100, flat_m: REQUIRED_SITES[id].flat_m });
  const L = { sites: [steel, site('refinery', 900, 0), site('icehead', 600, 900)], regions: ['basin', 'glacier', 'coast'].map((id) => ({ id })),
    routes: [rail('main', [[-800, 100], [700, 0]], { serves: 'basin' }), { id: 'rope', kind: 'ropeway', serves: 'glacier', points: [[600, 60], [600, 850]] }] };
  const items = check(L, flat(), 'rail').items, find = (re) => items.find((i) => re.test(i.text)), rope = L.routes[1];
  assert.ok(find(/^basin: by rail/).ok); assert.ok(find(/^glacier: .* by ropeway/).ok); assert.equal(find(/^coast: /).ok, false);
  L.routes[0].points.reverse(); assert.match(failing(check(L, flat(), 'rail')), /reverse its points/); L.routes[0].points.reverse();
  rope.points[0] = [600, 300]; assert.match(failing(check(L, flat(), 'rail')), /starts at \(600, 300\)/);
  rope.points = [[600, 60], [-300, 60], [600, 850]]; assert.match(failing(check(L, flat(), 'rail')), /long, limit 1500 m/);
  rope.serves = 'basin'; L.routes[0].serves = 'none'; assert.match(failing(check(L, flat(), 'rail')), /may only serve/);
});

test('reach: too far, too near, missing and cut off', () => {
  const w = world(2000, 4, (x) => (x > 500 && x < 520 ? 300 : 100));
  const L = { start: { x: -700, y: 0 }, sites: [], deposits: [{ id: 't', resource: 'timber', x: -300, y: 0 }, { id: 'c', resource: 'clay', x: -60, y: 0 }, { id: 'o', resource: 'oil', x: 0, y: 0 }, { id: 'k', resource: 'coal', x: 700, y: 0 }] };
  const items = check(L, w, 'reach').items, of = (name) => items.find((i) => i.text.startsWith(name));
  assert.ok(of('Timber').ok); near(of('Timber').value, 400, 0.5);
  assert.match(of('Clay').text, /640 m from the field station, limit 500 m: 140 m too far/); assert.match(of('Crude oil').text, /too near/);
  assert.match(of('Limestone').text, /no deposit/); assert.match(of('Coal').text, /no walk .*slope/); near(of('Coal').line[0][0], 496, 8);
});
test('order: a region that opens too late, or a deposit outside its region', () => {
  const L = { regions: [{ id: 'valley', eras: [1, 2, 3], polygon: box(0, 0, 300) }, { id: 'ice', eras: [6], polygon: box(0, 0, 300) }], deposits: [{ id: 'a', resource: 'timber', region: 'valley', x: 0, y: 0 }, { id: 'b', resource: 'coal', region: 'ice', x: 0, y: 0 }, { id: 'c', resource: 'clay', region: 'valley', x: 600, y: 0 }] };
  const c = check(L, flat(), 'order'), t = failing(c); assert.ok(c.items.find((i) => /^Timber/.test(i.text)).ok);
  assert.match(t, /Coal is needed in Era 2, .*Era 6/); assert.match(t, /c: .*300 m outside/);
});
test('flat: steepest step inside the rectangle only, 1% on the runway', () => {
  const one = (g, h) => check({ sites: [{ id: 'station', name: 'Pad', x: 0, y: 0, flat_m: [60, 60], heading_deg: h }] }, world(800, 4, (x) => g * x + (Math.abs(x) > 34 ? 50 : 0)), 'flat').items.find((i) => /^Pad/.test(i.text));
  assert.ok(one(0.029).ok); assert.equal(one(0.031).ok, false); near(one(0.031).value, 0.031, 1e-4); assert.equal(one(0, 45).ok, false); // turned, its corners meet the bank
  const run = (g) => check({ sites: [{ id: 'runway', name: 'Strip', x: 0, y: 0, flat_m: [3000, 300] }] }, world(3200, 8, (x) => g * x), 'flat').items.find((i) => /^Strip/.test(i.text)).ok;
  assert.ok(run(0.009)); assert.equal(run(0.011), false);
});
test('sink: from the edge of the site to water deep enough', () => {
  const w = (depth) => world(2000, 4, (x) => (x >= 600 ? -depth : 10), (x) => (x >= 600 ? { kind: 3, level: 0 } : null)), L = (x) => ({ sites: [{ id: 'power', x, y: 0, flat_m: [300, 300] }] });
  const c = check(L(0), w(9), 'sink'); assert.ok(c.ok); near(c.items[0].value, 450, 0.01);
  assert.equal(check(L(-100), w(9), 'sink').ok, false); // and ice is no sink
  const ice = w(9); ice.frozen.fill(1); assert.match(failing(check(L(0), ice, 'sink')), /No unfrozen water/);
  assert.match(failing(check(L(0), w(7), 'sink')), /deepest is 7.0 m/);
});
test('airfield: distance and approaches', () => {
  const L = { sites: [{ ...steel, x: 0, y: 3400 }, { id: 'runway', x: 0, y: 0, z: 10, flat_m: [3000, 300] }] }, hill = (z) => world(8064, 16, (x, y) => (Math.abs(x - 2500) < 40 && Math.abs(y) < 40 ? z : 10));
  assert.ok(check(L, hill(38), 'airfield').ok); // its near side is 964 m out: 29.2 m above the runway allowed
  const c = check(L, hill(60), 'airfield'); assert.match(failing(c), /Approach over the east end/); assert.ok(c.items.find((i) => /west/.test(i.text)).ok);
  L.sites[0].y = 3151; assert.ok(check(L, hill(10), 'airfield').ok); // the runway's side, not its middle or corners, is nearest
  L.sites[0].y = 3100; assert.match(failing(check(L, hill(10), 'airfield')), /too near/);
});
const wall = (...gaps) => world(4000, 8, (x, y) => { const m = Math.max(Math.abs(x), Math.abs(y)); return m > 1400 && m < 1600 && !gaps.some(([a, b]) => y > 0 && x > a && x < b) ? 400 : 100; });
test('early access: closed ridges with one pass', () => {
  const early = Object.keys(RESOURCES).filter((k) => RESOURCES[k].era <= 3), L = { start: { x: 0, y: 0 }, early_access: { x: 0, y: 0 }, deposits: early.map((resource, i) => ({ id: resource, resource, x: i * 50 - 300, y: 200 })), sites: [{ id: 'station', x: 0, y: 0, flat_m: [60, 60] }, { ...steel, x: 600 }] };
  const go = (...gaps) => failing(check(L, wall(...gaps), 'early'));
  assert.equal(go([-100, 100]), ''); assert.match(go([-300, 300]), /limit 400 m/); assert.match(go([-500, -400], [400, 500]), /One of 2 openings/); assert.match(go(), /No way out/);
  L.deposits[0].x = 1700; assert.match(go([-100, 100]), /200 m outside the square/);
});
test('early access: a river down the middle of the pass leaves it one opening', () => {
  const dry = wall([-100, 100]), w = world(4000, 8, (x, y) => (Math.abs(x) < 20 && y > 0 ? 90 : dry.h[(2000 - y) / 8 * dry.n + (x + 2000) / 8]), (x, y) => (Math.abs(x) < 20 && y > 0 ? { kind: 2, level: 99 } : null));
  const items = check({ start: { x: 0, y: -200 }, early_access: { x: 0, y: 0 } }, w, 'early').items; assert.ok(items.some((i) => i.ok && /One way out/.test(i.text)), items.map((i) => i.text).join('\n'));
});
test('deposits: geology, water and later starts', () => {
  const w = world(2000, 4, () => 10, (x) => (x > 700 ? { kind: 1, level: 12 } : null)), L = { geology: [{ kind: 'forest', polygon: box(0, 0, 100) }, { kind: 'alluvium', polygon: box(400, 0, 250) }], later_starts: [{ x: 0, y: 0 }], deposits: [{ id: 't', resource: 'timber', x: 0, y: 0 }, { id: 'c1', resource: 'clay', x: 600, y: 0 }, { id: 'c2', resource: 'clay', x: 400, y: 0 }, { id: 'l', resource: 'limestone', x: 0, y: 0 }] };
  const t = failing(check(L, w, 'deposits')); assert.match(t, /c2\).*304 m from water/); assert.match(t, /\(l\).*stands on forest, needs limestone/); assert.doesNotMatch(t, /\(t\)|\(c1\)|later/);
  L.later_starts = []; assert.match(failing(check(L, w, 'deposits')), /0 later starting points/);
});
test('rivers: rising, ending nowhere, joining another, going round in a ring', () => {
  const lakes = [{ id: 'l', name: 'Tarn', surface: 50, polygon: box(800, 0, 100) }], w = (rivers) => world(2000, 4, () => 40, undefined, { rivers, lakes }), a = { id: 'a', name: 'A', width: 10, points: [[0, 0, 80], [400, 0, 60], [720, 0, 50]] };
  const run = (...r) => failing(check({ rivers: r }, w(r), 'rivers')), b = (y, z) => ({ id: 'b', name: 'B', width: 6, points: [[400, 500, 90], [400, y, z]] });
  assert.equal(run(a), ''); assert.equal(run(a, b(2, 61)), ''); assert.equal(run(a, b(19, 62.9)), '');
  for (const [y, z] of [[21, 61], [2, 59.9], [2, 63.1]]) assert.match(run(a, b(y, z)), /^B: ends at/);
  assert.match(run({ ...a, points: [[0, 0, 60], [300, 0, 61], [720, 0, 50]] }), /rises 1.00 m/);
  const ring = [{ id: 'p', name: 'P', points: [[0, 0, 60], [300, 0, 60]] }, { id: 'q', name: 'Q', points: [[300, 0, 60], [0, 0, 60]] }]; assert.match(run(...ring), /P: ends.*\nQ: ends/);
  assert.match(failing(check({ rivers: [a] }, w([]), 'rivers')), /no such river/);
});

test('rail: a branch must leave the way the train is going, through its junction', () => {
  const go = (points, trunk = [[-800, 0], [800, 0]]) => check({ sites: [steel], routes: [rail('trunk', trunk), rail('branch', points, { radius: 200 })] }, flat(), 'rail').items.find((i) => /leaves trunk|out of trunk/.test(i.text));
  assert.ok(go([[0, 0], [300, 0], [500, 400]]).ok); assert.ok(go([[0, 0.7], [300, 0.7], [500, 400]]).ok); // rounded off the line
  const square = go([[0, 0], [0, 700]]); assert.match(square.text, /^branch: \d+ m radius where it leaves trunk at \(0, 0\), limit 150 m/); assert.ok(square.value < 30);
  assert.ok(go([[0, 0], [-300, 0], [-500, 400]]).value < 30);           // straight back towards the steelworks
  assert.equal(go([[0, 0], [600, 85]]).ok, false);                      // 8 degrees
  assert.equal(go([[0, 12], [600, 12]]).ok, false);                     // beside the line, not on it
  assert.ok(go([[800, 0], [900, 0]]).ok);                               // carries on from the end
});
test('rail: a hard corner of 8 degrees inside a line is no curve', () => {
  const c = tightestCurve([[-500, 0], [0, 0], [500, 70]]); near(c.radius, 86, 2); assert.equal(tightestCurve([[0, 0], [300, 0], [100, 0]]).radius < 20, true);
});
test('reach: the farthest limit is over the ground, the nearest on the map', () => {
  const wave = world(8064, 8, (x) => 100 + 40 * Math.abs((((x + 4000) / 80) % 2 + 2) % 2 - 1)); // 40 m up and down every 80 m: 1.118 as long
  const L = (x) => ({ start: { x: -1600, y: 0 }, deposits: [{ id: 't', resource: 'timber', x: -1600 + 480, y: 0 }, { id: 'o', resource: 'oil', x, y: 0 }] }), of = (x, name) => check(L(x), wave, 'reach').items.find((i) => i.text.startsWith(name));
  const t = of(1000, 'Timber'); assert.match(t.text, /37 m too far.*480 m on the map/); near(t.value, 480 * Math.sqrt(1.25), 3); near(t.plan_m, 480, 0.5);
  assert.match(of(1200, 'Crude oil').text, /2800 m on the map.*200 m too near/); assert.ok(of(1500, 'Crude oil').ok); // 2,800 m is 3,130 over the ground
});
test('no height, no pass', () => {
  const pad = { sites: [{ id: 'station', name: 'Pad', x: 0, y: 0, flat_m: [60, 60] }] }, w = flat(800); w.h[100 * w.n + 100] = NaN;
  assert.match(failing(check(pad, w, 'flat')), /Pad: 1 samples have no height, first at \(0, 0\)/); w.h[100 * w.n + 100] = Infinity; assert.match(failing(check(pad, w, 'flat')), /Pad: 1 samples/);
  for (const fill of [(v) => v.h.fill(NaN), (v) => { v.h[7] = NaN; }]) { const v = flat(800); fill(v); for (const c of runChecks(pad, v).checks) assert.match(failing(c), /without a height/, c.id); }
  const n = flat(); n.h.fill(NaN); assert.equal(railProfile(n, [[-500, 0], [500, 0]]).ok, false); assert.equal(lineOfSight(n, 0, 0, 1.7, 100, 0, 5).visible, false);
});
test('deposits: not under deep water', () => {
  const go = (level) => failing(check({ geology: [{ kind: 'forest', polygon: box(0, 0, 100) }], deposits: [{ id: 't', resource: 'timber', x: 0, y: 0 }] }, world(800, 4, () => 10, () => ({ kind: 1, level })), 'deposits'));
  assert.match(go(11.3), /under 1.3 m of water/); assert.doesNotMatch(go(11.1), /under/);
});
test('levels: dry ground below the sea, and heights cut off', () => {
  const go = (f, water) => failing(check({}, world(800, 4, f, water), 'rivers')), pit = (x, y) => (Math.hypot(x - 100, y) < 6 ? -3 + Math.hypot(x - 100, y) / 8 : 5);
  assert.match(go(pit), /9 dry samples lie below sea level, the lowest -3.00 m at \(100, 0\)/); assert.doesNotMatch(go(pit, () => ({ kind: 3, level: 0 })), /below sea/);
  assert.match(go((x) => (x === 0 ? 1440 : 5)), /201 samples are cut off at 1440 m/); assert.match(go((x, y) => (x === 0 && y === 40 ? -60 : 5), () => ({ kind: 3, level: 6 })), /1 samples are cut off at -60 m.*\(0, 40\)/);
  assert.doesNotMatch(go(() => 5), /cut off|below sea/);
});

test('measure: every transport, and the train round a junction', () => {
  const L = { sites: [steel], routes: [rail('trunk', [[-800, 0], [800, 0]]), rail('branch', [[0, 0], [0, 800]])] }, m = measure(L, flat(), [800, 100], { x: 0, y: 700 });
  near(m.straight_m, 1000, 1e-6); near(m.transports.walk.time_s, 1000 / 4.5, 0.2); near(m.transports.train.length_m, 1500, 1e-6); near(m.transports.train.time_s, 1500 / 22, 1e-6);
  assert.equal(measure(L, flat(), [800, 900], [0, 700]).transports.train, null);
});
test('line of sight over a ridge', () => {
  const w = world(2000, 4, (x) => (Math.abs(x) < 10 ? 150 : 100)); // eye at 101.7, ridge half way: the top must pass about 198
  assert.equal(lineOfSight(w, -500, 0, 1.7, 500, 0, 105).visible, true); const s = lineOfSight(w, -500, 0, 1.7, 500, 0, 90); assert.equal(s.visible, false); near(s.x, 0, 12); near(s.clearance_m, -4.6, 0.5);
});
test('era slider: only what the era can use', () => {
  const L = { start: { x: 0, y: 0 }, deposits: [{ id: 'a', resource: 'timber', x: 300, y: 0 }, { id: 'b', resource: 'oil', x: 500, y: 0 }], sites: [{ ...steel, era: 3 }], routes: [rail('r', [[-800, 0], [500, 0]])] };
  const e1 = reachByEra(L, flat(), 1), e4 = reachByEra(L, flat(), 4); assert.deepEqual([e1.deposits.length, e1.sites.length, e1.routes.length], [1, 0, 0]); assert.ok(e1.deposits[0].in_reach);
  assert.deepEqual([e4.deposits.length, e4.sites.length, e4.routes.length], [2, 1, 1]); near(e4.deposits[1].train_m, 1300, 1e-6); assert.equal(e4.deposits[1].in_reach, false);
});
test('a half-drawn layout fails without throwing, at any step', () => {
  const junk = { start: { x: 0, y: 0 }, sites: [{}, { id: 'runway' }, { id: 'power', x: 0, y: 0 }], deposits: [{}, { resource: 'coal' }], regions: [{}], geology: [{}], rivers: [{}], early_access: {}, later_starts: [{}], routes: [{}, { kind: 'rail' }, rail('x', [[0, 0]]), rail('y', [[0, 0], [NaN, 1], [5, 5]]), { kind: 'ropeway', serves: 'glacier' }] };
  for (const L of [null, {}, { start: {} }, junk]) for (const step of [4, 16, 32]) {
    const r = runChecks(L, world(1024, step, () => 0)); assert.equal(r.ok, false); assert.equal(r.approximate, step > 4);
    assert.deepEqual(r.checks.map((c) => c.id), ['reach', 'order', 'flat', 'rail', 'sink', 'airfield', 'early', 'deposits', 'rivers']);
    for (const c of r.checks) { assert.ok(c.items.length); assert.equal(c.ok, false); assert.doesNotMatch(failing(c), /couldn't run/, c.id); }
    for (const e of [1, 8]) reachByEra(L, world(1024, step, () => 0), e);
  }
});

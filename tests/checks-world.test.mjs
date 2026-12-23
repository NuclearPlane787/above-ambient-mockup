// node --test tests/checks-world.test.mjs: the world checks (src/checks-world.js; the seventh, Pinpoint, in formations-planner.test.mjs), each passing and failing for its own
// reason on small made-up worlds, then on layout F, with their times. HUB_FULL=d,e,f also holds the hub check's quick walks
// against whole walks on the 8 m grid on those layouts, at full size with 150 spots (about half a minute for each).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runChecks, walkField, WALK_TOOLS } from '../src/checks.js';
import { WORLD_CHECKS, emptyLand, heatSinks, hubSpots, hubTraffic, neighbours, placesOf } from '../src/checks-world.js';
import { LIMITS, RESOURCES } from '../src/constants.js';
import { inPolygon } from '../src/geometry.js';
import { generate } from '../src/gen/generate.js';

// A small world from height and water functions, as in checks.test.mjs. water(x, y) -> null or { kind, level, frozen }.
function world(size, step, height, water = () => null, geometry = {}, icy = () => false) {
  const n = size / step + 1, h = new Float32Array(n * n), waterKind = new Uint8Array(n * n), waterLevel = new Float32Array(n * n), frozen = new Uint8Array(n * n), ice = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c, x = c * step - size / 2, y = size / 2 - r * step, w = water(x, y); h[i] = height(x, y); if (icy(x, y)) ice[i] = 1;
    if (w) { waterKind[i] = w.kind; waterLevel[i] = w.level; frozen[i] = w.frozen ? 1 : 0; }
  }
  return { n, step, h, waterKind, waterLevel, frozen, ice, geometry: { rivers: [], lakes: [], sea: [], glaciers: [], routes: [], cliffs: [], ...geometry } };
}
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], inRect = (x, y, x0, y0, x1, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
// One check alone: runChecks gives these to whole maps only.
const run = (id, layout, w, more) => WORLD_CHECKS.find((c) => c[0] === id)[2](layout, w, { ...WALK_TOOLS, slow: true, ...more });
const bad = (items) => items.filter((i) => !i.ok), texts = (items) => items.map((i) => i.text).join('\n');

test('places: enough of them for each resource, and deposits close together count once', () => {
  const w = world(2000, 20, () => 10), all = Object.entries(RESOURCES), apart = LIMITS.places.apart_m;
  const L = { deposits: all.flatMap(([resource, r], i) => Array.from({ length: LIMITS.places.least[r.era] }, (_, k) => ({ id: `${resource}${k}`, resource, x: k * 2 * apart - 900, y: i * 80 - 900 }))) };
  const items = run('places', L, w), timber = () => run('places', L, w).find((i) => /^Timber/.test(i.text)); assert.equal(items.length, all.length); assert.equal(texts(bad(items)), '');
  L.deposits[1].x = L.deposits[0].x + apart - 1; const t = timber(); assert.equal(t.ok, false); assert.deepEqual([t.value, t.limit], [3, 4]); assert.match(t.text, /3 places, at least 4: .*4 deposits, but those nearer than 250 m/);
  assert.equal(t.points.length, 3); for (const d of L.deposits.slice(0, 4)) assert.ok(t.line.some(([x, y]) => x === d.x && y === d.y), 'the line goes to every deposit');
  L.deposits[1].x = L.deposits[0].x + apart + 1; assert.ok(timber().ok);
  for (const k of [1, 2, 3]) L.deposits[k].x = L.deposits[0].x + k * (apart - 50); assert.equal(timber().value, 1); assert.equal(timber().ok, false);   // a chain of near ones is one place
  L.deposits = L.deposits.filter((d) => d.resource !== 'coal'); assert.match(texts(bad(run('places', L, w))), /Coal \(Era 2\): no deposit on the map, at least 4 needed/);
  assert.equal(placesOf([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 900, y: 0 }]).length, 2);
  const [lone] = run('places', { deposits: [{ resource: 'timber', x: 300, y: -40 }] }, w); assert.deepEqual([lone.ok, lone.value, lone.x, lone.y], [false, 1, 300, -40]);   // a single one is pointed at
});

test('empty land: its share, the median, and the middle and size of the largest patch', () => {
  const plain = world(4000, 20, () => 10), one = { deposits: [{ resource: 'timber', x: 0, y: 0 }] }, far = LIMITS.empty.far_m, [share, median] = run('empty', one, plain);
  assert.equal(share.ok, false); near(share.value, 1 - Math.PI * far * far / 16e6, 0.01); assert.equal(median.ok, false); near(median.value, Math.sqrt(8e6 / Math.PI), 25);   // half of 16 km² is a circle of 8
  const lattice = []; for (let x = -2000; x <= 2000; x += 500) for (let y = -2000; y <= 2000; y += 500) lattice.push({ resource: 'clay', x, y });
  assert.equal(texts(bad(run('empty', { deposits: lattice }, plain))), '');
  // water is not land: a sea beyond 900 m leaves nothing empty
  const island = world(4000, 20, () => 10, (x, y) => (Math.hypot(x, y) > far - 100 ? { kind: 3, level: 11 } : null)); assert.equal(run('empty', one, island)[0].value, 0); near(emptyLand(one, island).dry_km2, Math.PI * 0.81, 0.03);
  // without the north-east quarter's deposits the patch is there: about a square kilometre from (1000, 1000) out
  const [p] = run('empty', { deposits: lattice.filter((d) => d.x <= 0 || d.y <= 0) }, plain); near(p.x, 1500, 50); near(p.y, 1500, 50); assert.match(p.text, /Largest empty patch: 1\.0\d km² around/); assert.ok(p.ok); near(p.value, 1.06 / 16, 0.005);
  assert.match(texts(run('empty', {}, plain)), /No deposit on the map/); assert.match(texts(run('empty', one, world(400, 20, () => 0, () => ({ kind: 3, level: 5 })))), /No dry land/);
});

const gap = (...gaps) => world(3200, 8, (x, y) => (Math.abs(x) <= 8 && !gaps.some((g) => Math.abs(y - g) < 60) ? 200 : 10)), home = { start: { x: -800, y: 0 } };
test('hub: a wall with one gap sends half of all walks through it, an open plain has no hub', () => {
  const items = run('hub', home, gap(400)); assert.equal(items.length, LIMITS.hub.seeds.length);
  for (const i of items) { assert.equal(i.ok, false); near(i.value, 0.55, 0.06); /* half cross over, some more pass close by */ near(i.x, 0, 200); near(i.y, 400, 200); assert.match(i.text, /of 11175 walks pass the busiest 400 m square, around/); assert.equal(i.line.length, 5); }
  const two = run('hub', home, gap(-900, 900)); for (const [k, i] of two.entries()) assert.ok(i.value < items[k].value - 0.1, `${i.value} with two gaps, ${items[k].value} with one`);
  const open = run('hub', { start: { x: 0, y: 0 } }, world(8064, 32, () => 10)); assert.equal(texts(bad(open)), ''); for (const i of open) { assert.ok(i.value > 0.05 && i.value < 0.2, i.text); assert.ok(Math.hypot(i.x, i.y) < 1500, i.text); }
});
test('hub: a way too narrow for the wide squares is not lost', () => {
  // a passage one step wide, between the wide squares: alone it links two pieces; with a wide way far off, only the start's own walks give it away
  const wall = (more) => world(3200, 4, (x, y) => (Math.abs(x) < 38 && !(y >= 4 && y <= 12) && !more(y) ? 200 : 10)), go = (w, cells) => hubTraffic(home, w, WALK_TOOLS, 2026, undefined, cells), alone = wall(() => false), beside = wall((y) => y > 1400);
  for (const [w, cell, share] of [[alone, 16, 0.55], [beside, 8, 0.46]]) { const t = go(w), [b] = t.top; assert.equal(t.cell_m, cell); assert.equal(t.walks, 11175); near(b.share, share, 0.05); near(b.x, 0, 200); near(b.y, 8, 200); near(b.share, go(w, [8]).top[0].share, 0.02); }
  assert.ok(Math.abs(go(beside, [16]).top[0].y - 8) > 600, 'the wide squares alone send everybody round by the north');
});
test('hub: spots are dry, off the ice, outside the start\'s region and reachable; too few of them fail', () => {
  const valley = rect(-1600, -1600, -400, 1600), L = { ...home, regions: [{ id: 'valley', polygon: valley }] }, w = world(3200, 8, (x) => (Math.abs(x - 1000) <= 8 ? 200 : 10), (x, y) => (y > 800 ? { kind: 1, level: 10.5 } : null), {}, (x, y) => y < -800);
  const spots = hubSpots(L, w, walkField(w, -800, 0), 7); assert.equal(spots.length, LIMITS.hub.spots);
  for (const [x, y] of spots) assert.ok(!inPolygon(valley, x, y) && y < 804 && y > -804 && x < 1000, `${x}, ${y}`);
  const rock = world(3200, 8, () => 10, (x, y) => (Math.max(Math.abs(x + 800), Math.abs(y)) > 60 ? { kind: 3, level: 60 } : null)); assert.match(texts(run('hub', home, rock)), /only \d+ of 150 random spots outside the start's region can be walked to/); assert.equal(bad(run('hub', home, rock)).length, 3);
  assert.match(texts(bad(run('hub', {}, w))), /No start point/); const [skip] = run('hub', home, w, { slow: false }); assert.ok(skip.ok && skip.skipped); assert.match(skip.text, /^Not measured on this coarse map/);
});

test('choice: two sites for each era, on foot, not too far', () => {
  const { eras, sites, walk_m } = LIMITS.choice, site = (id, era, x, y) => ({ id, name: id, era, x, y }), two = () => ({ start: { x: -800, y: 0 }, sites: eras.flatMap((e) => [site(`a${e}`, e, 0, e * 40), site(`b${e}`, e, 300, e * 40)]) });
  const w = world(2000, 20, (x) => (x > 700 && x < 760 ? 300 : 10)), L = two(); assert.equal(texts(bad(run('choice', L, w))), ''); assert.equal(sites, 2);
  L.sites[1].x = 900; const [e4, e5] = run('choice', L, w); assert.equal(e4.ok, false); assert.ok(e5.ok); assert.match(e4.text, /^Era 4: 1 site within 8000 m on foot, at least 2: A4 \d+ m\. Not counted: B4 at \(900, 160\) can't be walked to/); assert.deepEqual([e4.x, e4.y, e4.value], [900, 160, 1]);
  const big = world(8064, 32, () => 10), far = two(); far.start = { x: -3900, y: -3900 }; far.sites[1].x = far.sites[1].y = 3900; const [f4] = run('choice', far, big); assert.equal(f4.ok, false); near(+f4.text.match(/B4 (\d+) m/)[1], 7800 * Math.SQRT2, 5); assert.ok(7800 * Math.SQRT2 > walk_m);
  assert.match(texts(bad(run('choice', { start: { x: 0, y: 0 } }, w))), /Era 4: 0 sites.*\nEra 5: 0 sites.*\nEra 6: 0 sites/);
});

const LAKE = [1000, -300, 2000, 300], SEA = [-3000, -3000, 3000, -2000], K = LIMITS.sink;
function waters({ frozen = false, flow = 3 } = {}) {                      // flow null: the river has none in the layout
  const lakes = [{ id: 'mere', name: 'Mere', surface: 9, frozen, polygon: rect(...LAKE) }], sea = [{ id: 'south_sea', polygon: rect(...SEA) }], rivers = [{ id: 'beck', name: 'Beck', width: 20, points: [[-2900, 2500, 60], [2900, 2500, 20]], ...(flow !== null && { flow_m3_s: flow }) }];
  const glaciers = [{ id: 'tongue', name: 'Tongue', front: 40, snout: 200, polygon: rect(-2000, 1000, -1000, 1300), line: [[-1100, 1150, 400], [-1950, 1150, 100]] }, { id: 'cap', name: 'Cap', front: 30, polygon: rect(-1000, 1000, 0, 1300), line: [[-900, 1150, 500], [-100, 1150, 500]] }];
  const w = world(6000, 20, () => 10, (x, y) => (inRect(x, y, ...LAKE) ? { kind: 1, level: 9, frozen } : inRect(x, y, ...SEA) ? { kind: 3, level: 0 } : Math.abs(y - 2500) <= 10 ? { kind: 2, level: 20 } : null), { lakes, sea, rivers, glaciers });
  return { w, L: (...sites) => ({ rivers, lakes, sea, glaciers, sites: sites.map(([id, era, x, y]) => ({ id, name: id, era, x, y, flat_m: [400, 400] })) }) };
}
test('sinks: what each water can take', () => {
  const { w, L } = waters(), S = heatSinks(L(), w), of = (id) => S.find((s) => s.id === id);
  near(of('mere').mw, 0.6 * K.lake_w_m2, 7); assert.equal(of('mere').kind, 'lake'); near(of('mere').x, 1500, 30); near(of('mere').y, 0, 30);
  near(of('beck').mw, 3 * K.river_mw_per_m3s, 1e-9); near(of('tongue').mw, 40 * 300 * K.glacier_m_per_year * 917 * 334000 / (365.25 * 86400) / 1e6, 1e-6); near(of('tongue').width_m, 300, 1e-6);
  assert.deepEqual([of('cap').mw, of('cap').counts], [0, false]); assert.deepEqual([of('south_sea').mw, of('south_sea').no_limit, of('south_sea').counts, of('south_sea').name], [null, true, true, 'South sea']);
  assert.deepEqual(JSON.parse(JSON.stringify(S)), S, 'plain numbers and words only');
  const ice = waters({ frozen: true }); assert.deepEqual([heatSinks(ice.L(), ice.w)[0].frozen, heatSinks(ice.L(), ice.w)[0].counts], [true, false]);
  const dry = waters({ flow: null }), items = run('sinks', dry.L(), dry.w); assert.equal(heatSinks(dry.L(), dry.w).find((s) => s.id === 'beck').mw, null); assert.match(texts(bad(items)), /Beck \(river\): no flow_m3_s in the layout/);
  assert.match(texts(bad(items)), /No Era 4 site to cool\nNo Era 5 site to cool/);
});
test('sinks: a site takes the nearest one big enough, from its edge, within 1.5 km', () => {
  const { w, L } = waters(), go = (...sites) => run('sinks', L(...sites), w).filter((i) => /load/.test(i.text)), small = K.load_mw[4], large = K.load_mw[5]; assert.ok(small < 120 && large > 130);
  const [a, b] = go(['works', 4, 300, 0], ['power', 5, 300, -1300]); assert.equal(texts(bad([a, b])), '');
  assert.match(a.text, /^Works \(Era 4, load 40 MW, a placeholder\): Mere, \d+ MW, 500 m from its edge, limit 1500 m$/); assert.deepEqual([a.x, a.sink], [1000, 'mere']); assert.match(b.text, /South sea, no limit, 500 m from its edge/);
  // the lake is next to the second one, but too small for Era 5, and the sea is out of reach
  const [, c] = go(['works', 4, 300, 0], ['power', 5, 700, 100]); assert.equal(c.ok, false); assert.match(c.text, /the nearest sink big enough is South sea, no limit, 1900 m from its edge, limit 1500 m\. Nearer, but not enough: Mere \(\d+ MW\) at 100 m/); near(c.value, 1900, 1); assert.deepEqual([c.x, c.y], [700, 100]);
  const ice = waters({ frozen: true, flow: 0 }), [d] = run('sinks', ice.L(['works', 4, 700, 100], ['power', 5, 300, -1300]), ice.w).filter((i) => /load/.test(i.text)); assert.equal(d.ok, false); assert.match(d.text, /Mere \(frozen over\) at 100 m/);
});

// Two regions side by side, 10 or 20 C apart, that blend within 130 m of the line x = 0: 100 m across it holds 55 % of the difference, 100 m beside it 47 %.
const sides = (cold, warm, more = {}, blend_m = 130) => ({ regions: [['west', -2000, 0, cold], ['east', 0, 2000, warm]].map(([id, x0, x1, mean_c]) => ({ id, name: id, blend_m, ref_m: 10, polygon: rect(x0, -2000, x1, 2000), climate: { mean_c, swing_c: 5 } })), sites: [{ id: 'a', region: 'west', x: -1000, y: 0 }, { id: 'b', region: 'east', x: 1000, y: 0 }], ...more });
test('borders: too sudden on open ground, fine when they melt together', () => {
  const flat = world(4000, 20, () => 10), [pair, info] = run('borders', sides(-5, 5), flat); assert.equal(pair.ok, false); near(pair.value, 5.49, 0.05); near(pair.x, 0, 6); near(pair.y, 0, 1);
  assert.match(pair.text, /^West to East: at most 5\.5 °C in 100 m, at \(-?\d, 0\), limit 5\.0 °C\. The mean goes from -2\.7 °C to 2\.7 °C there with no cliff/); assert.ok(info.ok); assert.match(info.text, /^For information.*: 20 short lines .*\. The worst changes by 5\.5 °C in 100 m, at \(-?0, /); assert.deepEqual(pair.line, [[-1000, 0], [1000, 0]]);
  assert.equal(texts(bad(run('borders', sides(-5, 5, {}, 760), flat))), ''); assert.equal(texts(bad(run('borders', sides(-4, 4), flat))), '');
});
test('borders: a cliff or a glacier\'s edge may be sudden, and the short lines find what a straight one misses', () => {
  const flat = world(4000, 20, () => 10), cliff = { cliffs: [{ id: 'scar', points: [[0, -400, 60, 10], [0, 400, 60, 10]] }] }, [pair, info] = run('borders', sides(-5, 5, cliff), flat);
  assert.ok(pair.ok); near(pair.value, 4.65, 0.1); assert.match(pair.text, /5\.\d °C at \(-?\d+, 0\) is allowed, across a cliff/);
  assert.ok(info.ok); near(info.value, 5.49, 0.05); assert.ok(Math.abs(info.y) >= 400, info.text); assert.ok(info.probes.every((p) => Math.abs(p.y) >= 400)); assert.match(info.text, /pass 5\.0 °C: 5\.5 °C at/);
  // ground steeper than 45 degrees is a cliff even when no cliff is drawn
  const step = (from, to) => world(4000, 20, (x) => 10 + 40 * Math.max(0, Math.min(1, (x - from) / (to - from)))), high = () => { const o = sides(-5, 5); o.regions[1].ref_m = 50; return o; };
  const wall = run('borders', high(), step(-20, 0))[0]; assert.ok(wall.ok, wall.text); assert.match(wall.text, /is allowed, across ground steeper than 45°/); assert.equal(run('borders', high(), step(-30, 30))[0].ok, false);   // 63 and 34 degrees
  // the ice's own edge explains a change right at it; ice near by, 200 m or 700 m away, does not (a change of 330 m round the ice once passed)
  const icy = (x0, step = 20) => world(4000, step, () => 10, undefined, {}, (x) => x < x0), at = run('borders', sides(-10, 10, {}, 12), icy(0, 4))[0]; assert.match(at.text, /is allowed, over the ice's edge/); assert.ok(at.ok, at.text);
  for (const x0 of [-200, -700]) { const cold = run('borders', sides(-10, 10), icy(x0))[0]; assert.equal(cold.ok, false); near(cold.value, 10.97, 0.1); assert.match(cold.text, new RegExp(`the nearest ice is ${-x0 / 100}\\d\\d m away, and only its own edge would excuse it`)); }
});
test('borders: which regions are neighbours, and where their line starts', () => {
  const R = (...spans) => spans.map(([id, x0, x1]) => ({ id, polygon: rect(x0, 0, x1, 1000) })), pairs = (...s) => neighbours(R(...s)).map((p) => [p.a.id, p.b.id, Math.round(p.gap)]);
  assert.deepEqual(pairs(['a', 0, 500], ['b', 500, 900]), [['a', 'b', 0]]); assert.deepEqual(pairs(['a', 0, 500], ['b', 640, 900]), [['a', 'b', 140]]);
  assert.deepEqual(pairs(['a', 0, 500], ['b', 790, 900]), [['a', 'b', 290]]); assert.deepEqual(pairs(['a', 0, 500], ['b', 950, 1200]), []);
  assert.deepEqual(pairs(['a', 0, 500], ['c', 560, 700], ['b', 760, 900]), [['a', 'c', 60], ['c', 'b', 60]]);   // a third region stands between a and b
  // the region's main site first, then its first site, then its landmark
  const flat = world(4000, 20, () => 10), L = sides(-1, 1); L.regions[1].id = 'basin'; L.sites[1].region = 'basin'; L.sites.push({ id: 'refinery', region: 'elsewhere', x: 700, y: 300 }); assert.deepEqual(run('borders', L, flat)[0].line[1], [700, 300]);
  L.sites = []; L.regions[0].landmark = { name: 'Rock', x: -500, y: 50 }; assert.match(texts(bad(run('borders', L, flat))), /East has no site and no landmark/); L.regions[1].landmark = { name: 'Tor', x: 500, y: 50 }; assert.deepEqual(run('borders', L, flat)[0].line, [[-500, 50], [500, 50]]);
  // 290 m of open country apart, and nothing between: neighbours all the same
  const wide = sides(-10, 10, {}, 130); wide.regions[1].polygon = rect(290, -2000, 2000, 2000); wide.regions.push({ id: 'south', name: 'south', blend_m: 130, ref_m: 10, polygon: rect(-2000, -2000, -1, -1000), climate: { mean_c: -10, swing_c: 5 }, landmark: { x: -900, y: -1500 } });
  const items = run('borders', wide, flat); assert.match(texts(bad(items)), /^West to East: at most \d+\.\d °C/);
});

test('runChecks: sixteen checks on a whole map, nine on a small piece of one; a half-drawn layout fails without throwing', () => {
  const junk = { start: { x: 0, y: 0 }, sites: [{}, { id: 'runway' }, { id: 'power', x: 0, y: 0 }], deposits: [{}, { resource: 'coal' }, { resource: 'gold', x: 1, y: 1 }], regions: [{}, { polygon: [] }, { id: 'q', polygon: rect(-9, -9, 9, 9) }], rivers: [{}, { id: 'r', points: [[0, 0, 5], [900, 0, 2]] }], lakes: [{}], sea: [{}], glaciers: [{ polygon: rect(-9, -9, 9, 9), points: [[0, 0, 9]] }], cliffs: [{}] };
  const ids = WORLD_CHECKS.map((c) => c[0]); assert.deepEqual(ids, ['places', 'empty', 'hub', 'choice', 'sinks', 'borders', 'pinpoint']);
  for (const L of [null, {}, { start: {} }, junk]) for (const step of [32, 64]) {
    const r = runChecks(L, world(8064, step, () => 0), { slow: true }); assert.equal(r.checks.length, 16); assert.deepEqual(r.checks.slice(9).map((c) => c.id), ids);
    for (const c of r.checks.slice(9)) { assert.ok(c.items.length); assert.doesNotMatch(texts(c.items), /couldn't run|NaN|undefined/, c.id); if (L !== junk || c.id !== 'hub') assert.equal(c.ok, false, c.id); }   // the junk has a start on an open plain: no hub there
  }
  assert.equal(runChecks({}, world(1024, 16, () => 0)).checks.length, 9);
  assert.match(runChecks(junk, world(8064, 16, () => 0)).checks.find((c) => c.id === 'hub').summary, /^Not measured on this coarse map/); // the planner's quick pass
});

// ---- layout F ----
const read = (id) => JSON.parse(readFileSync(new URL(`../world/layouts/${id}.json`, import.meta.url), 'utf8')), F = existsSync(new URL('../world/layouts/f.json', import.meta.url)) && read('f');
// The slow way, as the script behind the brief's numbers does it: a whole walk on the 8 m grid from every spot, its steps marked one by one.
function slowTraffic(L, w, seed, many) {
  const spots = hubSpots(L, w, walkField(w, L.start.x, L.start.y), seed, many), S = LIMITS.hub.square_m, H = (w.n - 1) * w.step / 2, hits = [new Map(), new Map(), new Map(), new Map()]; let walks = 0;
  const s = walkField(w, L.start.x, L.start.y).step, on = (v) => Math.round(v / s) * s;   // from the grid's own points: a spot itself may stand on ground too steep to leave
  spots.forEach(([x, y], a) => {
    const f = walkField(w, on(x), on(y));
    for (const [u, v] of spots.slice(0, a)) {
      let i = Math.round((H - v) / f.step) * f.n + Math.round((u + H) / f.step); if (!(f.dist[i] < Infinity)) continue; walks++; const seen = hits.map(() => new Set());
      for (; i >= 0; i = f.prev[i]) seen.forEach((s, k) => s.add(Math.floor(((i % f.n) * f.step + (k & 1) * S / 2) / S) * 100 + Math.floor((Math.floor(i / f.n) * f.step + (k >> 1) * S / 2) / S)));
      seen.forEach((s, k) => { for (const c of s) hits[k].set(c, (hits[k].get(c) ?? 0) + 1); });
    }
  });
  return { walks, share: Math.max(...hits.map((h) => Math.max(...h.values()))) / walks };
}
test('layout F: all seven run, say where, and how long they took', { skip: !F }, (t) => {
  const w = generate(F, { step: 8 }), r = runChecks(F, w, { slow: true }), seven = r.checks.slice(9); assert.equal(seven.length, 7);
  t.diagnostic(`F at 8 m: ${seven.map((c) => `${c.id} ${c.ok ? 'passes' : 'FAILS'} in ${Math.round(c.ms)} ms`).join(', ')}`);
  for (const c of seven) for (const i of c.items) { assert.doesNotMatch(i.text, /couldn't run|NaN|undefined|Infinity/); assert.ok(Number.isFinite(i.x) || i.line?.length > 1, `no place in: ${i.text}`); }
  for (const i of seven[2].items) assert.ok(i.value > 0.1 && i.value < 0.6, i.text);
  assert.equal(heatSinks(F, w).length, ['lakes', 'rivers', 'glaciers', 'sea'].reduce((s, k) => s + (F[k]?.length ?? 0), 0)); assert.ok(seven[2].ms < 8000, `the hub check took ${seven[2].ms} ms`);
  const slow = slowTraffic(F, w, 2026, 30), quick = hubTraffic(F, w, WALK_TOOLS, 2026, 30).top[0].share; t.diagnostic(`hub with 30 spots: ${(quick * 100).toFixed(1)}% the quick way, ${(slow.share * 100).toFixed(1)}% walked on the 8 m grid (${slow.walks} walks)`); near(quick, slow.share, 0.02);
});
test('the quick hub measure against whole walks on the 8 m grid, 150 spots', { skip: !process.env.HUB_FULL }, (t) => {
  for (const id of process.env.HUB_FULL.split(',')) {
    const L = read(id), w = generate(L, { step: 4 });
    for (const seed of LIMITS.hub.seeds) { const slow = slowTraffic(L, w, seed), t0 = performance.now(), quick = hubTraffic(L, w, WALK_TOOLS, seed).top[0], ms = performance.now() - t0; t.diagnostic(`${id} seed ${seed}: ${(quick.share * 100).toFixed(1)}% in ${Math.round(ms)} ms, ${(slow.share * 100).toFixed(1)}% on the 8 m grid`); near(quick.share, slow.share, 0.02); }
  }
});

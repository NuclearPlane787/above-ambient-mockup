// node --test tests/export.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodePng, decodePng, heightPng, worldJson, worldText } from '../src/export.js';
import { track, resample } from '../src/geometry.js';
import { readGrey16, verify } from './verify-export.mjs';

const quant = (h) => Math.round((h + 60) / 1500 * 65535) / 65535 * 1500 - 60;

test('8-bit and 16-bit images survive a round trip', async () => {
  let s = 7; const rnd = () => (s = (s * 48271) % 2147483647);
  for (const [bitDepth, colorType, ch] of [[16, 0, 1], [8, 0, 1], [8, 2, 3], [8, 6, 4], [16, 2, 3]]) for (const noisy of [true, false]) {
    const width = 37, height = 23, A = bitDepth === 16 ? Uint16Array : Uint8Array;
    const data = new A(width * height * ch).map((_, i) => noisy ? rnd() : i * 3);
    const back = await decodePng(await encodePng({ width, height, bitDepth, colorType, data }));
    assert.deepEqual([back.width, back.height, back.bitDepth, back.colorType], [width, height, bitDepth, colorType]);
    assert.deepEqual(back.data, data);
  }
});

test('a damaged file is refused', async () => {
  const png = await encodePng({ width: 4, height: 4, bitDepth: 8, colorType: 0, data: new Uint8Array(16).fill(9) });
  png[45] ^= 1; await assert.rejects(decodePng(png), /CRC/);
  await assert.rejects(encodePng({ width: 4, height: 4, bitDepth: 8, colorType: 0, data: new Uint8Array(15) }));
});

test('height.png: big-endian, north row first, west column first, within 1.2 cm', async () => {
  const n = 65, h = new Float32Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) h[r * n + c] = 1380 - r * 20 + c * 0.777;   // highest in the north
  h[0] = -60; h[1] = 1440; h[2] = 256 / 65535 * 1500 - 60;
  const png = await heightPng({ n, h }), back = readGrey16(Buffer.from(png));
  assert.equal(png[24], 16); assert.equal(png[25], 0);
  assert.deepEqual([...back.values.slice(0, 3)], [0, 65535, 256]);      // 256 would read as 1 if the bytes were swapped
  assert.deepEqual((await decodePng(png)).data, back.values);           // two decoders agree
  assert.ok(back.values[3] > back.values[(n - 1) * n + 3], 'row 0 is north'); assert.ok(back.values[n] < back.values[2 * n - 1], 'column 0 is west');
  for (let i = 3; i < h.length; i++) assert.ok(Math.abs(back.values[i] / 65535 * 1500 - 60 - h[i]) < 0.012);
});

// ---- a small world that passes everything: a plain 20 m up, a walled square with one pass, a sea in the south-east ----
const N = 505, S = 16, box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], ALL = box(-4032, -4032, 4032, 4032);
const inBox = (x, y, x0, y0, x1, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const SEA = [1000, -4032, 4032, -2200], LAKE = [-1950, 1150, -1700, 1400];
const DEPOSITS = {
  timber: [-1600, 1700], clay: [-1650, 1450], limestone: [-1900, 1800], copper: [-1700, 1900], rubiginite: [-2100, 1600],
  coal: [-2400, 1900], sand: [-1600, 1200], helkite: [-2200, 1700], mauvelite: [-900, 2300], dolomite: [-2500, 900], xanthelite: [-700, 800],
  oil: [1700, 1900], gas: [2000, 1700], salt: [1500, 1100], cyanopyrite: [2200, 1400], alumbrite: [2300, -1200], fluorite: [2600, -1000],
  nixite: [2600, 3200], wichtite: [2300, 3300], borax: [3300, 600], pure_quartz: [3300, 1000], kelainite: [1500, -2100],
};
const GROUND = ['forest', 'alluvium', 'limestone', 'volcanic', 'iron_hill', 'coal_measures', 'old_seabed', 'dark_belt', 'basin_beds', 'salt_dome', 'red_soil', 'limestone_granite_contact', 'dry_lake', 'quartz_veins', 'black_sand'];
const REGIONS = [['valley', [1, 2, 3], [-3000, 0, 0, 3000], 'timber coal clay limestone copper rubiginite sand helkite mauvelite dolomite xanthelite'], ['basin', [4], [0, 1000, 2400, 2200], 'oil gas salt cyanopyrite'],
  ['coast', [5], [1000, -4000, 4000, 0], 'alumbrite fluorite'], ['glacier', [6], [1000, 2200, 4000, 4000], 'nixite wichtite'], ['plateau', [7], [2400, 0, 4000, 2200], 'borax pure_quartz'], ['airfield', [8], [-4000, -4000, 2000, -1000], 'kelainite']];
const SITES = [['station', 1, -1800, 1500, [60, 60]], ['steelworks', 3, -1200, 1500, [300, 300]], ['refinery', 4, 1700, 1500, [400, 400]], ['power', 5, 2000, -1700, [300, 300]],
  ['icehead', 6, 2500, 3000, [100, 100]], ['cleanroom', 7, 3000, 800, [200, 200]], ['runway', 8, -1000, -2500, [3000, 300]]];
const ROUTES = [['main', 'rail', 'basin', [[-1200, 1500], [1400, 1500]]], ['north', 'rail', 'glacier', [[300, 1500], [900, 1500], [2400, 2850]]], ['south', 'rail', 'coast', [[300, 1500], [900, 1500], [1300, 0], [1900, -1400]]],
  ['west', 'rail', 'airfield', [[200, 1500], [600, 1500], [600, -2300]]], ['rope', 'ropeway', 'plateau', [[1400, 1500], [2750, 950]]]];

function synthetic({ raise = () => 0, mapLayout = (l) => l } = {}) {
  const wall = (x, y) => inBox(x, y, -3000, 0, 0, 3000) && !inBox(x, y, -2900, 100, -100, 2900) && !(x > -200 && Math.abs(y - 1500) <= 100);
  const river = { id: 'brook', name: 'Brook', width: 40, points: resample([[1000, -500, 19], [1200, -2300, 0]], 16) };
  const h = new Float32Array(N * N), waterKind = new Uint8Array(N * N), waterLevel = new Float32Array(N * N), frozen = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const x = (i % N) * S - 4032, y = 4032 - Math.floor(i / N) * S, t = (-500 - y) / 1800, rx = 1000 + 200 * t;
    let z = 20 + (wall(x, y) ? 120 : 0) + raise(x, y);
    if (t >= 0 && Math.abs(x - rx) < 40) { z = 19 - 19 * t - 1; waterKind[i] = 2; waterLevel[i] = z + 1; }
    if (inBox(x, y, ...LAKE)) { z = 10; waterKind[i] = 1; waterLevel[i] = 19.5; frozen[i] = 1; }
    if (inBox(x, y, ...SEA)) { z = -20; waterKind[i] = 3; waterLevel[i] = 0; frozen[i] = 0; }
    h[i] = quant(Math.min(1440, z));
  }
  const layout = mapLayout({
    format: 1, id: 'test', name: 'Test', seed: 1, start: { x: -1800, y: 1500 }, later_starts: [{ x: 500, y: 500, name: 'Second', why: 'test' }], early_access: { x: -1500, y: 1500 },
    regions: REGIONS.map(([id, eras, b]) => ({ id, name: id, eras, biome: 'plain', polygon: box(...b), climate: { mean_c: 0, swing_c: 5, wind_from_deg: 270, wind_m_s: 3 }, landmark: { name: 'Mark', x: b[0], y: b[1], what: 'a tall stone' }, why: 'test' })),
    geology: GROUND.map((kind) => ({ id: kind, kind, polygon: ALL })),
    deposits: Object.entries(DEPOSITS).map(([resource, [x, y]]) => ({ id: resource, resource, x, y, radius_m: 40, depth_m: 5, grade: 0.6, kind: 'rich', region: REGIONS.find((r) => r[3].split(' ').includes(resource))[0] })),
    sites: SITES.map(([id, era, x, y, flat_m]) => ({ id, name: id, era, x, y, z: 20, flat_m, region: 'valley' })),
    routes: ROUTES.map(([id, kind, serves, points]) => ({ id, name: id, kind, era: 4, serves, points })),
  });
  const routes = layout.routes.map((r) => ({ ...r, line: r.kind === 'rail' ? track(r.points, r.radius ?? 200) : r.points }));
  return { layout, world: { n: N, step: S, h, waterKind, waterLevel, frozen, ice: new Uint8Array(N * N), geometry: {
    rivers: [river], lakes: [{ id: 'mirror', name: 'Mirror', surface: 19.5, depth: 9.5, frozen: true, polygon: box(...LAKE) }], sea: [{ id: 'sea', polygon: box(...SEA) }], glaciers: [{ id: 'ice', name: 'Ice', polygon: box(2000, 3300, 3000, 4000) }], routes } } };
}
async function run(options, change = () => {}) {
  const { layout, world } = synthetic(options), json = JSON.parse(worldText(worldJson(layout, world))); change(json);
  const res = verify(json, Buffer.from(await heightPng(world)), { anySize: true });
  return { json, res, failed: res.checks.filter((c) => !c.ok).map((c) => c.id), why: res.checks.flatMap((c) => c.items.filter((i) => !i.ok).map((i) => `${c.id}: ${i.text}`)).join('\n') };
}
const caught = async (ids, words, options, change) => { const r = await run(options, change); assert.deepEqual(r.failed, ids, r.why); assert.match(r.why, words); };

test('the good world passes, and world.json keeps the brief\'s format', async () => {
  const { json, res, why } = await run(); assert.ok(res.ok, why);
  assert.equal(res.checks.length, 11);
  assert.equal(json.regions[0].landmark, 'Mark: a tall stone'); assert.equal(typeof json.regions[0].landmark_at.z, 'number');
  assert.equal(json.routes.find((r) => r.id === 'main').max_grade, 0.025); assert.ok(json.routes.find((r) => r.id === 'south').points.length > 100);
  const river = json.water.find((w) => w.kind === 'river'); assert.equal(river.line[0].length, 4); assert.equal(river.line[0][3], 40); assert.equal(river.width_m, 40); assert.equal(river.polygon.length, 2 * river.line.length);
  const steel = res.checks.find((c) => c.id === 'reach').items.find((i) => i.text.includes('steelworks')); assert.ok(Math.abs(steel.value - 600) < 9, steel.text);
});
test('walking lengths are not stretched by the grid', async () => {
  const { res } = await run(); const oil = res.checks.find((c) => c.id === 'reach').items.find((i) => i.text.includes(' gas'));
  // Start to gas, straight through the pass: (−1800, 1500) to (2000, 1700), which snaps to samples up to 8 m off.
  assert.ok(Math.abs(oil.value - Math.hypot(3800, 200)) < 20, oil.text);
});
test('caught: a rail line too steep', () => caught(['rail'], /south: no 2.5 % profile/, { raise: (x, y) => Math.max(0, 40 - Math.hypot(x - 1600, y + 700) / 10) }));
test('caught: a rail curve too tight', () => caught(['rail'], /west: tightest curve/, { mapLayout: (l) => { l.routes[3].radius = 100; return l; } }));
test('caught: a sharp corner between two long straights', () => caught(['rail'], /west: tightest curve/, {}, (j) => { j.routes[3].points = [[200, 1500], [600, 1500], [600, -2300]]; }));
test('caught: a branch that never joins the network', () => caught(['rail'], /west: starts .* on no connected line/, {}, (j) => { j.routes[3].points = [[600, 1100], [600, -2300]]; }));
test('caught: a ropeway too long', () => caught(['rail'], /rope, 1709 m long/, {}, (j) => { j.routes[4].points[1] = [3000, 900]; }));
test('caught: a tilted site', () => caught(['flat'], /cleanroom: steepest 5/, { raise: (x, y) => inBox(x, y, 2850, 650, 3150, 950) ? (x - 2850) * 0.05 : 0 }));
test('caught: a river running uphill', () => caught(['rivers'], /brook rises/, {}, (j) => { const l = j.water.find((w) => w.kind === 'river').line; l[20][2] = l[19][2] + 0.1; }));
test('caught: a river that ends nowhere', () => caught(['rivers'], /in no lake, sea or river/, {}, (j) => { const w = j.water.find((q) => q.kind === 'river'); w.line = w.line.slice(0, 50); }));
test('caught: a blocked approach', () => caught(['airfield'], /above the 1-in-33/, { raise: (x, y) => Math.max(0, 60 - Math.hypot(x + 3200, y + 2500) / 3) }));
test('caught: a deposit missing', () => caught(['reach', 'order', 'deposits'], /borax: no deposit/, {}, (j) => { j.deposits = j.deposits.filter((d) => d.resource !== 'borax'); }));
test('caught: a deposit on the wrong ground', () => caught(['deposits'], /NOT on salt_dome/, {}, (j) => { j.geology.find((q) => q.kind === 'salt_dome').polygon = box(0, 0, 10, 10); }));
test('caught: a second way out of the square', () => caught(['early'], /2 ways out/, { raise: (x, y) => inBox(x, y, -3000, 1400, -2900, 1600) ? -120 : 0 }));
test('caught: power far from open deep water', () => caught(['sink'], /no open water/, {}, (j) => { j.water.find((w) => w.kind === 'sea').frozen = true; }));
test('caught: a resource only in a later region', () => caught(['order'], /coal \(Era 2\).*Era 4/, {}, (j) => { j.deposits.find((d) => d.resource === 'coal').region = 'basin'; }));

// A side stream into the brook at (1100, -1400), where the brook's surface is 9.5 m. It is drawn 0.5 m below its banks.
const side = (endZ, x = 1100) => (j) => j.water.push({ id: 'side', kind: 'river', surface_m: endZ, deep_water_c: 2, frozen: false, width_m: 10, line: [[x + 60, -1400, endZ + 0.2], [x, -1400, endZ]], polygon: box(x, -1405, x + 60, -1395) });
const bed = { raise: (x, y) => inBox(x, y, 1100, -1450, 1200, -1350) ? -12 : 0 };
test('a side stream may join a river that reaches the sea', async () => {
  const { json, res } = await run(bed, side(10)), c = res.checks.find((q) => q.id === 'rivers');
  assert.equal(json.water.at(-1).id, 'side'); assert.ok(c.ok, JSON.stringify(c.items)); assert.match(c.items.map((i) => i.text).join(), /side joins brook.*which ends in sea/);
});
test('caught: bad confluences', async () => {
  const bad = async (words, change) => { const { why } = await run(bed, change); assert.match(why, words); };
  await bad(/side joins brook.*-1\.\d+ m above/, side(8.5));                      // below the river it joins
  await bad(/side joins brook.*4\.\d+ m above/, side(14));                        // hangs too high over it
  await bad(/side ends at .* in no lake, sea or river/, side(10, 1125));          // stops 25 m short
  await bad(/side joins brook.*but brook ends at/, (j) => {                      // the river it joins goes nowhere
    side(10)(j); const b = j.water.find((w) => w.id === 'brook'); b.line = b.line.filter((p) => p[1] > -1700);
  });
  await bad(/loop ends at|loop joins side, .*but side/, (j) => {                 // two streams that only feed each other
    side(10)(j); const s = j.water.at(-1); s.line = [[1700, -1000, 10], [1800, -1000, 10]];
    j.water.push({ ...s, id: 'loop', line: [[1800, -1000, 10], [1700, -1000, 10]] });
  });
});

test('walkable is the slope of the ground: no zigzag up a 40 degree face', async () => {
  // A bank across the pass. At 40 degrees a slanting step climbs at only 31.
  const bank = (deg) => ({ raise: (x, y) => Math.abs(y - 1500) <= 100 ? Math.max(0, 100 - Math.abs(x + 100)) * Math.tan(deg * Math.PI / 180) : 0 });
  const oil = async (deg) => (await run(bank(deg))).res.checks.find((c) => c.id === 'reach').items.find((i) => i.text.includes(' oil'));
  assert.match((await oil(40)).text, /no walkable way/); assert.ok((await oil(30)).ok);
});
test('a frozen lake is walked at its surface, an open one is not, and world.json must say which', async () => {
  const onIce = (j) => { j.deposits.find((d) => d.resource === 'sand').x = -1800; j.deposits.find((d) => d.resource === 'sand').y = 1280; };
  const { json, res, why } = await run({}, onIce), lake = json.water.find((w) => w.kind === 'lake');
  assert.ok(res.checks.find((c) => c.id === 'reach').ok, why); assert.deepEqual([lake.frozen, lake.surface_m], [true, 19.5]);
  const sand = res.checks.find((c) => c.id === 'reach').items.find((i) => i.text.includes(' sand')); assert.ok(sand.value < 230, sand.text);   // not 10 m down and up
  assert.match((await run({}, (j) => { onIce(j); j.water[0].frozen = false; })).why, /sand: no walkable way/);
  assert.match((await run({}, (j) => { delete j.water[0].frozen; })).why, /format: missing or wrong: mirror: frozen/);
});

test('Unreal numbers: the landscape puts every height, and sea level, where they belong', async () => {
  const { json: { height: q } } = await run(), z = (v) => ((v - 32768) / 128 * q.unreal_scale.z + q.unreal_location_z_cm) / 100;
  assert.deepEqual(q.unreal_scale, { x: 1600, y: 1600, z: 292.97 }); assert.ok(Math.abs(q.unreal_location_z_cm - 69000) < 5);
  for (const m of [-60, 0, 700, 1440]) assert.ok(Math.abs(z((m + 60) / 1500 * 65535) - m) < 0.02, `${m} m lands at ${z((m + 60) / 1500 * 65535)}`);
  assert.match(q.unreal_axes, /Unreal Y = -y \* 100/);
});
test('every rail route carries its track heights, and points stay plan only', async () => {
  const { json } = await run();
  for (const r of json.routes) { assert.equal(r.points[0].length, 2); assert.equal(!!r.profile, r.kind === 'rail', r.id); if (r.profile) { assert.equal(r.profile[0][0], 0); assert.ok(Math.abs(r.profile.at(-1)[0] - r.length_m) < 0.2); } }
});
const main = (j) => j.routes.find((r) => r.id === 'main');
test('caught: a kink at a junction', () => caught(['rail'], /west off (main|north|south): tightest curve through the junction/, { mapLayout: (l) => { l.routes[3].points = [[600, 1500], [600, -2300]]; return l; } }));
test('caught: a profile too steep', () => caught(['rail'], /main: its profile climbs at most [3-9]/, {}, (j) => { main(j).profile[5][1] += 0.2; }));
test('caught: a profile too far off the ground', () => caught(['rail'], /its deepest cut or fill is 7.0 m above/, {}, (j) => { for (const r of j.routes) for (const p of r.profile ?? []) p[1] += 7 - (r.profile[0][1] - 20); }));
test('caught: a branch at another height than its parent', () => caught(['rail'], /west meets main 2.00 m apart/, {}, (j) => { for (const p of j.routes[3].profile) p[1] += 2; }));
test('caught: a rail route without a profile', () => caught(['rail'], /main: no profile/, {}, (j) => { delete main(j).profile; }));
test('caught: a runway whose side comes too near', async () => {   // its corners and centre are all beyond 3 km
  const { why } = await run({}, (j) => { const s = j.sites.find((q) => q.id === 'steelworks'), r = j.sites.find((q) => q.id === 'runway'); s.x = -300; r.y = s.y - 3100; r.x = -1000; });
  assert.match(why, /the runway's nearest point is 2950 m/);
});
test('caught: a deposit under deep water', () => caught(['reach', 'deposits'], /kelainite at .* lies under 20.0 m of water/, {}, (j) => { const d = j.deposits.find((q) => q.resource === 'kelainite'); d.y = -2400; }));
test('caught: dry ground below the sea', () => caught(['heights'], /dry samples lie below sea level, the lowest -4.29 m/, { raise: (x, y) => -25 * Math.max(0, 1 - Math.hypot(x + 3700, y - 3700) / 200) }));
test('caught: heights cut off at the limit', () => caught(['heights'], /at the very limit/, { raise: (x, y) => inBox(x, y, -3900, 3300, -3800, 3400) ? 5000 : 0 }));
test('a 150 m curve is allowed, a 6 degree kink at a junction is not', async () => {
  const west = (points, radius) => ({ mapLayout: (l) => { Object.assign(l.routes[3], { points, radius }); return l; } });
  const good = await run(west([[200, 1500], [600, 1500], [600, -2300]], 150)); assert.ok(good.res.ok, good.why);
  await caught(['rail'], /west off .* tightest curve through the junction/, west([[200, 1500], [500, 1468], [600, 1300], [600, -2300]], 200));
});

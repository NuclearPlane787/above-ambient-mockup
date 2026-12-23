// The sums behind the walk's screen: trips, "Where am I?" and the saves. node --test tests/walk-hud.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { createLand } from '../src/walk/land.js';
import { siteDistance } from '../src/geometry.js';
import * as T from '../src/walk/trips.js';
import * as G from '../src/walk/guess.js';
import { readWalk, readLog, createKeep, WALK, LOG, TRAIL_POINTS } from '../src/walk/keep.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what ?? ''} ${a} should be ${b} ± ${tol}`);
const index = JSON.parse(readFileSync(new URL('../world/layouts/index.json', import.meta.url))), file = (index.find((l) => l.id === 'f') ?? index.find((l) => l.chosen) ?? index[0]).file;
const L = JSON.parse(readFileSync(new URL(`../world/layouts/${file}`, import.meta.url))), land = createLand(L, generate(L, { step: 16 }));
// walk a trip along points at a speed, 60 frames a second
function go(t, pts, speed, more = {}) {
  let done = false; const at = { ...t.at };
  for (const [x, y, z = 0] of pts) { const d = Math.hypot(x - at.x, y - at.y), n = Math.max(1, Math.round(d / speed * 60)), a = { ...at }; for (let i = 1; i <= n && !done; i++) done = T.stepTrip(t, { x: a.x + (x - a.x) * i / n, y: a.y + (y - a.y) * i / n, z: a.z + (z - a.z) * i / n, speed, dt: 1 / 60, ...more }); Object.assign(at, t.at); if (done) break; }
  return done;
}

test('bearings are compass degrees, with their words', () => {
  for (const [x, y, deg, word] of [[0, 1, 0, 'north'], [1, 0, 90, 'east'], [0, -1, 180, 'south'], [-1, 0, 270, 'west'], [1, 1, 45, 'north-east'], [-1, -1, 225, 'south-west']]) { near(T.bearing(0, 0, x, y), deg, 1e-9); assert.equal(T.compass(deg), word); }
  assert.equal(T.initials(300), 'NW'); assert.equal(T.initials(180), 'S'); assert.equal(T.compass(359), 'north'); assert.equal(T.compass(-90), 'west');
});
test('a trip on foot: way, time, climb and sprint add up, and it ends 25 m from the place', () => {
  const t = T.startTrip({ x: 0, y: 0, z: 0 }, { name: 'Hill', x: 400, y: 300 }, 'Camp', 1000);
  assert.equal(t.straight_m, 500); assert.equal(go(t, [[400, 0, 30]], 4.5), false); assert.equal(go(t, [[400, 300, 30]], 8), true);
  const r = T.endTrip(t), first = Math.hypot(400, 30);
  near(r.m, first + 275, 0.5, 'metres'); near(r.sprint_m, 275, 0.5, 'sprinted'); near(r.up_m, 30, 0.1, 'climbed'); near(r.s, 400 / 4.5 + 275 / 8, 0.2, 'seconds'); near(r.left_m, 25, 1, 'left');
  assert.equal(r.end, 'arrived'); assert.deepEqual([r.from.name, r.to.name, r.when, r.rides, r.jumps, r.still_s], ['Camp', 'Hill', 1000, 0, 0, 0]);
  assert.ok(r.way.length > 60 && r.way.length < 72, `a point every 10 m: ${r.way.length}`); for (let i = 1; i < r.way.length; i++) near(Math.hypot(r.way[i][0] - r.way[i - 1][0], r.way[i][1] - r.way[i - 1][1]), 10, 1.6);
  assert.equal(T.stepTrip(t, { x: 0, y: 0, z: 0, speed: 1, dt: 1 }), false, 'a finished trip stands still');
});
test('standing still is counted apart, and running again finishes nothing twice', () => {
  const t = T.startTrip({ x: 0, y: 0, z: 0 }, { name: 'A', x: 1000, y: 0 }); for (let i = 0; i < 600; i++) T.stepTrip(t, { x: 0, y: 0, z: 0, speed: 0, dt: 1 / 60 });
  near(t.s, 10, 1e-6); near(t.still_s, 10, 1e-6); assert.equal(t.m, 0); assert.equal(T.sprinted(t), 0); assert.equal(t.way.length, 1);
});
test('rides and jumps are marked and are not walking', () => {
  const t = T.startTrip({ x: 0, y: 0, z: 0 }, { name: 'Far', x: 3000, y: 0 }); go(t, [[100, 0]], 4.5); const walked = t.m;
  go(t, [[2000, 0, 50]], 22, { riding: true }); assert.equal(t.rides, 1); near(t.m, walked, 1e-6, 'walked'); near(t.ride_m, 1900, 1);
  T.stepTrip(t, { x: 2009, y: 3, z: 49, speed: 0, dt: 1 / 60 }); assert.equal(t.jumps, 0, 'getting off is no jump'); near(t.m, walked, 1e-6);
  go(t, [[2100, 0, 49]], 4.5); T.stepTrip(t, { x: 2900, y: 0, z: 0, speed: 0, dt: 1 / 60 }); assert.equal(t.jumps, 1); near(t.m, walked + 91, 1.5); assert.ok(t.way.includes(null), 'a gap in the way');
  T.jumpTrip(t, { x: 2950, y: 0, z: 0 }); assert.equal(t.jumps, 2); assert.equal(go(t, [[2990, 0]], 4.5), true); const r = T.endTrip(t); r.plan = { m: 3000, walk_s: 667, sprint_s: 375 }; assert.equal(T.versus(r), null, 'no fair comparison');
  const over = T.startTrip({ x: 0, y: 0, z: 0 }, { name: 'B', x: 50, y: 0 }); assert.equal(go(over, [[120, 0]], 22, { riding: true }), false, 'riding past is not arriving');
});
test('yours against the planner, at your own mix of walking and sprinting', () => {
  const plan = T.planOf({ walk_m: 900, transports: { walk: { time_s: 200 }, sprint: { time_s: 112.5 } } }); assert.deepEqual(plan, { m: 900, walk_s: 200, sprint_s: 112.5 });
  const r = { plan, m: 990, s: 180, still_s: 10, sprint_m: 495, end: 'arrived', rides: 0, jumps: 0 }; near(T.plannedTime(r), 156.25, 1e-9); const v = T.versus(r); near(v.m, 1.1, 1e-9); near(v.s, 170 / 156.25, 1e-9); const w = T.versus({ ...r, m: 875, s: 185, still_s: 0, sprint_m: 0, left_m: 25 }); near(w.m, 1, 1e-9, 'the last 25 m are not held against you'); near(w.s, 185 / (200 * 875 / 900), 1e-9); assert.equal(T.versus({ ...r, left_m: 900 }), null);
  assert.equal(T.planOf(null), null); assert.equal(T.planOf({ walk_m: null, transports: { walk: null } }), null); assert.equal(T.versus({ ...r, plan: null }), null); assert.equal(T.versus({ ...r, end: 'given up' }), null);
});
test('the log keeps the last 40, newest first, with fewer points and all gaps', () => {
  let log = []; for (let i = 0; i < 45; i++) log = T.addTrip(log, { i }); assert.equal(log.length, 40); assert.equal(log[0].i, 44); assert.equal(log[39].i, 5);
  const way = Array.from({ length: 3000 }, (_, i) => i === 1500 ? null : [i, 0]), thin = T.thin(way); assert.ok(thin.length <= T.WAY_POINTS + 4); assert.deepEqual([thin[0], thin.at(-1)], [[0, 0], [2999, 0]]); assert.ok(thin.includes(null)); assert.deepEqual(T.thin([[1, 1]]), [[1, 1]]);
});

const flood = G.reachFrom(land, L.start.x, L.start.y);
test('what can be reached on foot: the sites, not the sea; in small helpings the same', () => {
  for (const id of ['station', 'steelworks']) { const s = L.sites.find((q) => q.id === id); assert.ok(flood.has(s.x, s.y), id); }
  assert.equal(flood.has(9000, 0), false); assert.equal(flood.has(NaN, 0), false); const sea = L.sea?.[0]?.polygon; if (sea) assert.equal(flood.has(-4000, -4000), land.ground(-4000, -4000) === 0);
  const slow = G.reachFrom(land, L.start.x, L.start.y); let n = 0; while (!slow.work(0.2) && n < 1e5) n++; for (let i = 0; i < 400; i++) { const x = (i * 397) % 8000 - 4000, y = (i * 811) % 8000 - 4000; assert.equal(slow.has(x, y), flood.has(x, y)); }
});
test('a random place is dry, level enough, off the sites, in reach, and the same for the same seed', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const p = G.pickPlace(land, seed, { reachable: flood.has }); assert.ok(p, `seed ${seed}`); assert.deepEqual(G.pickPlace(land, seed, { reachable: flood.has }), p);
    assert.equal(land.ground(p.x, p.y), 0); assert.equal(land.water(p.x, p.y), null); assert.ok(flood.has(p.x, p.y)); assert.ok(L.sites.every((s) => siteDistance(s, p.x, p.y) >= 30)); assert.equal(G.regionAt(L, p.x, p.y).id, p.region); assert.ok(p.yaw >= 0 && p.yaw < 360);
  }
});
test('every region gets its turn before one comes twice', () => {
  const results = [], can = new Set(); for (let i = 0; i < 3 * L.regions.length; i++) { const p = G.pickPlace(land, 500 + i, { results, reachable: flood.has }); results.push(G.judge(p.region, p, { x: 0, y: 0 }, 10)); can.add(p.region); }
  const counts = [...can].map((id) => results.filter((r) => r.region === id).length); assert.ok(can.size >= L.regions.length - 2, `${can.size} regions`); assert.ok(Math.max(...counts) - Math.min(...counts) <= Math.max(1, 3 * (L.regions.length - can.size)), counts.join(' '));
});
test('a fixed set of places is the same every time and visits all regions', () => {
  const a = G.pickPlaces(land, 30, 7, flood.has), per = L.regions.map((r) => a.filter((p) => p.region === r.id).length); assert.equal(a.length, 30); assert.deepEqual(G.pickPlaces(land, 30, 7, flood.has), a); assert.notDeepEqual(G.pickPlaces(land, 30, 8, flood.has), a); assert.ok(per.filter((n) => n >= 2).length >= L.regions.length - 2, per.join(' '));
});
test('a region inside another wins, and outside them all the nearest', () => {
  const sq = (id, r, x = 0) => ({ id, polygon: [[x - r, -r], [x + r, -r], [x + r, r], [x - r, r]] }), M = { regions: [sq('big', 100), sq('small', 10), sq('other', 50, 400)] };
  assert.equal(G.regionAt(M, 0, 0).id, 'small'); assert.equal(G.regionAt(M, 50, 50).id, 'big'); assert.equal(G.regionAt(M, 300, 0).id, 'other'); assert.equal(G.regionAt({ regions: [] }, 0, 0), null);
});
test('the nearest ground to stand on: itself, or a shore', () => {
  const lake = { L: {}, ground: (x, y) => Math.hypot(x, y) < 200 ? 2 : 0 }; assert.deepEqual(G.standNear(lake, 500, 0), { x: 500, y: 0 }); const p = G.standNear(lake, 0, 0); near(Math.hypot(p.x, p.y), 206, 8); assert.equal(G.standNear(lake, 0, 0, 100), null);
  const q = G.standNear(lake, 0, 0, 1500, (x) => x > 0); assert.ok(q.x > 0);
});
test('guesses: the error, the median, the share within 1 km, and what a region was taken for', () => {
  assert.equal(G.median([]), null); assert.equal(G.median([5]), 5); assert.equal(G.median([9, 1, 5]), 5); assert.equal(G.median([1, 2, 3, 10]), 2.5);
  const [a, b] = L.regions, c = (r) => { const n = r.polygon.length; return { x: r.polygon.reduce((s, p) => s + p[0], 0) / n, y: r.polygon.reduce((s, p) => s + p[1], 0) / n }; }, B = L.regions.find((r) => r !== a && G.regionAt(L, c(r).x, c(r).y) === r && Math.hypot(c(r).x - L.start.x, c(r).y - L.start.y) > 1500), S = { x: L.start.x, y: L.start.y };
  const list = [G.judge(a.id, S, { x: S.x + 300, y: S.y + 400 }, 61.4, 7), G.judge(a.id, S, c(B), 20), G.judge(a.id, S, c(B), 20), G.judge(b.id, S, { x: S.x, y: S.y - 1000 }, 5)];
  assert.deepEqual(list[0], { region: a.id, x: S.x, y: S.y, gx: S.x + 300, gy: S.y + 400, m: 500, s: 61, when: 7 });
  const { all, rows } = G.byRegion(list, L); assert.equal(all.n, 4); near(all.close, 0.5, 1e-9); assert.deepEqual(rows.map((r) => [r.id, r.n]), [[a.id, 3], [b.id, 1]]); near(rows[0].close, 1 / 3, 1e-9); assert.equal(rows[0].median_m, list[1].m); assert.equal(rows[0].taken_for, B.name); assert.equal(rows[1].taken_for, null); assert.deepEqual(G.byRegion([], L), { all: { n: 0, median_m: null, close: null }, rows: [] });
});

test('place, hour, weather and keys come back; old, broken or foreign saves do not stop the walk', () => {
  const good = { map: L.id, x: L.start.x, y: L.start.y, yaw: 370, pitch: 120, hour: 17.5, days: 3, weather: 'blizzard', keys: true, line: true };
  assert.deepEqual(readWalk(good, land), { place: { x: L.start.x, y: L.start.y, yaw: 10, pitch: 89 }, hour: 17.5, days: 3, weather: 'blizzard', keys: true, line: true });
  const empty = { place: null, hour: null, days: 0, weather: null, keys: false, line: false }; for (const bad of [null, undefined, 7, 'x', [], [1, 2], {}, { x: 'a' }, { map: L.id, x: NaN, y: 0 }]) assert.deepEqual(readWalk(bad, land), empty);
  for (const p of [{ x: 5000, y: 0 }, { x: -4032, y: 0 }, { x: 1e9, y: 1e9 }, { x: null, y: 3 }]) assert.equal(readWalk({ ...good, ...p }, land).place, null, JSON.stringify(p)); assert.equal(readWalk({ ...good, map: 'other' }, land).place, null); assert.equal(readWalk({ ...good, map: 'other' }, land).hour, 17.5); assert.equal(readWalk({ ...good, hour: 99 }, land).hour, null);
  let wet = null; for (let x = -4000; x < 4000 && !wet; x += 50) for (let y = -4000; y < 4000; y += 50) if (land.ground(x, y) === 2) { wet = { x, y }; break; } if (wet) assert.equal(readWalk({ ...good, ...wet }, land).place, null, 'never into deep water');
});
test('the log leaves out what it cannot read and keeps the rest', () => {
  const t = T.startTrip({ x: 0, y: 0, z: 0 }, { name: 'B', x: 100, y: 0 }, 'A', 5); go(t, [[90, 0]], 4.5); const trip = { ...T.endTrip(t), map: L.id }, guess = { ...G.judge('valley', { x: 1, y: 2 }, { x: 3, y: 4 }, 9, 8), map: L.id };
  const log = readLog({ trips: [trip, null, { from: 1 }, { ...trip, m: 'far' }, trip], guesses: [guess, {}, 'x', { ...guess, m: -1 }], trail: { map: L.id, way: [[0, 0], [10, 0], 'x', [20, 0]] } }, L.id);
  assert.equal(log.trips.length, 2); assert.deepEqual(log.trips[0], trip); assert.deepEqual(log.guesses, [guess]); assert.deepEqual(log.trail, [[0, 0], [10, 0], null, [20, 0]]);
  for (const bad of [null, 3, 'x', [], { trips: 'many', guesses: 7, trail: [] }]) assert.deepEqual(readLog(bad, L.id), { now: null, trips: [], guesses: [], trail: [] }); assert.deepEqual(readLog({ trail: { map: 'other', way: [[0, 0]] } }, L.id).trail, []);
  assert.equal(readLog({ trips: Array(90).fill(trip) }, L.id).trips.length, 40); assert.equal(readLog({ trail: { map: L.id, way: Array(9000).fill([1, 1]) } }, L.id).trail.length, TRAIL_POINTS);
});
test('a trip that was still going comes back as it was, on its own map only', () => {
  const t = T.startTrip({ x: 0, y: 0, z: 5 }, { name: 'B', x: 500, y: 0 }, 'A', 5); go(t, [[90, 0, 9]], 8); t.map = L.id; t.line = [[0, 0], [500, 0]]; t.asking = true; t.plan = { m: 510, walk_s: 113, sprint_s: 64 };
  const m = new Map(), store = { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, JSON.parse(JSON.stringify(v))); return true; } }, k = createKeep(store, land); k.log.now = t; assert.ok(k.saveLog()); assert.equal(m.get(LOG).now.line, undefined, 'the long line is not kept');
  const back = createKeep(store, land).log.now; assert.deepEqual([back.m, back.s, back.sprint_m, back.plan, back.way, back.at], [t.m, t.s, t.sprint_m, t.plan, t.way, t.at]); assert.equal(back.end, null); assert.equal(go(back, [[500, 0, 9]], 8), true); near(T.endTrip(back).m, 475, 1);
  assert.equal(readLog({ now: { ...t, map: 'other' } }, L.id).now, null); assert.equal(readLog({ now: { ...t, at: null } }, L.id).now, null);
});
test('each map keeps its own place, trip and way; a visit to another one takes nothing away', () => {
  const m = new Map(), store = { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, structuredClone(v)); return true; } }, other = { ...land, L: { ...land.L, id: 'elsewhere' } };
  const a = createKeep(store, land); a.stand({ x: L.start.x, y: L.start.y, yaw: 20, pitch: 0 }); const t = a.log.now = T.startTrip({ x: L.start.x, y: L.start.y, z: 5 }, { name: 'There', x: 900, y: 900 }); t.map = L.id; a.log.trail.push([1, 2], [11, 2]); a.saveWalk(); a.saveLog();
  const b = createKeep(store, other); assert.equal(b.walk.place, null); assert.equal(b.log.now, null); assert.deepEqual(b.log.trail, []); b.stand({ x: L.start.x + 8, y: L.start.y, yaw: 90, pitch: 0 }); b.log.trail.push([5, 5]); b.saveWalk(); b.saveLog();
  const c = createKeep(store, land); assert.deepEqual(c.walk.place, { x: L.start.x, y: L.start.y, yaw: 20, pitch: 0 }); assert.equal(c.log.now?.to.name, 'There'); assert.deepEqual(c.log.trail, [[1, 2], [11, 2]]); c.saveWalk(); c.saveLog();
  const d = createKeep(store, other); assert.equal(d.walk.place.yaw, 90); assert.deepEqual(d.log.trail, [[5, 5]]);
});
test('saving: a good place is kept, a bad one never; nothing is written twice; a full store is survived', () => {
  const m = new Map(); let writes = 0; const store = { get: (k) => m.get(k) ?? null, set: (k, v) => { writes++; m.set(k, structuredClone(v)); return true; } }, k = createKeep(store, land);
  k.stand({ x: L.start.x, y: L.start.y, yaw: -10, pitch: 5 }); k.stand({ x: 9999, y: 0, yaw: 0, pitch: 0 }); k.walk.hour = 13.25; k.walk.weather = 'clear'; k.walk.keys = true; assert.ok(k.saveWalk()); assert.ok(k.saveWalk()); assert.equal(writes, 1);
  k.log.trail.push([1, 2]); assert.ok(k.saveLog()); assert.deepEqual([...m.keys()], [WALK, LOG]);
  const again = createKeep(store, land); assert.deepEqual(again.walk.place, { x: L.start.x, y: L.start.y, yaw: 350, pitch: 5 }); assert.equal(again.walk.hour, 13.25); assert.equal(again.walk.keys, true); assert.deepEqual(again.log.trail, [[1, 2]]);
  const broken = createKeep({ get() { throw new Error('no'); }, set() { throw new Error('full'); } }, land); assert.equal(broken.walk.place, null); assert.equal(broken.saveWalk(), false); assert.equal(createKeep({ get: () => null, set: () => false }, land).saveLog(), false);
});

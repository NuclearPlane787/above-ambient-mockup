// node --test tests/walk-rides.test.mjs: every ride's time against its length and speed, its clearance, no kinks and no
// jumps, both ways, ends on walkable ground; the things to judge size by stand where they should; boarding and getting off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { runChecks } from '../src/checks.js';
import { SPEEDS_M_S, HALF_M } from '../src/constants.js';
import { nearestOnLine, lineLength, siteDistance } from '../src/geometry.js';
import { createLand } from '../src/walk/land.js';
import { createLight } from '../src/walk/light.js';
import { builtGround, createRides, hallPlace, lineGap, linesOf, ownFrame, standBeside, timeText, the, yardThings, yardTrack, AIR, HALL, LARGE_M, PATH_M, RAIL, ROPE } from '../src/walk/rides.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../world/layouts/${f}`, import.meta.url), 'utf8')), index = read('index.json'), chosen = index.find((l) => l.chosen) ?? index[0], shipped = index.some((l) => l.id === 'f') ? index.find((l) => l.id === 'f') : chosen;
const layout = read(shipped.file), runway = layout.sites.find((s) => s.id === 'runway');
// a round trip over the whole map as well, whatever the layout has: it leaves the runway, turns sharply and comes home
layout.routes = [...layout.routes, { id: 'test_loop', name: 'Round trip', kind: 'air', era: 8, points: [[runway.x, runway.y], [3300, -1500], [2600, 1500], [1500, 2700], [-600, 1800], [-1900, -600], [-900, -2700], [runway.x, runway.y]] }];
const world = generate(layout, { step: 4 }), land = createLand(layout, world, null), profiles = runChecks(layout, world, { slow: false }).profiles, sets = [['with the checks\' profiles', profiles], ['without profiles', []]];
const under = (x, y) => { const w = land.water(x, y); return w ? Math.max(w.level, land.base(x, y)) : land.base(x, y); }, turn = (a, b) => { const d = b - a; return Math.abs(d - 360 * Math.round(d / 360)); }, span = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

for (const [how, P] of sets) {
  const list = createRides(layout, world, P, land), by = (kind) => list.filter((r) => r.kind === kind);
  test(`${how}: a ride for every drawn route, and through trains from the steelworks`, () => {
    for (const r of layout.routes) if (['rail', 'ropeway', 'air'].includes(r.kind)) assert.ok(list.some((q) => q.id === r.id), r.id);
    const branches = linesOf(layout, world, P, land).joins.size; assert.equal(list.filter((r) => r.through).length, branches); assert.equal(new Set(list.map((r) => r.id)).size, list.length);
    for (const r of list) assert.ok(r.name && r.ends.length === 2 && r.ends.every((e) => e.name && Number.isFinite(e.x + e.y + e.z)), r.id);
  });
  test(`${how}: the time is the length over the real speed, within 2%, and the length is the path's own`, () => {
    for (const r of list) {
      assert.equal(r.speed, SPEEDS_M_S[{ ropeway: 'ropeway', rail: 'train', air: 'aircraft' }[r.kind]]); const plain = r.length_m / r.speed; assert.ok(Math.abs(r.time_s - plain) / plain <= 0.02, `${r.id} ${r.time_s} ${plain}`);
      for (const back of [false, true]) { let l = 0, a = r.at(0, back); for (let s = 1; s < r.length_m + 1; s++) { const b = r.at(Math.min(s, r.length_m), back); l += span(a, b); a = b; } assert.ok(Math.abs(l - r.length_m) / r.length_m < 0.003, `${r.id} ${l} ${r.length_m}`); }
      assert.equal(r.travelled(0), 0); assert.ok(Math.abs(r.travelled(r.time_s) - r.length_m) < 1e-6); let s = -1; for (let t = 0; t <= r.time_s; t += 0.25) { const q = r.travelled(t); assert.ok(q >= s && q <= r.length_m + 1e-6, `${r.id} at ${t}`); s = q; }
      if (r.kind === 'rail' && !r.through) assert.ok(Math.abs(r.length_m - lineLength(world.geometry.routes.find((q) => q.id === r.id).line)) / r.length_m < 0.01, `${r.id} is as long as the drawn line`);
    }
  });
  test(`${how}: smooth both ways: under 20 degrees a second, no jumps, the same path back`, () => {
    for (const r of list) for (const back of [false, true]) {
      let a = r.at(0, back); const dt = 0.05; for (let t = dt; t <= r.time_s; t += dt) { const b = r.at(r.travelled(t), back), v = span(a, b) / dt; assert.ok(turn(a.heading, b.heading) / dt < 20, `${r.id} turns ${turn(a.heading, b.heading) / dt} at ${t}`); assert.ok(v < r.speed * 1.05 + 0.5, `${r.id} moves at ${v} at ${t}`); assert.ok(Math.abs(b.pitch - a.pitch) / dt < 20 && Math.abs(b.roll - a.roll) / dt < 30, `${r.id} at ${t}`); a = b; }
      const end = r.at(r.length_m, back), other = r.at(0, !back); assert.ok(span(end, other) < 0.2, `${r.id} ends where the way back begins`); if (r.kind !== 'ropeway') assert.ok(Math.abs(turn(end.heading, other.heading) - 180) < 1e-6);
    }
  });
  test(`${how}: clear of the ground: ropes 8 m, trains over the ground and 1 m over water, aircraft ${AIR.clear} m`, () => {
    for (const r of by('ropeway')) for (const back of [false, true]) for (let s = 0; s <= r.length_m; s += 1) { const p = r.at(s, back), h = p.z + ROPE.drop - under(p.x, p.y); assert.ok(h >= 8, `${r.id}: rope ${h} m over the ground at ${s}`); }
    for (const r of by('rail')) for (let s = 0; s <= r.length_m; s += 2) { const p = r.at(s, false), rail = p.z - RAIL.floor, w = land.water(p.x, p.y); assert.ok(rail > land.base(p.x, p.y) + 0.1, `${r.id}: in the ground at ${s}, ${p.x}, ${p.y}`); if (w) assert.ok(rail > w.level + 0.9, `${r.id}: in the water at ${s}`); }
    for (const r of by('air')) { assert.ok(r.climb_m < 2200, `${r.id} climbs out in ${r.climb_m} m`); for (let s = r.climb_m; s <= r.length_m - r.land_m; s += 10) { const p = r.at(s, false); for (const [dx, dy] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]]) assert.ok(p.z - under(p.x + dx, p.y + dy) >= AIR.clear, `${r.id}: ${p.z - under(p.x + dx, p.y + dy)} m over the ground at ${s}`); } }
  });
  test(`${how}: ends on walkable ground beside the vehicle, never on the track`, () => {
    for (const r of list) for (const e of r.ends) {
      assert.equal(land.ground(e.stand.x, e.stand.y), 0, `${r.id}, ${e.name}`); if (e.board) { const d = Math.hypot(e.stand.x - e.x, e.stand.y - e.y); assert.ok(d >= 3.5 && d <= 12, `${r.id}, ${e.name}: ${d} m`); }
      if (r.kind === 'rail') for (const t of linesOf(layout, world, P, land).tracks.values()) assert.ok(nearestOnLine(t.pts, e.stand.x, e.stand.y).d > 2.5, `${r.id}, ${e.name}: on the track`);
    }
  });
}
test('a train keeps to the checks\' track, and a branch starts exactly on the line it leaves', () => {
  const lines = linesOf(layout, world, profiles, land);
  for (const [id, t] of lines.tracks) { const p = profiles.find((q) => q.id === id); assert.ok(t.profile); let far = 0; for (let i = 0; i < t.pts.length; i++) { const s = i * t.gap, k = p.s.findIndex((v) => v >= s - 1e-6); if (k >= 0) far = Math.max(far, Math.abs(p.z[k] - t.pts[i][2])); } assert.ok(far < 6, `${id}: ${far} m off its profile`); }
  for (const [id, j] of lines.joins) { const a = lines.tracks.get(id).pts[0], q = nearestOnLine(lines.tracks.get(j.parent).pts, a[0], a[1]), b = lines.tracks.get(j.parent).pts[q.i]; assert.ok(q.d < 20); assert.ok(Math.abs(a[2] - b[2]) < 0.25, `${id} starts ${a[2] - b[2]} m off the height of ${j.parent}`); }
});
test('aircraft: off the runway, out over the sea or home again', () => {
  for (const r of createRides(layout, world, profiles, land).filter((q) => q.kind === 'air')) {
    const a = r.at(0), z = r.at(r.length_m); assert.ok(siteDistance(runway, a.x, a.y) === 0); assert.ok(Math.abs(a.z - AIR.floor - under(a.x, a.y)) < 0.05, 'wheels on the ground'); assert.equal(r.ends[1].board, false);
    if (r.home) { assert.ok(span(a, z) < 1, 'stops where it started'); } else { assert.ok(Math.max(Math.abs(z.x), Math.abs(z.y)) > HALF_M - 400); assert.deepEqual(r.ends[1].stand, r.ends[0].stand, 'back to the runway'); }
    let bank = 0; for (let s = 0; s < r.length_m; s += 20) bank = Math.max(bank, Math.abs(r.at(s).roll)); assert.ok(bank < 45, `${r.id} banks ${bank}`);
  }
  assert.ok(createRides(layout, world, profiles, land).find((r) => r.id === 'test_loop').home);
});
test('words', () => { assert.equal(timeText(251), '4 min 11 s'); assert.equal(timeText(57.4), '57 s'); assert.equal(timeText(120), '2 min'); assert.equal(the('Ice ropeway'), 'the Ice ropeway'); assert.equal(the('Windpan'), 'Windpan'); });
test('a stop on a steep slope or in the water still puts you on walkable ground', () => { const cliff = { ground: (x) => x < 20 ? 1 : 0, base: () => 0, water: () => null }, s = standBeside(cliff, 0, 0, 0, 0); assert.ok(s.x >= 21); });

// ---- the parts themselves, without a browser: their geometry and the player's side of a ride ----
const pen = new Proxy({}, { get: (t, k) => k === 'measureText' ? (s) => ({ width: s.length * 20 }) : t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) };
const blocks = await import('../src/walk/blocks.js'), view = await import('../src/walk/rides-view.js');
function stage() {
  const handlers = new Map(), bus = { on(n, f) { (handlers.get(n) ?? handlers.set(n, new Set()).get(n)).add(f); return () => handlers.get(n).delete(f); }, emit(n, v) { for (const f of handlers.get(n) ?? []) f(v); } }, said = []; bus.on('prompt', (p) => said.push(p?.text ?? null));
  const state = { x: layout.start.x, y: layout.start.y, z: 0, yaw: 150, pitch: 0, eye: 1.7, t: 0, dt: 0, hour: 9, riding: null, panel: null, speed: 4, moving: true }, looks = [], ctx = { land, light: createLight(), layout, world, profiles, state, bus, body: { solids: [] }, input: { look: (y, p) => looks.push([y, p]) }, renderer: { domElement: { height: 900 } }, parts: {} };
  ctx.walk = { teleport(x, y, yaw, pitch) { Object.assign(state, { x, y, z: land.height(x, y), yaw, pitch, riding: null }); } }; const B = blocks.create(ctx), V = view.create(ctx), step = (dt) => { state.dt = dt; state.t += dt; B.update(state); V.update(state); }; return { ctx, state, bus, said, looks, B, V, step };
}
const all = stage(), meshes = (o) => { const m = []; o.traverse((q) => { if (q.geometry) m.push(q); }); return m; };
test('under 60 draw calls and 400,000 triangles, every number finite', () => {
  all.step(0.05); let tri = 0, calls = 0; for (const m of [...meshes(all.B.object), ...meshes(all.V.object)]) { const g = m.geometry; if (m.visible) calls++; tri += (g.index ?? g.attributes.position).count / 3 * (m.isInstancedMesh ? m.instanceMatrix.count : 1); for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite), m.type); if (g.index) { let top = 0; for (const i of g.index.array) if (i > top) top = i; assert.ok(top < g.attributes.position.count); } }
  assert.ok(calls < 60, `${calls} draw calls`); assert.ok(tri < 400000, `${tri} triangles`);
});
test('solids: the hut, a hall and a chimney on each large site, clear of tracks and of the start', () => {
  const S = all.ctx.body.solids; assert.ok(S.every((s) => [s.x, s.y, s.z0, s.z1, s.hx, s.hy, s.heading].every(Number.isFinite) && s.z1 > s.z0)); const large = layout.sites.filter((s) => Math.min(...s.flat_m) >= 200), hut = S.find((s) => s.hx > 2.9 && s.hx < 3.2 && Math.abs(s.z1 - s.z0 - 5) < 0.01);
  assert.ok(hut && Math.hypot(hut.x - layout.start.x, hut.y - layout.start.y) > 8 && Math.hypot(hut.x - layout.start.x, hut.y - layout.start.y) < 30, 'the hut stands near the start, not on it');
  for (const s of large) { const on = S.filter((q) => siteDistance(s, q.x, q.y) === 0), hall = on.find((q) => Math.abs(q.hx - 30.2) < 0.1 && Math.abs(q.hy - 15.2) < 0.1), chimney = on.find((q) => Math.abs(q.z1 - q.z0 - 41) < 0.01); assert.ok(hall && chimney, s.id); assert.ok(Math.abs(hall.z1 - land.base(hall.x, hall.y) - 14) < 0.01); assert.ok(Math.hypot(hall.x - s.x, hall.y - s.y) > 40, `${s.id}: the middle is free`); for (const r of world.geometry.routes) if (r.kind !== 'air') assert.ok(nearestOnLine(r.line, hall.x, hall.y).d > 34, `${s.id}: the hall is clear of ${r.id}`); }
});
test('sleepers only within 250 m, and they follow the player', () => { const { state, B, step } = all, r = all.V.list.find((q) => q.kind === 'rail'), a = r.at(r.length_m / 2); Object.assign(state, { x: a.x, y: a.y }); step(0.05); const M = B.sleepers.instanceMatrix.array; assert.ok(B.sleepers.count > 500); for (let i = 0; i < B.sleepers.count; i++) assert.ok(Math.hypot(M[i * 16 + 12] - a.x, -M[i * 16 + 14] - a.y) < 251); });
test('walking up, the words, boarding with E, looking round with the bend, off at the end, E to skip', () => {
  const { state, bus, said, looks, V, step } = stage(), rope = V.list.find((r) => r.kind === 'ropeway'), e = rope.ends[0]; said.length = 0;
  Object.assign(state, { x: e.x + 60, y: e.y }); step(0.05); assert.equal(said.length, 0); Object.assign(state, { x: e.stand.x, y: e.stand.y }); step(0.05); assert.match(said.at(-1), /^E: ride the .+, \d+ min/); assert.ok(said.at(-1).includes(rope.ends[1].name)); step(0.05); assert.equal(said.length, 1, 'said once');
  bus.emit('key', 'KeyE'); assert.equal(state.riding?.id, rope.id); assert.equal(said.at(-1), null); assert.equal(state.moving, false); let t = 0; while (state.riding && t < 1000) { step(0.1); t += 0.1; if (state.riding) assert.ok(Math.abs(state.riding.left_s - (rope.time_s - t)) < 0.2 && state.riding.s <= rope.length_m); }
  assert.ok(Math.abs(t - rope.length_m / rope.speed) / t < 0.02); assert.deepEqual([state.x, state.y], [rope.ends[1].stand.x, rope.ends[1].stand.y]); assert.equal(state.eye, 1.7); assert.equal(land.ground(state.x, state.y), 0); step(0.05); assert.match(said.at(-1), new RegExp(rope.ends[0].name));
  bus.emit('key', { code: 'KeyE' }); for (let i = 0; i < 100; i++) step(0.1); assert.ok(state.riding.s > 40); bus.emit('key', 'KeyE'); assert.equal(state.riding, null); assert.deepEqual([state.x, state.y], [rope.ends[0].stand.x, rope.ends[0].stand.y]);
  const train = V.list.find((r) => r.kind === 'rail'), h0 = train.at(0).heading; state.yaw = h0; looks.length = 0; assert.ok(V.board(train.id)); while (state.riding && state.riding.s < train.length_m / 2) step(0.1); assert.ok(turn(state.yaw, train.at(state.riding.s).heading) < 0.01, 'the look turns with the train'); assert.ok(looks.length > 0);
  Object.assign(state, { x: 0, y: 0, riding: null }); step(0.1); assert.equal(state.eye, 1.7); assert.equal(V.riding, null, 'somebody else set the player down'); assert.equal(V.board('no such ride'), false); for (const r of V.list) if (r.kind === 'air') assert.equal(V.board(r.id, 1), false);
});
test('several ways from one stop: Q goes through them', () => { const { state, bus, said, V, step } = stage(), s = V.places.find((q) => q.go.length > 1); Object.assign(state, { x: s.x + s.fy * 5, y: s.y - s.fx * 5 }); step(0.05); const seen = new Set([said.at(-1)]); for (let i = 1; i < s.go.length; i++) { bus.emit('key', 'KeyQ'); seen.add(said.at(-1)); } assert.equal(seen.size, s.go.length); bus.emit('key', 'KeyE'); assert.equal(state.riding.id, s.go.at(-1).ride.id); });
test('built ground: every solid lies on it, the start and the open country do not', () => {
  const built = builtGround(land), S = layout.sites.find((s) => s.id === 'runway'), home = layout.sites.find((s) => s.id === 'station');
  for (const q of all.B.solids) if (q.z1 - q.z0 > 1.5 && !(q.hx === 0.8 && q.hy === 0.8)) assert.ok(built(q.x, q.y) === 0, `a solid at ${q.x.toFixed(0)}, ${q.y.toFixed(0)} is not on built ground (${built(q.x, q.y)})`);
  assert.equal(built(S.x, S.y), 0); assert.ok(built(home.x, home.y) > 2, 'the middle of the station stays free'); assert.equal(built(0, 0), Infinity);
});
test('nothing stands in a train\'s way: buildings, towers, boards, and where you get off', () => {
  const pts = []; for (const [id, t] of all.B.lines.tracks) for (let i = 0; i + 1 < t.pts.length; i++) for (const u of [0, 0.25, 0.5, 0.75]) pts.push([t.pts[i][0] + (t.pts[i + 1][0] - t.pts[i][0]) * u, t.pts[i][1] + (t.pts[i + 1][1] - t.pts[i][1]) * u, id]);
  const box = (x, y, heading, hx, hy) => { const a = heading * Math.PI / 180, s = Math.sin(a), c = Math.cos(a); let best = [Infinity]; for (const [px, py, id] of pts) { const dx = px - x, dy = py - y; if (dx * dx + dy * dy > 6400) continue; const d = Math.hypot(Math.max(0, Math.abs(dx * s + dy * c) - hx), Math.max(0, Math.abs(dx * c - dy * s) - hy)); if (d < best[0]) best = [d, id]; } return best; };
  const free = (what, x, y, [d, id], least) => assert.ok(d >= least, `${what} at ${x.toFixed(0)}, ${y.toFixed(0)} is ${d.toFixed(2)} m from the middle of ${id}`);
  for (const q of all.B.solids) free('a solid', q.x, q.y, box(q.x, q.y, q.heading ?? 90, q.hx, q.hy), 1.9);
  for (const q of all.B.boards) free(`the board "${q.title}"`, q.x, q.y, box(q.x, q.y, q.heading, 0.1, q.width / 2), 1.9);
  for (const r of all.V.list) for (const e of r.ends) if (e.stand) free(`getting off at ${e.name}`, e.stand.x, e.stand.y, box(e.stand.x, e.stand.y, 0, 0.3, 0.3), 1.7);
});

// ---- halls, their yards and the paths
const large = layout.sites.filter((s) => s.id !== 'station' && Math.min(...s.flat_m) >= LARGE_M), routesOf = world.geometry.routes.filter((r) => r.line?.length > 1), paths = (layout.trails ?? []).map((t) => t.points);
const gapTo = (q, x, y) => { const a = (q.heading ?? 90) * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), dx = x - q.x, dy = y - q.y; return Math.hypot(Math.max(0, Math.abs(dx * s + dy * c) - q.hx), Math.max(0, Math.abs(dx * c - dy * s) - q.hy)); };
test('no trodden path runs through anything built', () => {
  assert.ok(paths.length > 10); let metres = 0;
  for (const t of layout.trails) for (let i = 1; i < t.points.length; i++) { const [ax, ay] = t.points[i - 1], [bx, by] = t.points[i], n = Math.ceil(Math.hypot(bx - ax, by - ay)); for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n, z = land.height(x, y); metres++; for (const q of all.B.solids) if (Math.abs(q.x - x) < 60 && Math.abs(q.y - y) < 60 && q.z1 > z + 0.4 && q.z0 < z + 1.8) assert.ok(gapTo(q, x, y) > 0.5, `${t.id} runs through something at ${x.toFixed(0)}, ${y.toFixed(0)}`); } }
  assert.ok(metres > 20000, `${metres} m of paths`);
});
test('a hall moves only when a path runs where it would stand, and then no more than it must', () => {
  let moved = 0; for (const s of large) {
    const a = hallPlace(s, routesOf, land, []), b = hallPlace(s, routesOf, land), far = Math.hypot(a.x - b.x, a.y - b.y), blocked = paths.some((l) => lineGap(l, a, HALL) < PATH_M); assert.equal(far > 0, blocked, s.id); assert.ok(far <= 40, `${s.id} moves ${far.toFixed(0)} m`); assert.equal(a.heading, b.heading); if (far) moved++;
    for (const l of paths) assert.ok(lineGap(l, b, HALL) >= PATH_M, `${s.id}: a path within ${PATH_M} m of the hall`); for (const r of routesOf) if (r.kind !== 'air') assert.ok(lineGap(r.line, b, HALL) > 20, `${s.id}: too near to ${r.id}`);
  }
  assert.ok(moved <= 2, `${moved} halls moved`);
  // and if one did run there, whichever way it came
  for (const s of large) { const a = hallPlace(s, routesOf, land, []); for (const deg of [0, 35, 90, 150]) { const c = Math.sin(deg * Math.PI / 180) * 300, d = Math.cos(deg * Math.PI / 180) * 300, t = [[a.x - c, a.y - d], [a.x + c, a.y + d]], b = hallPlace(s, routesOf, land, [t]), far = Math.hypot(a.x - b.x, a.y - b.y); assert.ok(lineGap(t, b, HALL) >= PATH_M && far < 80, `${s.id}, a path at ${deg} degrees: the hall moves ${far.toFixed(0)} m and is ${lineGap(t, b, HALL).toFixed(1)} m from it`); for (const [u0, u1, v0, v1] of HALL) for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) assert.ok(land.slope(...ownFrame(b).to(u, v)).tan < 0.12, `${s.id}: it has left the level ground`); for (const r of routesOf) if (r.kind !== 'air') assert.ok(lineGap(r.line, b, HALL) > 20, `${s.id}: moved on to ${r.id}`); } }
});
test('yards: stacks and a tank by every hall, off the paths, the railways and the ropeways; a worn track from its door to the nearest path', () => {
  for (const s of large) {
    const p = hallPlace(s, routesOf, land), things = yardThings(p, routesOf, land), track = yardTrack(p, routesOf, land); assert.ok(things.length >= 4, `${s.id}: ${things.length} things`);
    for (const q of things) { const box = [[q.u0, q.u1, q.v0, q.v1]]; for (const l of paths) assert.ok(lineGap(l, p, box) > 1.4, `${s.id}: ${q.kind} on a path`); for (const r of routesOf) if (r.kind !== 'air') assert.ok(lineGap(r.line, p, box) > 7, `${s.id}: ${q.kind} on ${r.id}`); if (track) assert.ok(lineGap(track, p, box) > 1, `${s.id}: ${q.kind} on the hall's own track`); }
    if (!track) continue; const [x, y] = track.at(-1), to = Math.min(...paths.map((l) => nearestOnLine(l, x, y).d), ...routesOf.filter((r) => r.kind === 'rail').map((r) => nearestOnLine(r.line, x, y).d - 5)); assert.ok(to < 0.5, `${s.id}: its track ends ${to.toFixed(1)} m from anywhere`); assert.ok(lineGap(track, p, HALL) > 0.5 && lineGap(track.slice(2), p, HALL) > 2, `${s.id}: its track runs into the hall`);
    for (let i = 1; i < track.length; i++) { const l = Math.hypot(track[i][0] - track[i - 1][0], track[i][1] - track[i - 1][1]); assert.ok(l > 0.2 && l < 8, `${s.id}: a step of ${l.toFixed(1)} m`); assert.ok(land.slope(...track[i]).tan < 0.45, `${s.id}: its track climbs a slope`); }
  }
  assert.ok(large.filter((s) => yardTrack(hallPlace(s, routesOf, land), routesOf, land)).length >= large.length - 1, 'nearly every hall has one');
  for (const r of all.V.list) { for (const e of r.ends) if (e.stand) for (const q of all.B.solids) assert.ok(gapTo(q, e.stand.x, e.stand.y) > 0.5 || q.z1 < e.z - 3, `something stands where you get off at ${e.name}`); if (r.kind !== 'ropeway') continue; for (let s = 0; s <= r.length_m; s += 2) { const p = r.at(s); for (const q of all.B.solids) if (q.hx !== 0.8 && q.hx !== 3 && Math.abs(q.x - p.x) < 50 && Math.abs(q.y - p.y) < 50 && q.z1 > p.z - 1) assert.ok(gapTo(q, p.x, p.y) > 3, `${r.id}: a cabin passes through something at ${p.x.toFixed(0)}, ${p.y.toFixed(0)}`); } }
});
// ---- cables, stakes, lamplight and footprints: read back from the meshes
const drawn = (() => { const out = []; for (const m of meshes(all.B.object)) { const S = m.geometry.attributes.aS; if (!S) continue; const P = m.geometry.attributes.position; for (let i = 0; i < S.count; i += 4) out.push({ a: [P.getX(i), -P.getZ(i), P.getY(i)], b: [P.getX(i + 2), -P.getZ(i + 2), P.getY(i + 2)], r: S.getY(i), least: S.getZ(i), far: S.getW(i) }); } return out; })();
const like = (r) => drawn.filter((w) => Math.abs(w.r - r) < 1e-4), same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.01;
test('each cable runs unbroken from station to station, clear of the ground, with no kink between its pylons', () => {
  const ropes = [...all.B.lines.ropes.values()], chains = []; for (const w of like(0.026)) { const c = chains.at(-1); if (c && same(c.at(-1), w.a)) c.push(w.b); else chains.push([w.a, w.b]); } assert.equal(chains.length, ropes.length * 2, 'two cables to a ropeway, each in one piece');
  for (const c of chains) {
    const rope = ropes.map((r) => [Math.hypot(r.pts[0][0] - c[0][0], r.pts[0][1] - c[0][1]), r]).sort((p, q) => p[0] - q[0])[0][1], end = rope.pts.at(-1); assert.ok(Math.hypot(end[0] - c.at(-1)[0], end[1] - c.at(-1)[1]) < rope.gap + 6, 'it ends at the other station');
    const tower = (p) => Math.min(...rope.towers.map((t) => { const q = Array.isArray(t) ? t : Number.isFinite(t.x) ? [t.x, t.y] : rope.pts[t.i ?? t]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }));
    for (let i = 1; i < c.length - 1; i++) { assert.ok(c[i][2] - land.base(c[i][0], c[i][1]) > 2.5, `${(c[i][2] - land.base(c[i][0], c[i][1])).toFixed(1)} m over the ground at ${c[i][0].toFixed(0)}, ${c[i][1].toFixed(0)}`); const rise = (p, q) => Math.atan2(q[2] - p[2], Math.hypot(q[0] - p[0], q[1] - p[1])), bend = Math.abs(rise(c[i], c[i + 1]) - rise(c[i - 1], c[i])); assert.ok(bend < 0.09 || tower(c[i]) < 14, `a kink of ${(bend * 57.3).toFixed(1)} degrees in mid-air`); }
  }
});
test('pylons are seen as far as their cable, and neither ever gets thinner than a pixel', () => { const cable = like(0.026)[0]; for (const r of [0.05, 0.1]) { assert.ok(like(r).length > 10); for (const w of like(r)) assert.ok(w.far >= cable.far && w.least >= cable.least); } assert.ok(cable.least >= 1); });
test('a ropeway hangs: a little sag from pylon to pylon, a pylon near the foot of a long climb, and its cables are gone from sight before the pylons are', () => {
  for (const [id, r] of all.B.lines.ropes) {
    const at = [0, ...r.towers.map((t) => t.i), r.pts.length - 1]; let most = 0; for (let k = 0; k + 1 < at.length; k++) { const a = at[k], b = at[k + 1], l = (b - a) * r.gap; let sag = 0; for (let i = a; i <= b; i++) sag = Math.max(sag, r.pts[a][2] + (r.pts[b][2] - r.pts[a][2]) * (i - a) / (b - a) - r.pts[i][2]); if (l > 120) { assert.ok(sag > 0.006 * l && sag < 0.06 * l, `${id}: ${sag.toFixed(1)} m of sag over ${l.toFixed(0)} m`); most++; } } assert.ok(most > 0, id);
    assert.ok(Math.max(...at.slice(1).map((v, k) => v - at[k])) * r.gap < 240, `${id}: a span of ${(Math.max(...at.slice(1).map((v, k) => v - at[k])) * r.gap).toFixed(0)} m`); for (const t of r.towers) assert.ok(t.z - t.ground < ROPE.tall + 4, `${id}: a pylon of ${(t.z - t.ground).toFixed(0)} m`);
  }
  const cable = like(0.026)[0], bones = like(0.05)[0]; assert.ok(cable.far <= bones.far / 2 && cable.least < bones.least);
});
test('a site is marked with stakes and a string: low, thin, gone before it is a line across the land, never over a track', () => {
  const string = like(0.003), rails = [...all.B.lines.tracks.values()].flatMap((t) => t.pts); assert.ok(string.length > 200);
  for (const w of string) { assert.ok(w.far <= 150); for (const p of [w.a, w.b]) { const up = p[2] - land.height(p[0], p[1]); assert.ok(up > 0.08 && up < 1.6, `the string is ${up.toFixed(2)} m up`); } const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2]; for (const q of rails) if (Math.abs(q[0] - m[0]) < 2 && Math.abs(q[1] - m[1]) < 2) assert.fail('a string over a track'); }
});
test('lamplight lies on the ground at night and is not drawn at all by day', () => {
  const pools = meshes(all.B.object).filter((m) => m.geometry.attributes.aP?.itemSize === 2); assert.equal(pools.length, 2); const U = all.ctx.light.U, was = U.uDay.value; U.uDay.value = 1; all.state.t += 1; all.B.update(all.state); assert.ok(pools.every((m) => !m.visible)); U.uDay.value = 0; all.B.update(all.state); assert.ok(pools.every((m) => m.visible), 'at once, also when the hour jumps while you stand still'); U.uDay.value = was; all.B.update(all.state);
});
test('the hut: feet have been here, and nothing of the 6 x 6 x 4 m block has grown', () => {
  const h = all.B.spots.hut, prints = meshes(all.B.object).find((m) => m.geometry.attributes.aP?.itemSize === 3 && !m.isPoints), P = prints.geometry.attributes.position; assert.ok(P.count > 40); for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = -P.getZ(i), up = P.getY(i) - land.height(x, y); assert.ok(Math.abs(up - 0.05) < 0.02 && Math.hypot(x - h.x, y - h.y) < 80, 'footprints lie on the snow near the hut'); }
  const box = all.B.solids.find((s) => s.hx > 2.9 && s.hx < 3.2 && Math.abs(s.z1 - s.z0 - 5) < 0.01); assert.ok(Math.hypot(box.x - h.x, box.y - h.y) < 0.6 && box.hy < 3.2);
});
// ---- arriving: a gate where the trail from the station comes in, a drive on from it, something to come to; and the ends of the railways
const { gatePlace, driveOf, entryOf, arrivalOf, cabinPlace, railStops, STOP, STRIP, GATE } = await import('../src/walk/rides.js'), { siteFrame: siteFrameOf } = await import('../src/geometry.js');
const away = layout.sites.filter((s) => s.id !== 'station'), gates = away.map((s) => [s, gatePlace(s, land, routesOf)]), bearing = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI;
test('every site has a gate across the trail from the station: it looks at whoever arrives, and its posts leave every path 1.5 m on each side', () => {
  assert.equal(gatePlace(layout.sites.find((s) => s.id === 'station'), land, routesOf), null);
  for (const [s, g] of gates) {
    assert.ok(g, s.id); const t = layout.trails.find((q) => q.id === `to_${s.id}`), on = nearestOnLine(t.points, g.x, g.y); assert.ok(on.d < 0.1, `${s.id}: ${on.d.toFixed(1)} m beside the trail`); assert.ok(siteDistance(s, g.x, g.y) < 16, `${s.id}: ${siteDistance(s, g.x, g.y).toFixed(0)} m before the outline`);
    assert.ok(turn(bearing(arrivalOf(s, land).back(20), [g.x, g.y]), g.heading) < 35, `${s.id}: not turned towards the one who arrives`); const posts = all.B.solids.filter((q) => q.hx === GATE.foot && q.hy === GATE.foot && Math.hypot(q.x - g.x, q.y - g.y) < 5); assert.equal(posts.length, 2, s.id);
    for (const p of posts) { assert.ok(p.z1 - land.base(p.x, p.y) > 4.5); for (const l of layout.trails) { const d = nearestOnLine(l.points, p.x, p.y).d - (l.width_m ?? 1) / 2 - GATE.foot * Math.SQRT2; assert.ok(d >= 1.5, `${s.id}: a post ${d.toFixed(2)} m from ${l.id}`); } }
    const b = all.B.boards.filter((q) => q.wide && q.title === s.name && Math.hypot(q.x - g.x, q.y - g.y) < 1); assert.equal(b.length, 1, `${s.id}: its name over the gate`); assert.ok(b[0].width >= 6 && turn(b[0].heading, g.heading + 180) < 1e-6 && b[0].up > 3.2, `${s.id}: high enough to walk under, and to read from 30 m`);
    for (const q of all.B.boards) if (q !== b[0] && !q.wide) assert.ok(Math.hypot(q.x - g.x, q.y - g.y) > 4.5, `${s.id}: "${q.title}" stands in the gate`);
  }
});
test('a drive leads on from each gate, in line with it, clear of everything solid: to the hall, the runway or the cabin', () => {
  for (const [s, g] of gates) {
    const big = Math.min(...s.flat_m) >= LARGE_M, hall = big ? hallPlace(s, routesOf, land) : null, line = entryOf(s, land, routesOf, g) ?? driveOf(s, hall, routesOf, land); assert.ok(line.length > 5, s.id); if (s.id === 'power') continue;   // there the hall stands 56 m behind the gate, and its own track goes to the path
    const end = line.at(-1); assert.ok(Math.hypot(end[0] - g.x, end[1] - g.y) < 0.01, `${s.id}: it starts at the gate`); assert.ok(turn(bearing(end, line.at(-3)), g.heading) < 12, `${s.id}: it leaves in line with it`);
    for (let i = 0; i < line.length; i++) for (const q of all.B.solids) { const far = gapTo(q, ...line[i]); if (far < 1.4) assert.ok(i < 3, `${s.id}: something stands ${far.toFixed(1)} m from its drive, ${i} steps from its end`); }
    const [x, y] = line[0]; if (s.id === 'runway') { assert.ok(Math.abs(Math.abs((x - s.x) * siteFrameOf(s).vx + (y - s.y) * siteFrameOf(s).vy) - STRIP.half) < 3); const plane = all.V.list.find((r) => r.kind === 'air').ends[0]; assert.ok(Math.hypot(plane.x - x, plane.y - y) < 40, 'the aircraft waits where it ends'); }
    else { const to = big ? hall : cabinPlace(s, g); assert.ok(Math.hypot(to.x - x, to.y - y) < (big ? 34 : 6), `${s.id}: it ends at the door`); }
  }
});
test('the halls are in view on the way from the gate to the middle of a site, not beside or behind you', () => {
  for (const [s, g] of gates) { if (Math.min(...s.flat_m) < LARGE_M || s.id === 'runway') continue; const h = hallPlace(s, routesOf, land), d = Math.hypot(g.x - s.x, g.y - s.y), way = bearing([g.x, g.y], [s.x, s.y]); for (const m of [d, 110]) { const a = way * Math.PI / 180, v = [s.x - Math.sin(a) * m, s.y - Math.cos(a) * m]; if (s.id !== 'power' || m === d) assert.ok(turn(way, bearing(v, [h.x, h.y])) < 42, `${s.id}: ${turn(way, bearing(v, [h.x, h.y])).toFixed(0)} degrees aside, ${m.toFixed(0)} m before the middle`); } }
});
test('where a railway simply ends: buffers, and a platform with a shelter that nobody is set down in, off the paths, the tracks and the deposits', () => {
  const stops = railStops(routesOf, land), ends = all.V.list.filter((r) => r.kind === 'rail').flatMap((r) => r.ends); assert.equal(stops.length, 8); assert.ok(stops.filter((q) => q.side).length === 8, 'room for a platform at each');
  for (const q of stops) {
    const f = ownFrame(q), here = ends.filter((e) => Math.hypot(e.x - q.x, e.y - q.y) < 6); assert.ok(here.length, `${q.id}: a train stops there`); const mine = all.B.solids.filter((o) => { const [u, v] = f.from(o.x, o.y); return u > STOP.u0 - 2 && u < 22 && Math.abs(v) < 6; }); assert.ok(mine.length >= 6, `${q.id}: ${mine.length} solids`);
    for (const e of here) for (const o of mine) assert.ok(gapTo(o, e.stand.x, e.stand.y) > 1.2, `${q.id}: it stands where you get off`); for (const o of mine) for (const l of paths) { let d = Infinity; for (let i = 1; i < l.length; i++) for (let k = 0; k <= 8; k++) d = Math.min(d, gapTo(o, l[i - 1][0] + (l[i][0] - l[i - 1][0]) * k / 8, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * k / 8)); assert.ok(d > 1, `${q.id}: ${d.toFixed(1)} m from a path`); }
    const top = mine.find((o) => Math.abs(o.hx - (STOP.u1 - STOP.u0) / 2) < 1e-6); assert.ok(top, `${q.id}: a platform`); const steps = mine.filter((o) => Math.abs(o.hy - 0.95) < 1e-6).map((o) => o.z1).sort((a, b) => a - b); let z = land.base(...f.to(STOP.u0 - 2, 3.4 * q.side)); for (const w of [...steps, top.z1]) { assert.ok(w - z < 0.42, `${q.id}: a step of ${(w - z).toFixed(2)} m`); z = Math.max(z, w); }
  }
  const news = [...gates.map(([, g]) => [g.x, g.y]), ...stops.map((q) => ownFrame(q).to(11, 3.4 * q.side)), ...gates.filter(([s]) => Math.min(...s.flat_m) < LARGE_M).map(([s, g]) => { const c = cabinPlace(s, g); return [c.x, c.y]; })]; for (const [x, y] of news) for (const d of layout.deposits) assert.ok(Math.hypot(d.x - x, d.y - y) > d.radius_m, `something stands on ${d.id}`);
});
test('the runway shows itself: markers in pairs along both edges for all its length, and none on the paving', () => {
  const f = siteFrameOf(runway), m = all.B.meshes.find((q) => q.userData.parts?.[0].far === 9000 && Math.hypot(q.position.x - runway.x, -q.position.z - runway.y) < 1), P = m.geometry.attributes.position, C = m.geometry.attributes.aC, at = new Set(); for (let i = 0; i < P.count; i++) { if (Math.round(C.getX(i) * 255) !== 0xd8 || Math.round(C.getY(i) * 255) !== 0x60) continue; const x = P.getX(i), y = -P.getZ(i), u = x * f.ux + y * f.uy, v = x * f.vx + y * f.vy; if (Math.abs(Math.abs(v) - STRIP.marks) < 0.01) at.add(`${Math.sign(v)}${Math.round(u / STRIP.every)}`); }
  const n = [1, -1].map((s) => [...at].filter((k) => k.startsWith(`${s}`) === true && (s < 0 || k[0] !== '-')).length); assert.ok(at.size > 90, `${at.size} markers`); assert.ok(Math.abs(n[0] - n[1]) <= 1, `${n[0]} on one side, ${n[1]} on the other`);
});
test('names are worked out in the eye\'s space, and small things leave the picture before big ones', () => {
  const names = meshes(all.B.object).find((m) => m.userData.texture); assert.ok(!/projectionMatrix \* viewMatrix/.test(names.material.vertexShader), 'far from the middle of the map the boards would go blank');
  for (const m of all.B.meshes) { const p = m.userData.parts; for (let i = 1; i < p.length; i++) assert.ok(p[i].far <= p[i - 1].far && p[i].end >= p[i - 1].end, 'the groups go from far to near'); }
  const { state, step } = all, was = { x: state.x, y: state.y }, cars = meshes(all.V.object).filter((m) => m.isInstancedMesh); state.x = -3900; state.y = 3900; state.t += 5; step(0.05); const far = cars.reduce((n, m) => n + m.count, 0); Object.assign(state, was); state.t += 5; step(0.05); assert.ok(cars.reduce((n, m) => n + m.count, 0) > far, 'trains and cabins too far off to see are left out');
});
test('a gully that runs into a railway\'s level strip has a culvert at its head: its mouth on the gully\'s floor, looking down it, well off the track', async () => {
  const { culverts } = await import('../src/walk/rides.js'), list = culverts(routesOf, land); assert.ok(list.length >= 1 && list.length < 6, `${list.length} culverts`);
  for (const q of list) { const a = q.heading * Math.PI / 180, on = (u, v) => land.base(q.x + Math.sin(a) * u + Math.cos(a) * v, q.y + Math.cos(a) * u - Math.sin(a) * v); assert.ok(on(25, 0) < q.z + 0.5, 'the water runs away from it'); assert.ok(on(0, 9) > q.z + 2 && on(0, -9) > q.z + 2 && on(-14, 0) > q.z + 6, 'in the head of a gully'); assert.ok(Math.min(...routesOf.filter((r) => r.kind === 'rail').map((r) => nearestOnLine(r.line, q.x, q.y).d)) > 25); assert.ok(all.B.solids.some((o) => Math.abs(o.hx - 4.5) < 1e-6 && Math.hypot(o.x - q.x, o.y - q.y) < 5)); }
});

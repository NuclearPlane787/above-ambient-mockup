// node --test tests/play-verify.test.mjs: the verifier. Its own model of rooms, heat and mass (play-verify.mjs) against the
// brief's two tables, and then the game's parts against the model. A part that isn't there yet skips its tests and says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as V from './play-verify.mjs';
import * as N from '../src/play/numbers.js';

const here = (f) => existsSync(new URL(`../src/play/${f}.js`, import.meta.url)), M = {}, broken = {};
for (const f of ['build', 'tool', 'rooms', 'heat', 'goods', 'sim', 'saves']) if (here(f)) try { M[f] = await import(`../src/play/${f}.js`); } catch (e) { broken[f] = e; }
const need = (...list) => { const gone = list.filter((f) => !M[f] && !broken[f]); return gone.length ? { skip: `not there yet: ${gone.map((f) => `src/play/${f}.js`).join(', ')}` } : {}; };
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a.toFixed(2)}, expected ${b.toFixed(2)} ± ${by}`);
const DOOR = { area: 2, height: 2, z: 1 }, VENT = { area: 2, height: 1, z: 6 };                    // the brief's: the vent is 5 m above the door

test('the files that are there can be read', () => { for (const [f, e] of Object.entries(broken)) assert.fail(`src/play/${f}.js: ${e.stack}`); });

// ---- the model itself ----
test('my model: the settled table within 2 °C, by an energy balance', () => {
  for (const [mat, shut, open] of [['brick', 17, -8], ['timber', 20, -7], ['steel', -7, -12], ['panel', 146, -5]]) {
    near(V.settle([V.box(6, 6, 4, mat)], -20, { 1: 1e4 })[1], shut, 2, `${mat} hut, shut`); near(V.settle([V.box(6, 6, 4, mat, [DOOR])], -20, { 1: 1e4 })[1], open, 2, `${mat} hut, door open`);
  }
  for (const [kw, shut, open] of [[60, 48, -4], [120, 116, 7]]) { near(V.settle([V.box(12, 12, 6, 'brick')], -20, { 1: kw * 1e3 })[1], shut, 2, `workshop, ${kw} kW`); near(V.settle([V.box(12, 12, 6, 'brick', [DOOR, VENT])], -20, { 1: kw * 1e3 })[1], open, 2, `workshop, ${kw} kW, door and vent`); }
});
test('my model: the first night within 2 °C, by small steps', () => {
  for (const [mat, open, want] of [['timber', [], [18, 28, 22]], ['brick', [], [9, 15, 18]], ['steel', [], [6, 0, -7]], ['brick', [DOOR], [3, 1, -5]]])
    V.day([V.box(6, 6, 4, mat, open)], { from: 17, seconds: 1200, watts: () => ({ 1: 1e4 }), see: (t, m) => { const i = [100, 500, 1200].indexOf(t); if (i >= 0) near(m.T(1), want[i], 2, `${mat}${open.length ? ', door open' : ''}, ${t} s after 17:00`); } });
});
test('my model: long steps land on the energy balance, the chimney of two openings is the brief\'s formula, the outdoor curve is the brief\'s', () => {
  for (const [r, W, long] of [[V.box(6, 6, 4, 'timber', [DOOR]), 1e4, 5000], [V.box(12, 12, 6, 'steel', [DOOR, VENT]), 12e4, 1000], [V.box(4, 4, 3, 'brick'), 5e3, 24000]]) { const m = V.createModel([r], -20), dt = V.stepFor([r]); for (let i = 0; i < long / dt; i++) m.step(dt, -20, { 1: W }); near(m.T(1), V.settle([r], -20, { 1: W })[1], 0.05, 'settled'); }
  for (const [a, b, h, dT] of [[2, 2, 5, 16], [1, 3, 2.5, 40], [16, 1, 4, 3]]) near(V.chimney([{ area: a, z: 1 }, { area: b, z: 1 + h }], dT, 270), V.draught(a, b, h, dT, 270), 1e-6, 'draught');
  near(V.outdoors(5), -20, 1e-9, '05:00'); near(V.outdoors(14), -4, 1e-9, '14:00'); near(V.outdoors(9.5), -12, 1e-9, '09:30'); near(V.outdoors(21.5), -12, 1e-9, '21:30');
});
test('the numbers file has the brief\'s physics, and every recipe weighs the same before and after', (T) => {
  for (const [m, w] of Object.entries(V.WALL)) { const g = N.WALLS[m]; assert.deepEqual([g.d, g.k, g.c, g.layers], [w.d, w.k, w.store / 1000, w.n], m); }
  const h = N.HEAT; assert.deepEqual([h.cp, h.fast, h.r_in, h.r_out, h.u_ground, h.door, h.stack, h.g, h.rho, h.k0], [1005, 36, 0.13, 0.04, 0.3, 0.2, 0.6, 9.81, 353, 273.15]);
  const tuned = Object.entries(V.GIVES_KW).filter(([m, kw]) => N.MACHINES[m].heat_kw !== kw); if (tuned.length) T.diagnostic(`the lead's own: ${tuned.map(([m, kw]) => `${m} ${N.MACHINES[m].heat_kw} kW, the brief ${kw}`).join('; ')}`); for (const [f, kw] of Object.entries(V.FUEL_KW)) assert.equal(N.FUEL[f], kw, f);
  const kg = (g) => Object.entries(g).reduce((s, [i, n]) => s + n * N.ITEMS[i].kg, 0);
  for (const [id, r] of Object.entries(N.RECIPES)) { near(kg(r.out) + r.air, kg(r.in), 1e-9, id); assert.ok(N.MACHINES[r.at].recipes.includes(id), id); }
  assert.deepEqual([N.TEMPER.cold_stop, N.TEMPER.cold_full, N.TEMPER.hot_full, N.TEMPER.hot_stop, N.TEMPER.cold_again, N.TEMPER.hot_again], [-20, -5, 70, 90, -15, 50]);
});

// ---- rooms: B's findRooms against my own count, on my own faces and on A's ----
const gameOf = (pieces) => ({ v: 1, name: 'test', map: 'f', seed: 1, next: 1e6, t: 0, hour: 16.5, day: 1, era: 3, rate: 1, me: { x: 0, y: 0, yaw: 0, pitch: 0 }, frames: [{ id: 1, z: 100 }], pieces, machines: [], stores: [], heaps: [], belts: [], crates: {}, pack: { item: null, n: 0 }, orders: { at: 0, made: {}, since: 0, due: null, done: [] }, said: [], nights: [], heat: null, air_kg: 0, spent_kg: 0, undo: [] });
const free = { pay: () => true, give: () => true }, WAYS = [['on my own faces', (P) => V.standIn(P), []], ['on build.js', (P) => M.build.createBuild(gameOf(P), N, V.flatLand(99.85), free), ['build']]];
const cellsOf = (r) => { const s = []; for (let q = 0; q < r.cells.length; q += 3) s.push(`${r.cells[q]},${r.cells[q + 1]},${r.cells[q + 2]}`); return s; };
function pairs(mine, theirs, what) {                                   // my rooms and theirs with the same cells
  const at = new Map(); for (const r of theirs) for (const c of cellsOf(r)) at.set(`${r.frame}/${c}`, r);
  const out = mine.map((r) => [r, at.get(`${r.frame}/${r.cells[0].join()}`)]);
  assert.equal(theirs.length, mine.length, `${what}: ${theirs.length} rooms, I count ${mine.length} (${mine.map((r) => r.volume).join(', ')} m³)`); return out;
}
function sameRooms(P, theirs, what) {
  const mine = V.countRooms(P), two = pairs(mine, theirs, what), idOf = new Map(two.map(([a, b]) => [a.id, b?.id]));
  for (const [a, b] of two) {
    assert.ok(b, `${what}: no room at ${a.cells[0]}`); assert.deepEqual(cellsOf(b).sort(), a.cells.map((c) => c.join()).sort(), `${what}: cells`); assert.equal(b.volume, a.volume, `${what}: volume`); assert.equal(b.ground, a.ground, `${what}: ground`);
    const sum = (list, to) => { const o = {}; for (const w of list) { const k = `${w.mat} to ${to(w.to)}`; o[k] = (o[k] ?? 0) + w.area; } return Object.fromEntries(Object.entries(o).sort()); }, name = (id) => id === 'out' ? 'out' : idOf.get(id);
    a.sums = sum(a.walls, name); b.sums = sum(b.walls, (id) => id); a.what = b.what = what;
    const lo = [0, 1, 2].map((q) => Math.min(...a.cells.map((c) => c[q]))), hi = [0, 1, 2].map((q) => Math.max(...a.cells.map((c) => c[q])) + 1), size = lo.map((v, q) => hi[q] - v);
    assert.deepEqual(b.size && [...b.size], size[0] * size[1] * size[2] === a.volume ? size : null, `${what}: size`);
    const ops = (list, to) => list.map((o) => `${o.id} ${o.type} ${o.area} m² z ${o.z} ${o.open ? 'open' : 'shut'} to ${to(o.to)}`).sort(); assert.deepEqual(ops(b.openings, (id) => id), ops(a.openings, name), `${what}: openings`);
  }
  return two;
}
// A house of one to four rooms from pieces of a random size, some of them left out, some doors and vents put in
function randomHouse(R) {
  const ids = { next: 1 }, w = R.int(2, 7), d = R.int(2, 7), h = R.int(1, 4), cut = R.int(1, 4), mats = ['timber', 'brick', 'steel', 'panel'], two = R.chance(0.3), P = V.boxPieces(ids, { i: R.int(-9, 9), j: R.int(-9, 9), w, d, h, mat: R.pick(mats), cut, roof: two ? R.pick(mats) : undefined }), { i, j } = P[0];
  if (two) { for (const p of P) if (p.type === 'roof') p.type = 'floor'; P.push(...V.boxPieces(ids, { i, j, k: h, w: R.int(1, w), d, h: R.int(1, 3), mat: R.pick(mats), cut, floor: null })); }
  const across = (dir, at, long, high) => { const mat = R.pick(mats); for (let a = 0; a < long; a += cut) for (let b = 0; b < high; b += cut) P.push({ id: ids.next++, type: 'wall', mat, frame: 1, open: false, paid: {}, dir, i: dir === 'x' ? at : i + a, j: dir === 'x' ? j + a : at, k: b, w: Math.min(cut, long - a), h: Math.min(cut, high - b) }); };
  if (w > 2 && R.chance(0.5)) across('x', i + R.int(1, w - 1), d, h); if (d > 2 && R.chance(0.4)) across('y', j + R.int(1, d - 1), w, h);
  for (let q = R.pick([0, 0, 1, 2, 3]); q > 0 && P.length; q--) P.splice(R.int(0, P.length - 1), 1);
  const walls = P.filter((p) => p.type === 'wall'), roofs = P.filter((p) => p.type === 'roof');
  for (let q = R.int(0, 3); q > 0; q--) { const p = R.pick(walls), type = R.pick(['door', 'wall_vent']); if (!p || (type === 'door' && p.h < 2)) continue; const o = V.opening(ids, type, p.dir, p.i, p.j, p.k, R.chance(0.5)); if (!P.some((x) => x.type !== 'wall' && x.dir === o.dir && V.facesOfPiece(x).some((f) => V.facesOfPiece(o).some((g) => g.join() === f.join())))) P.push(o); }
  const flat = roofs.filter((p) => p.w >= 2); if (flat.length && R.chance(0.4)) { const p = R.pick(flat); P.push(V.opening(ids, 'roof_vent', 'z', p.i, p.j, p.k, R.chance(0.5))); }
  return P;
}
for (const [how, make, more] of WAYS) test(`rooms ${how}: 400 random houses with missing pieces, as many rooms, cells and square metres as my slow count`, need('rooms', ...more), () => {
  const R = V.dice(20261224); let closed = 0, open = 0, several = 0; const off = [];
  for (let n = 0; n < 400; n++) { const P = randomHouse(R), rooms = M.rooms.findRooms(make(P)), two = sameRooms(P, rooms, `house ${n}`); if (two.length) closed++; else open++; if (two.length > 1) several++; for (const [a, b] of two) if (JSON.stringify(a.sums) !== JSON.stringify(b.sums)) off.push(`house ${n}: walls ${JSON.stringify(b.sums)}, mine ${JSON.stringify(a.sums)}`); }
  assert.ok(closed > 100 && open > 60 && several > 40, `${closed} with rooms, ${open} without, ${several} with several`); assert.deepEqual(off.slice(0, 3), [], `${off.length} houses with other walls`);
});
for (const [how, make, more] of WAYS) test(`rooms ${how}: a place is in the room my count puts it in`, need('rooms', ...more), () => {
  const R = V.dice(77); let inside = 0, out = 0;
  for (let n = 0; n < 120; n++) {
    const P = randomHouse(R), build = make(P), rooms = M.rooms.findRooms(build), two = pairs(V.countRooms(P), rooms, `house ${n}`), { i, j } = P[0];
    for (let q = 0; q < 60; q++) { const x = i + R.int(-1, 7) + R.next(), y = j + R.int(-1, 7) + R.next(), z = R.int(-1, 5) + 0.89 * R.next(), c = [x, y, z].map(Math.floor).join(), a = two.find(([r]) => r.cells.some((e) => e.join() === c)); a ? inside++ : out++; assert.equal(M.rooms.roomAt(rooms, build, x, y, 100 + z)?.id, a?.[1].id, `house ${n} at ${c}`); }
  }
  assert.ok(inside > 200 && out > 500, `${inside} in rooms, ${out} outside`);
});
for (const [how, make, more] of WAYS) test(`the hole ${how}: one gap in a box is found, with its middle and its size`, need('rooms', ...more), () => {
  const R = V.dice(5), wrong = [];
  for (let n = 0; n < 120; n++) {
    const w = R.int(3, 9), d = R.int(3, 9), h = R.int(3, 5), i = R.int(-5, 5), j = R.int(-5, 5), P = V.boxPieces({ next: 1 }, { i, j, w, d, h, cut: 1 }), side = R.pick(['x0', 'x1', 'y0', 'y1', 'top']), gw = R.int(1, 2), gh = R.int(1, 2);
    const long = side === 'top' ? w : side[0] === 'x' ? d : w, high = side === 'top' ? d : h, a = R.int(0, long - gw), b = R.int(0, high - gh);
    const [dir, plane] = side === 'top' ? ['z', h] : [side[0], side[1] === '0' ? (side[0] === 'x' ? i : j) : side[0] === 'x' ? i + w : j + d];
    const gap = (p) => p.dir === dir && (dir === 'z' ? p.type === 'roof' && p.i >= i + a && p.i < i + a + gw && p.j >= j + b && p.j < j + b + gh : dir === 'x' ? p.i === plane && p.j >= j + a && p.j < j + a + gw && p.k >= b && p.k < b + gh : p.j === plane && p.i >= i + a && p.i < i + a + gw && p.k >= b && p.k < b + gh);
    const Q = P.filter((p) => !gap(p)), build = make(Q); assert.equal(P.length - Q.length, gw * gh); assert.equal(M.rooms.findRooms(build).length, 0);
    const o = M.rooms.findHole(build, i + w / 2, j + d / 2, 101.2), mid = dir === 'z' ? [i + a + gw / 2, j + b + gh / 2, 100 + h] : dir === 'x' ? [plane, j + a + gw / 2, 100 + b + gh / 2] : [i + a + gw / 2, plane, 100 + b + gh / 2], text = `${w} × ${d} × ${h} m, a gap of ${gw} × ${gh} m in ${side}`;
    if (!o) wrong.push(`${text}: not found`); else if (Math.hypot(o.x - mid[0], o.y - mid[1], o.z - mid[2]) > 0.3) wrong.push(`${text}: at ${[o.x, o.y, o.z]}, it is at ${mid}`); else if (Math.min(o.w, o.h) !== Math.min(gw, gh) || Math.max(o.w, o.h) !== Math.max(gw, gh)) wrong.push(`${text}: said to be ${o.w} × ${o.h}`); else if (!o.text.includes({ x0: 'west', x1: 'east', y0: 'south', y1: 'north', top: 'roof' }[side])) wrong.push(`${text}: '${o.text}'`);
    const whole = make(P); assert.equal(M.rooms.findRooms(whole).length, 1); assert.equal(M.rooms.findHole(whole, i + w / 2, j + d / 2, 101.2), null, 'a closed box has no hole'); assert.equal(M.rooms.findHole(build, i - 30, j - 30, 101.2), null, 'none out in the open');
  }
  assert.deepEqual(wrong.slice(0, 4), [], `${wrong.length} of 120`);
});

// ---- A's build: its faces, what a ray meets and what a body bumps into, against the pieces themselves ----
test('build.js: its faces are the pieces\' faces, openings over walls', need('build'), () => {
  const R = V.dice(99);
  for (let n = 0; n < 200; n++) { const P = randomHouse(R), b = WAYS[1][1](P), mine = V.facesOf(P); assert.equal(b.faces.size, mine.size, `house ${n}`); for (const [k, e] of mine) { const o = b.faces.get(k); assert.ok(o, `house ${n}: ${k} is missing`); assert.deepEqual([o.id, o.type, o.mat, !!o.open], [e.id, e.type, e.mat, e.open], `house ${n}: ${k}`); } }
});
// Where a ray crosses the bare planes of the faces: [[distance, piece id, how straight on], ...], nearest first
function crossings(P, from, dir, most) {
  const out = [], o = [from.x, from.y, from.z - 100], d = [dir.x, dir.y, dir.z];
  for (const [key, e] of V.facesOf(P)) { if (OPEN_DOOR(e)) continue; const [, ax, at] = key.split(':'), a = 'xyz'.indexOf(ax), c = at.split(',').map(Number); if (Math.abs(d[a]) < 1e-6) continue; const t = (c[a] - o[a]) / d[a]; if (t <= 0 || t > most) continue; const h = o.map((v, q) => v + d[q] * t); if ([0, 1, 2].every((q) => q === a || (h[q] >= c[q] && h[q] < c[q] + 1))) out.push([t, e.id, Math.abs(d[a])]); }
  return out.sort((p, q) => p[0] - q[0]);
}
const OPEN_DOOR = (e) => (e.type === 'door' || e.type === 'big_door') && e.open;
test('build.js: a ray meets the first piece in its way', need('build'), (T) => {
  const R = V.dice(4), wrong = []; let hits = 0;
  for (let n = 0; n < 120; n++) {
    const P = randomHouse(R).filter((p) => !p.open), b = WAYS[1][1](P), { i, j } = P[0];
    for (let q = 0; q < 25; q++) {
      const from = { x: i + R.int(-3, 9) + R.next(), y: j + R.int(-3, 9) + R.next(), z: 100.4 + R.next() * 5 }, u = R.next() * 2 * Math.PI, v = (R.next() - 0.5) * 2, c = Math.cos(v), dir = { x: Math.cos(u) * c, y: Math.sin(u) * c, z: Math.sin(v) }, all = crossings(P, from, dir, 12), r = b.ray(from, dir, 12), hit = r && r.kind === 'piece' ? r : null;
      const slack = (k) => 0.25 / Math.max(k, 0.05) + 0.05, first = all.find(([t]) => t > 0.3), text = `house ${n}: from ${[from.x, from.y, from.z].map((x) => x.toFixed(2))} towards ${[dir.x, dir.y, dir.z].map((x) => x.toFixed(2))}`;
      if (hit) { hits++; const own = all.find(([t, id, k]) => id === hit.id && Math.abs(t - hit.dist) <= slack(k)); if (!own && first && first[0] < hit.dist - slack(first[2])) wrong.push(`${text}: ${hit.id} at ${hit.dist.toFixed(2)}, but ${first[1]} is at ${first[0].toFixed(2)}`); else if (own && first && first[1] !== hit.id && first[0] < hit.dist - slack(first[2])) wrong.push(`${text}: went through ${first[1]} at ${first[0].toFixed(2)}`); }
      else if (first && first[0] < 11.5 && !(r && r.kind === 'land' && r.dist < first[0])) wrong.push(`${text}: nothing, but ${first[1]} is at ${first[0].toFixed(2)}`);
    }
  }
  T.diagnostic(`${hits} hits`); assert.ok(hits > 300, `${hits}`); assert.deepEqual(wrong.slice(0, 4), [], `${wrong.length} wrong`);
});
test('build.js: you bump into every wall and roof, and walk through an open door', need('build'), () => {
  const R = V.dice(12), wrong = [], within = (list, x, y, z) => list.some((b) => { const a = (b.heading ?? 90) * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), dx = x - b.x, dy = y - b.y; return Math.abs(dx * s + dy * c) <= b.hx + 1e-6 && Math.abs(dx * c - dy * s) <= b.hy + 1e-6 && z >= b.z0 - 1e-6 && z <= b.z1 + 1e-6; });
  for (let n = 0; n < 120; n++) {
    const P = randomHouse(R), b = WAYS[1][1](P), list = [], { i, j } = P[0]; b.solids(i + 3, j + 3, 30, list);
    for (const [key, e] of V.facesOf(P)) { const [, ax, at] = key.split(':'), c = at.split(',').map(Number), m = c.map((v, q) => v + (q === 'xyz'.indexOf(ax) ? 0 : 0.5)), z = 100 + m[2]; if ((ax === 'z' ? within(list, m[0], m[1], z - 0.02) || within(list, m[0], m[1], z + 0.02) : within(list, ...m.slice(0, 2), z)) === OPEN_DOOR(e)) wrong.push(`house ${n}: ${e.open ? 'an open' : 'a'} ${e.type} at ${key} is ${OPEN_DOOR(e) ? 'solid' : 'not solid'}`); }
  }
  assert.deepEqual(wrong.slice(0, 4), [], `${wrong.length} faces`);
});

// ---- heat: B's findRooms and createHeat against my model, over a whole day of the outdoor curve ----
const at = (list, [x, y, z]) => list.find((r) => (Array.isArray(r.cells) ? r.cells : cellsOf(r).map((c) => c.split(',').map(Number))).some((c) => c[0] === x && c[1] === y && c[2] === z));
// c: { pieces(ids) → pieces, heat: [[cell, (t) → W], ...], then: [[t, (pieces, ids) → pieces], ...], from: hour }
// late: how much of a difference in time, in steps, is let pass (a door opened on a room of 115 °C takes 50 °C off it in a second)
function sideBySide(c, make, { seconds = V.DAY_S, step = 0.25, late = 0 } = {}) {
  const ids = { next: 1 }, from = c.from ?? 17, T0 = V.outdoors(from); let P = c.pieces(ids), mine = V.countRooms(P), build = make(P), rooms = M.rooms.findRooms(build), m = V.createModel(mine, T0), dt = V.stepFor(mine), later = [...(c.then ?? [])], worst = 0, when = 0, room = '', two = pairs(mine, rooms, 'at the start'); const heat = M.heat.createHeat(N), at0 = [], before = new Map();
  const where = () => c.heat.map(([cell, f]) => [at(mine, cell), at(rooms, cell), f]); let lit = where(); heat.rebuild(rooms, T0);
  for (let s = 0; s <= seconds / step; s++) {
    const t = s * step, To = V.outdoors(V.hourAt(t, from));
    if (later.length && t >= later[0][0]) { P = later.shift()[1](P, ids); mine = V.countRooms(P); build = make(P); rooms = M.rooms.findRooms(build); m.change(mine, To); dt = Math.min(dt, V.stepFor(mine)); heat.rebuild(rooms, To); two = pairs(mine, rooms, `after the change at ${t} s`); lit = where(); }
    two.forEach(([a, b], n) => { const x = heat.T(b.id), y = m.T(a.id), z = late ? before.get(a.id) ?? y : y, far = Math.max(0, x - Math.max(y, z), Math.min(y, z) - x); before.set(a.id, y); assert.ok(Number.isFinite(x), `${x} at ${t} s`); if (far > worst) { worst = far; when = t; room = `room ${n}: ${x.toFixed(2)}, mine ${y.toFixed(2)}`; } if (t % 600 === 0) at0.push(y.toFixed(0)); });
    const W = {}, theirs = new Map(); for (const [a, b, f] of lit) { if (a) W[a.id] = (W[a.id] ?? 0) + f(t); if (b) theirs.set(b.id, (theirs.get(b.id) ?? 0) + f(t)); }
    heat.step(step, To, theirs); const n = Math.ceil(step / dt - 1e-9); for (let q = 0; q < n; q++) m.step(step / n, To, W);
  }
  return { worst, when, room, course: at0.join(' ') };
}
const hut = (mat, more = () => []) => (ids) => { const P = V.boxPieces(ids, { w: 6, d: 6, h: 4, mat }); P.push(...more(ids)); return P; };
const hall = (ids, mat = 'brick', more = []) => [...V.boxPieces(ids, { w: 12, d: 12, h: 6, mat }), ...more];
const ON = (kw) => () => kw * 1e3, swap = (type, open) => (P) => P.map((p) => p.type === type ? { ...p, open } : p);
const beside = (ids, a, b, matA, matB) => [...V.boxPieces(ids, { w: a, d: 8, h: 4, mat: matA }), ...V.boxPieces(ids, { i: a, w: b, d: 8, h: 4, mat: matB }).filter((p) => !(p.dir === 'x' && p.i === a))];   // two rooms, the first one's wall between them
const CASES = [
  ['a timber hut, shut', { pieces: hut('timber', (ids) => [V.opening(ids, 'door', 'x', 0, 2, 0, false)]), heat: [[[1, 1, 0], ON(10)]] }],
  ['a brick hut, shut', { pieces: hut('brick', (ids) => [V.opening(ids, 'door', 'x', 0, 2, 0, false)]), heat: [[[1, 1, 0], ON(10)]] }],
  ['a sheet steel hut, shut', { pieces: hut('steel'), heat: [[[1, 1, 0], ON(10)]] }],
  ['an insulated hut, shut', { pieces: hut('panel'), heat: [[[1, 1, 0], ON(10)]] }],
  ['a brick hut, door open', { pieces: hut('brick', (ids) => [V.opening(ids, 'door', 'x', 0, 2, 0)]), heat: [[[1, 1, 0], ON(10)]] }],
  ['a timber hut, one wall vent open', { pieces: hut('timber', (ids) => [V.opening(ids, 'wall_vent', 'y', 2, 0, 1)]), heat: [[[1, 1, 0], ON(10)]] }],
  ['a brick workshop, one bloomery, door and roof vent', { pieces: (ids) => hall(ids, 'brick', [V.opening(ids, 'door', 'y', 5, 0, 0), V.opening(ids, 'roof_vent', 'z', 5, 5, 6)]), heat: [[[1, 1, 0], ON(60)]] }],
  ['a brick workshop, two bloomeries, door and roof vent', { pieces: (ids) => hall(ids, 'brick', [V.opening(ids, 'door', 'y', 5, 0, 0), V.opening(ids, 'roof_vent', 'z', 5, 5, 6)]), heat: [[[1, 1, 0], ON(120)]] }],
  ['a timber workshop, wall vents low and high', { pieces: (ids) => hall(ids, 'timber', [V.opening(ids, 'wall_vent', 'y', 5, 0, 0), V.opening(ids, 'wall_vent', 'y', 5, 12, 5)]), heat: [[[1, 1, 0], ON(60)]] }],
  ['a big door in a timber workshop', { pieces: (ids) => hall(ids, 'timber', [V.opening(ids, 'big_door', 'x', 0, 4, 0)]), heat: [[[1, 1, 0], ON(60)]] }],
  // sixty degrees warmer than outside by the air alone: a tenth too much or too little through an opening shows here, and hardly anywhere else
  ['very warm, an insulated workshop, door and roof vent', { pieces: (ids) => hall(ids, 'panel', [V.opening(ids, 'door', 'y', 5, 0, 0), V.opening(ids, 'roof_vent', 'z', 5, 5, 6)]), heat: [[[1, 1, 0], ON(200)]] }],
  ['very warm, an insulated workshop, a big door', { pieces: (ids) => hall(ids, 'panel', [V.opening(ids, 'big_door', 'x', 0, 4, 0)]), heat: [[[1, 1, 0], ON(300)]] }],
  ['very warm, an insulated hut, one wall vent', { pieces: hut('panel', (ids) => [V.opening(ids, 'wall_vent', 'y', 2, 0, 1)]), heat: [[[1, 1, 0], ON(24)]] }],
  ['two rooms, a shared brick wall', { pieces: (ids) => beside(ids, 8, 6, 'brick', 'timber'), heat: [[[1, 1, 0], ON(30)]] }],
  ['two rooms, a shared sheet steel wall', { pieces: (ids) => beside(ids, 8, 6, 'steel', 'timber'), heat: [[[1, 1, 0], ON(30)]] }],
  ['two rooms, an open door between', { pieces: (ids) => [...beside(ids, 8, 6, 'brick', 'timber'), V.opening(ids, 'door', 'x', 8, 3, 0)], heat: [[[1, 1, 0], ON(30)]] }],
  ['two rooms, a big open door between', { pieces: (ids) => [...beside(ids, 8, 6, 'brick', 'brick'), V.opening(ids, 'big_door', 'x', 8, 2, 0)], heat: [[[1, 1, 0], ON(60)]] }],
  ['two rooms, an open door between and one wall vent', { pieces: (ids) => [...beside(ids, 8, 6, 'brick', 'timber'), V.opening(ids, 'door', 'x', 8, 3, 0), V.opening(ids, 'wall_vent', 'y', 10, 0, 1)], heat: [[[1, 1, 0], ON(40)]] }],
  ['two rooms, door and vent in one of them', { pieces: (ids) => [...beside(ids, 8, 6, 'brick', 'timber'), V.opening(ids, 'door', 'x', 0, 3, 0), V.opening(ids, 'roof_vent', 'z', 2, 2, 4)], heat: [[[1, 1, 0], ON(60)], [[9, 1, 0], ON(10)]] }],
  ['one room above another', { pieces: (ids) => { const P = V.boxPieces(ids, { w: 6, d: 6, h: 3, mat: 'timber' }); for (const p of P) if (p.type === 'roof') p.type = 'floor'; return [...P, ...V.boxPieces(ids, { k: 3, w: 6, d: 6, h: 3, mat: 'brick', floor: null })]; }, heat: [[[1, 1, 0], ON(10)]] }],
  ['the furnace lit and put out, door opened and shut', { pieces: hut('brick', (ids) => [V.opening(ids, 'door', 'x', 0, 2, 0, false)]), heat: [[[1, 1, 0], (t) => t % 800 < 500 ? 2e4 : 0]], then: [[600, swap('door', true)], [900, swap('door', false)], [1500, swap('door', true)]] }],
  ['a wall changed from timber to brick while warm', { pieces: hut('timber'), heat: [[[1, 1, 0], ON(10)]], then: [[700, (P) => P.map((p) => p.type === 'wall' && p.dir === 'x' && p.i === 0 ? { ...p, id: p.id + 500, mat: 'brick' } : p)]] }],
  ['the wall between two rooms taken away while warm', { pieces: (ids) => beside(ids, 8, 6, 'brick', 'brick'), heat: [[[1, 1, 0], ON(30)]], then: [[900, (P) => P.filter((p) => !(p.dir === 'x' && p.i === 8))]] }],
  ['a wall put into a warm room', { pieces: (ids) => beside(ids, 8, 6, 'brick', 'brick').filter((p) => !(p.dir === 'x' && p.i === 8)), heat: [[[1, 1, 0], ON(30)]], then: [[900, (P, ids) => [...P, ...[0, 4].map((a) => ({ id: ids.next++, type: 'wall', mat: 'timber', frame: 1, dir: 'x', i: 8, j: a, k: 0, w: 4, h: 4, open: false, paid: {} }))]]] }],
  ['a roof taken off for a while', { pieces: hut('brick'), heat: [[[1, 1, 0], ON(10)]], then: [[800, (P) => P.filter((p) => p.type !== 'roof')], [1000, (P, ids) => [...P, ...V.boxPieces(ids, { w: 6, d: 6, h: 4, mat: 'brick' }).filter((p) => p.type === 'roof')]]] }],
];
const [HOW, MAKE] = WAYS[M.build ? 1 : 0];
for (const [name, c] of CASES) test(`heat ${HOW}: ${name}, a whole day within 2 °C of my model`, need('rooms', 'heat'), (T) => {
  const r = sideBySide(c, MAKE); T.diagnostic(`largest difference ${r.worst.toFixed(2)} °C, ${r.when} s after the start (${r.room}); mine every 10 min: ${r.course}`);
  assert.ok(r.worst <= 2, `${r.worst.toFixed(2)} °C apart ${r.when} s after the start: ${r.room}`);
});
// Any house, any doors, warm in any room, and four things done to it on the way: a piece less, a piece back, something opened or shut
test(`heat ${HOW}: 80 random houses, each changed four times while warm, within 2 °C`, need('rooms', 'heat'), (T) => {
  const R = V.dice(31), off = []; let worst = 0, seen = 0;
  for (let n = 0; n < 80; n++) {
    let P = randomHouse(R), tries = 0; while (!V.countRooms(P).length && tries++ < 50) P = randomHouse(R); const rooms = V.countRooms(P), gone = []; seen += rooms.length;
    const heat = rooms.filter(() => R.chance(0.7)).map((r) => { const kw = Math.min(20, r.volume * 0.15) * (0.3 + R.next()); return [R.pick(r.cells), (t) => t % 300 < 200 ? kw * 1e3 : kw * 200]; });
    const change = (Q) => { const doors = Q.filter((p) => 'open' in p && V.OPENS[p.type]); if (gone.length && R.chance(0.5)) return [...Q, gone.pop()]; if (doors.length && R.chance(0.6)) { const d = R.pick(doors); return Q.map((p) => p === d ? { ...p, open: !p.open } : p); } const p = R.pick(Q.filter((q) => q.type === 'wall' || q.type === 'roof' || q.type === 'floor')); if (!p) return Q; gone.push(p); return Q.filter((q) => q !== p); };
    const r = sideBySide({ pieces: () => P, heat, from: R.next() * 24, then: [100, 220, 370, 480].map((t) => [t + 0.25 * R.int(0, 40), change]) }, MAKE, { seconds: 600, late: 1 }); worst = Math.max(worst, r.worst); if (r.worst > 2) off.push(`house ${n}, ${r.when} s: ${r.room}`);
  }
  T.diagnostic(`${seen} rooms, largest difference ${worst.toFixed(2)} °C`); assert.deepEqual(off.slice(0, 4), [], `${off.length} of 80`);
});
test('heat: both of the brief\'s tables within 2 °C in the game\'s own code', need('rooms', 'heat'), () => {
  const settled = (P, kw) => { const h = M.heat.createHeat(N), rooms = M.rooms.findRooms(V.standIn(P)); h.rebuild(rooms, -20); for (let i = 0; i < 4 * 9000; i++) h.step(0.25, -20, new Map([[rooms[0].id, kw * 1e3]])); return h.T(rooms[0].id); };
  for (const [mat, shut, open] of [['brick', 17, -8], ['timber', 20, -7], ['steel', -7, -12], ['panel', 146, -5]]) { const ids = { next: 1 }; near(settled(hut(mat)(ids), 10), shut, 2, `${mat} hut, shut`); near(settled(hut(mat, (q) => [V.opening(q, 'door', 'x', 0, 2, 0)])(ids), 10), open, 2, `${mat} hut, door open`); }
  for (const [kw, shut, open] of [[60, 48, -4], [120, 116, 7]]) { const ids = { next: 1 }; near(settled(hall(ids), kw), shut, 2, `workshop, ${kw} kW`); near(settled(hall(ids, 'brick', [V.opening(ids, 'door', 'y', 5, 0, 0), V.opening(ids, 'roof_vent', 'z', 5, 5, 6)]), kw), open, 2, `workshop, ${kw} kW, door and vent`); }
  for (const [mat, open, want] of [['timber', 0, [18, 28, 22]], ['brick', 0, [9, 15, 18]], ['steel', 0, [6, 0, -7]], ['brick', 1, [3, 1, -5]]]) {
    const P = hut(mat, (ids) => open ? [V.opening(ids, 'door', 'x', 0, 2, 0)] : [])({ next: 1 }), h = M.heat.createHeat(N), rooms = M.rooms.findRooms(V.standIn(P)); h.rebuild(rooms, V.outdoors(17));
    for (let s = 0; s <= 4800; s++) { const i = [400, 2000, 4800].indexOf(s); if (i >= 0) near(h.T(rooms[0].id), want[i], 2, `${mat}${open ? ', door open' : ''}, ${s / 4} s after 17:00`); h.step(0.25, V.outdoors(V.hourAt(s / 4, 17)), new Map([[rooms[0].id, 1e4]])); }
  }
});

// ---- mass: somebody who does anything, in any order, for two game days; every kilogram counted after each thing he does ----
const KG = Object.fromEntries(Object.entries(N.ITEMS).map(([k, v]) => [k, v.kg])), FIELD = [['timber', -30, 12], ['clay', 26, -30], ['limestone', 40, 22], ['copper', -24, -36], ['rubiginite', 8, 48]];
const PLACE = { deposits: FIELD.map(([resource, x, y], n) => ({ id: `${resource}1`, resource, x, y, radius_m: 9, depth_m: 4, grade: 0.7, kind: 'rich', region: 'valley' })), start: { x: 0, y: 0 }, sites: [{ id: 'station', name: 'Field station', x: 0, y: 0, z: 100, flat_m: [60, 60] }], id: 'f' };
function world(seed, G = null, land = V.flatLand(100, { L: PLACE })) {
  G ??= M.saves.newGame(N, { station: { x: 0, y: 0, z: 100 }, seed, land, layout: PLACE }); let sim = null;
  const build = M.build.createBuild(G, N, land, { pay: (...a) => sim.pay(...a), give: (...a) => sim.give(...a) }); sim = M.sim.createSim({ G, N, build, rooms: M.rooms, heat: M.heat, outdoors: V.outdoors, land, deposits: PLACE.deposits }); return { G, build, sim, land, tool: M.tool?.createTool({ G, N, build, sim, land }) ?? null };
}
const down = { x: 0, y: 0, z: -1 };
function wander(seed, days, { again = false, stock = {} } = {}) {
  const R = V.dice(seed), did = {}, wrong = [], made = {}, watch = () => { w.sim.on('made', (e) => { made[e.item] = (made[e.item] ?? 0) + 1; }); }; let w = world(seed); Object.assign(w.G.stores[0].goods, stock); watch(); let mornings = 0, came = 0, last = V.kilograms(w.G, KG, N.RECIPES).all, order = w.G.orders.at; const first = last, side = M.goods?.mass ? M.goods.mass(w.G, N) : 0;
  const tick = (what, may = 0) => {                                    // may: how much could have come out of the ground in this
    const now = V.kilograms(w.G, KG, N.RECIPES), d = now.all - last, over = w.G.nights.filter((q) => q.result).length; if (over > mornings) { may += (over - mornings) * Object.entries(N.MORNING ?? {}).reduce((s, [k, n]) => s + n * KG[k], 0); mornings = over; } did[what] = (did[what] ?? 0) + 1; for (const o of N.ORDERS.slice(order, w.G.orders.at)) if (w.G.orders.done.some((q) => q.id === o.id && q.met !== false)) may += Object.entries(o.gift?.store ?? {}).reduce((s, [k, n]) => s + n * KG[k], 0);
    if (w.G.orders.at !== order) { if (Math.abs(d - may) > 1e-6) wrong.push(`${what}, an order met: ${d.toFixed(6)} kg more, its thanks weigh ${may}`); } else if (d < -1e-6 || d > may + 1e-6) wrong.push(`${what} at ${w.G.t.toFixed(1)} s: ${d.toFixed(6)} kg ${d < 0 ? 'lost' : 'made'}${may ? `, at most ${may} could be dug` : ''}`); order = w.G.orders.at; came += d; last = now.all;
    if (M.goods?.mass) { const s = M.goods.mass(w.G, N); if (Math.abs(s - side) > 1e-6) wrong.push(`${what}: its own sum moved by ${(s - side).toFixed(6)} kg`); }
  };
  const id = (list) => list.length ? R.pick(list).id : null, spot = () => ({ x: R.int(-22, 22) + 0.5, y: R.int(-22, 22) + 0.5, z: 100 }), mats = ['timber', 'timber', 'brick'];
  const deeds = {
    dig() { const d = R.pick(PLACE.deposits), look = w.sim.ray({ x: d.x + R.next() * 4 - 2, y: d.y + R.next() * 4 - 2, z: 101.7 }, down, 5) ?? { kind: 'deposit', id: d.id, item: d.resource, x: d.x, y: d.y, z: 100, dist: 2 }, key = R.pick(['e', 'q', undefined]), s = R.next() * 17, had = w.G.heaps.find((h) => look.kind === 'heap' && h.id === look.id)?.n ?? 0; for (let t = 0; t < s; t += 0.1) w.sim.hold(look, 0.1, key); tick(`hold ${key ?? 'E'} at a ${look.kind}`, key === 'q' ? N.HAND.heap_kg / N.HAND.heap_s * (s + 1) : look.kind === 'deposit' || had < N.HAND.pack_kg ? N.HAND.pack_kg / N.HAND.fill_s * (s + 0.5) : 0); },
    heap() { const h = w.G.heaps.length && R.pick(w.G.heaps); if (!h) return; const look = { kind: 'heap', id: h.id, item: h.item, x: h.x, y: h.y, z: 100, dist: 2 }; if (R.chance(0.5)) { w.sim.use(look); tick('use a heap'); } else { for (let t = R.next() * 60; t > 0; t--) w.sim.hold(look, 0.1); tick('hold E at a heap', h.n > 0 ? 0 : N.HAND.pack_kg); } },
    store() { const s = R.pick(w.G.stores), look = { kind: 'store', id: s.id, x: s.i + s.w / 2, y: s.j + s.d / 2, z: s.z + 1, dist: 2 }; if (R.chance(0.6)) { w.sim.use(look); tick('use a store'); } else { const key = R.pick(['e', 'q', undefined]); for (let t = R.next() * 60; t > 0; t--) w.sim.hold(look, 0.1, key); tick(`hold ${key ?? 'E'} at a store`); } },
    build() { const type = R.pick(['foundation', 'foundation', 'wall', 'wall', 'wall', 'floor', 'roof', 'door', 'big_door', 'roof_vent', 'wall_vent', 'stairs']), a = spot(), b = R.chance(0.6) ? { x: a.x + R.int(-8, 8), y: a.y + (R.chance(0.5) ? 0 : R.int(-8, 8)), z: 100 } : a, p = w.G.pieces.length && !['foundation'].includes(type) ? R.pick(w.G.pieces) : null; if (p) { a.x = p.i + 0.5; a.y = p.j + 0.5; b.x = a.x + (R.chance(0.5) ? R.int(-8, 8) : 0); b.y = a.y + R.int(-8, 8); a.z = b.z = 100.3 + R.next() * 3; } const plan = w.build.plan(type, a, b, { mat: R.pick(mats), height: R.pick(N.PIECES.wall.heights), turn: R.int(0, 3), lift: R.int(0, 2) }); if (plan?.ok) { w.build.place(plan); tick(`build a ${type}`); } else { did[`no ${type}`] = (did[`no ${type}`] ?? 0) + 1; tick('a plan that can\'t be'); } },
    machine() { const kind = R.pick([...Object.keys(N.MACHINES), 'store', 'belt', 'belt', 'belt']), h = w.G.heaps.length && R.pick(w.G.heaps), s = R.pick(w.G.stores), a = kind === 'belt' && h ? { x: h.x, y: h.y, z: 100 } : spot(), b = kind === 'belt' ? { x: s.i + 1, y: s.j + 1, z: 100 } : a, plan = w.build.plan(kind, a, b, { turn: R.int(0, 3), lift: 0, height: 4, mat: 'timber' }); if (plan?.ok) { w.sim.place(plan); tick(`set up a ${kind}`); } else did[`no ${kind}`] = (did[`no ${kind}`] ?? 0) + 1; },
    remove() { const p = id(w.G.pieces); if (p) { w.build.remove(p); tick('take down a piece'); } }, undo() { w.build.undo(); tick('undo'); }, down() { const m = id([...w.G.machines, ...w.G.stores.filter((s) => !s.home), ...w.G.belts]); if (m) { w.sim.takeDown(m); tick('take down a machine, store or belt'); } },
    recipe() { const m = w.G.machines.length && R.pick(w.G.machines); if (m) { w.sim.setRecipe(m.id, R.pick([null, ...N.MACHINES[m.kind].recipes])); tick('choose a recipe'); } }, off() { const m = id(w.G.machines); if (m) { w.sim.switch(m); tick('switch'); } },
    open() { const p = w.G.pieces.filter((q) => ['door', 'big_door', 'roof_vent', 'wall_vent'].includes(q.type)); if (p.length) { const q = R.pick(p); w.build.setOpen(q.id, !q.open); tick('open or shut'); } },
    use() { const a = spot(), look = w.sim.ray({ ...a, z: 101.7 }, down, 5); if (look) { w.sim.use(look); tick(`use a ${look.kind}`); } },
    // with the tool in hand, as the player does it: pick something, look somewhere, click, look elsewhere, click
    click() {
      const { tool, G } = w, any = () => { const p = G.pieces.length && R.chance(0.7) ? R.pick(G.pieces) : null, f = p && G.frames.find((q) => q.id === p.frame); return p ? { x: p.i + R.next() * p.w, y: p.j + R.next() * p.h, z: f.z + p.k + (p.dir === 'z' ? 0 : R.next() * p.h) } : spot(); }, a = any(), eye = { x: a.x + R.int(-9, 9) + 0.3, y: a.y + R.int(-9, 9) + 0.4, z: w.land.height(a.x, a.y) + 1.7 }, aim = (q) => { const d = [q.x - eye.x, q.y - eye.y, q.z - eye.z], l = Math.hypot(...d) || 1; tool.aim(eye, { x: d[0] / l, y: d[1] / l, z: d[2] / l }); };
      if (R.chance(0.2)) { tool.pick(null); tool.take(); aim(a); tool.click(); tick('take down with the tool'); if (tool.taking) tool.take(); return; }
      const id = R.pick(tool.list()).id, n = G.pieces.length + G.machines.length + G.stores.length + G.belts.length; tool.pick(id); if (R.chance(0.3)) tool.nextMat(); if (R.chance(0.3)) tool.turn(); if (R.chance(0.3)) tool.lift(1); aim(a); tool.click(); tick('one click'); const b = R.chance(0.5) ? any() : { x: a.x + R.int(-12, 12), y: a.y + R.int(-12, 12), z: a.z }; aim(b); tool.click(); tick(G.pieces.length + G.machines.length + G.stores.length + G.belts.length > n ? 'built with clicks' : 'two clicks for nothing'); if (R.chance(0.5)) { w.build.undo(); tick('undo what was clicked'); } tool.cancel(); tool.pick(null);
    },
    save() { const text = M.saves.save(w.G, w.sim), G = M.saves.load(text); assert.ok(G, 'a save opens again'); w = world(seed, G); watch(); tick('save and open'); },
  };
  const bag = ['dig', 'dig', 'dig', 'store', 'store', 'store', 'heap', 'build', 'build', 'build', 'build', 'machine', 'machine', 'machine', 'remove', 'undo', 'down', 'recipe', 'recipe', 'off', 'open', 'use', ...(w.tool ? ['click', 'click', 'click', 'click'] : []), ...(again ? ['save'] : [])];
  while (w.G.t < days * N.CLOCK.day_s) { const what = R.pick(bag); try { deeds[what](); } catch (e) { wrong.push(`${what} at ${w.G.t.toFixed(1)} s threw ${e.stack.split('\n').slice(0, 3).join(' | ')}`); if (wrong.length > 20) break; } if (R.chance(0.7)) { if (R.chance(0.1)) w.G.rate = R.pick([1, 8]); w.sim.advance(R.next() * 12); tick('wait'); } }
  return { did, wrong, came, first, last, made, G: w.G };
}
test('mass: two game days of building, digging, carrying, running and taking down lose and make nothing', need('build', 'rooms', 'heat', 'goods', 'sim', 'saves'), (T) => {
  const all = {}, RICH = { timber: 6000, brick: 600, quicklime: 600, clay: 900, limestone: 500, copper: 200, crushed: 900, charcoal: 900, rubiginite: 900, bloom: 5, bar: 20, plate: 150, rod: 300, wire: 60, soft_copper: 10, frame: 25, coil: 20 };
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const r = wander(seed, 2, { again: seed % 2 === 0, stock: seed > 2 ? RICH : {} }); for (const [k, n] of [...Object.entries(r.made), ...Object.entries(r.did)]) all[k] = (all[k] ?? 0) + n; T.diagnostic(`${seed}: ${r.first.toFixed(1)} kg at first, ${r.came.toFixed(1)} came, ${r.last.toFixed(1)} at the end; made ${JSON.stringify(r.made)}; ${r.G.air_kg.toFixed(1)} kg up the flues; ${Object.entries(r.did).map(([k, n]) => `${k} ${n}`).join(', ')}`); assert.deepEqual(r.wrong.slice(0, 5), [], `seed ${seed}: ${r.wrong.length} times`); near(r.G.dug_kg ?? r.came, r.came, 1e-6, 'what the game says was dug or sent');
  }
  for (const k of ['bloom', 'bar', 'plate', 'frame', 'crushed', 'charcoal', 'set up a belt', 'set up a store', 'take down a piece', 'undo', 'save and open']) assert.ok(all[k] > 0, `${k}: never happened, so nothing is said about it`);
});

// ---- the whole game against my model: a workshop runs for a day and more, its warmth by what its machines give off ----
// goods: the store starts full, so that the machines have work all the time. machines: [kind, i, j, recipe]. air: what I expect of each
function runGame({ machines, pieces, stock, seconds, open = [] }) {
  const land = V.flatLand(100, { L: PLACE }), G = M.saves.newGame(N, { station: { x: 0, y: 0, z: 100 }, seed: 1, land, layout: PLACE }); G.frames.push({ id: 900, z: 100 }); G.era = 3; Object.assign(G.stores[0].goods, stock); G.next = 5000;
  G.pieces.push(...pieces({ next: 1000 }).map((p) => ({ ...p, frame: 900 }))); for (const [kind, i, j, recipe = null] of machines) { const [w, d, h] = N.MACHINES[kind].size; G.machines.push({ id: G.next++, kind, i, j, z: 100, turn: 0, w, d, h, on: true, recipe, doing: null, left: 0, off: false, v: 0, why: null, temp: 0, burnt: 0, no: 1 + G.machines.filter((m) => m.kind === kind).length, paid: null, slow: 0 }); }
  const { sim, build } = world(1, G, land), mine = V.countRooms(G.pieces), m = V.createModel(mine, V.outdoors(16.5)), dt = V.stepFor(mine), n = Math.ceil(0.25 / dt - 1e-9), out = { worst: 0, speed: 0, wrong: [], nights: [], G, sim, course: [] }, stopped = {}; let night = null, later = [...open], own = mine;
  const roomOf = (q) => own.find((r) => r.cells.some((c) => c[0] === q.i && c[1] === q.j && c[2] === 0));
  for (let s = 1; s <= seconds * 4; s++) {
    if (later.length && G.t >= later[0][0]) { const [, id, how] = later.shift(); build.setOpen(id, how); own = V.countRooms(G.pieces); m.change(own, V.outdoors(V.hourAt(s / 4, 16.5))); }
    const To = V.outdoors(V.hourAt(s / 4, 16.5)), air = new Map(G.machines.map((q) => { const r = roomOf(q); return [q.id, r ? m.T(r.id) : To]; })); sim.advance(0.25); G.rate = 1; const W = {};
    for (const q of G.machines) {                                      // its speed must follow the air round it, and its warmth must reach its room
      const T = air.get(q.id), K = N.MACHINES[q.kind], busy = !['goods', 'fuel', 'no store', 'switched off'].includes(q.why), rule = K.hardy ? { v: 1, stopped: false } : V.speedAt(T, stopped[q.id]); stopped[q.id] = rule.stopped; if (busy && Math.abs(q.v - rule.v) > out.speed) { out.speed = Math.abs(q.v - rule.v); out.when = `${K.name} at ${s / 4} s: ${q.v.toFixed(3)}, mine ${rule.v.toFixed(3)} at ${T.toFixed(2)} °C`; }
      const r = roomOf(q); if (r) W[r.id] = (W[r.id] ?? 0) + K.heat_kw * 1e3 * q.v; q.busy = busy;
    }
    for (let q = 0; q < n; q++) m.step(0.25 / n, To, W);
    for (const r of own) { const [i, j, k] = r.cells[0], x = sim.tempAt(i + 0.5, j + 0.5, 100 + k + 0.5), y = m.T(r.id); if (Math.abs(x - y) > out.worst) { out.worst = Math.abs(x - y); out.at = `${s / 4} s: ${x.toFixed(2)}, mine ${y.toFixed(2)}`; } if (s % 2400 === 0) out.course.push(y.toFixed(0)); }
    // my own judge of the night: iron for so much of it, and the slowest 2.5 s of any machine that had work
    const h = V.hourAt(s / 4, 16.5), from = 100, at = (s / 4 - from) % 2400; if (s / 4 > from && at > 0 && at <= 1400) { night ??= { iron: 0, slow: 1, sums: {} }; if (G.machines.some((q) => q.kind === 'bloomery' && q.v > 0)) night.iron += 0.25; for (const q of G.machines) { const u = night.sums[q.id] ??= [0, 0]; if (q.busy) { u[0] += q.v; u[1]++; } if (at % 2.5 === 0) { if (u[1]) night.slow = Math.min(night.slow, u[0] / u[1]); night.sums[q.id] = [0, 0]; } } if (at === 1400) { out.nights.push({ iron: night.iron / 1400, slow: night.slow, pass: night.iron / 1400 >= N.TEST.iron_share && night.slow >= N.TEST.speed }); night = null; } }
  }
  return out;
}
const PLENTY = { timber: 9000, charcoal: 9000, crushed: 9000, rubiginite: 9000, brick: 100, bloom: 300, bar: 300, plate: 900, rod: 900, wire: 900, soft_copper: 100 }, SHOP = [['bloomery', 12, 2, 'bloom'], ['press', 16, 2], ['assembler', 12, 8, 'frame'], ['crusher', 16, 8, 'crushed']];
const shop = (mat, more = () => []) => (ids) => [...V.boxPieces(ids, { i: 10, j: 0, w: 12, d: 12, h: 6, mat }), ...more(ids)];
for (const [name, c] of [
  ['machines out in the open', { machines: SHOP, pieces: () => [], stock: PLENTY, seconds: 1700 }],
  ['a timber workshop, shut', { machines: SHOP, pieces: shop('timber'), stock: PLENTY, seconds: 1700 }],
  ['a brick workshop with two bloomeries, a stove and a kiln, then door and vent opened', { machines: [...SHOP, ['bloomery', 19, 2, 'bloom'], ['stove', 11, 11], ['kiln', 18, 6, 'bricks']], pieces: shop('brick', (ids) => [V.opening(ids, 'door', 'y', 15, 0, 0, false), V.opening(ids, 'roof_vent', 'z', 15, 5, 6, false)]), stock: { ...PLENTY, clay: 9000 }, seconds: 2600, open: [[1900, 1072, true], [1901, 1073, true]] }],
  ['a small tight timber box with a bloomery, too hot', { machines: [['bloomery', 11, 1, 'bloom'], ['press', 14, 1], ['assembler', 11, 4, 'frame']], pieces: (ids) => V.boxPieces(ids, { i: 10, j: 0, w: 7, d: 7, h: 4, mat: 'timber' }), stock: PLENTY, seconds: 2400 }],
]) test(`the whole game: ${name}: warmth within 2 °C of my model, speeds by the rule, the night judged as I judge it`, need('build', 'rooms', 'heat', 'goods', 'sim', 'saves'), (T) => {
  const r = runGame(c), theirs = r.G.nights.filter((n) => n.result).map((n) => n.result); T.diagnostic(`${r.worst.toFixed(2)} °C apart at most (${r.at}), speeds ${r.speed.toFixed(3)} (${r.when}); mine every 10 min ${r.course.join(' ')}; nights ${JSON.stringify(r.nights)}, theirs ${JSON.stringify(theirs)}`);
  assert.ok(r.worst <= 2, r.at); assert.ok(r.speed <= 0.1, r.when); assert.equal(theirs.length, r.nights.length); r.nights.forEach((n, i) => { assert.equal(theirs[i].pass, n.pass, `night ${i + 1}: ${theirs[i].why}`); near(theirs[i].iron, n.iron, 0.01, 'iron'); near(theirs[i].slowest, n.slow, 0.08, 'slowest'); });
});

// ---- what stands where: somebody who only uses the tool and undo must never end up with things inside each other, or with a step that can't be undone ----
function clashes(G) {
  const out = [], z = new Map(G.frames.map((f) => [f.id, f.z])), things = [...G.machines, ...G.stores], name = (q) => `${q.kind ?? q.name ?? q.type} ${q.id}`, cross = (a0, a1, b0, b1) => a0 < b1 - 0.06 && b0 < a1 - 0.06;
  things.forEach((a, n) => { for (const b of things.slice(n + 1)) if (cross(a.i, a.i + a.w, b.i, b.i + b.w) && cross(a.j, a.j + a.d, b.j, b.j + b.d) && cross(a.z, a.z + a.h, b.z, b.z + b.h)) out.push(`${name(a)} stands in ${name(b)}`); });
  const lies = new Map();
  for (const p of G.pieces) {
    if (!z.has(p.frame)) out.push(`${name(p)} has no frame`); if (p.type === 'stairs') continue; const k0 = z.get(p.frame) + p.k;
    if (!V.OPENS[p.type]) for (const f of V.facesOfPiece(p)) { const key = `${p.frame} ${f}`; if (lies.has(key)) out.push(`${name(p)} and ${lies.get(key)} are one on the other`); lies.set(key, name(p)); }
    for (const m of things) if (p.dir === 'z' ? k0 > m.z + 0.1 && k0 < m.z + m.h - 0.1 && cross(p.i, p.i + p.w, m.i, m.i + m.w) && cross(p.j, p.j + p.h, m.j, m.j + m.d) : cross(k0, k0 + p.h, m.z, m.z + m.h) && (p.dir === 'x' ? p.i > m.i && p.i < m.i + m.w && cross(p.j, p.j + p.w, m.j, m.j + m.d) : p.j > m.j && p.j < m.j + m.d && cross(p.i, p.i + p.w, m.i, m.i + m.w))) out.push(`${name(p)} runs through ${name(m)}`);
  }
  for (const p of G.pieces) if (V.OPENS[p.type]) for (const f of V.facesOfPiece(p)) if (!lies.has(`${p.frame} ${f}`)) { out.push(`${name(p)} hangs in the air`); break; }
  return out;
}
// every single thing there is, by name: what lies in stores, pack and heaps, what was paid for what stands, a batch as the goods it was, machines in or out of their crates
function wares(G) {
  const all = {}, put = (o) => { for (const k in o ?? {}) all[k] = (all[k] ?? 0) + o[k]; };
  for (const q of G.stores) { put(q.goods); put(q.paid); } if (G.pack.item) put({ [G.pack.item]: G.pack.n }); for (const h of G.heaps) put({ [h.item]: h.n }); for (const q of [...G.pieces, ...G.belts]) put(q.paid);
  for (const m of G.machines) { put(m.paid ?? { [`${m.kind} from a crate`]: 1 }); if (m.doing) put(N.RECIPES[m.doing].in); } for (const k in G.crates) put({ [`${k} from a crate`]: G.crates[k] }); return all;
}
const unlike = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) > 1e-6).map((k) => `${k} ${a[k] ?? 0} → ${b[k] ?? 0}`).join(', ');
test('building by clicks and undo: nothing ever stands in anything else, nothing is won or lost, and undo never gets stuck', need('build', 'tool', 'rooms', 'heat', 'goods', 'sim', 'saves'), (T) => {
  const wrong = [], did = {}; let left = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const R = V.dice(500 + seed), w = world(seed), { G, tool, build, sim } = w; Object.assign(G.stores[0].goods, { timber: 9e4, brick: 9e3, quicklime: 9e3, clay: 9e3, rod: 9e3, plate: 9e3, frame: 900, coil: 900 }); G.heaps.push({ id: G.next++, item: 'clay', x: 24, y: -20, n: 100 }); const row = [];
    const any = () => { const things = [...G.machines, ...G.stores.slice(1)], p = R.chance(0.75) && G.pieces.length ? R.pick(G.pieces) : null, m = !p && things.length && R.chance(0.6) ? R.pick(things) : null, z = p && G.frames.find((q) => q.id === p.frame).z + p.k; return p ? { x: p.i + (p.dir === 'x' ? 0 : R.next() * p.w), y: p.j + (p.dir === 'y' ? 0 : R.next() * (p.dir === 'z' ? p.h : p.w)), z: z + (p.dir === 'z' ? 0 : R.next() * p.h) } : m ? { x: m.i + m.w / 2, y: m.j + m.d / 2, z: m.z + m.h / 2 } : { x: 9 + R.next() * 16, y: -8 + R.next() * 16, z: 100 }; };
    const act = (what, f) => { const before = clashes(G).length, had = wares(G), said = f(); row.push(`${what}${said ? ` (${said})` : ''}`); did[what] = (did[what] ?? 0) + 1; const c = clashes(G); if (c.length > before) wrong.push(`seed ${seed}: ${c[0]} after ${row.slice(-7).join(', ')}`); const u = unlike(had, wares(G)); if (u) wrong.push(`seed ${seed}: ${row.slice(-3).join(', ')} changed the goods: ${u}`); };
    const aim = (q) => { const eye = { x: q.x + R.int(-8, 8) + 0.3, y: q.y + R.int(-8, 8) + 0.4, z: 101.7 + R.int(0, 6) }, d = [q.x - eye.x, q.y - eye.y, q.z - eye.z], l = Math.hypot(...d) || 1; tool.aim(eye, { x: d[0] / l, y: d[1] / l, z: d[2] / l }); };
    for (let n = 0; n < 160 && wrong.length < 12; n++) {
      if (n < 1 || R.chance(0.62)) { const id = n < 1 ? 'foundation' : R.pick(['foundation', 'wall', 'wall', 'wall', 'roof', 'floor', 'door', 'big_door', 'roof_vent', 'wall_vent', 'stairs', 'store', 'belt', ...Object.keys(N.MACHINES)]); act(`${id}`, () => { tool.pick(id); if (R.chance(0.3)) tool.turn(); if (R.chance(0.2)) tool.lift(R.pick([1, -1])); const a = any(), had = G.next; aim(a); tool.click(); aim(R.chance(0.5) ? any() : { ...a, x: a.x + R.int(-9, 9), y: a.y + R.int(-9, 9) }); tool.click(); tool.pick(null); return G.next > had ? 'built' : 'no'; }); }
      else if (R.chance(0.5)) act('take down', () => { tool.pick(null); if (!tool.taking) tool.take(); aim(any()); const s = tool.ghost?.text; tool.click(); tool.take(); return s; }); else act('undo', () => build.undo());
      if (n % 10 === 0) sim.advance(0.5);
    }
    for (let n = 0; n < 60 && G.undo.length; n++) act('undo', () => build.undo()); left += G.undo.length;
  }
  T.diagnostic(Object.entries(did).map(([k, n]) => `${k} ${n}`).join(', ')); assert.deepEqual(wrong.slice(0, 5), [], `${wrong.length} times`); assert.equal(left, 0, `${left} steps can't be undone`);
});
test('undo after a machine was set, taken down, and another set in its place and taken down: one machine there at most', need('build', 'tool', 'rooms', 'heat', 'goods', 'sim', 'saves'), () => {
  const { G, tool, build } = world(1), eye = { x: 12, y: -10, z: 103 }; Object.assign(G.stores[0].goods, { timber: 900, brick: 900, clay: 900, rod: 90, plate: 90, frame: 90 });
  const aim = (x, y, z) => { const d = [x - eye.x, y - eye.y, z - eye.z], l = Math.hypot(...d); tool.aim(eye, { x: d[0] / l, y: d[1] / l, z: d[2] / l }); }, row = [];
  for (const kind of ['kiln', 'press']) { tool.pick(kind); aim(12, 1, 100); tool.click(); assert.equal(G.machines.length, 1, `${kind} set`); const m = G.machines[0]; tool.pick(null); tool.take(); aim(m.i + m.w / 2, m.j + m.d / 2, m.z + 1); tool.click(); tool.take(); assert.equal(G.machines.length, 0, `${kind} taken down`); }
  for (let n = 0; n < 4; n++) { row.push(build.undo()); assert.deepEqual(clashes(G), [], `after undo: ${row.join(', ')}`); } assert.equal(G.machines.length, 0, `everything undone: ${row.join(', ')}`);
});

// ---- where is the hole: whoever fills every gap the game names must end up in a closed room ----
test('findHole: filling what it names closes the box, every gap it names is one, and a single gap is always named', need('rooms'), (T) => {
  const R = V.dice(8), n = { closed: 0, silent: 0 }, wrong = [];
  for (let c = 0; c < 500; c++) {
    const w = R.int(3, 9), d = R.int(3, 9), h = R.int(2, 5), ids = { next: 1 }, whole = V.boxPieces(ids, { w, d, h, cut: R.int(1, 4) }), gone = [], at = [w - 0.5, d - 0.5, 100.3], shut = (Q) => V.countRooms(Q).some((r) => r.cells.some((q) => q[0] === w - 1 && q[1] === d - 1 && q[2] === 0));
    if (w > 4 && R.chance(0.4)) for (let j = 0; j < d; j++) for (let k = 0; k < h; k++) whole.push({ id: ids.next++, type: 'wall', mat: 'brick', frame: 1, dir: 'x', i: 2, j, k, w: 1, h: 1, open: false, paid: {} });
    let Q = [...whole], end = null; for (let s = R.int(1, 3); s > 0; s--) gone.push(...Q.splice(R.int(0, Q.length - 1), 1)); if (shut(Q)) continue;
    const name = `${w} × ${d} × ${h} m without ${gone.map((p) => `${p.type} ${p.dir} ${p.i},${p.j},${p.k} ${p.w}×${p.h}`).join(' and ')}`;
    for (let s = 0; s < 12 && !end; s++) {
      if (shut(Q)) { end = 'closed'; break; } const o = M.rooms.findHole(V.standIn(Q), ...at); if (!o) { end = s || gone.length === 1 ? `nothing named after ${s}` : 'silent'; break; }
      const dir = /west|east/.test(o.text) ? 'x' : /south|north/.test(o.text) ? 'y' : 'z', a = (dir === 'x' ? o.y : o.x) - o.w / 2, b = (dir === 'z' ? o.y : o.z - 100) - o.h / 2, faces = V.facesOf(Q), put = [];
      for (let u = 0; u < o.w; u++) for (let v = 0; v < o.h; v++) put.push({ id: ids.next++, type: dir === 'z' ? 'roof' : 'wall', mat: 'brick', frame: 1, dir, i: dir === 'x' ? o.x : a + u, j: dir === 'x' ? a + u : dir === 'y' ? o.y : b + v, k: dir === 'z' ? o.z - 100 : b + v, w: 1, h: 1, open: false, paid: {} });
      if (put.some((p) => V.facesOfPiece(p).some(([e, i, j, k]) => faces.has(V.faceKey(1, e, i, j, k))))) end = `no gap there: ${o.text}`; Q = [...Q, ...put];
    }
    if (end === 'closed') n.closed++; else if (end === 'silent') n.silent++; else wrong.push(`${name}: ${end ?? 'never closed'}`);
  }
  T.diagnostic(`${n.closed} closed by its hints; ${n.silent} with two or three large gaps where it names none`); assert.deepEqual(wrong.slice(0, 5), [], `${wrong.length} boxes`); assert.ok(n.closed > 9 * n.silent, 'it names a gap nearly always');
});

// ---- one game, whatever the frames, the speed and the saves ----
test('the same game comes out at 60 frames a second, uneven ones, eight times the speed and after saves on the way', need('build', 'rooms', 'heat', 'goods', 'sim', 'saves'), () => {
  const begin = () => { const G = M.saves.newGame(N, { station: { x: 0, y: 0, z: 100 }, seed: 1 }), ids = { next: 1000 }; G.frames.push({ id: 900, z: 100 }); Object.assign(G.stores[0].goods, PLENTY); G.pieces.push(...V.boxPieces(ids, { i: 10, j: 0, w: 12, d: 12, h: 6, mat: 'timber', frame: 900 }), V.opening(ids, 'door', 'y', 15, 0, 0, false, 900)); G.next = 5000; for (const [kind, i, j, recipe = null] of SHOP) { const [w, d, h] = N.MACHINES[kind].size; G.machines.push({ id: G.next++, kind, i, j, z: 100, turn: 0, w, d, h, on: true, recipe, doing: null, left: 0, off: false, v: 0, why: null, temp: 0, burnt: 0, no: 1, paid: null, slow: 0 }); } return G; };
  const play = (frames, { rate = 1, saves = [] } = {}) => {
    let w = world(1, begin()), n = 0, stops = [700, ...saves, 2500].sort((a, b) => a - b);
    for (const stop of stops) { while (w.G.t < stop) { w.G.rate = rate; w.sim.advance(Math.min(frames[n++ % frames.length], Math.max(stop - w.G.t, 0.25) / rate)); } if (stop === 700) w.build.setOpen(w.G.pieces.find((p) => p.type === 'door').id, true); if (saves.includes(stop)) { const G = M.saves.load(M.saves.save(w.G, w.sim)); assert.ok(G, 'it opens again'); w = world(1, G); } }
    return { ...JSON.parse(M.saves.save(w.G, w.sim)), rate: 1 };
  };
  const a = play([0.25]); assert.ok(a.stores[0].goods.frame > 0 || a.stores[0].goods.bloom !== PLENTY.bloom, 'something was made');
  for (const [name, frames, o] of [['60 frames a second', [1 / 60]], ['uneven frames', [0.016, 0.031, 0.1, 0.4, 0.007]], ['rate 8', [1 / 60], { rate: 8 }], ['rate 8 with slow frames', [0.1, 0.05], { rate: 8 }], ['saves at 333, 1111 and 2222 s', [0.25], { saves: [333, 1111, 2222] }]]) assert.deepEqual(play(frames, o), a, name);
});

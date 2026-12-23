// node --test tests/play-build.test.mjs: pieces, faces, costs, undo, what stops a ray and what stops a body.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/play/numbers.js';
import { createBuild, eachFace, cut, faceKey, span } from '../src/play/build.js';
import { findRooms } from '../src/play/rooms.js';
import { createBody } from '../src/walk/body.js';
import { hash } from '../src/gen/noise.js';

// ---- made land ----
// Everything src/walk/body.js reads of the land, for a surface given as a function. Water: none.
function made(height, n = 2017, step = 4) {
  const HALF = (n - 1) * step / 2, top = new Float32Array(n * n); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) top[r * n + c] = height(c * step - HALF, HALF - r * step);
  const slope = (x, y) => { const e = 0.5, gx = (height(x + e, y) - height(x - e, y)) / (2 * e), gy = (height(x, y + e) - height(x, y - e)) / (2 * e); return { x: gx, y: gy, tan: Math.hypot(gx, gy) }; };
  return { n, step, top, W: { waterKind: new Uint8Array(n * n), waterLevel: new Float32Array(n * n), frozen: new Uint8Array(n * n) }, height, base: height, detail: () => 0, slope, ground: (x, y) => (slope(x, y).tan > Math.tan(35 * Math.PI / 180) ? 1 : 0), water: () => null, inside: (x, y, m = 0) => Math.abs(x) <= HALF - m && Math.abs(y) <= HALF - m };
}
const flat = made(() => 100);
const state = (more = {}) => ({ next: 1, era: 1, frames: [], pieces: [], machines: [], stores: [], heaps: [], belts: [], crates: {}, undo: [], ...more });
const P = (x, y, z = 100) => ({ x, y, z });
// Stores that pay, as goods.js does it, simplified: one store
function shop(goods, land = flat, more = {}) {
  const G = state({ stores: [{ id: 900, i: -6, j: 0, z: 100, turn: 0, w: 2, d: 2, h: 2, home: true, goods: { ...goods } }], next: 901, ...more }), s = G.stores[0], log = [];
  const pay = (x, y, cost) => { log.push([x, y]); for (const k in cost) if ((s.goods[k] ?? 0) < cost[k]) return false; for (const k in cost) s.goods[k] -= cost[k]; return true; }, give = (x, y, more_) => { for (const k in more_) s.goods[k] = (s.goods[k] ?? 0) + more_[k]; };
  return { G, s, log, build: createBuild(G, N, land, { pay, give }) };
}
function hut(build, x, y, w, h, up, { mat = 'timber', door = null, roof = true, z = 100 } = {}) {
  assert.ok(build.place(build.plan('foundation', P(x, y, z), P(x + w, y + h, z))).length); const top = build.frames.at(-1).z;
  assert.ok(build.place(build.plan('wall', P(x, y, top), P(x + w, y + h, top), { mat, height: up })).length); if (roof) assert.ok(build.place(build.plan('roof', P(x, y, top + up), P(x + w, y + h, top + up), { mat })).length);
  if (door) assert.ok(build.place(build.plan('door', P(...door, top + 1))).length, 'the door'); return top;
}
// The faces worked out afresh from the pieces: openings win, else the last piece laid there
function facesOf(G) { const out = new Map(); for (const open of [false, true]) for (const p of G.pieces) if (['door', 'big_door', 'roof_vent', 'wall_vent'].includes(p.type) === open) eachFace(p, (i, j, k) => out.set(faceKey(p.frame, p.dir, i, j, k), p.id)); return out; }
function checkFaces(build) {
  const want = facesOf(build.G); assert.equal(build.faces.size, want.size, 'as many faces as the pieces cover');
  for (const [key, id] of want) { const e = build.faces.get(key), p = build.G.pieces.find((q) => q.id === id); assert.ok(e && p, key); assert.equal(e.id, id, key); assert.equal(e.type, p.type); assert.equal(e.open, !!p.open); assert.equal(e.mat, p.mat); }
}

// ---- cutting ----
test('sheets are cut into pieces of at most 4 x 4, each square once, holes left out', () => {
  for (let q = 0; q < 200; q++) {
    const W = 1 + Math.floor(hash(q, 1, 5) * 14), H = 1 + Math.floor(hash(q, 2, 5) * 9), hole = (u, v) => hash(u * 31 + v, q, 6) < (q % 3 ? 0 : 0.25), n = new Uint8Array(W * H);
    for (const c of cut(W, H, (u, v) => !hole(u, v))) { assert.ok(c.w <= 4 && c.h <= 4); for (let b = 0; b < c.h; b++) for (let a = 0; a < c.w; a++) n[(c.v + b) * W + c.u + a]++; }
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) assert.equal(n[v * W + u], hole(u, v) ? 0 : 1);
  }
  assert.equal(cut(12, 6, () => true).length, 6); assert.equal(cut(12, 12, () => true).length, 9);
});

// ---- foundations and frames ----
test('the first foundation makes a frame 0.15 m above the highest land, rounded up to 5 cm; the next ones join it', () => {
  const land = made((x, y) => 100 + 0.01 * x + 0.123), { G, build } = { G: state(), build: null }, b = createBuild(G, N, land);
  const p = b.plan('foundation', P(10, 10), P(22, 22)); assert.equal(p.ok, true, p.why); assert.equal(p.pieces.length, 9); assert.equal(G.frames.length, 0, 'a plan changes nothing'); assert.ok(p.frame.fresh);
  const ids = b.place(p); assert.equal(ids.length, 9); assert.equal(G.frames.length, 1); const z = G.frames[0].z; assert.ok(Math.abs(z - Math.ceil((100.343 + 0.15) / 0.05 - 1e-6) * 0.05) < 1e-9, String(z)); assert.deepEqual(p.cost, { timber: 144 });
  assert.ok(G.pieces.every((q) => q.frame === G.frames[0].id && q.k === 0 && q.w === 4 && q.h === 4 && q.dir === 'z' && q.paid.timber === 16));
  const q = b.plan('foundation', P(22, 10), P(30, 14)); assert.equal(q.ok, true, q.why); b.place(q); assert.equal(G.frames.length, 1, 'beside it: the same frame'); assert.equal(G.pieces.at(-1).k, 0);
  const r = b.plan('foundation', P(200, 200), P(204, 204)); b.place(r); assert.equal(G.frames.length, 2, 'far off: a frame of its own'); checkFaces(b);
});
test('foundations: lifted by whole metres, never cut by the land, never on top of each other', () => {
  const land = made((x) => (x < 20 ? 100 : 100 + (x - 20) * 0.3)), G = state(), b = createBuild(G, N, land); b.place(b.plan('foundation', P(8, 8), P(20, 20)));
  const p = b.plan('foundation', P(20, 8), P(28, 12)); assert.equal(p.ok, false); assert.equal(p.why, 'the land is too high here'); const q = b.plan('foundation', P(20, 8), P(28, 12), { lift: 3 }); assert.equal(q.ok, true, q.why); assert.ok(q.pieces.every((c) => c.k === 3));
  assert.equal(b.plan('foundation', P(8, 8), P(20, 20)).why, 'a foundation is there already'); assert.equal(b.plan('foundation', P(8, 8), P(12, 12), { lift: 1 }).why, 'a foundation stands in the way');
  const part = b.plan('foundation', P(4, 8), P(12, 12)); assert.equal(part.ok, true, part.why); assert.deepEqual(part.cost, { timber: 16 }, 'only what is missing'); assert.equal(part.pieces.length, 1);
  assert.equal(b.plan('foundation', P(60, 8), P(72, 20)).ok, true); assert.equal(b.plan('foundation', P(40, 40), P(80, 60)).why, 'too steep here');
  const wet = { ...flat, water: () => ({ depth: 1, frozen: false, level: 101 }) }; assert.equal(createBuild(state(), N, wet).plan('foundation', P(0, 0), P(4, 4)).why, 'there is water here');
});
test('lifted when it is the first one, the frame itself goes up', () => { const G = state(), b = createBuild(G, N, flat); b.place(b.plan('foundation', P(0, 0), P(4, 4), { lift: 2 })); assert.equal(G.frames[0].z, 102.15); assert.equal(G.pieces[0].k, 0); });

// ---- walls, roofs, openings ----
test('a hut: closed, the right faces, the right price', () => {
  const G = state(), b = createBuild(G, N, flat), top = hut(b, 10, 10, 12, 12, 6, { door: [16.5, 10] }); assert.equal(top, 100.15); checkFaces(b);
  assert.equal(b.faces.size, 144 * 2 + 4 * 72); const rooms = findRooms(b); assert.equal(rooms.length, 1); assert.deepEqual(rooms[0].size, [12, 12, 6]); assert.equal(rooms[0].openings.length, 1); assert.equal(rooms[0].ground, 144);
  const d = G.pieces.find((p) => p.type === 'door'); assert.deepEqual([d.dir, d.i, d.j, d.k, d.w, d.h, d.open], ['y', 16, 10, 0, 1, 2, false]); assert.deepEqual(d.paid, { timber: 10, rod: 2 });
  assert.equal(b.face(d.frame, 'y', 16, 10, 0).type, 'door'); assert.equal(b.face(d.frame, 'y', 16, 10, 2).type, 'wall'); b.setOpen(d.id, true); assert.equal(b.face(d.frame, 'y', 16, 10, 1).open, true); checkFaces(b);
});
test('taking a door down makes the wall whole again; taking its wall down takes the door along', () => {
  const G = state(), given = [], b = createBuild(G, N, flat, { give: (x, y, g) => given.push(g) }); hut(b, 0, 0, 8, 8, 3, { door: [2.5, 0] }); const door = G.pieces.find((p) => p.type === 'door'), v = b.version;
  assert.deepEqual(b.remove(door.id), { timber: 10, rod: 2 }); assert.ok(b.version > v); assert.equal(b.face(1, 'y', 2, 0, 0).type, 'wall'); checkFaces(b); assert.equal(b.undo(), 'Put back: a door'); assert.equal(b.face(1, 'y', 2, 0, 0).type, 'door'); checkFaces(b);
  const wall = G.pieces.find((p) => p.type === 'wall' && p.dir === 'y' && p.j === 0 && p.i === 0); const back = b.remove(wall.id); assert.deepEqual(back, { timber: 36 + 10, rod: 2 }); assert.equal(b.face(1, 'y', 2, 0, 0), undefined); checkFaces(b);
  assert.ok(!G.pieces.some((p) => p.type === 'door')); b.undo(); assert.equal(b.face(1, 'y', 2, 0, 1).type, 'door'); assert.equal(b.face(1, 'y', 2, 0, 2).type, 'wall'); checkFaces(b);
});
test('price: rounded up for each piece', () => {
  const b = createBuild(state(), N, flat); b.place(b.plan('foundation', P(0, 0), P(8, 4))); const p = b.plan('wall', P(0, 0, 100.15), P(5, 0, 100.15), { mat: 'brick', height: 3 }); assert.deepEqual(p.pieces.map((q) => q.paid), [{ brick: 3, quicklime: 5 }, { brick: 1, quicklime: 2 }]); assert.deepEqual(p.cost, { brick: 4, quicklime: 7 });
});
test('a second room beside the first builds only what is missing; the wall between is shared', () => {
  const G = state(), b = createBuild(G, N, flat); hut(b, 0, 0, 8, 8, 4); b.place(b.plan('foundation', P(8, 0), P(16, 8))); const z = G.frames[0].z, p = b.plan('wall', P(8, 0, z), P(16, 8, z), { height: 4 }); assert.equal(p.ok, true, p.why); assert.equal(p.cost.timber, 3 * 4 * 8 * 3, 'three sides'); b.place(p); b.place(b.plan('roof', P(8, 0, z + 4), P(16, 8, z + 4))); checkFaces(b);
  const r = findRooms(b); assert.equal(r.length, 2); assert.ok(r.every((q) => q.volume === 256)); assert.equal(b.plan('wall', P(8, 0, z), P(8, 8, z), { height: 4 }).why, 'a wall stands there already');
  const higher = b.plan('wall', P(8, 0, z), P(8, 8, z), { height: 6 }); assert.equal(higher.ok, true); assert.ok(higher.pieces.every((q) => q.k === 4 && q.h === 2), 'higher: only the part on top');
});
test('a nearly straight drag is a line, a diagonal one a rectangle', () => {
  const b = createBuild(state(), N, flat); b.place(b.plan('foundation', P(0, 0), P(12, 12))); const n = (x, y) => new Set(b.plan('wall', P(0, 0, 100.15), P(x, y, 100.15), { height: 2 }).pieces.map((p) => p.dir + (p.dir === 'x' ? p.i : p.j))).size;
  assert.equal(n(12, 0), 1); assert.equal(n(12, 1), 1); assert.equal(n(1, 12), 1); assert.equal(n(12, 12), 4); assert.equal(n(3, 2), 4);
});
test('walls: on level land too, not on steep land, not in the air, not through a machine', () => {
  const G = state(), b = createBuild(G, N, flat), p = b.plan('wall', P(0, 0), P(6, 0), { height: 3 }); assert.equal(p.ok, true, p.why); b.place(p); assert.equal(G.frames[0].z, 100.15);
  const hill = createBuild(state(), N, made((x) => 100 + 0.2 * x)); assert.equal(hill.plan('wall', P(0, 0), P(6, 0)).why, 'too steep here');
  const edge = createBuild(state(), N, made((x) => (x < 8.5 ? 100 : 90))); edge.place(edge.plan('foundation', P(0, 0), P(8, 8))); assert.equal(edge.plan('wall', P(0, 0, 100.15), P(16, 0, 100.15)).why, 'nothing to stand on here');
  const H = state(), c = createBuild(H, N, flat); c.place(c.plan('foundation', P(0, 0), P(8, 8))); H.machines.push({ id: 77, kind: 'kiln', i: 2, j: 2, z: 100.15, w: 3, d: 3, h: 3 }); assert.equal(c.plan('wall', P(0, 3, 100.15), P(8, 3, 100.15)).why, 'a kiln stands in the way'); assert.equal(c.plan('wall', P(0, 2, 100.15), P(8, 2, 100.15)).ok, true, 'right beside it is fine');
  assert.equal(c.plan('roof', P(0, 0, 102.15), P(8, 8, 102.15)).why, 'a kiln stands in the way'); assert.equal(c.plan('roof', P(0, 0, 103.15), P(8, 8, 103.15)).ok, true);
});
test('doors: their foot on the floor of the storey aimed at; big doors slide along the wall to fit; vents go where you aim', () => {
  const G = state(), b = createBuild(G, N, flat), z = hut(b, 0, 0, 12, 12, 4), at = (tool, x, y, up) => b.plan(tool, P(x, y, z + up)); b.place(b.plan('wall', P(0, 0, z + 4), P(12, 12, z + 4), { on: { frame: 1, k: 4 }, height: 4 })); b.place(b.plan('roof', P(0, 0, z + 8), P(12, 12, z + 8)));
  assert.deepEqual(at('door', 5.3, 0, 3.9).pieces.map((p) => [p.i, p.k]), [[5, 0]]); assert.equal(at('door', 5.3, 0, 7.9).pieces[0].k, 0, 'a roof is no floor');
  assert.equal(b.plan('door', { ...P(5.3, 0, z + 7.9), n: [0, 1, 0] }).pieces[0].k, 4, 'except for somebody who stands on it'); assert.equal(b.plan('door', { ...P(5.3, 0, z + 7.9), n: [0, -1, 0] }).pieces[0].k, 0); assert.equal(b.plan('floor', P(0, 0, z + 4), P(12, 12, z + 4)).why, 'a roof is there already'); const low = at('wall_vent', 12, 3.2, 0.4), high = at('wall_vent', 12, 3.2, 3.7); assert.equal(low.pieces[0].k, 0); assert.equal(high.pieces[0].k, 3); assert.equal(high.ok, true);
  assert.deepEqual(at('big_door', 11.5, 0, 1).pieces.map((p) => [p.i, p.w, p.h]), [[8, 4, 4]]); b.place(at('big_door', 11.5, 0, 1)); assert.equal(at('door', 10.5, 0, 1).why, 'a big door is there already'); assert.equal(at('big_door', 9, 0, 1).ok, false);
  const small = createBuild(state(), N, flat), y = hut(small, 0, 0, 4, 4, 3); assert.equal(small.plan('big_door', P(2, 0, y + 1)).why, 'a big door needs 4 × 4 m of wall'); assert.equal(small.plan('door', P(2, 2, y + 1)).why, 'a door goes into a wall'); checkFaces(b);
});
test('two storeys: a door upstairs stands on the upper floor', () => {
  const G = state(), b = createBuild(G, N, flat), z = hut(b, 0, 0, 8, 8, 3, { roof: false }); b.place(b.plan('floor', P(0, 0, z + 3), P(8, 8, z + 3))); b.place(b.plan('wall', P(0, 0, z + 3), P(8, 8, z + 3), { height: 3 })); b.place(b.plan('roof', P(0, 0, z + 6), P(8, 8, z + 6)));
  assert.equal(b.plan('door', P(3.5, 0, z + 5.5)).pieces[0].k, 3); assert.equal(b.plan('door', P(3.5, 0, z + 2.5)).pieces[0].k, 0); const r = findRooms(b); assert.equal(r.length, 2); assert.ok(r.every((q) => q.volume === 192));
});
test('a roof vent goes where you aim, turns, and gives the roof back', () => {
  const G = state(), b = createBuild(G, N, flat), z = hut(b, 0, 0, 8, 8, 4), p = b.plan('roof_vent', P(3.9, 4.6, z + 4)); assert.deepEqual([p.pieces[0].i, p.pieces[0].j, p.pieces[0].w, p.pieces[0].h], [3, 4, 2, 1]); const t = b.plan('roof_vent', P(3.9, 4.6, z + 4), null, { turn: 1 }); assert.deepEqual([t.pieces[0].w, t.pieces[0].h], [1, 2]);
  const [id] = b.place(p); assert.equal(b.face(1, 'z', 4, 4, 4).type, 'roof_vent'); assert.equal(b.plan('roof_vent', P(7.9, 7.9, z + 4)).pieces[0].i, 6, 'slides back onto the roof'); b.remove(id); assert.equal(b.face(1, 'z', 4, 4, 4).type, 'roof'); checkFaces(b); assert.equal(b.plan('roof_vent', P(4, 4, z)).why, 'a roof vent goes into a roof');
});
test('a roof drawn along one wall, or not drawn at all, covers what the walls shut in', () => {
  const G = state(), b = createBuild(G, N, flat), z = hut(b, 0, 0, 12, 8, 4, { roof: false }); const p = b.plan('roof', P(0, 0, z + 4), P(12, 0, z + 4)); assert.equal(p.ok, true, p.why); assert.deepEqual(p.size, [12, 8, 0]); const q = b.plan('roof', P(0, 0, z + 4), P(0, 0, z + 4)); assert.deepEqual(q.size, [12, 8, 0]); b.place(q); assert.equal(findRooms(b).length, 1);
});

// ---- whatever is done, no face is lost ----
test('300 random changes: the faces always match the pieces, and undoing all of it leaves nothing and gives everything back', () => {
  for (const seed of [1, 2, 3]) {
    const { G, s, build: b } = shop({ timber: 1e6, brick: 1e6, quicklime: 1e6, rod: 1e6 }), first = JSON.stringify(s.goods); let c = 0; const r = (n) => Math.floor(hash(c++, seed, 77) * n), z = 100.15; let done = 0; G.undo.length = 0;
    b.place(b.plan('foundation', P(0, 0), P(12, 12))); done++;
    for (let n = 0; n < 300; n++) {
      const kind = ['foundation', 'wall', 'wall', 'roof', 'floor', 'door', 'wall_vent', 'roof_vent', 'big_door', 'stairs', 'remove', 'remove', 'open'][r(13)], x = r(17) - 2, y = r(17) - 2;
      if (kind === 'remove') { if (G.pieces.length > 1 && b.remove(G.pieces[r(G.pieces.length)].id)) done++; } else if (kind === 'open') { const d = G.pieces.filter((p) => /door|vent/.test(p.type)); if (d.length) b.setOpen(d[r(d.length)].id, r(2) === 1); }
      else { const p = b.plan(kind, P(x + (/door|vent/.test(kind) ? 0.5 : 0), y, z + (kind === 'roof' ? 3 : kind === 'floor' ? 3 : /vent|door/.test(kind) ? r(4) : 0)), P(r(17) - 2, r(17) - 2, z), { height: 1 + r(6), mat: r(2) ? 'brick' : 'timber', turn: r(4) }); if (p.ok) { const ids = b.place(p); assert.ok(ids.length); done++; } }
      if (n % 10 === 0) checkFaces(b); if (G.undo.length > 39) { G.undo.length = 0; break; }
    }
    checkFaces(b); const paid = {}; for (const p of G.pieces) for (const k in p.paid) paid[k] = (paid[k] ?? 0) + p.paid[k]; const was = JSON.parse(first); for (const k in was) assert.equal(s.goods[k] + (paid[k] ?? 0), was[k], `${k}: nothing lost`);
  }
});
test('undo, thirty steps back to bare land: everything comes back', () => {
  const { G, s, build: b } = shop({ timber: 5000, rod: 100 }), before = JSON.stringify(s.goods), z = 100.15; const steps = [['foundation', P(0, 0), P(12, 12)], ['wall', P(0, 0, z), P(12, 12, z), { height: 4 }], ['roof', P(0, 0, z + 4), P(12, 12, z + 4)], ['door', P(4.5, 0, z + 1)], ['wall_vent', P(0, 5.5, z + 0.5)], ['roof_vent', P(6, 6, z + 4)], ['foundation', P(12, 0), P(16, 4)], ['stairs', P(3, 5, z), null, { turn: 0, height: 2 }]];
  for (const q of steps) { const p = b.plan(...q); assert.equal(p.ok, true, `${q[0]}: ${p.why}`); assert.ok(b.place(p).length); } const door = G.pieces.find((p) => p.type === 'door'); b.remove(door.id); b.remove(G.pieces.find((p) => p.type === 'roof').id); const all = JSON.stringify(G.pieces.map((p) => p.id).sort((p, q) => p - q));
  b.undo(); b.undo(); checkFaces(b); assert.notEqual(JSON.stringify(G.pieces.map((p) => p.id).sort((p, q) => p - q)), all); for (let n = 0; n < steps.length; n++) { assert.match(b.undo(), /^Undone/); checkFaces(b); } assert.equal(G.pieces.length, 0); assert.equal(G.frames.length, 0); assert.equal(b.faces.size, 0); assert.equal(JSON.stringify(s.goods), before); assert.equal(b.undo(), 'Nothing to undo');
});
test('not enough in the stores: it says what is missing, and takes nothing', () => {
  const { G, s, build: b } = shop({ timber: 100, rod: 1 }), p = b.plan('foundation', P(0, 0), P(12, 12)); assert.equal(p.ok, false); assert.equal(p.why, 'not enough timber: 100 of 144'); assert.deepEqual(b.place(p), []); assert.equal(s.goods.timber, 100); assert.equal(G.pieces.length, 0);
  assert.equal(b.plan('foundation', P(100, 0), P(104, 4)).why, 'no store within 40 m'); s.goods.timber = 1000; b.afford(p); assert.equal(p.ok, true); assert.equal(b.place(p).length, 9); assert.equal(s.goods.timber, 856);
});
test('a save opens again: the same faces from the same state', () => {
  const G = state(), b = createBuild(G, N, flat); hut(b, 0, 0, 8, 8, 4, { door: [2.5, 0] }); const H = JSON.parse(JSON.stringify(G)), c = createBuild(H, N, flat); assert.deepEqual([...c.faces.keys()].sort(), [...b.faces.keys()].sort()); checkFaces(c); assert.match(c.undo(), /door/); checkFaces(c);
});

// ---- machines, stores, belts ----
test('machines: turned, on one level, beside what is in the way, on level land only', () => {
  const G = state({ crates: { kiln: 1 } }), b = createBuild(G, N, flat), z = hut(b, 0, 0, 12, 12, 6), p = b.plan('press', P(6, 6, z)); assert.deepEqual([p.machine.i, p.machine.j, p.machine.z, p.machine.w, p.machine.d, p.machine.h], [5, 5, z, 2, 2, 3]); assert.deepEqual(p.cost, N.MACHINES.press.cost); assert.deepEqual(b.plan('kiln', P(6, 6, z)).cost, {}, 'out of its crate');
  const a = b.plan('assembler', P(6, 6, z)).machine, t = b.plan('assembler', P(6, 6, z), null, { turn: 1 }).machine; assert.deepEqual([a.w, a.d], [3, 2]); assert.deepEqual([t.w, t.d, t.turn], [2, 3, 1]);
  const w = b.plan('kiln', P(0.3, 6, z)); assert.equal(w.ok, true, w.why); assert.equal(w.machine.i, 0, 'moved off the wall'); assert.equal(b.plan('kiln', P(0.3, 6, z), null, { nudge: false }).why, 'half of it would stand on nothing');
  G.machines.push({ id: 5, ...b.plan('kiln', P(6, 6, z)).machine }); assert.equal(b.free(5, 5, z, 2, 2, 2), false); assert.equal(b.free(8, 5, z, 2, 2, 2), true); assert.equal(b.plan('press', P(6, 6, z), null, { nudge: false }).why, 'a kiln stands in the way');
  assert.equal(b.plan('press', P(40, 40)).machine.z, 100); const hill = createBuild(state(), N, made((x) => 100 + 0.4 * x)); assert.equal(hill.plan('press', P(20, 20, 108)).why, 'too steep here'); const low = createBuild(state(), N, flat), y = hut(low, 0, 0, 8, 8, 2); assert.equal(low.plan('press', P(4, 4, y)).why, 'the roof is too low here');
  assert.equal(b.plan('store', P(40, 4)).store.w, 2); assert.equal(b.holds(G.pieces[4].id), 'a kiln stands on it'); assert.equal(b.remove(G.pieces[4].id), null);
});
test('a belt: straight where it can, round steep ground where it must, and what it costs', () => {
  const G = state({ stores: [{ id: 9, i: 0, j: 0, z: 100, w: 2, d: 2, h: 2, goods: { timber: 1e4, rod: 1e4 } }], heaps: [{ id: 8, item: 'clay', x: 200, y: 1, n: 100 }] }), b = createBuild(G, N, flat), p = b.plan('belt', P(200, 1), P(1, 1)); assert.equal(p.ok, true, p.why); assert.deepEqual([p.belt.item, p.belt.to, p.belt.line.length], ['clay', 9, 2]); assert.ok(Math.abs(p.belt.m - 197.7) < 0.2); assert.deepEqual(p.cost, { timber: 198, rod: 20 });
  assert.deepEqual(b.plan('belt', P(1, 1), P(200, 1)).belt.line, p.belt.line, 'either way round'); const ridge = made((x, y) => 100 + (Math.abs(y) < 60 ? Math.max(0, 12 - Math.abs(x - 100) * 0.8) : 0)), r = createBuild(G, N, ridge).plan('belt', P(200, 1), P(1, 1)); assert.equal(r.ok, true, r.why); assert.ok(r.belt.line.length > 2 && r.belt.m > 215 && r.belt.m < 260, `${r.belt.m} m round the ridge`);
  for (let n = 1; n < r.belt.line.length; n++) { const [x0, y0] = r.belt.line[n - 1], [x1, y1] = r.belt.line[n], l = Math.hypot(x1 - x0, y1 - y0); for (let d = 0; d <= l; d += 1) assert.ok(ridge.slope(x0 + (x1 - x0) * d / l, y0 + (y1 - y0) * d / l).tan < 0.45, 'never over steep ground'); }
  const slope = made((x) => 100 + Math.max(0, x - 188) * 0.6), up = createBuild(G, N, slope).plan('belt', P(200, 1), P(1, 1)); assert.equal(up.ok, true, up.why); const off = Math.hypot(up.belt.from.x - 200, up.belt.from.y - 1); assert.ok(off > 8 && off < N.BELT.ends_m, `a heap on steep ground: the belt begins ${off} m beside it`); assert.deepEqual([up.belt.from.x, up.belt.from.y], up.belt.line[0]);
  const bank = made((x) => 100 + 0.47 * Math.max(0, 30 - Math.abs(x - 100))), over = createBuild(G, N, bank).plan('belt', P(200, 1), P(1, 1)); assert.equal(over.ok, true, over.why); let most = 0; for (let n = 1; n < over.belt.line.length; n++) { const [x0, y0] = over.belt.line[n - 1], [x1, y1] = over.belt.line[n], l = Math.hypot(x1 - x0, y1 - y0); for (let d = 0; d + 4 <= l; d += 1) most = Math.max(most, Math.abs(bank.height(x0 + (x1 - x0) * (d + 4) / l, y0) - bank.height(x0 + (x1 - x0) * d / l, y0)) / 4); } assert.ok(most < Math.tan(23.5 * Math.PI / 180) && over.belt.m > 205, `a bank of 25 degrees that can't be gone round is crossed slantwise: ${Math.atan(most) * 180 / Math.PI} degrees, ${over.belt.m} m`);
  const wall = made((x) => 100 + Math.max(0, 40 - Math.abs(x - 100))); assert.equal(createBuild(G, N, wall).plan('belt', P(200, 1), P(1, 1)).why, 'too steep for a belt'); assert.equal(b.plan('belt', P(1, 1), P(80, 80)).why, 'a belt begins at a deposit'); assert.equal(b.plan('belt', P(200, 1), P(90, 90)).why, 'a belt ends at a store'); assert.equal(b.plan('belt', P(1, 1), P(80, 80), { from: { x: 80, y: 80, item: 'timber' } }).ok, true, 'from a deposit without a heap');
});

// ---- rays ----
test('a ray meets the first thing, openings before the wall they are in', () => {
  const G = state(), b = createBuild(G, N, flat), z = hut(b, 10, 10, 8, 8, 4, { door: [12.5, 10] }), d = G.pieces.find((p) => p.type === 'door'); let h = b.ray(P(12.5, 0, 101.7), { x: 0, y: 1, z: 0 }, 40); assert.deepEqual([h.kind, h.id, h.y, h.dist], ['piece', d.id, 10, 10]); assert.deepEqual(h.n, [0, -1, 0]);
  h = b.ray(P(14.5, 0, 101.7), { x: 0, y: 1, z: 0 }, 40); assert.equal(b.piece(h.id).type, 'wall'); assert.equal(b.ray(P(14.5, 0, 101.7), { x: 0, y: 1, z: 0 }, 9), null, 'out of reach'); h = b.ray(P(14, 14, z + 1.7), { x: 0, y: 0, z: 1 }, 40); assert.equal(b.piece(h.id).type, 'roof'); assert.ok(Math.abs(h.dist - 2.3) < 1e-9); assert.deepEqual(h.n, [0, 0, -1]);
  h = b.ray(P(14, 14, z + 1.7), { x: 0, y: 0, z: -1 }, 40); assert.equal(b.piece(h.id).type, 'foundation'); assert.ok(Math.abs(h.z - z) < 1e-9); h = b.ray(P(0, 0, 101.7), { x: 1, y: 0, z: -0.5 }, 40); assert.equal(h.kind, 'land'); assert.ok(Math.abs(h.z - 100) < 0.01 && Math.abs(h.x - 3.4) < 0.02);
  h = b.ray(P(12.5, 5, 101.7), { x: 0, y: 1, z: 0 }, 40, (p) => p.type === 'door'); assert.equal(h.y, 18, 'through the door, if asked to, and on to the far wall'); h = b.ray(P(9, 14, 100.05), { x: 1, y: 0, z: 0 }, 5); assert.equal(b.piece(h.id).type, 'foundation'); assert.deepEqual(h.n, [-1, 0, 0]);
});
test('under: what a thing would stand on', () => { const b = createBuild(state(), N, flat), z = hut(b, 0, 0, 8, 8, 4); assert.deepEqual([b.under(4, 4, 100).z, b.under(4, 4, 100).on], [z, 'foundation']); assert.equal(b.under(-1, 4, 100).on, 'land'); });

// ---- a body really walks there ----
const F = 1 / 60, go = (yaw, more) => ({ fwd: 1, side: 0, sprint: false, jump: false, yaw, ...more });
function walk(b, body, s, g, each) { for (let t = 0; t < s - 1e-9; t += F) { body.solids.length = 0; b.solids(body.x, body.y, 12, body.solids); body.step(F, g); each?.(body); } return body; }
test('up onto the foundation, through the door into the hut, stopped by the far wall', () => {
  for (const sprint of [false, true]) {
    const G = state(), b = createBuild(G, N, flat), z = hut(b, 10, 10, 8, 8, 4, { door: [13.5, 10] }), door = G.pieces.find((p) => p.type === 'door'), body = createBody(flat, { x: 13.5, y: 4 });
    walk(b, body, 3, go(0, { sprint })); assert.ok(body.y < 9.72 && body.y > 9.5, `the shut door stops you: ${body.y}`); b.setOpen(door.id, true); walk(b, body, 4, go(0, { sprint })); assert.ok(Math.abs(body.z - z) < 1e-6, `on the foundation: ${body.z}`); assert.ok(body.y > 17.55 && body.y < 17.65, `the far wall stops you: ${body.y}`);
    walk(b, body, 3, go(90, { sprint })); assert.ok(body.x < 17.65 && body.x > 17.5, `and the one beside it: ${body.x}`); walk(b, body, 6, go(45, { sprint })); assert.ok(body.x < 17.65 && body.y < 17.65, 'not out through the corner'); walk(b, body, 6, go(45, { sprint, jump: true })); assert.ok(body.x < 17.65 && body.y < 17.65 && body.z < z + 2.3, 'not by jumping either');
  }
});
test('nobody gets through a wall, from outside or inside, at any angle', () => {
  const b = createBuild(state(), N, flat); hut(b, 10, 10, 8, 8, 3); let worst = Infinity; for (let a = 0; a < 360; a += 15) for (const off of [-20, 0, 20]) { const body = createBody(flat, { x: 14 - Math.sin(a * Math.PI / 180) * 12, y: 14 - Math.cos(a * Math.PI / 180) * 12 }); walk(b, body, 4, go(a + off, { sprint: true }), (q) => { worst = Math.min(worst, Math.max(Math.abs(q.x - 14), Math.abs(q.y - 14))); }); }
  assert.ok(worst > 4.3, `the nearest anybody came to the middle: ${worst}`);
});
test('up the stairs onto an upper floor, and under it with a hat on', () => {
  const b = createBuild(state(), N, flat); b.place(b.plan('foundation', P(0, 0), P(12, 12))); const z = 100.15; assert.ok(b.place(b.plan('floor', P(4, 6, z + 3), P(8, 12, z + 3), { on: { frame: 1, k: 3 } })).length); const p = b.plan('stairs', P(6, 3.5, z), null, { turn: 0 }); assert.equal(p.ok, true, p.why); assert.deepEqual([p.pieces[0].j, p.pieces[0].h, p.pieces[0].dir], [3, 3, 'n'], 'as high as the floor they meet'); b.place(p);
  for (const sprint of [false, true]) { const body = createBody(flat, { x: 6, y: -2 }); walk(b, body, sprint ? 1.5 : 2.6, go(0, { sprint })); assert.ok(body.y > 6.5 && body.y < 11.9 && Math.abs(body.z - z - 3) < 1e-6, `upstairs: ${body.z - z} m up at y ${body.y}`); }
  const body = createBody(flat, { x: 9.5, y: 9 }); walk(b, body, 3, go(270)); assert.ok(body.x < 1 && Math.abs(body.z - (body.x < -0.1 ? 100 : z)) < 1e-6, 'under the floor from side to side');
});
test('stairs in all four directions', () => {
  for (const [turn, yaw] of [[0, 0], [1, 90], [2, 180], [3, 270]]) { const b = createBuild(state(), N, flat); b.place(b.plan('foundation', P(-12, -12), P(12, 12))); const p = b.plan('stairs', P(0.5, 0.5, 100.15), null, { turn, height: 4 }); assert.equal(p.ok, true, p.why); b.place(p); const [i0, j0, , i1, j1] = span(p.pieces[0]), s = Math.sin(yaw * Math.PI / 180), c = Math.cos(yaw * Math.PI / 180), mx = (i0 + i1) / 2, my = (j0 + j1) / 2, body = createBody(flat, { x: mx - s * 5, y: my - c * 5 }); let top = 0; walk(b, body, 3, go(yaw), (q) => { top = Math.max(top, q.z); }); assert.ok(Math.abs(top - 104.15) < 1e-6, `turn ${turn}: ${top}`); }
});
test('under a roof and a lintel two metres up, without a scrape; the roof holds you too', () => {
  const G = state(), b = createBuild(G, N, flat), z = hut(b, 0, 0, 8, 8, 2, { door: [4.5, 0] }); b.setOpen(G.pieces.find((p) => p.type === 'door').id, true); const body = createBody(flat, { x: 4.5, y: -3 }); walk(b, body, 3, go(0)); assert.ok(body.y > 7.5 && Math.abs(body.z - z) < 1e-6, `${body.y}`);
  const c = createBuild(state(), N, flat); hut(c, 0, 0, 8, 8, 2); c.place(c.plan('stairs', P(4, -3.5, 100), null, { turn: 0 })); const up = createBody(flat, { x: 4, y: -6 }); walk(c, up, 3, go(0)); assert.ok(up.z >= 102.15, `on the roof: ${up.z}`);
});

test('a foundation laid under your feet lifts you onto it; a higher one is refused while you stand there', () => {
  const b = createBuild(state(), N, flat), body = createBody(flat, { x: 6, y: 6 }); b.place(b.plan('foundation', P(0, 0), P(12, 12), { me: { x: 6, y: 6, z: 100 } })); walk(b, body, 0.2, { fwd: 0, side: 0, yaw: 0 }); assert.ok(Math.abs(body.z - 100.15) < 1e-6); walk(b, body, 0.5, go(90)); assert.ok(body.x > 7.5);
  const c = createBuild(state(), N, flat); assert.equal(c.plan('foundation', P(0, 0), P(12, 12), { lift: 1, me: { x: 6, y: 6, z: 100 } }).why, 'you stand in the way'); assert.equal(c.plan('foundation', P(0, 0), P(12, 12), { lift: 1, me: { x: 16, y: 6, z: 100 } }).ok, true); assert.equal(c.plan('stove', P(6, 6), null, { me: { x: 6, y: 6, z: 100 }, nudge: false }).why, 'you stand in the way');
});
test('others may hold the lists: they are changed in place', () => { const G = state(), b = createBuild(G, N, flat), { pieces, frames } = G; hut(b, 0, 0, 8, 8, 4); b.remove(G.pieces[9].id); b.undo(); b.undo(); assert.equal(G.pieces, pieces); assert.equal(G.frames, frames); assert.equal(b.pieces, pieces); });

test('up a foundation of up to a metre from any side, walking; not up a higher one', () => {
  for (const [lift, up] of [[0.3, true], [0.45, true], [0.6, true], [0.85, true], [1.0, true], [1.35, true], [1.6, false], [2, false]]) for (const yaw of [0, 90, 180, 270, 20, 250]) for (const sprint of [false, true]) {
    const low = made(() => 100), G = state({ frames: [{ id: 1, z: 100 + lift }], next: 2 }), b = createBuild(G, N, low); G.pieces.length = 0; const c = createBuild({ ...G, pieces: [{ id: 5, type: 'foundation', mat: 'timber', frame: 1, dir: 'z', i: 0, j: 0, k: 0, w: 4, h: 4, open: false, paid: {} }, { id: 6, type: 'foundation', mat: 'timber', frame: 1, dir: 'z', i: 4, j: 0, k: 0, w: 4, h: 4, open: false, paid: {} }] }, N, low); void b;
    const s = Math.sin(yaw * Math.PI / 180), q = Math.cos(yaw * Math.PI / 180), body = createBody(low, { x: 4 - s * 7, y: 2 - q * 7 }); let top = 100; walk(c, body, 3, go(yaw, { sprint }), (p) => { top = Math.max(top, p.z); }); assert.equal(Math.abs(top - 100 - lift) < 1e-6, up, `${lift} m, heading ${yaw}, ${sprint ? 'running' : 'walking'}: got to ${top}`);
  }
});

test('drawn again in brick, a timber hut becomes a brick one: the timber comes back, the door stays; undo turns it back', () => {
  const { G, s, build: b } = shop({ timber: 5000, rod: 50, brick: 500, quicklime: 500 }), z = hut(b, 0, 0, 12, 8, 4, { door: [4.5, 0] }), timber = s.goods.timber, before = JSON.stringify(s.goods), door = G.pieces.find((p) => p.type === 'door').id; const p = b.plan('wall', P(0, 0, z), P(12, 8, z), { mat: 'brick', height: 4 }); assert.equal(p.ok, true, p.why); assert.equal(p.text, 'Wall 12 × 8 × 4 m, in place of timber'); b.place(p); checkFaces(b);
  assert.ok(G.pieces.filter((q) => q.type === 'wall').every((q) => q.mat === 'brick')); assert.equal(s.goods.timber, timber + 160 * 3); assert.equal(b.face(G.frames[0].id, 'y', 4, 0, 0).id, door); const r = findRooms(b); assert.equal(r.length, 1); assert.deepEqual(r[0].walls.map((w) => [w.mat, w.area]), [['brick', 158], ['timber', 98]].map((w) => w), 'the shut door counts as timber');
  b.place(b.plan('roof', P(0, 0, z + 4), P(0, 0, z + 4), { mat: 'brick' })); checkFaces(b); assert.ok(G.pieces.filter((q) => q.type === 'roof').every((q) => q.mat === 'brick')); b.undo(); b.undo(); checkFaces(b); assert.ok(G.pieces.filter((q) => /wall|roof/.test(q.type)).every((q) => q.mat === 'timber')); assert.equal(JSON.stringify(s.goods), before); assert.equal(findRooms(b).length, 1);
  b.place(b.plan('wall', P(0, 0, z), P(12, 8, z), { mat: 'brick', height: 4 })); s.goods.timber = 10; assert.match(b.undo(), /^Not enough/); checkFaces(b); assert.equal(s.goods.timber, 10); s.goods.timber = 5000; assert.match(b.undo(), /^Undone/); checkFaces(b); assert.equal(b.plan('wall', P(0, 0, z), P(12, 8, z), { height: 4 }).why, 'a wall stands there already');
});

test('one lying piece to a square: no foundation where a floor lies at its height; no stairs with a floor right over their last metre', () => {
  const { G, build: b } = shop({ timber: 5000, rod: 50 }), z = hut(b, 0, 0, 12, 12, 4, { roof: false }), on = { frame: G.frames[0].id, k: 4 }; const up = b.plan('floor', P(0, 4, z + 4), P(12, 12, z + 4), { on }); assert.equal(up.ok, true, up.why); b.place(up); checkFaces(b);
  const late = b.plan('stairs', P(6, 1.5, z), null, { turn: 0 }), right = b.plan('stairs', P(6, 0.5, z), null, { turn: 0 }); assert.equal(late.ok, false); assert.equal(late.why, 'a floor stands in the way'); assert.equal(right.ok, true, right.why); assert.equal(right.pieces[0].h, 4);
  const high = b.plan('foundation', P(4, 4, z + 4), P(12, 12, z + 4), { lift: 4 }); assert.equal(high.ok, false); assert.match(high.why, /in the way|there already/);
});
test('a belt with only one end known says which end is missing, and throws nothing', () => {
  const { G, build: b } = shop({ timber: 5000, rod: 500 }), s = G.stores[0]; const a = b.plan('belt', P(s.i + 1, s.j + 1), null, { to: s.id }); assert.equal(a.ok, false); assert.match(a.why, /^a belt (begins|runs)/); assert.equal(b.plan('belt', P(1300, 1), P(s.i + 1, s.j + 1), { to: s.id, from: { x: 1300, y: 1, item: 'timber' } }).why, 'too far for a belt'); const c = b.plan('belt', P(150, 150), null, {}); assert.equal(c.ok, false); assert.match(c.why, /^a belt/);
});

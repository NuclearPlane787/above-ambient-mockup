// Rooms and the hole in a box that isn't closed: src/play/rooms.js. node --test tests/play-rooms.test.mjs
// On a tiny stand-in for build.js, and on build.js itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/play/numbers.js';
import { findRooms, roomAt, findHole } from '../src/play/rooms.js';
import { createBuild } from '../src/play/build.js';

const Z = 100.15, OPENS = new Set(['door', 'big_door', 'roof_vent', 'wall_vent']), SIZE = { door: [1, 2], big_door: [4, 4], roof_vent: [2, 1], wall_vent: [1, 1] };
let next = 1; const piece = (type, mat, dir, i, j, k, w, h, more = {}) => ({ id: next++, type, mat, frame: 1, dir, i, j, k, w, h, open: false, paid: {}, ...more });
const squares = (p) => { const out = []; for (let v = 0; v < p.h; v++) for (let u = 0; u < p.w; u++) out.push(p.dir === 'z' ? [p.i + u, p.j + v, p.k] : p.dir === 'x' ? [p.i, p.j + u, p.k + v] : [p.i + u, p.j, p.k + v]); return out; };
const sheet = (type, mat, dir, i, j, k, w, h, most = 4) => { const out = []; for (let v = 0; v < h; v += most) for (let u = 0; u < w; u += most) { const [a, b, c] = dir === 'z' ? [i + u, j + v, k] : dir === 'x' ? [i, j + u, k + v] : [i + u, j, k + v]; out.push(piece(type, mat, dir, a, b, c, Math.min(most, w - u), Math.min(most, h - v))); } return out; };
const sides = (mat, i, j, k, w, d, h) => [...sheet('wall', mat, 'x', i, j, k, d, h), ...sheet('wall', mat, 'x', i + w, j, k, d, h), ...sheet('wall', mat, 'y', i, j, k, w, h), ...sheet('wall', mat, 'y', i, j + d, k, w, h)];
const house = (w, d, h, { i = 0, j = 0, k = 0, mat = 'brick' } = {}) => [...sheet('foundation', 'timber', 'z', i, j, k, w, d), ...sides(mat, i, j, k, w, d, h), ...sheet('roof', mat, 'z', i, j, k + h, w, d)];
const opening = (type, dir, i, j, k, open = true) => piece(type, 'timber', dir, i, j, k, ...SIZE[type], { open });
// Without the squares of a rectangle: what it cuts is laid again in pieces of 1 x 1 m
const without = (pieces, dir, i, j, k, w, h) => { const gone = new Set(squares({ dir, i, j, k, w, h }).map(String)); return pieces.flatMap((p) => p.dir !== dir || p.type === 'stairs' || !squares(p).some((s) => gone.has(String(s))) ? [p] : squares(p).filter((s) => !gone.has(String(s))).map(([a, b, c]) => ({ ...p, id: next++, i: a, j: b, k: c, w: 1, h: 1 }))); };

const stand = (pieces, frames = [{ id: 1, z: Z }]) => { const faces = new Map(); for (const over of [false, true]) for (const p of pieces) if (p.type !== 'stairs' && OPENS.has(p.type) === over) for (const s of squares(p)) faces.set(`${p.frame}:${p.dir}:${s}`, { id: p.id, type: p.type, mat: p.mat, open: p.open }); return { version: 1, faces, frames }; };
const land = { size: 8064, height: () => Z - 0.15, base: () => Z - 0.15, ground: () => 0, water: () => null, slope: () => ({ x: 0, y: 0, tan: 0 }) };
const real = (pieces, frames = [{ id: 1, z: Z }]) => createBuild({ v: 1, next: 1e6, frames, pieces, machines: [], stores: [], heaps: [], belts: [], undo: [], t: 0 }, N, land, { pay: () => true, give: () => true });
const WAYS = [['a stand-in', stand], ['build.js', real]], sum = (list) => list.reduce((s, w) => s + w.area, 0), plain = (r) => ({ ...r, cells: r.cells.length, walls: r.walls.map(({ mat, area, to }) => `${area} ${mat} ${to}`) });

for (const [how, make] of WAYS) {
  test(`${how}: a workshop of 12 x 12 x 6 m is one room, with its areas`, () => {
    const [r, ...more] = findRooms(make(house(12, 12, 6, { i: -5, j: 20 }))); assert.equal(more.length, 0); assert.equal(r.volume, 864); assert.equal(r.cells.length, 864 * 3); assert.deepEqual([...r.size], [12, 12, 6]);
    assert.deepEqual([...r.box], [-5, 20, 0, 7, 32, 6]); assert.equal(r.ground, 144); assert.equal(r.frame, 1); assert.deepEqual(plain(r).walls, ['432 brick out']); assert.deepEqual(r.openings, []);
  });
  test(`${how}: a missing wall, roof or floor, and it is no room; an open door or vent leaves it one`, () => {
    const P = house(6, 6, 4); for (const gap of [['x', 0, 2, 1, 1, 1], ['y', 5, 6, 3, 1, 1], ['z', 0, 0, 4, 1, 1], ['z', 5, 5, 0, 1, 1]]) assert.equal(findRooms(make(without(P, ...gap))).length, 0, String(gap));
    const [r] = findRooms(make([...P, opening('door', 'x', 0, 2, 0), opening('big_door', 'y', 1, 6, 0, false), opening('wall_vent', 'x', 6, 3, 3), opening('roof_vent', 'z', 2, 2, 4)])), of = (t) => { const { type, area, height, z, open, to } = r.openings.find((o) => o.type === t); return [type, area, height, z, open, to]; };
    assert.deepEqual(of('door'), ['door', 2, 2, 1, true, 'out']); assert.deepEqual(of('big_door'), ['big_door', 16, 4, 2, false, 'out']); assert.deepEqual(of('wall_vent'), ['wall_vent', 1, 1, 3.5, true, 'out']); assert.deepEqual(of('roof_vent'), ['roof_vent', 2, 1, 4, true, 'out']);
    assert.equal(r.volume, 144); assert.deepEqual(plain(r).walls, [`${132 - 2 - 16 - 1 - 2} brick out`, '16 timber out']);      // the shut door is a wall of timber, the open ones are none
  });
  test(`${how}: rooms side by side and one above the other name each other`, () => {
    const P = [...house(8, 8, 4), ...house(6, 8, 4, { i: 8, mat: 'timber' }).filter((p) => !(p.dir === 'x' && p.i === 8)), opening('door', 'x', 8, 3, 0), ...sides('steel', 0, 0, 4, 8, 8, 3), ...sheet('roof', 'steel', 'z', 0, 0, 7, 8, 8)], rooms = findRooms(make(P)); assert.equal(rooms.length, 3);
    const [a, b, c] = [[1, 1, 1], [9, 1, 1], [1, 1, 5]].map(([x, y, z]) => rooms.find((r) => r.box[0] <= x && x < r.box[3] && r.box[1] <= y && y < r.box[4] && r.box[2] <= z && z < r.box[5])), wall = (r, to) => r.walls.filter((w) => w.to === to).map((w) => `${w.area} ${w.mat}`);
    assert.deepEqual(wall(a, b.id), ['30 brick']); assert.deepEqual(wall(b, a.id), ['30 brick']); assert.deepEqual(wall(a, c.id), ['64 brick']); assert.deepEqual(wall(c, a.id), ['64 brick']); assert.deepEqual(wall(b, c.id), []);
    assert.equal(a.openings[0].to, b.id); assert.equal(b.openings[0].to, a.id); assert.equal(a.openings[0].area, 2); assert.equal(a.ground, 64); assert.equal(c.ground, 0); assert.deepEqual(wall(c, 'out'), [`${2 * 16 * 3 + 64} steel`]);
  });
  test(`${how}: a room keeps its id when something else changes, in whatever order the pieces come`, () => {
    const P = house(6, 6, 4), one = (Q) => findRooms(make(Q)).find((r) => r.box[0] === 0 && r.box[1] === 0).id, id = one(P), far = house(4, 4, 3, { i: 30, j: -20 });
    for (const [what, Q] of [['another house', [...far, ...P]], ['a door', [...P, opening('door', 'x', 0, 2, 0)]], ['other walls', P.map((p) => ({ ...p, mat: p.type === 'wall' ? 'timber' : p.mat }))], ['a room to the west', [...P, ...house(4, 6, 4, { i: -4 }).filter((p) => !(p.dir === 'x' && p.i === 0))]], ['backwards', [...P].reverse()], ['stairs and a wall that stands free', [...P, piece('stairs', 'timber', 'n', 1, 1, 0, 2, 3), piece('wall', 'timber', 'x', 3, 1, 0, 3, 3)]]]) assert.equal(one(Q), id, what);
    const a = findRooms(make([...P, ...far])), b = findRooms(make([...far, ...P].reverse())); assert.deepEqual(a.map(plain), b.map(plain));
  });
  test(`${how}: frames of different heights, a room that isn't a box, and which room a place is in`, () => {
    const L = [...sheet('foundation', 'timber', 'z', 0, 0, 0, 8, 4), ...sheet('foundation', 'timber', 'z', 0, 4, 0, 4, 4), ...sheet('roof', 'brick', 'z', 0, 0, 3, 8, 4), ...sheet('roof', 'brick', 'z', 0, 4, 3, 4, 4), ...sheet('wall', 'brick', 'x', 0, 0, 0, 8, 3), ...sheet('wall', 'brick', 'x', 8, 0, 0, 4, 3), ...sheet('wall', 'brick', 'x', 4, 4, 0, 4, 3), ...sheet('wall', 'brick', 'y', 0, 0, 0, 8, 3), ...sheet('wall', 'brick', 'y', 4, 4, 0, 4, 3), ...sheet('wall', 'brick', 'y', 0, 8, 0, 4, 3)];
    const up = house(4, 4, 3, { i: 20 }).map((p) => ({ ...p, frame: 7 })), build = make([...L, ...up], [{ id: 1, z: Z }, { id: 7, z: 130 }]), rooms = findRooms(build); assert.equal(rooms.length, 2); const [l, u] = rooms; assert.equal(l.size, null); assert.equal(l.volume, 144); assert.equal(u.frame, 7);
    const at = (x, y, z) => roomAt(rooms, build, x, y, z)?.id ?? null; assert.equal(at(1, 7, Z), l.id); assert.equal(at(1, 7, Z + 2.99), l.id); assert.equal(at(1, 7, Z + 3), null); assert.equal(at(7, 7, Z + 1), null); assert.equal(at(1, 7, Z - 0.05), null); assert.equal(at(21, 1, 130), u.id); assert.equal(at(21, 1, Z), null); assert.equal(at(-0.01, 1, Z), null);
    assert.deepEqual(findRooms(make([])), []); assert.equal(roomAt([], build, 1, 1, 1), null);
  });

  test(`${how}: foundations on two levels: the skirt of the higher one shuts the room at the step, and nobody lives under it`, () => {
    const P = [...sheet('foundation', 'timber', 'z', 0, 0, 0, 8, 12), ...sheet('foundation', 'timber', 'z', 8, 0, 1, 4, 12), ...sides('brick', 0, 0, 0, 12, 12, 6), ...sheet('roof', 'brick', 'z', 0, 0, 6, 12, 12)], [r, ...more] = findRooms(make(P)); assert.equal(more.length, 0);
    assert.equal(r.volume, 8 * 12 * 6 + 4 * 12 * 5); assert.equal(r.ground, 144 + 12); assert.equal(r.size, null); assert.equal(sum(r.walls), 432 - 12 - 2 * 4); assert.equal(findHole(make(P), 2, 2, Z), null);
    const o = findHole(make(without(P, 'x', 12, 4, 1, 1, 2)), 2, 2, Z); assert.equal(o.text, 'a gap of 1 × 2 m in the east wall'); assert.equal(findRooms(make([...sheet('foundation', 'timber', 'z', 0, 0, 0, 4, 4), ...sheet('foundation', 'timber', 'z', 4, 0, 2, 4, 4)])).length, 0);
  });

  // ---- the hole ----
  const P = house(12, 12, 6), cases = [
    ['a missing wall panel', without(P, 'x', 12, 4, 0, 4, 6), [6, 6, 0], ['a gap of 4 × 6 m in the east wall', 12, 6, 3]],
    ['a missing roof piece', without(P, 'z', 4, 8, 6, 4, 4), [1, 1, 0], ['a gap of 4 × 4 m in the roof', 6, 10, 6]],
    ['a doorway without a door', without(P, 'y', 5, 0, 0, 1, 2), [10, 10, 0], ['a gap of 1 × 2 m in the south wall', 5.5, 0, 1]],
    ['a missing piece of floor', without(P, 'z', 0, 4, 0, 4, 4), [9, 9, 0], ['a gap of 4 × 4 m in the floor', 2, 6, 0]],
    ['two small gaps: the smaller', without(without(P, 'y', 5, 12, 0, 1, 2), 'x', 0, 3, 5, 1, 1), [6, 6, 0], ['a gap of 1 × 1 m in the west wall', 0, 3.5, 5.5]],
    ['a doorway and a missing roof piece: the smaller', without(without(P, 'y', 5, 12, 0, 1, 2), 'z', 4, 4, 6, 4, 4), [6, 6, 0], ['a gap of 1 × 2 m in the north wall', 5.5, 12, 1]],
    ['a whole side open, and a doorway: the side', without(without(P, 'x', 12, 0, 0, 12, 6), 'x', 0, 3, 0, 1, 2), [2, 2, 0], ['a gap of 12 × 6 m in the east wall', 12, 6, 3]],
    ['most of a side open, and a doorway: the side', without(without(P, 'x', 12, 0, 0, 8, 6), 'x', 0, 3, 0, 1, 2), [2, 2, 0], ['a gap of 8 × 6 m in the east wall', 12, 4, 3]],
    ['four walls without a roof', P.filter((p) => p.type !== 'roof'), [6, 6, 0], ['a gap of 12 × 12 m in the roof', 6, 6, 6]],
    ['four walls without a roof, and a doorway: the roof', without(P.filter((p) => p.type !== 'roof'), 'y', 5, 0, 0, 1, 2), [6, 6, 0], ['a gap of 12 × 12 m in the roof', 6, 6, 6]],
    ['half a roof', without(P, 'z', 4, 0, 6, 8, 12), [1, 1, 0], ['a gap of 8 × 12 m in the roof', 8, 6, 6]],
    ['two gaps of one size: the nearer', without(without(P, 'y', 1, 0, 0, 1, 2), 'y', 10, 12, 0, 1, 2), [9, 9, 0], ['a gap of 1 × 2 m in the north wall', 10.5, 12, 1]],
    ['a gap in a corner: both walls end early', without(without(P, 'x', 12, 8, 0, 4, 6), 'y', 9, 12, 0, 3, 6), [2, 2, 0], ['a gap of 3 × 6 m in the north wall', 10.5, 12, 3]],
    ['a gap high up in the corner, in wall and roof', without(without(P, 'x', 12, 8, 2, 4, 4), 'z', 8, 8, 6, 4, 4), [2, 2, 0], ['a gap of 4 × 4 m in the', null]],
    ['the wall is a metre too low', [...sheet('foundation', 'timber', 'z', 0, 0, 0, 12, 12), ...sides('brick', 0, 0, 0, 12, 12, 5), ...sheet('roof', 'brick', 'z', 0, 0, 6, 12, 12)], [10, 6, 0], ['a gap of 12 × 1 m in the east wall', 12, 6, 5.5]],
    ['a terrace outside the gap', [...without(P, 'x', 12, 4, 0, 1, 2), ...sheet('foundation', 'timber', 'z', 12, 0, 0, 8, 12)], [6, 6, 0], ['a gap of 1 × 2 m in the east wall', 12, 4.5, 1]],
    ['a covered porch outside the doorway', [...without(P, 'x', 12, 4, 0, 1, 2), ...sheet('foundation', 'timber', 'z', 12, 0, 0, 4, 12), ...sheet('roof', 'timber', 'z', 12, 0, 6, 4, 12), ...sheet('wall', 'timber', 'y', 12, 0, 0, 4, 6)], [6, 6, 0], ['a gap of 1 × 2 m in the east wall', 12, 4.5, 1]],
    ['a side open under a roof that reaches further', [...without(P, 'x', 12, 0, 0, 12, 6), ...sheet('foundation', 'timber', 'z', 12, 0, 0, 2, 12), ...sheet('roof', 'timber', 'z', 12, 0, 6, 2, 12)], [6, 6, 0], ['a gap of 12 × 6 m in the east wall', 12, 6, 3]],
    ['the roof hangs lower than the wall tops', [...without(P.filter((p) => p.type !== 'roof'), 'z', 0, 0, 0, 0, 0), ...without(sheet('roof', 'brick', 'z', 0, 0, 4, 12, 12), 'z', 4, 4, 4, 2, 2)], [1, 1, 0], ['a gap of 2 × 2 m in the roof', 5, 5, 4]],
    ['rooms joined by an open passage, the gap in the other one', without([...without(P, 'x', 12, 5, 0, 2, 3), ...house(6, 12, 6, { i: 12 }).filter((p) => !(p.dir === 'x' && p.i === 12))], 'x', 18, 2, 0, 4, 4), [2, 2, 0], ['a gap of 4 × 4 m in the east wall', 18, 4, 2]],
    ['a hatch up to a storey without a roof', [...without(house(6, 6, 3), 'z', 2, 2, 3, 2, 2), ...sides('brick', 0, 0, 3, 6, 6, 3)], [1, 1, 0], ['a gap of 2 × 2 m in the roof', 3, 3, 3]],
    ['a gap to a narrow yard between houses', [...without(P, 'x', 12, 4, 0, 4, 4), ...sheet('foundation', 'timber', 'z', 12, 0, 0, 2, 12), ...house(6, 12, 6, { i: 14 }), ...sheet('wall', 'brick', 'y', 12, 12, 0, 2, 6)], [6, 6, 0], ['a gap of 4 × 4 m in the east wall', 12, 6, 2]],
    ['a long hall with a third of its roof', without(house(8, 32, 4), 'z', 0, 12, 4, 8, 20), [1, 1, 0], ['a gap of 8 × 20 m in the roof', 4, 22, 4]],
    ['a long passage, one end open', without(house(3, 20, 3), 'y', 0, 20, 0, 3, 3), [1, 1, 0], ['a gap of 3 × 3 m in the north wall', 1.5, 20, 1.5]],
    ['a gap that is no rectangle: the largest one in it', without(without(P, 'x', 12, 0, 0, 4, 4), 'x', 12, 4, 0, 2, 2), [6, 6, 0], ['a gap of 4 × 4 m in the east wall', 12, 2, 2]],
  ];
  for (const [what, Q, me, [text, x, y, z]] of cases) test(`${how}: the hole: ${what}`, () => {
    const o = findHole(make(Q), me[0] + 0.5, me[1] + 0.5, Z + me[2]); assert.ok(o, 'found nothing'); assert.ok(o.text.startsWith(text), `${o.text}, not ${text}`); if (x === null) return;
    assert.equal(o.text, text); assert.deepEqual([o.x, o.y, +(o.z - Z).toFixed(6)], [x, y, z]); const [, w, h] = /of (\d+) × (\d+) m/.exec(o.text); assert.deepEqual([o.w, o.h], [+w, +h]); assert.equal(o.dir, /roof|floor/.test(o.text) ? 'z' : /east|west/.test(o.text) ? 'x' : 'y');
  });
  test(`${how}: the hole: the same one from everywhere in the box, and gone once it is filled`, () => {
    const open = make(without(P, 'x', 12, 4, 0, 1, 2)), seen = new Set(); for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) for (const k of [0, 1, 5]) seen.add(findHole(open, i + 0.5, j + 0.5, Z + k + 0.2)?.text); assert.deepEqual([...seen], ['a gap of 1 × 2 m in the east wall']);
    const full = make([...without(P, 'x', 12, 4, 0, 1, 2), opening('door', 'x', 12, 4, 0)]); assert.equal(findHole(full, 6, 6, Z), null); assert.equal(findRooms(full).length, 1);
  });
  const field = sheet('foundation', 'timber', 'z', 0, 0, 0, 12, 12), wall = (q) => [field, sheet('wall', 'brick', 'x', 0, 0, 0, 12, 6), sheet('wall', 'brick', 'x', 12, 0, 0, 12, 6), sheet('wall', 'brick', 'y', 0, 0, 0, 12, 6), sheet('wall', 'brick', 'y', 0, 12, 0, 12, 6)].slice(0, q + 1).flat();
  const nothing = [
    ['on a bare foundation', field, [6, 6, 0]], ['one wall', wall(1), [6, 6, 0]], ['two walls', wall(2), [6, 6, 0]], ['three walls and no roof', wall(3), [6, 6, 0]], ['a roof and one wall', [...wall(1), ...sheet('roof', 'brick', 'z', 0, 0, 6, 12, 12)], [6, 6, 0]],
    ['in a closed room', P, [6, 6, 0]], ['in a closed room with its door open', [...P, opening('door', 'x', 0, 2, 0)], [1, 2, 0]], ['outside, in front of the gap', without(P, 'x', 12, 4, 0, 4, 6), [13, 6, 0]], ['on the roof, beside the gap', without(P, 'z', 4, 4, 6, 4, 4), [2, 2, 6]], ['above the gap in the roof', without(P, 'z', 4, 4, 6, 4, 4), [6, 6, 6]], ['far away', without(P, 'x', 12, 4, 0, 4, 6), [60, 60, 0]],
    ['a yard between two houses', [...sheet('foundation', 'timber', 'z', 12, 0, 0, 8, 12), ...P, ...house(12, 12, 6, { i: 20 })], [16, 6, 0]], ['under a roof that reaches over the wall', [...P, ...sheet('foundation', 'timber', 'z', 12, 0, 0, 2, 12), ...sheet('roof', 'timber', 'z', 12, 0, 6, 2, 12)], [12, 6, 0]],
    ['in the closed room beside one with a gap', without([...P, ...house(6, 12, 6, { i: 12 }).filter((p) => !(p.dir === 'x' && p.i === 12))], 'x', 18, 2, 0, 4, 4), [2, 2, 0]], ['nothing built', [], [0, 0, 0]],
  ];
  for (const [what, Q, me] of nothing) test(`${how}: no hole: ${what}`, () => { const o = findHole(make(Q), me[0] + 0.5, me[1] + 0.5, Z + me[2]); assert.equal(o, null, o?.text); });
}

test('it is quick: 300 pieces, 20 x 20 x 8 m in eight rooms', () => {
  const P = [...house(20, 20, 8), ...sheet('wall', 'timber', 'x', 8, 0, 0, 20, 8), ...sheet('wall', 'timber', 'y', 0, 12, 0, 20, 8), ...sheet('floor', 'timber', 'z', 0, 0, 4, 20, 20)]; while (P.length < 300) P.push(piece('foundation', 'timber', 'z', 20 + 4 * (P.length % 10), 4 * Math.floor(P.length / 10) - 80, 0, 4, 4));
  const median = (f) => { const t = []; for (let n = 0; n < 15; n++) { const b = stand(P), a = performance.now(); f(b); t.push(performance.now() - a); } return t.sort((a, b) => a - b)[7]; }; assert.equal(findRooms(stand(P)).length, 8);
  const rooms = median(findRooms); assert.ok(rooms < 15, `${rooms.toFixed(1)} ms`); const Q = without(P, 'z', 1, 1, 8, 1, 1), hole = median((b) => findHole(b, 2, 2, Z + 5)); assert.ok(hole < 15 && Q.length > 300, `${hole.toFixed(1)} ms`);
});

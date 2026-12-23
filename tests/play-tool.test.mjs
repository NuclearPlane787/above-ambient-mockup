// node --test tests/play-tool.test.mjs: building as a player does it, with an eye 1.7 m above the floor, a direction and clicks.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/play/numbers.js';
import { createBuild } from '../src/play/build.js';
import { createTool } from '../src/play/tool.js';
import { findRooms } from '../src/play/rooms.js';
import { hash } from '../src/gen/noise.js';

const EYE = 1.7, land = { height: () => 100 };
function game(more = {}, L = land, sim = null) { const G = { next: 1, era: 1, frames: [], pieces: [], machines: [], stores: [], heaps: [], belts: [], crates: {}, undo: [], ...more }, build = createBuild(G, N, L), s = sim?.(G, build) ?? null; return { G, build, sim: s, tool: createTool({ G, N, build, sim: s, land: L }) }; }
// Stand at x, y with the feet at z, look at a point, wavering by so many degrees, and click
function aimAt(tool, [x, y, z], [u, v, w], off = [0, 0]) {
  const dx = u - x, dy = v - y, dz = w - z - EYE, yaw = Math.atan2(dx, dy) + off[0] * Math.PI / 180, pitch = Math.atan2(dz, Math.hypot(dx, dy)) + off[1] * Math.PI / 180; tool.aim({ x, y, z: z + EYE }, { x: Math.sin(yaw) * Math.cos(pitch), y: Math.cos(yaw) * Math.cos(pitch), z: Math.sin(pitch) }); return tool.ghost;
}
const FEET = 100, FLOOR = 100.15;
function sevenClicks({ tool, build, G }, stand, at, w, d, h, waver = () => [0, 0]) {
  const clicks = []; let [x, y] = at; const click = (from, to) => { const g = aimAt(tool, from, to, waver(clicks.length)); const r = tool.click(); clicks.push([tool.id, g?.text, g?.why, r.said]); return r; };
  tool.pick('foundation'); click(stand.ground, [x, y, FEET]); const start = tool.first; for (let n = 0; n < 6; n++) { const g = aimAt(tool, stand.ground, [start.x + w, start.y + d, FLOOR], waver(n + 20)); if (g.size[0] === w && g.size[1] === d) break; } clicks.push(['foundation', tool.ghost.text, tool.ghost.why, tool.click().said]);   // a player looks at the size of the ghost before the second click
  if (tool.first === null && G.pieces.length) { x = Math.min(...G.pieces.map((p) => p.i)); y = Math.min(...G.pieces.map((p) => p.j)); }
  tool.pick('wall'); while (tool.height < h) tool.lift(1); while (tool.height > h) tool.lift(-1); click(stand.walls, [x, y, FLOOR]); click(stand.walls, [x + w, y + d, FLOOR]);
  tool.pick('roof'); click(stand.roof[0], stand.roof[1] ?? [x, y, FLOOR + h]); click(stand.roof[2] ?? stand.roof[0], stand.roof[3] ?? [x + w, y + d, FLOOR + h]);
  tool.pick('door'); click(stand.door[0], stand.door[1]); return clicks;
}
const closed = ({ build }, w, d, h, why) => { const r = findRooms(build); assert.equal(r.length, 1, why); assert.deepEqual(r[0].size, [w, d, h], why); assert.equal(r[0].openings.length, 1, why); assert.equal(r[0].openings[0].type, 'door', why); };

test('a closed box of 12 x 12 x 6 m with a door: seven clicks, from inside', () => {
  const g = game(), c = sevenClicks(g, { ground: [6, 6, FEET], walls: [16, 15, FLOOR], roof: [[16, 15, FLOOR]], door: [[16, 15, FLOOR], [16.4, 10, FLOOR + 1.1]] }, [10, 10], 12, 12, 6); assert.equal(c.length, 7); closed(g, 12, 12, 6, JSON.stringify(c)); assert.equal(g.G.pieces.length, 43); assert.equal(g.G.frames.length, 1);
});
test('the same from outside: walls from the land, the roof from its two corners you see', () => {
  const g = game(), c = sevenClicks(g, { ground: [6, 6, FEET], walls: [7, 8, FEET], roof: [[3, 3, FEET], [10, 22, FLOOR + 6], [3, 3, FEET], [22, 10, FLOOR + 6]], door: [[14, 5, FEET], [15.5, 10, FLOOR + 1.2]] }, [10, 10], 12, 12, 6); closed(g, 12, 12, 6, JSON.stringify(c));
});
test('the same from in front: the roof along the top of the one wall you see', () => {
  const g = game(), c = sevenClicks(g, { ground: [16, 4, FEET], walls: [16, 6, FEET], roof: [[16, 1, FEET], [10, 10, FLOOR + 6], [16, 1, FEET], [22, 10, FLOOR + 6]], door: [[16, 5, FEET], [16.5, 10, FLOOR + 0.8]] }, [10, 10], 12, 12, 6); closed(g, 12, 12, 6, JSON.stringify(c));
});
test('with an unsteady hand: 300 boxes of all sizes from all over the place, a third of a degree off', () => {
  let bad = 0, n = 0; const seen = [];
  for (let q = 0; q < 300; q++) {
    const r = (k) => hash(q, k, 31), w = 4 * (1 + Math.floor(r(1) * 4)), d = 4 * (1 + Math.floor(r(2) * 4)), h = [3, 4, 5, 6][Math.floor(r(3) * 4)], x = 10, y = 10, inside = [x + 1.5 + r(4) * (w - 3), y + 1.5 + r(5) * (d - 3), FLOOR], out = [x - 2 - r(6) * 5, y - 2 - r(7) * 5, FEET], g = game(); let k = 10;
    const waver = () => [(hash(q, k++, 32) - 0.5) * 0.66, (hash(q, k++, 32) - 0.5) * 0.66], c = sevenClicks(g, { ground: out, walls: r(8) < 0.5 ? out : inside, roof: [inside], door: [inside, [x + w / 2 + 0.2, y, FLOOR + 1]] }, [x, y], w, d, h, waver), rooms = findRooms(g.build); n++;
    if (rooms.length !== 1 || rooms[0].size?.join() !== [w, d, h].join() || rooms[0].openings.length !== 1) { bad++; seen.push([w, d, h, inside, out, c]); }
  }
  assert.ok(bad <= 3, `${bad} of ${n} came out wrong: ${JSON.stringify(seen[0])}`);
});
test('aiming at the sky or past the edge: the height being built at, up to 40 m', () => {
  const { tool, build } = game(); tool.pick('foundation'); aimAt(tool, [0, 0, 100], [8, 8, 100]); tool.click(); const g = aimAt(tool, [0, 0, 100], [20, 20, 100.15]); assert.equal(g.ok, true); const far = tool.ghost; tool.aim({ x: 0, y: 0, z: 101.7 }, { x: 0, y: 1, z: 0.4 }); assert.equal(tool.ghost, far, 'the last good place stays while you look at the sky'); tool.click(); assert.equal(build.pieces.length, 9);
  tool.pick('wall'); tool.aim({ x: 14, y: 14, z: 101.85 }, { x: 0.6, y: 0.8, z: 0.3 }); assert.equal(tool.ghost, null); assert.equal(tool.click().said, 'Nothing to build on within 40 m');
});
test('the corner of a floor takes the aim, from inside and from outside, near and far', () => {
  const { tool, build } = game(); build.place(build.plan('foundation', { x: 0, y: 0, z: 100 }, { x: 16, y: 16, z: 100 })); tool.pick('wall');
  for (const [from, z] of [[[8, 8], FLOOR], [[1, 1], FLOOR], [[15, 2], FLOOR], [[-3, -4], FEET], [[8, -6], FEET], [[24, 20], FEET]]) for (const c of [[0, 0], [16, 0], [16, 16], [0, 16]]) for (const off of [[0, 0], [0.4, 0.2], [-0.4, -0.3]]) { aimAt(tool, [...from, z], [...c, FLOOR], off); tool.click(); assert.ok(tool.first && tool.first.x === c[0] && tool.first.y === c[1], `${c} from ${from}: ${JSON.stringify(tool.first)}`); assert.ok(tool.first.on); tool.cancel(); }
  aimAt(tool, [8, 8, FLOOR], [5, 5, FLOOR]); tool.click(); assert.deepEqual([tool.first.x, tool.first.y], [5, 5], 'and any other point is free to choose');
});
test('a wall inside, a wall on bare land, and one drawn back to where it began', () => {
  const { tool, build, G } = game(); build.place(build.plan('foundation', { x: 0, y: 0, z: 100 }, { x: 12, y: 12, z: 100 })); tool.pick('wall'); const from = [6, 3, FLOOR]; aimAt(tool, from, [0, 6, FLOOR]); tool.click(); aimAt(tool, from, [12, 6, FLOOR]); assert.deepEqual(tool.ghost.size, [12, 0, 4]); tool.click(); assert.equal(G.pieces.filter((p) => p.type === 'wall').length, 3); assert.ok(G.pieces.at(-1).dir === 'y' && G.pieces.at(-1).j === 6);
  aimAt(tool, [60, 60, FEET], [64, 66, FEET]); tool.click(); aimAt(tool, [60, 60, FEET], [70, 66, FEET]); assert.equal(tool.ghost.ok, true, tool.ghost.why); tool.click(); assert.equal(G.frames.length, 2);
});
test('doors and vents by aiming: the cell you look at; an open door is built through', () => {
  const g = game(); sevenClicks(g, { ground: [6, 6, FEET], walls: [16, 15, FLOOR], roof: [[16, 15, FLOOR]], door: [[16, 15, FLOOR], [16.4, 10, FLOOR + 1.1]] }, [10, 10], 12, 12, 6); const { tool, build, G } = g, inside = [16, 14, FLOOR];
  tool.pick('wall_vent'); aimAt(tool, inside, [22, 13.3, FLOOR + 0.4]); assert.deepEqual([tool.ghost.pieces[0].dir, tool.ghost.pieces[0].i, tool.ghost.pieces[0].j, tool.ghost.pieces[0].k], ['x', 22, 13, 0]); tool.click(); aimAt(tool, inside, [22, 13.3, FLOOR + 5.6]); assert.equal(tool.ghost.pieces[0].k, 5); tool.click();
  tool.pick('roof_vent'); aimAt(tool, inside, [18.1, 16.4, FLOOR + 6]); assert.equal(tool.ghost.ok, true, tool.ghost.why); assert.deepEqual([tool.ghost.pieces[0].w, tool.ghost.pieces[0].h], [2, 1]); tool.turn(); assert.deepEqual([tool.ghost.pieces[0].w, tool.ghost.pieces[0].h], [1, 2]); tool.click(); assert.equal(G.pieces.filter((p) => /vent/.test(p.type)).length, 3);
  tool.pick('door'); aimAt(tool, inside, [16.4, 10, FLOOR + 1]); assert.equal(tool.ghost.ok, false); assert.equal(tool.click().said, 'A door is there already'); aimAt(tool, inside, [16, 16, FLOOR]); assert.equal(tool.click().said, 'A door goes into a wall');
  tool.pick('stove'); const door = G.pieces.find((p) => p.type === 'door'); aimAt(tool, [16.5, 6, FEET], [16.5, 12.5, FLOOR]); assert.ok(tool.ghost.machine.j < 10); build.setOpen(door.id, true); aimAt(tool, [16.5, 6, FEET], [16.5, 12.5, FLOOR]); assert.deepEqual([tool.ghost.machine.i, tool.ghost.machine.j, tool.ghost.ok], [16, 12, true]);
});
test('the list, the keys, the materials, turning and lifting', () => {
  const { tool, G } = game({ crates: { kiln: 1 } }), all = tool.list(); assert.deepEqual(all.filter((e) => e.group === 'piece').map((e) => e.key), ['1', '2', '3', '4', '5', '6', '7', '8', '9']); assert.equal(all.find((e) => e.id === 'kiln').count, 1); assert.deepEqual(all.find((e) => e.id === 'wall').mats, ['timber', 'brick']); assert.equal(new Set(all.map((e) => e.id)).size, all.length); for (const e of all) assert.ok(e.name && e.cost && ['line', 'rectangle', 'spot'].includes(e.how) && Number(e.key) <= 9, e.id);
  assert.equal(all.find((e) => e.id === 'wall').cost, '3 kg timber a m²'); tool.pick('wall'); assert.equal(tool.on, true); tool.nextMat(); assert.equal(tool.mat, 'brick'); tool.nextMat(); assert.equal(tool.mat, 'timber'); assert.equal(tool.height, 4); tool.lift(1); assert.equal(tool.height, 5); for (let n = 0; n < 9; n++) tool.lift(1); assert.equal(tool.height, 8); for (let n = 0; n < 9; n++) tool.lift(-1); assert.equal(tool.height, 2);
  tool.pick('foundation'); aimAt(tool, [0, 0, 100], [5, 5, 100]); const z = tool.ghost.frame.z; tool.lift(1); assert.equal(tool.ghost.frame.z, z + 1); tool.pick(null); assert.equal(tool.id, null); G.era = 2; assert.deepEqual(tool.list().find((e) => e.id === 'roof').mats, ['timber', 'brick', 'steel']);
});
test('taking down: what you look at, all of it back; undo brings it back', () => {
  const g = game(); sevenClicks(g, { ground: [6, 6, FEET], walls: [16, 15, FLOOR], roof: [[16, 15, FLOOR]], door: [[16, 15, FLOOR], [16.4, 10, FLOOR + 1.1]] }, [10, 10], 12, 12, 6); const { tool, build, G } = g, n = G.pieces.length; tool.take(); assert.ok(tool.taking && tool.on); aimAt(tool, [16, 15, FLOOR], [22, 15, FLOOR + 2]); assert.equal(tool.ghost.ok, false); assert.equal(tool.ghost.pieces[0].type, 'wall');
  const r = tool.click(); assert.equal(r.said, 'Wall: 48 kg timber back'); assert.equal(G.pieces.length, n - 1); assert.equal(findRooms(build).length, 0); assert.equal(build.undo(), 'Put back: a wall'); assert.equal(findRooms(build).length, 1); tool.take(); assert.equal(tool.taking, false);
});
test('the ghost is worked out again only when something changed', () => { const { tool, build } = game(); build.place(build.plan('foundation', { x: 0, y: 0, z: 100 }, { x: 12, y: 12, z: 100 })); tool.pick('wall'); aimAt(tool, [6, 3, FLOOR], [3, 6, FLOOR]); const g = tool.ghost; aimAt(tool, [6, 3, FLOOR], [3.05, 6.05, FLOOR]); assert.equal(tool.ghost, g); aimAt(tool, [6, 3, FLOOR], [4, 6, FLOOR]); assert.notEqual(tool.ghost, g); });
test('a double click where a wall begins draws nothing; undo between two clicks forgets the first', () => {
  const { tool, build, G } = game(); build.place(build.plan('foundation', { x: 0, y: 0, z: 100 }, { x: 12, y: 12, z: 100 })); tool.pick('wall'); aimAt(tool, [6, 6, FLOOR], [0, 0, FLOOR]); tool.click(); tool.click(); tool.click(); assert.equal(G.pieces.length, 9); assert.ok(tool.first); build.undo(); aimAt(tool, [6, 6, FLOOR], [12, 12, FLOOR]); assert.equal(tool.first, null); tool.click(); assert.equal(G.pieces.length, 0);
});

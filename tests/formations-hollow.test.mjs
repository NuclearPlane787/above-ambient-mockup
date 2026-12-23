// Frost Hollow's seven shapes on the land they stand on: the size that was asked for, their triangles, the holes and ways that are
// their idea, the same bytes twice, and quick enough to bake.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../src/formations/shapes-hollow.js';
import { buildShape, rooted, dice, MOST_TRIS } from '../src/formations/kit.js';
import { hashText } from '../src/gen/noise.js';
import { landAt, groundAt, places, render, holesIn, sizeOf, SIDES } from '../tools/shape.mjs';

const land = await landAt(), at = places(), made = new Map();
const busy = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };      // this process's own work in ms: what else the machine is doing doesn't count
const of = (id) => { if (!made.has(id)) { const def = SHAPES[id], p = { ...at.get(id), ...def.place }, ground = groundAt(land, { yaw_deg: 0, ...p }), t = busy(), mesh = buildShape(id, def, ground); made.set(id, { def, p, ground, mesh, ms: busy() - t, size: sizeOf(mesh, ground) }); } return made.get(id); };
// the same solid the mesh was made from: metres to the stone
const solid = (id) => { const { def, ground } = of(id); return rooted(def.make(dice(hashText(`formation ${id}`)), { ground, H: def.size[1], W: def.size[0], D: def.size[2] }).f, def.foot ?? 1); };
const holes = (id) => { const { mesh, size } = of(id), reach = Math.max(size.w, size.d, size.h) * 0.62, scale = Math.min(380 * 0.86 / Math.max(size.w, size.d), 300 * 0.72 / size.h); return SIDES.map(([, yaw]) => holesIn(render(mesh, () => -500, reach, { yaw, scale, mid: size.h * 0.45 }, true))); };
// is there a straight way 3 m wide and 3 m high from one side to the other, with the land as its floor? along: 'z' (front to back) or 'x'
const way = (id, along, reach) => {
  const f = solid(id), { ground } = of(id), free = (x, z) => [0.4, 1.7, 3].every((y) => f(x, ground(x, z) + y, z) > 0);
  for (let turn = 0; turn <= 12; turn++) for (let off = 0; off <= 14; off++) { const k = Math.tan((turn % 2 ? -1 : 1) * Math.ceil(turn / 2) * 2 * Math.PI / 180), o = (off % 2 ? -1 : 1) * Math.ceil(off / 2) * 0.75; let ok = true; for (let t = -reach; ok && t <= reach; t += 0.75) for (const s of [-1.5, 0, 1.5]) { const u = o + k * t + s; if (!(along === 'z' ? free(u, t) : free(t, u))) { ok = false; break; } } if (ok) return true; } return false;
};

test('all seven are there', () => assert.deepEqual(Object.keys(SHAPES), ['latch', 'tent', 'quarters', 'anvil', 'eyelet', 'comb', 'beak']));
for (const id of Object.keys(SHAPES)) test(`${id}: size, triangles, the same twice, quick`, () => {
  const { def, p, ground, mesh, ms, size } = of(id), near = (v, w, what) => assert.ok(Math.abs(v / w - 1) <= 0.15, `${what} ${v.toFixed(1)} m, asked ${w}`);
  near(size.w, p.width_m, 'width'); near(size.h, p.height_m, 'height'); near(def.size[0], p.width_m, 'the width it asks for'); near(def.size[1], p.height_m, 'the height it asks for');   // the layout holds what came out of the bake
  const tris = mesh.index.length / 3, corners = mesh.position.length / 3; assert.ok(tris >= 3000 && tris <= MOST_TRIS, `${tris} triangles`); assert.ok(corners * 36 + tris * 6 <= 400 * 1024, `${corners} corners make the file too big`); assert.ok(corners < 65536);
  for (const list of [mesh.position, mesh.normal, mesh.color, mesh.more]) assert.ok(list.every(Number.isFinite));
  const t = busy(), again = buildShape(id, def, ground), quickest = Math.min(ms, busy() - t); for (const k of ['position', 'normal', 'color', 'more', 'index']) assert.deepEqual(again[k], mesh[k], k);
  assert.ok(quickest < 2000, `${quickest.toFixed(0)} ms`);
});
test('the Eyelet has its one hole, from the front and from the back, and none from its ends', () => { const [front, left, back, right] = holes('eyelet'); assert.deepEqual([front, back, left, right], [1, 1, 0, 0]); });
test('there is air under the Latch\'s boulder, and stone on both sides of it', () => { const f = solid('latch'); assert.ok(f(0, 3.5, 0) > 2); assert.ok(f(0, 17, 0) < -5); assert.ok(f(-19, 5, 0) < 0 && f(18, 3, 0) < 0); });
test('the trail goes through the Tent, and there is no way across it', () => { assert.ok(way('tent', 'z', 30)); assert.ok(!way('tent', 'x', 30)); });
test('two lanes cross in the Quarters', () => { assert.ok(way('quarters', 'z', 34), 'front to back'); assert.ok(way('quarters', 'x', 36), 'side to side'); });
test('the Anvil\'s foot is thin, and not under its middle', () => { const f = solid('anvil'); let a = null, b = null; for (let x = -20; x <= 20; x += 0.1) if (f(x, 10, 0) < 0) { a ??= x; b = x; } assert.ok(b - a < 9, `${(b - a).toFixed(1)} m`); const { size } = of('anvil'); assert.ok(Math.abs((a + b) / 2 - (size.x0 + size.x1) / 2) > 4); });
test('six slabs of the Comb stand, one is a stump', () => {
  const f = solid('comb'), { ground } = of('comb'), count = (up) => { let n = 0, was = false; for (let x = -76; x <= 76; x += 0.5) { let on = false; for (let z = -7; z <= 7 && !on; z += 1) on = f(x, ground(x, 0) + up, z) < 0; if (on && !was) n++; was = on; } return n; };
  assert.equal(count(5), 7); assert.equal(count(14), 6);
});
test('nobody stands on the four on the walls', () => { for (const id of ['latch', 'eyelet', 'comb', 'beak']) assert.equal(SHAPES[id].climb, false); });

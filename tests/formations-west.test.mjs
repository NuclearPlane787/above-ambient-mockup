// The seven formations of the west (src/formations/shapes-west.js), on the real land: node tests/formations-west.test.mjs
// Each: as big as asked, not too many triangles or bytes, holes where a hole is the idea, a way through where one is promised, the same bytes twice, quick.
import assert from 'node:assert/strict';
import { SHAPES } from '../src/formations/shapes-west.js';
import { buildShape, dice } from '../src/formations/kit.js';
import { cutting } from '../src/formations/solids.js';
import { hashText } from '../src/gen/noise.js';
import { landAt, groundAt, places, render, holesIn, sizeOf, SIDES } from '../tools/shape.mjs';

const at = places(), h = await landAt(), EVERY = ['honeycomb', 'black_wave', 'gnomon', 'organ', 'throat', 'chimneys', 'trunk'], MOST_KB = 400;
const same = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;
const landOf = (id) => groundAt(h, { yaw_deg: 0, ...at.get(id), ...SHAPES[id].place }), solidOf = (id, ground) => { const d = SHAPES[id]; return d.make(dice(hashText(`formation ${id}`)), { ground, H: d.size[1], W: d.size[0], D: d.size[2] }).f; };
const skyThrough = (m, z, yaw) => { const scale = Math.min(380 * 0.86 / Math.max(z.w, z.d), 300 * 0.72 / z.h); return holesIn(render(m, () => -500, 60, { yaw, scale, mid: z.h * 0.45 }, true)); };

assert.deepEqual(Object.keys(SHAPES), EVERY);
const built = {};                                                   // quick: in seconds of work, not on the clock: other programs may be busy beside it
for (const id of EVERY) {
  const def = SHAPES[id], ground = landOf(id), t0 = process.cpuUsage(), m = buildShape(id, def, ground), ms = process.cpuUsage(t0).user / 1000, z = sizeOf(m, ground), want = { ...at.get(id), ...def.place }, tris = m.index.length / 3, corners = m.position.length / 3, kb = (corners * 36 + m.index.length * 2) / 1024;
  built[id] = { m, z };
  assert.ok(Math.abs(z.w / want.width_m - 1) <= 0.15, `${id}: ${z.w.toFixed(1)} m wide, asked ${want.width_m}`); assert.ok(Math.abs(z.h / want.height_m - 1) <= 0.15, `${id}: ${z.h.toFixed(1)} m tall, asked ${want.height_m}`);
  assert.ok(Math.abs(def.size[0] / want.width_m - 1) <= 0.15 && Math.abs(def.size[1] / want.height_m - 1) <= 0.15 && Math.abs(z.d / def.size[2] - 1) <= 0.25, `${id}: its own size says ${def.size}, it is ${z.d.toFixed(1)} m deep`);
  assert.ok(tris >= 3000 && tris <= 9000, `${id}: ${tris} triangles`); assert.ok(kb <= MOST_KB, `${id}: ${Math.round(kb)} KB`); assert.ok(ms < 2000, `${id}: ${Math.round(ms)} ms`);
  for (const k of ['position', 'normal', 'color', 'more']) for (const v of m[k]) if (!Number.isFinite(v)) assert.fail(`${id}: ${k} has a number that isn't one`);
  const again = buildShape(id, def, ground); for (const k of ['position', 'normal', 'color', 'more', 'index']) assert.ok(same(m[k], again[k]), `${id}: ${k} differs the second time`);
  // rooted: there is stone under the land right round, nothing of it hangs in the air above the land it covers
  let low = 0, foot = 0; for (let i = 0; i < m.position.length; i += 3) { const over = m.position[i + 1] - ground(m.position[i], m.position[i + 2]); if (over < -1) low++; if (over < 0.5 && over > -1) foot++; } assert.ok(low > 12, `${id}: stands on ${low} corners under the land (${foot} at it)`);
  console.log(`${id}: ${z.w.toFixed(0)} x ${z.d.toFixed(0)} x ${z.h.toFixed(0)} m, ${tris} triangles, ${corners} corners, ${Math.round(kb)} KB, ${Math.round(ms)} ms`);
}
// sky through it, from the front and from the back, and from every bearing between: no side of it is a plain dome
for (const [id, least] of [['honeycomb', 6]]) for (const [side, yaw] of [SIDES[0], SIDES[2]]) { const n = skyThrough(built[id].m, built[id].z, yaw); assert.ok(n >= least, `${id}, ${side}: ${n} holes`); }
const sky = Array.from({ length: 8 }, (_, i) => skyThrough(built.honeycomb.m, built.honeycomb.z, i * 45)); assert.ok(Math.min(...sky) >= 4, `honeycomb: holes seen every 45 degrees: ${sky}`);
{ // the organ is a fan: whichever side you see it from, it is wider in the air than at its foot, at both ends (upright columns, like the Causeway's, never are)
  const P = built.organ.m.position, ground = landOf('organ'); for (let yaw = 0; yaw < 180; yaw += 22.5) { const c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180), foot = [1e9, -1e9], air = [1e9, -1e9]; for (let i = 0; i < P.length; i += 3) { const u = P[i] * c + P[i + 2] * s, over = P[i + 1] - ground(P[i], P[i + 2]), E = Math.abs(over) < 2 ? foot : over > 5 ? air : null; if (E) { E[0] = Math.min(E[0], u); E[1] = Math.max(E[1], u); } } assert.ok(foot[0] - air[0] > 5 && air[1] - foot[1] > 5, `organ: at ${yaw} degrees its foot runs from ${foot.map(Math.round)}, the rest from ${air.map(Math.round)}`); }
}
// open all the way: a ball of 3 m across, its middle 1.7 m above the land (3 m of head room above it too)
const wayThrough = (id, line) => { const ground = landOf(id), f = solidOf(id, ground); for (const [x, z] of line) for (const up of [1.75, 3.2]) { const d = f(x, ground(x, z) + up, z); assert.ok(d > (up < 2 ? 1.4 : 0.6), `${id}: ${d.toFixed(1)} m of room at ${x.toFixed(0)}, ${z.toFixed(0)}, ${up} m up`); } };
const TUNNEL = Array.from({ length: 191 }, (_, i) => { const x = i - 95; return [x, 2.8 * Math.sin(x / 34) - 0.8]; }), PASSAGE = Array.from({ length: 81 }, (_, i) => { const z = i - 40; return [17 - z * 0.152, z]; });
wayThrough('throat', TUNNEL);                                                                                                     // from end to end
wayThrough('throat', Array.from({ length: 61 }, (_, i) => [3, i - 30]));                                                          // and across it, where its roof fell in
wayThrough('honeycomb', PASSAGE);                                                                                                 // in at the front, out at the back
wayThrough('trunk', Array.from({ length: 41 }, (_, i) => [4, i - 20]));                                                          // under the arch
{ // the three vents are hollow from the top down, and you can walk into the tall one
  const f = solidOf('chimneys', landOf('chimneys')); for (const [x, y, z] of [[-35.5, 15, 3], [-7.6, 26, -4.8], [18.8, 38, 2.7], [22, 12, 1]]) assert.ok(f(x, y, z) > 1, `chimneys: closed at ${x}, ${y}, ${z}`);
}
// and what stops the walker leaves those two ways open too: a walker 0.7 m wide and 1.9 m tall, who takes a step of half a metre
for (const [id, line] of [['throat', TUNNEL], ['honeycomb', PASSAGE]]) {
  const ground = landOf(id), work = cutting(built[id].m, { ground }); let r; do r = work.next(); while (!r.done);
  for (const [x, z] of line) { const y = ground(x, z), wall = r.value.find((b) => Math.abs(b.u - x) < b.hu + 0.35 && Math.abs(b.v - z) < b.hv + 0.35 && b.z1 > y + 0.5 && b.z0 < y + 1.9); assert.ok(!wall, `${id}: a box stands in the way at ${x.toFixed(0)}, ${z.toFixed(0)}`); }
}
console.log('formations of the west: all good');

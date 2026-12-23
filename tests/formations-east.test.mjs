// The seven formations of the east: node --test tests/formations-east.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../src/formations/shapes-east.js';
import { buildShape, MOST_TRIS } from '../src/formations/kit.js';
import { landAt, groundAt, places, sizeOf, render, holesIn, SIDES } from '../tools/shape.mjs';

const IDS = ['seven_drums', 'egg', 'hood', 'whistle', 'amber_fall', 'oldest', 'marbles'], at = places(), land = await landAt();
// each is built twice: to compare the bytes, and to take the quicker time, since other work on the machine only ever adds to it
const timed = (make) => { const t = performance.now(), mesh = make(); return { mesh, ms: performance.now() - t }; };
const made = new Map(IDS.map((id) => { const def = SHAPES[id], ground = groundAt(land, { yaw_deg: 0, ...at.get(id), ...def.place }), [one, two] = [0, 1].map(() => timed(() => buildShape(id, def, ground))); return [id, { def, ground, mesh: one.mesh, again: two.mesh, ms: Math.min(one.ms, two.ms), size: sizeOf(one.mesh, ground) }]; }));
// what a body meets at (x, z): the mesh's surfaces over that spot, as heights
const over = (m, x, z) => { const P = m.position, I = m.index, out = []; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], D = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]); if (Math.abs(D) < 1e-9) continue; const u = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / D, v = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / D, w = 1 - u - v; if (u >= 0 && v >= 0 && w >= 0) out.push(u * P[a + 1] + v * P[b + 1] + w * P[c + 1]); } return out.sort((p, q) => p - q); };
// how much room there is over the land at a spot: nothing but the land underfoot, and the first rock above it
const room = ({ mesh, ground }, x, z) => { const g = ground(x, z), h = over(mesh, x, z).filter((y) => y > g + 0.2); return h.length ? h[0] - g : Infinity; };

test('all seven are there, and nothing else', () => assert.deepEqual(Object.keys(SHAPES).sort(), [...IDS].sort()));

for (const id of IDS) test(`${id}: size, triangles, time, whole numbers`, () => {
  const { def, mesh, ms, size } = made.get(id), row = { ...at.get(id), ...def.place }, near = (is, want, what) => assert.ok(Math.abs(is / want - 1) <= 0.15, `${what}: ${is.toFixed(1)} m, asked ${want}`);
  near(size.h, row.height_m, 'height'); near(size.w, row.width_m, 'width');
  const n = mesh.index.length / 3, corners = mesh.position.length / 3; assert.ok(n >= 4000 && n <= MOST_TRIS, `${n} triangles`); assert.ok(corners * 36 + mesh.index.length * 2 <= 400 * 1024, `${corners} corners`);
  assert.ok(ms < 2000, `${ms} ms`); for (const k of ['position', 'normal', 'color', 'more']) assert.ok(mesh[k].every(Number.isFinite), k);
  assert.ok(mesh.color.every((v) => v >= 0 && v <= 1));
});

test('the same bytes twice', () => { for (const id of IDS) { const { mesh, again } = made.get(id); for (const k of ['position', 'normal', 'color', 'more', 'index']) assert.deepEqual(Buffer.from(again[k].buffer), Buffer.from(mesh[k].buffer), `${id} ${k}`); } });

// How many separate things its outline falls apart into, seen from one side
const pieces = (mesh, size, yaw) => { const W = 380, H = 300, scale = Math.min(W * 0.86 / Math.max(size.w, size.d), H * 0.72 / size.h), px = render(mesh, () => -500, 100, { yaw, scale, mid: size.h * 0.45 }, true), seen = new Uint8Array(W * H); let n = 0; for (let s = 0; s < W * H; s++) { if (seen[s] || px[s * 3] > 128) continue; const q = [s]; seen[s] = 1; for (let k = 0; k < q.length; k++) for (const d of [1, -1, W, -W]) { const j = q[k] + d; if (j >= 0 && j < W * H && !seen[j] && px[j * 3] <= 128) { seen[j] = 1; q.push(j); } } if (q.length > 60) n++; } return n; };
test('seven drums and five marbles, with sky between them', () => { for (const [id, n] of [['seven_drums', 7], ['marbles', 5]]) { const { mesh, size } = made.get(id); assert.equal(pieces(mesh, size, 180), n, id); assert.equal(pieces(mesh, size, 0), n, id); } });

test('the hood gives shelter: room for twenty under it, with the sky shut out', () => { const h = made.get('hood'); let n = 0; for (let x = -24; x <= 20; x += 2) for (let z = -14; z <= 10; z += 2) { const r = room(h, x, z); if (r > 3 && r < 40) n++; } assert.ok(n * 4 > 200, `${n * 4} m²`); });
test('you can walk into the whistle, and its roof is gone', () => { const w = made.get('whistle'); for (let z = -18; z <= 0; z += 1) for (const x of [-1.5, 0, 1.5]) assert.ok(room(w, x, z) > 3, `at ${x} ${z}: ${room(w, x, z)}`); assert.equal(room(w, 0.5, 0), Infinity); });
test('you can walk behind the water of amber fall', () => { const a = made.get('amber_fall'); for (let x = -6; x <= 8; x += 2) { let wide = 0; for (let z = 0; z <= 16; z += 0.5) if (room(a, x, z) > 3 && room(a, x, z) < 30) wide += 0.5; assert.ok(wide >= 3, `at ${x}: ${wide} m`); } });
test('and through its horseshoe on either side of the water', () => { const a = made.get('amber_fall'); for (const [from, to] of [[[-9, -18], [-6, 22]], [[11, -18], [9, 22]]]) for (let k = 0; k <= 80; k++) { const x = from[0] + (to[0] - from[0]) * k / 80, z = from[1] + (to[1] - from[1]) * k / 80; assert.ok(room(a, x, z) > 3, `at ${x.toFixed(1)} ${z.toFixed(1)}: ${room(a, x, z).toFixed(1)} m`); } });
// The stretches of stone, water and sky its outline is cut into at one height, seen from one side: [stone or not, how many metres]
const strips = (mesh, size, yaw, y) => { const W = 380, H = 300, scale = Math.min(W * 0.9 / Math.max(size.w, size.d), H * 0.86 / size.h), px = render(mesh, () => -500, 10, { yaw, scale, mid: 0, foot: 0.94 }, true), row = Math.round(H * 0.94 - y * scale), out = []; for (let x = 0; x < W; x++) { const dark = px[(row * W + x) * 3] < 128, last = out[out.length - 1]; if (last && last[0] === dark) last[1] += 1 / scale; else out.push([dark, 1 / scale]); } return out.slice(out[0][0] ? 0 : 1, out[out.length - 1][0] ? undefined : -1); };
test('amber fall is a horseshoe on its two ends: leg, sky, water, sky, leg from the front, the back, both sides and aslant (only end-on is it a pillar), and it closes in towards the foot', () => {
  const { mesh, size } = made.get('amber_fall'), width = (yaw, y) => strips(mesh, size, yaw, y).reduce((sum, [, m]) => sum + m, 0);
  for (const yaw of [180, 90, 45, 0, 215, -90]) for (const y of [8, 14, 20]) { const s = strips(mesh, size, yaw, y); assert.deepEqual(s.map(([dark]) => dark), [true, false, true, false, true], `from ${yaw} at ${y} m`); assert.ok(s[1][1] > 1.5 && s[3][1] > 1.5, `from ${yaw} at ${y} m: ${s[1][1].toFixed(1)} and ${s[3][1].toFixed(1)} m of sky`); assert.ok(s[2][1] > 4, `the water from ${yaw} at ${y} m: ${s[2][1].toFixed(1)} m`); }
  for (const yaw of [180, 45]) { assert.ok(width(yaw, 18) > 1.2 * width(yaw, 2), `from ${yaw}: ${width(yaw, 18).toFixed(0)} m at 18, ${width(yaw, 2).toFixed(0)} at 2`); assert.equal(strips(mesh, size, yaw, 34).length, 1, `its crown is whole from ${yaw}`); }
});
test('light comes through between the three trunks', () => { const { mesh, size } = made.get('oldest'); let most = 0; for (const [, yaw] of SIDES) most = Math.max(most, holesIn(render(mesh, () => -500, 60, { yaw, scale: Math.min(380 * 0.86 / size.w, 300 * 0.72 / size.h), mid: size.h * 0.45 }, true))); assert.ok(most >= 1, `${most} holes`); });

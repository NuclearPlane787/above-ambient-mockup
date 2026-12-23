// The seven shapes of shapes-ice.js on the real land: size, triangles, holes, the same bytes twice, time. node --test tests/formations-ice.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { SHAPES } from '../src/formations/shapes-ice.js';
import { buildShape, MOST_TRIS } from '../src/formations/kit.js';
import { landAt, groundAt, places, sizeOf } from '../tools/shape.mjs';

const ASKED = { frozen_fall: [50, 120], fringe: [120, 45], blue_door: [60, 34], horns: [80, 48], fold: [220, 90], crown: [70, 30], prow: [90, 55] };      // wide, tall, m: the draft's
const at = places(), land = existsSync(new URL('../world/export/height.png', import.meta.url)) ? await landAt() : null, on = (id) => (land ? groundAt(land, { yaw_deg: 0, ...at.get(id), ...SHAPES[id].place }) : () => 0);
const near = (is, asked, what) => assert.ok(is > asked * 0.85 && is < asked * 1.15, `${what}: ${is.toFixed(1)} m, asked ${asked}`);

test('all seven are there', () => assert.deepEqual(Object.keys(SHAPES).sort(), Object.keys(ASKED).sort()));
for (const [id, [w, h]] of Object.entries(ASKED)) test(id, () => {
  const def = SHAPES[id], ground = on(id), t0 = performance.now(), m = buildShape(id, def, ground), ms = performance.now() - t0, z = sizeOf(m, ground), tris = m.index.length / 3, bytes = m.position.length / 3 * 36 + m.index.byteLength;
  assert.ok(ms < 2000, `${Math.round(ms)} ms`); assert.ok(tris > 3000 && tris <= MOST_TRIS, `${tris} triangles`); assert.ok(bytes <= 400e3, `${Math.round(bytes / 1024)} KB`); near(z.w, w, 'width'); near(z.h, h, 'height');
  for (const k of ['position', 'normal', 'color', 'more']) assert.ok(m[k].every(Number.isFinite), `${k} has a number that is none`);
  const again = buildShape(id, def, ground); for (const k of ['position', 'normal', 'color', 'more', 'index']) assert.ok(Buffer.from(m[k].buffer).equals(Buffer.from(again[k].buffer)), `${k} differs the second time`);
  if (def.climb === false) assert.ok(['frozen_fall', 'fringe'].includes(id));
});
// The door goes right through: seen from the front there is sky in it, at least 6 m wide and 12 m high, and a walker has 3 m all the way in
test('the Blue Door is open', { skip: !land }, () => {
  const id = 'blue_door', def = SHAPES[id], m = buildShape(id, def, on(id)), P = m.position, I = m.index, X = (y) => { let a = -99, b = 99; for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const p = I[t + k] * 3, q = I[t + (k + 1) % 3] * 3, ya = P[p + 1], yb = P[q + 1]; if (ya < y === yb < y) continue; const x = P[p] + (P[q] - P[p]) * (y - ya) / (yb - ya); if (x < 0.5 * y * 0.1) a = Math.max(a, x); else b = Math.min(b, x); } return b - a; };
  for (const [y, wide] of [[6, 6], [9, 6], [12, 4]]) assert.ok(X(y) > wide, `${X(y).toFixed(1)} m wide at ${y} m`);
});
// Gaps that reach the picture's edge are no holes to a flood fill. So: how many pieces the front's outline is in at one height
const crossings = (id, y, turn = 0, m = buildShape(id, SHAPES[id], on(id))) => { const P = m.position, I = m.index, c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), X = (p) => P[p] * c + P[p + 2] * s, seen = new Uint8Array(400); for (let t = 0; t < I.length; t += 3) { const xs = []; for (let k = 0; k < 3; k++) { const p = I[t + k] * 3, q = I[t + (k + 1) % 3] * 3; if (P[p + 1] < y !== P[q + 1] < y) xs.push(X(p) + (X(q) - X(p)) * (y - P[p + 1]) / (P[q + 1] - P[p + 1])); } if (xs.length === 2) for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) seen[x + 200] = 1; } let runs = 0; for (let i = 1; i < 400; i++) if (seen[i] && !seen[i - 1]) runs++; return runs; };
test('the Horns stand apart', () => assert.equal(crossings('horns', 20), 2));
test('sky between the Crown\'s stones, whichever side you look from', { skip: !land }, () => { const m = buildShape('crown', SHAPES.crown, on('crown')); for (const turn of [0, 45, 90, 135]) assert.ok(crossings('crown', 21, turn, m) >= 3, `seen ${turn} degrees round`); });
test('the Fringe hangs free', () => assert.ok(crossings('fringe', 14) >= 4));
// What a player tells them apart by, from the front, the side and in between (they were taken for the Trunk and the Comb)
const outline = (m, y, turn) => { const P = m.position, I = m.index, c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), X = (p) => P[p] * c + P[p + 2] * s; let a = 1e9, b = -1e9; for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const p = I[t + k] * 3, q = I[t + (k + 1) % 3] * 3; if (P[p + 1] < y === P[q + 1] < y) continue; const x = X(p) + (X(q) - X(p)) * (y - P[p + 1]) / (P[q + 1] - P[p + 1]); a = Math.min(a, x); b = Math.max(b, x); } return b - a; };
test('the Crown opens upwards and its slabs join at the foot, whichever side you look from', { skip: !land }, () => { const m = buildShape('crown', SHAPES.crown, on('crown')); for (const turn of [0, 45, 90, 135]) { const foot = outline(m, 9, turn), rim = outline(m, 22, turn); assert.ok(rim > foot + 4, `${turn} degrees round: ${foot.toFixed(1)} m wide at 9 m, ${rim.toFixed(1)} at 22 m`); assert.equal(crossings('crown', 7, turn, m), 1, `${turn} degrees round`); } });
test('the Blue Door has the teeth of a saw over it', { skip: !land }, () => { const m = buildShape('blue_door', SHAPES.blue_door, on('blue_door')); assert.ok(crossings('blue_door', 27, 0, m) >= 3, 'from the front'); assert.ok(crossings('blue_door', 27, 45, m) >= 2, 'from in between'); assert.ok(crossings('blue_door', 21, 90, m) >= 2, 'from the side'); });
test('no crumb of ice floats beside the Frozen Fall', { skip: !land }, () => {      // pieces of the mesh that hang together, by their corners' places
  const { position: P, index: I } = buildShape('frozen_fall', SHAPES.frozen_fall, on('frozen_fall')), key = new Map(), at = [], up = [], top = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < P.length; i += 3) { const k = `${P[i].toFixed(3)},${P[i + 1].toFixed(3)},${P[i + 2].toFixed(3)}`; if (!key.has(k)) { key.set(k, up.length); up.push(up.length); } at.push(key.get(k)); }
  for (let t = 0; t < I.length; t += 3) { up[top(at[I[t]])] = top(at[I[t + 1]]); up[top(at[I[t + 1]])] = top(at[I[t + 2]]); }
  const box = new Map(); for (const i of I) { const r = top(at[i]), b = box.get(r) ?? [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], P[i * 3 + a]); b[a + 3] = Math.max(b[a + 3], P[i * 3 + a]); } box.set(r, b); }
  assert.equal([...box.values()].filter((b) => Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) > 0.5).length, 1);
});

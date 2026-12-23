// The Plates, The Weeping Wall, The Flowerpot, The Bridge, The Stone Wood, The Crane and The Window: each on the real land.
// Its size, its triangles, its holes, the same bytes twice, how long it takes, that nothing hangs in the air or stands in a river, and the ways through that you can walk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildShape, MOST_TRIS } from '../src/formations/kit.js';
import { SHAPES } from '../src/formations/shapes-middle.js';
import { generate } from '../src/gen/generate.js';
import { createLand } from '../src/walk/land.js';
import { landAt, groundAt, places, render, holesIn, sizeOf } from '../tools/shape.mjs';

const mix = (a, b, t) => a + (b - a) * t, h = await landAt(), at = places(), IDS = ['plates', 'weeping_wall', 'flowerpot', 'bridge', 'stone_wood', 'crane', 'window'], made = new Map();
const make = (id) => { if (!made.has(id)) { const def = SHAPES[id], p = { ...at.get(id), ...def.place }, ground = groundAt(h, { yaw_deg: 0, ...p }), t = performance.now(), m = buildShape(id, def, ground); made.set(id, { def, p, ground, m, ms: performance.now() - t }); } return made.get(id); };
const holes = (id, yaw) => { const { m, ground } = make(id), z = sizeOf(m, ground); return holesIn(render(m, () => -500, 10, { yaw, scale: Math.min(320 / Math.max(z.w, z.d), 210 / z.h), mid: z.h * 0.45 }, true)); };
// The triangles over or under a point: every height at which an upright line through (x, z) meets the mesh
const heights = ({ position: P, index: I }, x, z) => { const out = []; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], D = (P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[c] - P[a]) * (P[b + 2] - P[a + 2]); if (Math.abs(D) < 1e-9) continue; const e = ((P[b] - x) * (P[c + 2] - z) - (P[c] - x) * (P[b + 2] - z)) / D, f = ((P[c] - x) * (P[a + 2] - z) - (P[a] - x) * (P[c + 2] - z)) / D, g = 1 - e - f; if (e >= 0 && f >= 0 && g >= 0) out.push(e * P[a + 1] + f * P[b + 1] + g * P[c + 1]); } return out.sort((p, q) => p - q); };

test('the seven are there', () => assert.deepEqual(Object.keys(SHAPES).sort(), [...IDS].sort()));
for (const id of IDS) test(`${id}: size, triangles, bytes, time`, () => {
  const { def, p, ground, m, ms } = make(id), z = sizeOf(m, ground), n = m.index.length / 3, kb = (m.position.length / 3 * 36 + m.index.length * 2) / 1024;
  assert.ok(Math.abs(z.h / p.height_m - 1) <= 0.15, `${z.h.toFixed(1)} m tall, asked ${p.height_m}`); assert.ok(Math.abs(Math.max(z.w, z.d) / p.width_m - 1) <= 0.15, `${z.w.toFixed(1)} m wide, asked ${p.width_m}`);
  assert.ok(n >= 3000 && n <= MOST_TRIS, `${n} triangles`); assert.ok(kb <= 400, `${kb.toFixed(0)} KB`); assert.ok(m.position.every(Number.isFinite) && m.normal.every(Number.isFinite) && m.color.every((v) => v >= 0 && v <= 1.001));
  const t = performance.now(), again = buildShape(id, def, ground), best = Math.min(ms, performance.now() - t); assert.ok(best < 2000, `${best.toFixed(0)} ms, the quicker of two`); for (const k of ['position', 'normal', 'color', 'more', 'index']) assert.deepEqual(again[k], m[k], `${k} differs the second time`);
});
// Joined corners make a part. The first pile of plates had its top three dishes a few hand's breadths above the rest, and no picture showed it
test('nothing hangs in the air', () => {
  for (const id of IDS) {
    const { m: { position: P, index: I }, ground } = make(id), at = new Map(), up = [], root = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, of = Array.from({ length: P.length / 3 }, (_, i) => { const k = [0, 1, 2].map((j) => Math.round(P[i * 3 + j] * 500)).join(); if (!at.has(k)) { at.set(k, up.length); up.push(up.length); } return at.get(k); });
    for (let t = 0; t < I.length; t += 3) for (const j of [1, 2]) up[root(of[I[t + j]])] = root(of[I[t]]);
    const parts = new Map(); for (let i = 0; i < of.length; i++) { const r = root(of[i]), q = parts.get(r) ?? [0, 1e9]; q[0]++; q[1] = Math.min(q[1], P[i * 3 + 1] - ground(P[i * 3], P[i * 3 + 2])); parts.set(r, q); }
    for (const [n, low] of parts.values()) assert.ok(low < 0.1 || n < 40, `${id}: a piece of ${n} corners hangs ${low.toFixed(1)} m up`);      // fewer than 40: a pocket inside the rock, which nobody sees
  }
});
// How much of the open water under each shape's ground plan lies inside it, square by square. At its first spot two thirds of the wall's did: the river ran through it from end to end. The falls may drop into a river
test('none of them stands in a river, and Valley Water runs along the foot of the Weeping Wall', () => {
  const L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url))), land = createLand(L, generate(L, { step: 8 }));
  for (const id of IDS) {
    const { def, p, ground, m } = make(id), P = m.position, a = (p.yaw_deg ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), z0 = Math.max(0, h(p.x, p.y)), B = [1e9, -1e9, 1e9, -1e9]; let all = 0, shut = 0, along = 0;
    for (let i = 0; i < P.length; i += 3) { B[0] = Math.min(B[0], P[i]); B[1] = Math.max(B[1], P[i]); B[2] = Math.min(B[2], P[i + 2]); B[3] = Math.max(B[3], P[i + 2]); }
    for (let u = B[0]; u <= B[1]; u += 4) for (let v = B[2]; v <= B[3]; v += 2) { const w = land.water(p.x + u * c - v * s, p.y - u * s - v * c); if (!w || w.depth < 0.3) continue; all++; if (heights(m, u, v).filter((y) => y > w.level - z0 + 0.3).length % 2) shut++; }
    assert.ok(shut <= all * 0.15, `${id}: it fills ${shut} of the ${all} squares of open water it stands over`);
    if (id !== 'weeping_wall') continue; for (let u = -90; u <= 90; u += 10) { let near = false; for (let v = -30; v <= -4 && !near; v += 2) { const w = land.water(p.x + u * c - v * s, p.y - u * s - v * c); near = !!(w && w.depth > 0.3); } if (near) along++; } assert.ok(along >= 17, `the river lies in front of it at ${along} of 19 places`);
  }
});
test('the window has one hole, and it is square, in the middle of a wall as high at one end as at the other', () => {
  assert.equal(holes('window', 180), 1); assert.equal(holes('window', 0), 1); const { m, ground } = make('window'), top = (x, z = 0) => heights(m, x, z).at(-1) ?? -99, open = (x, y) => { const { position: P, index: I } = m; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], D = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[c] - P[a]) * (P[b + 1] - P[a + 1]); if (Math.abs(D) < 1e-9) continue; const e = ((P[b] - x) * (P[c + 1] - y) - (P[c] - x) * (P[b + 1] - y)) / D, f = ((P[c] - x) * (P[a + 1] - y) - (P[a] - x) * (P[c + 1] - y)) / D; if (e >= 0 && f >= 0 && e + f <= 1) return false; } return true; };
  for (const [x, y] of [[-11, 17], [9, 17], [-10, 37], [10, 37], [0, 27]]) assert.ok(open(x, y), `closed at ${x}, ${y}`); assert.equal(SHAPES.window.climb, false);
  // Readers mixed it up with The Eyelet: a hole near its high end, a slope down to the other, and a post from its ends. So: no slope, a split near one end, a bed that hangs out over the drop, and the fallen block behind
  for (const x of [-56, -46, -25, 0, 25, 40, 50]) assert.ok(top(x) > 52, `${top(x).toFixed(0)} m high at ${x}`); assert.ok(top(-37) < 32, `split down to ${top(-37).toFixed(0)} m`);
  const over = heights(m, 8, -19); assert.ok(over.length === 2 && over[0] > 45, `out over the drop: ${over.map((y) => y.toFixed(0))}`); const fell = top(36, 31) - ground(36, 31); assert.ok(fell > 22 && fell < 34, `the fallen block is ${fell.toFixed(0)} m high`); assert.equal(holes('window', 90), 0);
});
test('the bridge: a way over it from the terrace and back to it, 5 m wide on the bow, and a way under it', () => {
  const { m, ground } = make('bridge'), way = [[-20, 52], [-22.5, 40], [-29.5, 8], [-24, 1], [26, 1], [34, 8], [41, 40], [42.5, 52]]; let last = null;
  for (let i = 0; i < way.length - 1; i++) { const [a, b] = [way[i], way[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l), [u, v] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; for (let k = 0; k < n; k++) { const x = mix(a[0], b[0], k / n), z = mix(a[1], b[1], k / n), at = (x, z) => Math.max(ground(x, z), heights(m, x, z).at(-1) ?? -99), y = at(x, z); if (last !== null) assert.ok(Math.abs(y - last) < 0.85, `${(y - last).toFixed(2)} m up in one step at ${x.toFixed(0)}, ${z.toFixed(0)}`); last = y; for (const s of Math.abs(x - 1) < 25 && z < 2 ? [-2.5, 2.5] : [-1.6, 1.6]) assert.ok(Math.abs(at(x - v * s, z + u * s) - y) < 1.6, `no room beside you at ${x.toFixed(0)}, ${z.toFixed(0)}: ${(at(x - v * s, z + u * s) - y).toFixed(1)} m`); } }
  for (let z = -14; z <= 40; z += 3) for (const x of [0, 2, 4]) { const H = heights(m, x, z).filter((y) => y > ground(x, z) - 0.1); assert.ok(!H.length || H[0] - ground(x, z) > 3, `only ${H.length && (H[0] - ground(x, z)).toFixed(1)} m high under it at ${x}, ${z}`); }
});
test('the stone wood: two lanes through it, 3 m wide', () => {
  const { m, ground } = make('stone_wood'), free = (x, z) => !heights(m, x, z).some((y) => y > ground(x, z) + 0.2); let lanes = 0, run = 0;
  for (let x = -75; x <= 75; x += 0.5) { let ok = true; for (let z = -28; z <= 30 && ok; z += 1) ok = free(x, z); run = ok ? run + 0.5 : 0; if (run === 3) lanes++; } assert.ok(lanes >= 2, `${lanes} lanes`);
});

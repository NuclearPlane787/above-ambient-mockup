// The seven southern formations: as big as asked, light enough to draw, their holes open, the same every time, and quick to make.
// Run: node --test tests/formations-south.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { buildShape, MOST_TRIS } from '../src/formations/kit.js';
import { SHAPES } from '../src/formations/shapes-south.js';
import { sunAt } from '../src/walk/sun.js';
import { SIDES, groundAt, holesIn, landAt, places, render, sizeOf } from '../tools/shape.mjs';

const asked = new Map(JSON.parse(readFileSync(new URL('../briefs/formations-draft.json', import.meta.url))).formations.map((f) => [f.id, f])), at = places(), h = existsSync(new URL('../world/export/height.png', import.meta.url)) ? await landAt() : null, made = new Map();
const get = (id) => { if (!made.has(id)) { const def = SHAPES[id], p = { ...at.get(id), ...def.place }, ground = h ? groundAt(h, { yaw_deg: 0, ...p }) : () => 0, t = performance.now(), m = buildShape(id, def, ground); made.set(id, { def, p, ground, m, ms: performance.now() - t, size: sizeOf(m, ground) }); } return made.get(id); };
const near = (v, asked, what) => assert.ok(Math.abs(v / asked - 1) <= 0.15, `${what}: ${v.toFixed(1)} m, asked ${asked}`);
// Holes seen from one side, without the land
const drawn = (id, yaw) => { const { m, size: s } = get(id), scale = Math.min(320 / Math.max(s.w, s.d), 210 / s.h); return render(m, () => -500, Math.max(s.w, s.d, s.h) * 0.62, { yaw, scale, mid: s.h * 0.45 }, true); }, holes = (id, side) => holesIn(drawn(id, SIDES[side][1]));
// How much light shows through: dots of sky with stone to the left and to the right of them
const light = (id, yaw) => { const px = drawn(id, yaw), W = 380; let n = 0; for (let o = 0; o < px.length; o += W * 3) { let a = -1, b = -1; for (let x = 0; x < W; x++) if (px[o + x * 3] < 128) { if (a < 0) a = x; b = x; } for (let x = a; x < b; x++) n += px[o + x * 3] >= 128; } return n; };

test('the seven are there', () => assert.deepEqual(Object.keys(SHAPES).sort(), ['bolt', 'causeway', 'council', 'kneeler', 'lantern', 'sails', 'table']));
for (const id of Object.keys(SHAPES)) test(`${id}: size, triangles, weight, time, and the same bytes twice`, () => {
  const { def, ground, m, ms, size } = get(id), a = asked.get(id), tris = m.index.length / 3, kb = (m.position.length / 3 * 36 + m.index.length * 2) / 1024;
  near(size.h, a.height_m, 'height'); near(size.w, a.width_m, 'width');
  assert.ok(tris <= MOST_TRIS && tris > 3000, `${tris} triangles`); assert.ok(kb <= 400, `${kb.toFixed(0)} KB`); assert.ok(ms < 2000, `${ms.toFixed(0)} ms`);
  for (const v of [m.position, m.normal, m.color, m.more]) assert.ok(v.every(Number.isFinite));
  const again = buildShape(id, def, ground); for (const k of ['position', 'normal', 'color', 'more', 'index']) assert.ok(Buffer.from(m[k].buffer).equals(Buffer.from(again[k].buffer)), `${k} differs`);
});
for (const id of Object.keys(SHAPES)) test(`${id}: closed all round, not cut open by its own box`, () => {
  const { m, ground } = get(id), P = m.position, at = (i) => [0, 1, 2].map((k) => Math.round(P[i * 3 + k] * 1000)).join(), up = (i) => P[i * 3 + 1] > ground(P[i * 3], P[i * 3 + 2]), E = new Map();
  for (let t = 0; t < m.index.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.index[t + k], b = m.index[t + (k + 1) % 3]; if (up(a) && up(b)) { const e = [at(a), at(b)].sort().join('|'); E.set(e, (E.get(e) ?? 0) + 1); } }
  const open = [...E].filter(([, n]) => n % 2); assert.equal(open.length, 0, `${open.length} open edges, one at ${open[0]?.[0]} mm`);
});
test('lantern: light through it from east and west, none from north and south', () => { assert.deepEqual([0, 1, 2, 3].map((s) => holes('lantern', s)), [1, 0, 1, 0]); assert.equal(Math.round(get('lantern').p.yaw_deg / 90) % 2, 1); });
test('lantern: from the Cleanroom you see through it, and there the rising sun stands in it', { skip: !h }, () => {
  const { p } = get('lantern'), s = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url))).sites.find((v) => v.id === 'cleanroom'), foot = h(p.x, p.y), deg = 180 / Math.PI, seen = [];
  for (let u = -90; u <= 90; u += 15) for (let v = -90; v <= 90; v += 15) {
    const x = s.x + u, y = s.y + v, d = Math.hypot(x - p.x, y - p.y), from = (Math.atan2(x - p.x, y - p.y) * deg + 360) % 360, up = (m) => Math.atan((foot + m - h(x, y) - 1.7) / d) * deg;
    for (let hour = 7.5; hour < 9; hour += 1 / 60) { const sun = sunAt(hour); if (Math.abs(sun.az - (from + 180) % 360) < 0.4 && sun.alt > Math.max(0, up(10)) && sun.alt < up(22)) seen.push(from); }
  }
  assert.ok(seen.length > 0, 'the sun never stands behind it'); const all = light('lantern', 180); for (const from of [seen[0], Math.atan2(s.x - p.x, s.y - p.y) * deg]) { const k = light('lantern', 180 + from - p.yaw_deg) / all; assert.ok(k > 0.5, `from ${from.toFixed(0)} only ${(100 * k).toFixed(0)} % of its light shows`); }
});
test('kneeler: a gap between the thighs', () => assert.ok(holes('kneeler', 1) >= 1));
test('council: nine heads, and the ninth half as tall again and by itself', () => {
  const P = get('council').m.position, tall = []; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > 24) tall.push([P[i], P[i + 2]]); assert.ok(tall.length > 20); const [x, z] = [0, 1].map((k) => (Math.min(...tall.map((v) => v[k])) + Math.max(...tall.map((v) => v[k]))) / 2);
  let near = Infinity; for (let i = 0; i < P.length; i += 3) { const d = Math.hypot(P[i] - x, P[i + 2] - z); if (d > 10) near = Math.min(near, d); } assert.ok(near > 17, `the next one is only ${near.toFixed(1)} m from its middle`);
});
test('causeway: every step lower than the last, and the sea between the far ones', () => {
  const { m, size } = get('causeway'), P = m.position, top = []; for (let x = size.x0 + 4; x < size.x1; x += 9) { let y = -9; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] - x) < 5) y = Math.max(y, P[i + 1]); top.push(y); }
  for (let i = 1; i < top.length; i++) assert.ok(top[i] <= top[i - 1] + 0.6, top.map((v) => v.toFixed(1)).join(' ')); assert.ok(top.at(-1) < 6);
});
test('table: the path runs under it, with room for a truck', { skip: !h }, () => {
  const { p, ground, m } = get('table'), P = m.position, a = p.yaw_deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), path = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url))).trails.find((t) => t.id === 'side_cut').points.map(([x, y]) => [(x - p.x) * c - (y - p.y) * s, -(x - p.x) * s - (y - p.y) * c]).filter(([u, v]) => Math.abs(u) < 60 && Math.abs(v) < 30); let roof = 0; assert.ok(path.length > 3);
  for (const [u, v] of path) for (let i = 0; i < P.length; i += 3) { const y = P[i + 1] - ground(u, v), d = Math.hypot(P[i] - u, P[i + 2] - v); if (y > 0.3 && y < 5) assert.ok(d > 5, `a leg ${d.toFixed(1)} m from the path`); if (y > 5 && d < 3) roof++; } assert.ok(roof > 0, 'nothing over the path');
});
test('bolt: about 5 m of air between it and the rim', { skip: !h }, () => {
  const { ground, m } = get('bolt'), P = m.position; let gap = Infinity; for (let i = 0; i < P.length; i += 3) { const [x, y, z] = [P[i], P[i + 1], P[i + 2]]; if (y < 26 || y > 60) continue; let d = 0; while (d < 40 && ground(x, z + d) < y) d += 0.25; gap = Math.min(gap, d); } assert.ok(gap > 3.5 && gap < 9, `${gap} m`);
});

// The trodden paths of the chosen world: they lead from the station to every site, over ground people can walk on. node --test tests/trails.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { buildCover } from '../src/walk/cover.js';
import { createLand } from '../src/walk/land.js';
import { nearestOnLine, siteDistance, lineLength, resample, inPolygon } from '../src/geometry.js';
import { reachOf } from '../src/marks.js';
import { createBody } from '../src/walk/body.js';

const L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url), 'utf8')), W = generate(L, { step: 4 }), land = createLand(L, W, buildCover(L, W));

test('every trail has its own id, a name, a width and a line', () => {
  assert.ok(L.trails.length >= 11, `${L.trails.length} trails`); assert.equal(new Set(L.trails.map((t) => t.id)).size, L.trails.length);
  for (const t of L.trails) { assert.ok(t.name && t.width_m >= 0.5 && t.width_m <= 2, t.id); assert.ok(t.points.length > 1 && t.points.every((p) => p.length === 2 && p.every(Number.isFinite)), t.id); }
});
test('they hang together: each begins on another, the first at the field station', () => {
  const at = ([x, y]) => Math.hypot(x - L.start.x, y - L.start.y); assert.ok(at(L.trails[0].points[0]) < 12);
  L.trails.forEach((t, i) => { if (!i) return; const d = Math.min(...L.trails.slice(0, i).map((q) => nearestOnLine(q.points, ...t.points[0]).d)); assert.ok(d < 0.5, `${t.id} begins ${d.toFixed(1)} m from any other`); });
});
test('one ends at every site', () => {
  for (const s of L.sites) { const d = s.id === 'station' ? 0 : Math.min(...L.trails.map((t) => siteDistance(s, ...t.points[t.points.length - 1]))); assert.ok(d < 40, `${s.id}: ${d.toFixed(0)} m from the nearest trail's end`); }
});
test('you can walk all of them, and no waymark stands on one', () => {
  const wrong = []; let length = 0;
  for (const t of L.trails) { length += lineLength(t.points); for (const [x, y] of resample(t.points, 2)) { if (land.ground(x, y)) wrong.push(`${t.id}: nobody can walk at ${x.toFixed(0)}, ${y.toFixed(0)}`); for (const m of L.marks) if (Math.hypot(m.x - x, m.y - y) < reachOf(m)) wrong.push(`${t.id} runs into ${m.id}`); } }
  assert.deepEqual(wrong.slice(0, 8), []); assert.ok(length > 15000 && length < 40000, `${(length / 1000).toFixed(1)} km`);
});

// The start has one way out. A player may also slide down what is too steep to climb, so walking alone doesn't settle it:
// with the gate walled off, nothing big outside may be reached by walking and sliding down together.
// The land with its gate walled off, as squares of 4 m: what can be walked on, and how high
const shutIn = () => {
  const n = W.n, H = 4032, valley = L.regions.find((r) => r.id === 'valley').polygon, h = Float32Array.from(W.h), gate = L.gate ?? { x: -1656, y: 560 };
  for (let i = 0; i < h.length; i++) { const x = (i % n) * 4 - H, y = H - Math.floor(i / n) * 4; if (Math.abs(x - gate.x) < 520 && Math.abs(y - gate.y) < 10) h[i] = 1400; }
  const shut = createLand(L, { ...W, h }, buildCover(L, W)), m = n - 1, g = new Uint8Array(m * m), z = new Float32Array(m * m), at = (x, y) => Math.floor((H - y) / 4) * m + Math.floor((x + H) / 4), place = (i) => [(i % m) * 4 - H + 2, H - Math.floor(i / m) * 4 - 2];
  for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) { const x = (c + 0.5) * 4 - H, y = H - (r + 0.5) * 4; g[r * m + c] = shut.ground(x, y); z[r * m + c] = shut.base(x, y); }
  const near = (i, f) => { const r = Math.floor(i / m), c = i - r * m; if (c) f(i - 1); if (c < m - 1) f(i + 1); if (r) f(i - m); if (r < m - 1) f(i + m); };
  const flood = (from, may) => { const seen = new Uint8Array(m * m), q = [from]; seen[from] = 1; for (let k = 0; k < q.length; k++) near(q[k], (j) => { if (!seen[j] && may(q[k], j)) { seen[j] = 1; q.push(j); } }); return { seen, q }; };
  const walk = (i, j) => g[j] === 0, inside = flood(at(L.start.x, L.start.y), walk);
  const slid = flood(at(L.start.x, L.start.y), (i, j) => g[j] === 0 && (g[i] === 0 || z[j] <= z[i]) || g[j] === 1 && z[j] < z[i]); return { shut, m, g, at, place, flood, walk, inside, slid, valley };
}, S = shutIn();
test('no way out of the start but the gate, not even by sliding down', () => {
  const { m, g, place, flood, walk, inside, slid, valley } = S; assert.ok(inside.q.length > 2e5, `${inside.q.length} squares inside`);
  const out = slid.q.filter((i) => g[i] === 0 && !inside.seen[i]);
  const done = new Uint8Array(m * m); for (const i of out) { if (done[i]) continue; const part = flood(i, walk); for (const j of part.q) done[j] = 1; const far = part.q.filter((j) => !inPolygon(valley, ...place(j))).length; assert.ok(far < 500, `you can slide out of the start to ${place(i).map(Math.round)}: ${far} squares outside`); }
});
// A player can do more than walk and slide. The real body sprints and jumps at the walls, from every place inside that is within 60 m of a crest, in twelve directions, and goes on from wherever it lands
test('nor by sprinting and jumping at the walls', () => {
  const { shut, m, g, at, place, flood, walk, slid } = S, far = flood(at(L.sites.find((s) => s.era === 4).x, L.sites.find((s) => s.era === 4).y), walk).seen, lines = [...W.geometry.ridges.filter((r) => r.edge).map((r) => r.line ?? r.points), ...(L.edges ?? []).map((e) => e.points)];
  const crest = (x, y) => Math.min(...lines.map((l) => nearestOnLine(l, x, y).d)), seen = new Uint8Array(m * m), q = []; for (const i of slid.q) { if (g[i] || i % m % 2 || Math.floor(i / m) % 2) continue; const [x, y] = place(i), d = crest(x, y); if (d < 60) q.push([i, d]); }
  q.sort((a, b) => a[1] - b[1]); const starts = q.length, list = q.map((e) => e[0]); for (const i of list) seen[i] = 1; let tries = 0;
  for (let k = 0; k < list.length && k < starts + 9000; k++) { const [x, y] = place(list[k]); for (let yaw = 0; yaw < 360; yaw += 30) { const b = createBody(shut, { x, y }); if (Math.hypot(b.x - x, b.y - y) > 3) break; tries++;
    for (let t = 0; t < 84; t++) { b.step(1 / 60, { fwd: 1, side: 0, sprint: true, jump: t % 40 === 0, yaw }); if (b.mode === 'climb') break; if (t % 14 !== 13 || b.mode === 'air') continue; const j = at(b.x, b.y); if (far[j]) assert.fail(`out of the start from ${place(list[k]).map(Math.round)}, heading ${yaw}, to ${Math.round(b.x)},${Math.round(b.y)}`); if (!seen[j] && !slid.seen[j]) { seen[j] = 1; list.push(j); } } } }
  console.log(`  ${starts} places by the walls, ${list.length - starts} more reached by jumping, ${tries} tries, none gets out`); assert.ok(starts > 500);
});

// The formations that are part of the land: src/formations/land.js. node --test tests/formations-land.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { LAND, SHAPES, shapeLand, landMesh } from '../src/formations/land.js';
import { buildShape, MOST_TRIS } from '../src/formations/kit.js';
import { siteDistance, nearestOnLine } from '../src/geometry.js';

const F = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url), 'utf8')), STEP = 8, HALF = 4032;
const mine = ['stopper', 'blade', 'island', 'cleft', 'giant_steps', 'white_steps', 'sleeper', 'dune', 'bear'], draft = new Map(JSON.parse(readFileSync(new URL('../briefs/formations-draft.json', import.meta.url), 'utf8')).formations.map((f) => [f.id, f]));
const placed = mine.map((id) => ({ ...draft.get(id), made: draft.get(id).made_as, ...LAND[id]?.place, ...SHAPES[id]?.place })), bare = { ...F, formations: [] }, full = { ...F, formations: placed };
const digest = (W) => { const H = createHash('sha256'); for (const k of ['h', 'waterKind', 'waterLevel', 'frozen', 'ice']) H.update(new Uint8Array(W[k].buffer)); return H.digest('hex'); };
const A = generate(bare, { step: STEP }), B = generate(full, { step: STEP });

test('a layout without formations gives the same land to the last bit, whether the list is empty, missing or holds only meshes', () => {
  const { formations, ...without } = F, one = digest(A); assert.equal(digest(generate(without, { step: STEP })), one); assert.equal(digest(generate({ ...F, formations: [{ id: 'sleeper', x: 0, y: 0, made: 'mesh' }, { id: 'unheard_of', x: 0, y: 0, made: 'land' }] }, { step: STEP })), one);
});
test('the same layout gives the same land twice', () => assert.equal(digest(generate(full, { step: STEP })), digest(B)));
test('only heights change, and nothing beyond a formation\'s reach', () => {
  for (const k of ['waterKind', 'waterLevel', 'frozen', 'ice']) assert.deepEqual(A[k], B[k], k); const n = A.n; let moved = 0;
  for (let i = 0; i < A.h.length; i++) if (A.h[i] !== B.h[i]) { moved++; const x = (i % n) * STEP - HALF, y = HALF - Math.floor(i / n) * STEP; assert.ok(placed.some((f) => LAND[f.id] && f.made !== 'mesh' && Math.hypot(f.x - x, f.y - y) < LAND[f.id].reach), `the land moved at ${x}, ${y}`); }
  assert.ok(moved > 3000, `${moved} heights changed`);
});
test('no water, no railway\'s shelf and no site is touched, wherever a formation is put', () => {
  const at = [[-1859, 1715], [1420, 420], [2253, -2625], [-2994, -481], [3764, -2434], [710, -731], [1600, -2880]], ids = Object.keys(LAND), W = { waterKind: A.waterKind, geometry: A.geometry }, n = A.n, rails = A.geometry.routes.filter((r) => r.kind === 'rail').map((r) => r.line); let all = 0;
  at.forEach(([x, y], k) => { const h = Float32Array.from(A.h); shapeLand({ ...F, formations: ids.map((id, i) => ({ id, x: x + 40 * (i % 3), y: y - 40 * (i % 2), yaw_deg: 37 * (i + k), made: 'land' })) }, h, n, STEP, W); let moved = 0;
    for (let i = 0; i < h.length; i++) { if (h[i] === A.h[i]) continue; moved++; const X = (i % n) * STEP - HALF, Y = HALF - Math.floor(i / n) * STEP; assert.equal(A.waterKind[i], 0, `water at ${X}, ${Y}`); assert.ok(F.sites.every((s) => s.z == null || siteDistance(s, X, Y) > 12), `a site at ${X}, ${Y}`); assert.ok(rails.every((l) => nearestOnLine(l, X, Y).d > 28), `a railway at ${X}, ${Y}`); }
    all += moved; }); assert.ok(all > 3000, `${all} heights moved`);
});
test('each stands as high above the land as it says, at every grid step', () => {
  const tops = {}; for (const step of [16, 8, 4]) { const a = step === STEP ? A : generate(bare, { step }), n = a.n, b = { h: Float32Array.from(a.h) }; shapeLand(full, b.h, n, step, { waterKind: a.waterKind, geometry: a.geometry });
    for (const id of ['sleeper', 'bear', 'dune', 'white_steps']) { const f = placed.find((q) => q.id === id), R = LAND[id].reach; let up = 0; for (let r = Math.ceil((HALF - f.y - R) / step); r <= (HALF - f.y + R) / step; r++) for (let c = Math.ceil((f.x - R + HALF) / step); c <= (f.x + R + HALF) / step; c++) up = Math.max(up, b.h[r * n + c] - a.h[r * n + c]); (tops[id] ??= []).push(up); } }
  for (const id of ['sleeper', 'bear', 'dune']) for (const up of tops[id]) assert.ok(up > LAND[id].size[1] * 0.72 && up < LAND[id].size[1] * 1.35, `${id}: ${tops[id].map((v) => v.toFixed(0))} m above the old land`); for (const id of ['white_steps']) for (const up of tops[id]) assert.ok(up > 6 && up < 30, `${id}: ${tops[id].map((v) => v.toFixed(0))}`);
});
// what makes each of them what it is, on flat ground
const along = (id, us, v = null) => us.map((u) => { if (v !== null) return LAND[id].over(u, v); let z = 0; for (let w = -60; w <= 60; w += 2) z = Math.max(z, LAND[id].over(u, w)); return z; });
const peaks = (z, least) => { let n = 0, low = z[0], high = -1; for (const v of z) { if (high < 0) { if (v < low) low = v; if (v > low + least) high = v; } else { if (v > high) high = v; if (v < high - least) { n++; low = v; high = -1; } } } return n + (high > 0 ? 1 : 0); }, span = (a, b, d) => Array.from({ length: Math.round((b - a) / d) + 1 }, (_, i) => a + i * d);
test('the Sleeper has a face, the nose highest, then a gap at the throat, a low chest and two knees set apart', () => { const z = along('sleeper', span(-100, 100, 3)); assert.ok(peaks(z, 3) >= 5, `${peaks(z, 3)} bumps`); const at = (a, b) => Math.max(...along('sleeper', span(a, b, 2)));
  assert.ok(at(-60, -54) > 38 && at(-60, -54) > at(-100, -76) + 7 && at(-60, -54) > at(-36, 100) + 5 && at(-32, -26) > 31 && at(-14, -10) < 20 && at(8, 24) < 25 && at(60, 70) > 28, along('sleeper', span(-100, 100, 5)).map((v) => v.toFixed(0)).join(' ')); const knees = LAND.sleeper.over; assert.ok(knees(66, -28) > 28 && knees(63, 28) > 22 && knees(65, 0) < 12, 'you see through between the knees'); });
test('the Bear lies with its head up: two round ears over a skull higher than its back, a neck lower than both, and a muzzle with a sheer drop towards the sea', () => { const at = (a, b) => Math.max(...along('bear', span(a, b, 2))), ear = LAND.bear.over;
  assert.ok(at(42, 52) > 47 && at(42, 52) > at(-100, 10) + 14 && Math.min(...along('bear', span(10, 28, 2))) < at(-60, -20) - 5 && at(80, 90) > 24 && at(106, 116) < 14, along('bear', span(-110, 115, 5)).map((v) => v.toFixed(0)).join(' ')); assert.ok(ear(47, 18) > ear(47, 0) + 4 && ear(47, -18) > ear(47, 0) + 4 && ear(47, 32) < ear(47, 18) - 15, 'the ears stand clear of the skull'); });
test('the dune\'s crest is one sharp S that you can walk up, with one point above all the rest and two or three in sight from every side', () => {
  const crest = span(-120, 120, 5).map((u) => { let z = -1, v = 0; for (let w = -100; w <= 100; w += 0.5) { const q = LAND.dune.over(u, w); if (q > z) { z = q; v = w; } } return { u, v, z }; }), every = crest.filter((_, i) => i % 3 === 0), turns = every.slice(1).map((c, i) => Math.sign(c.v - every[i].v)).filter(Boolean);
  assert.ok(Math.min(...crest.map((c) => c.v)) < -25 && Math.max(...crest.map((c) => c.v)) > 25, every.map((c) => c.v).join(' ')); assert.equal(turns.filter((s, i) => i && s !== turns[i - 1]).length, 2, turns.join(' '));
  const top = crest.reduce((a, b) => (b.z > a.z ? b : a)); for (let i = 1; i < crest.length; i++) { const a = crest[i - 1], b = crest[i]; if (b.u <= top.u) assert.ok(Math.abs(b.z - a.z) / Math.hypot(b.u - a.u, b.v - a.v) < 0.62, `the crest is too steep to walk at ${b.u}, ${b.v}`); }      // from the foot to its highest point; behind each point it's cut off
  for (let turn = 0; turn < 180; turn += 15) { const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), z = span(-150, 150, 3).map((x) => { let most = 0; for (let y = -150; y <= 150; y += 3) most = Math.max(most, LAND.dune.over(x * c - y * s, x * s + y * c)); return most; }); assert.ok(peaks(z, 5) >= 2, `one hill from ${turn} degrees`); }
  for (const c of crest) if (Math.abs(c.u - top.u) >= 20) assert.ok(c.z < top.z - 6, `as high at ${c.u} as at the point`);
});
test('two flights of granite ledges face each other across a split, each ledge higher than a player; white terraces, each with a rim and a basin behind it', () => {
  const m = buildShape('giant_steps', SHAPES.giant_steps), P = m.position, N = m.normal, inner = (side, y0, y1) => { let a = 1e9; for (let i = 0; i < P.length; i += 3) if (P[i + 1] >= y0 && P[i + 1] < y1 && P[i] * side > 0 && P[i + 2] > -30) a = Math.min(a, P[i] * side); return a; };
  const right = [[2, 8], [18, 22], [30, 34], [39, 43]].map(([a, b]) => inner(1, a, b)), left = [[2, 7], [17, 20], [27, 31]].map(([a, b]) => inner(-1, a, b)); assert.ok(right[0] + left[0] > 13, `the way between them: ${(right[0] + left[0]).toFixed(1)} m`);
  for (const f of [right, left]) for (let i = 1; i < f.length; i++) assert.ok(f[i] > f[i - 1] + 6, `ledge ${i + 1} doesn't stand back from the split: ${f.map((v) => v.toFixed(0)).join(' ')}`); let top = [0, 0]; for (let i = 0; i < P.length; i += 3) top[P[i] > 0 ? 1 : 0] = Math.max(top[P[i] > 0 ? 1 : 0], P[i + 1]); assert.ok(top[1] > 52 && top[0] > 25 && top[0] < 36, `${top.map((v) => v.toFixed(0))} m: the tooth is on one of them`);
  const flat = [...N].filter((v, i) => i % 3 === 1 && v > 0.8).length; assert.ok(flat > 300, `${flat} corners look up: there are ledges to see`);
  const T = LAND.white_steps; let basins = 0; for (const u of [-40, -20, 0, 20, 40]) { const t = span(-T.size[2] / 2, T.size[2] / 2 - 4, 1).map((v) => T.over(u, v)); for (let i = 6; i < t.length - 6; i++) if (t[i] < t[i - 1] && t[i] <= t[i + 1] && Math.max(...t.slice(Math.max(0, i - 12), i)) > t[i] + 1.2 && Math.max(...t.slice(i, i + 12)) > t[i] + 4) basins++; } assert.ok(basins >= 12, `${basins} basins in five cuts`);
});
test('the meshes hold what the contract asks: size, triangles, the same every time', () => {
  for (const [id, def] of Object.entries(SHAPES)) { const m = buildShape(id, def), t0 = performance.now(), again = buildShape(id, def), ms = performance.now() - t0; assert.deepEqual(m.position, again.position, id); assert.ok(m.index.length / 3 <= MOST_TRIS && m.index.length > 3000, `${id}: ${m.index.length / 3} triangles`); assert.ok(ms < 1500, `${id}: ${ms.toFixed(0)} ms`); let top = 0; for (let i = 1; i < m.position.length; i += 3) top = Math.max(top, m.position[i]); assert.ok(Math.abs(top - def.size[1]) < 4, `${id}: ${top.toFixed(0)} m tall, not ${def.size[1]}`); assert.ok(m.position.every(Number.isFinite)); }
});
test('the cut through the Cleft is open from the ground to the sky, and the trail runs in it', () => {
  const def = SHAPES.cleft, m = buildShape('cleft', def), f = placed.find((q) => q.id === 'cleft'), a = f.yaw_deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), trail = F.trails.find((t) => t.id === 'to_runway').points.map(([x, y]) => [(x - f.x) * c - (y - f.y) * s, -(x - f.x) * s - (y - f.y) * c]).filter((p) => Math.abs(p[1]) < 60); assert.ok(trail.length > 3);
  for (let i = 0; i < m.position.length; i += 3) { const [u, y, v] = m.position.subarray(i, i + 3); if (y < 0.5) continue; const d = nearestOnLine(trail, u, v).d; assert.ok(d > 1, `rock ${d.toFixed(1)} m from the trail at ${u.toFixed(0)}, ${y.toFixed(0)}, ${v.toFixed(0)}`); }
});
test('every shape has an outline mesh on flat ground', () => { for (const id of mine) { const m = landMesh(id), n = m.position.length / 3; assert.ok(n > 200 && m.index.length > 900 && m.normal.length === n * 3, id); let most = 0; for (const i of m.index) most = Math.max(most, i); assert.ok(most < n); } });

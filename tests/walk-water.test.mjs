// The water's geometry: outlines grow outwards, rivers never fold over themselves, stay at their own level and meet what they join.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGeometry, generate } from '../src/gen/generate.js';
import { createLand } from '../src/walk/land.js';
import { dist, inPolygon, nearestOnLine } from '../src/geometry.js';
import { growOutline, depthInside, riverRows, riverMesh, milkOf, rippleTile, frothTile, farLand, offshore, rims, ponds, shallows, solidsOf, waterSolids, reedTile, SHORE_M, BANK_M, ROW_M, SIDES, RIM_MOST, STOPS_M, FORD_M } from '../src/walk/water.js';

const layout = (id) => JSON.parse(readFileSync(new URL(`../world/layouts/${id}.json`, import.meta.url))), F = layout('f'), geo = buildGeometry(F);
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
const crosses = (a, b, c, d) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
const simple = (p) => { for (let i = 0; i < p.length; i++) for (let j = i + 2; j < p.length; j++) { if (!i && j === p.length - 1) continue; if (crosses(p[i], p[i + 1], p[j], p[(j + 1) % p.length])) return false; } return true; };
const star = (n, a, b) => Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2, r = i % 2 ? a : b; return [r * Math.cos(t), r * Math.sin(t)]; });
const ownLevel = (r, o) => { const q = nearestOnLine(r.points, o.x, o.y), a = r.points[q.i], b = r.points[Math.min(r.points.length - 1, q.i + 1)]; return a[2] + (b[2] - a[2]) * q.t; };
const edge = (o, side) => { const a = side > 0 ? o.right : -o.left; return [o.x + o.dy * a, o.y - o.dx * a]; };
const noFold = (rows, what) => { for (let i = 1; i < rows.length; i++) for (const side of [-1, 1]) { const a = edge(rows[i - 1], side), b = edge(rows[i], side); assert.ok((b[0] - a[0]) * rows[i].dx + (b[1] - a[1]) * rows[i].dy > 0, `${what}: row ${i} goes back over the last one`); } };
const sound = (rows, what) => { assert.ok(rows.length > 1, what); for (const o of rows) for (const [k, v] of Object.entries(o)) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}: ${k} is ${v}`); for (let i = 1; i < rows.length; i++) assert.ok(rows[i].z <= rows[i - 1].z + 1e-6, `${what}: row ${i} runs uphill`); };

test('every lake outline grows outwards and stays one outline', () => {
  const shapes = [...geo.lakes.map((l) => [l.id, l.polygon]), ['square', [[0, 0], [100, 0], [100, 100], [0, 100]]], ['the other way round', [[0, 100], [100, 100], [100, 0], [0, 0]]], ['star', star(24, 60, 90)], ['notch', [[0, 0], [200, 0], [200, 100], [103, 100], [100, 20], [97, 100], [0, 100]]]];
  for (const [id, p] of shapes) {
    const o = growOutline(p, SHORE_M); assert.ok(o.length >= 3 && area(o) > area(p), id);
    for (const q of o) { assert.ok(!inPolygon(p, q[0], q[1]), `${id}: a corner went inwards`); const d = nearestOnLine(p, q[0], q[1], true).d; assert.ok(d > SHORE_M * 0.79 && d < SHORE_M * 1.7, `${id}: ${d.toFixed(1)} m from the old outline`); }
    for (const q of p) assert.ok(inPolygon(o, q[0], q[1]) || id === 'notch', `${id}: an old corner is outside`);
    assert.ok(simple(o), `${id}: the new outline crosses itself`);
  }
});

test('rivers: no NaN, never uphill, no folds, within 0.3 m of their own surface away from their ends', () => {
  for (const id of ['f', 'd', 'e', 'b']) {
    let g; try { g = buildGeometry(layout(id)); } catch { continue; }                     // a layout may have moved
    for (const r of g.rivers) {
      const rows = riverRows(r, g), own = (o) => o.s > 20 && [rows.head, rows.tail].every((e) => !e || e.inside(o.x, o.y) < -45); sound(rows, `${id} ${r.id}`); noFold(rows, `${id} ${r.id}`);   // near what it joins it goes over to that level
      for (const o of rows) if (own(o)) { const e = Math.abs(o.z - ownLevel(r, o)); assert.ok(e < 0.3, `${id} ${r.id} at ${Math.round(o.s)} m: ${e.toFixed(2)} m off its surface`); assert.ok(nearestOnLine(r.points, o.x, o.y).d < 1.5, `${id} ${r.id}: off its line`); }
      for (let i = 1; i < rows.length; i++) assert.ok(rows[i].s - rows[i - 1].s < ROW_M * 2.5, 'rows are close together');
    }
  }
});

test('a river with hairpins never folds over itself', () => {
  const zig = { id: 'zig', width: 14, points: Array.from({ length: 30 }, (_, i) => [i % 2 ? 40 : 0, -i * 9, 100 - i]) }, sharp = { id: 'sharp', width: 20, points: [[0, 0, 50], [100, 0, 40], [100, 4, 39], [0, 8, 30], [0, 200, 10]] };
  const u = { id: 'u', width: 16, points: Array.from({ length: 40 }, (_, i) => { const t = i / 39 * Math.PI; return [Math.cos(t) * 9, Math.sin(t) * 9, 20 - i * 0.2]; }) };
  for (const r of [zig, sharp, u]) { const rows = riverRows(r, {}); sound(rows, r.id); noFold(rows, r.id); }
});

test('widths: the fourth column wins, and the sheet is wider than the water', () => {
  const r = { id: 'w', width: 30, points: [[0, 0, 10, 4], [200, 0, 8, 8], [400, 0, 6, 20]] }, rows = riverRows(r, {});
  assert.ok(Math.abs(rows.find((o) => o.x >= 0).hw - 2) < 0.2 && Math.abs(rows.at(-1).hw - 10) < 0.2);
  for (const o of rows) assert.ok(o.left <= o.hw + BANK_M + 1e-9 && o.left > o.hw, 'reaches past the bank');
});

test('ends: a lake, the sea and a bigger river are met at their own level, and the last row has faded out', () => {
  const lake = { id: 'lake', surface: 50, polygon: [[300, -200], [700, -200], [700, 200], [300, 200]] }, sea = { id: 'sea', polygon: [[-900, -900], [900, -900], [900, -600], [-900, -600]] }, big = { id: 'big', width: 30, points: [[-400, 300, 20], [400, 300, 10]] };
  const world = { lakes: [lake], sea: [sea], rivers: [big] };
  const a = riverRows({ id: 'a', width: 8, points: [[0, 0, 90], [150, 0, 70], [310, 0, 52.5]] }, world), b = riverRows({ id: 'b', width: 8, points: [[0, 0, 40], [0, -300, 20], [0, -620, 2]] }, world), c = riverRows({ id: 'c', width: 8, points: [[0, 0, 60], [0, 150, 40], [4, 292, 17.5]] }, world), d = riverRows({ id: 'd', width: 8, points: [[310, 0, 50], [150, 0, 45], [0, 0, 40]] }, world);
  for (const [r, lv, inside] of [[a, 50, (o) => depthInside(lake.polygon, o.x, o.y)], [b, 0, (o) => depthInside(sea.polygon, o.x, o.y)], [c, null, (o) => 15 - nearestOnLine(big.points, o.x, o.y).d]]) {
    const o = r.at(-1), want = lv ?? ownLevel(big, o); assert.ok(Math.abs(o.z - want) < 0.05, `ends at ${o.z}, not ${want}`); assert.ok(inside(o) > 5, 'ends inside what it joins'); assert.equal(o.show, 0);
    for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].show - r[i].show < 0.62 || r[i - 1].z - want < 0.1, 'no sudden end');
  }
  assert.ok(Math.abs(d.find((o) => o.x < 300).z - 50) < 0.6 && inPolygon(lake.polygon, d[0].x, d[0].y) && d[0].show === 0, 'starts inside the lake, at its level');
});

test('a river takes on the colour of what it joins on its last stretch, and has let go of it upstream', () => {
  const lake = { id: 'lake', surface: 50, polygon: [[300, -200], [700, -200], [700, 200], [300, 200]] }, sea = { id: 'sea', polygon: [[-900, -900], [900, -900], [900, -600], [-900, -600]] }, world = { lakes: [lake], sea: [sea], rivers: [] };
  const out = riverRows({ id: 'out', width: 8, points: [[310, 0, 50], [0, 0, 40], [0, -620, 2]] }, world), into = riverRows({ id: 'into', width: 8, points: [[0, 0, 90], [310, 0, 52.5]] }, world);
  assert.equal(out[0].sea, -1, 'all lake where it leaves one'); assert.equal(out.at(-1).sea, 1, 'all sea at its mouth'); assert.equal(into.at(-1).sea, -1); const mid = out.find((o) => o.s > 0.5 * out.at(-1).s); assert.ok(!mid.sea, `halfway it is a river: ${mid.sea}`);
  for (const r of [out, into]) for (let i = 1; i < r.length; i++) assert.ok(Math.abs((r[i].sea ?? 0) - (r[i - 1].sea ?? 0)) < 0.2, 'no step in its colour'); const shore = out.find((o) => o.y < -600); assert.ok(shore.sea > 0.95, 'already at the shore');
  const m = riverMesh([{ rows: out }]); assert.equal(m.mouth.length, out.length * 5); assert.equal(m.mouth[0], -1); assert.equal(m.mouth.at(-1), 1);
});

test('on the real land every join is closed: water over the bed all the way down', () => {
  const W = generate(F, { step: 4 }), land = createLand(F, W, null);
  for (const r of W.geometry.rivers) {
    const rows = riverRows(r, W.geometry, land.base), L = rows.at(-1).s; sound(rows, r.id); noFold(rows, r.id); let dry = 0;
    for (const o of rows) if (o.s > 40 && o.s < L - 40 && o.z < land.base(o.x, o.y)) dry++; assert.ok(dry <= rows.length * 0.02, `${r.id}: its bed stands above it at ${dry} of ${rows.length} rows`);
    const t = rows.tail; assert.ok(t, `${r.id} runs into nothing`); const o = rows.at(-1); assert.ok(Math.abs(o.z - t.level(o.x, o.y)) < 0.05 && t.inside(o.x, o.y) > 3, `${r.id} ends ${o.z.toFixed(2)} m, ${t.inside(o.x, o.y).toFixed(1)} m inside ${t.of.id}`);
    if (t.kind !== 'river') { const half = rows.find((q, i) => i > rows.length / 2 && q.show < 0.5), shore = rows.find((q, i) => i > rows.length / 2 && t.inside(q.x, q.y) > 0); assert.ok(half && t.inside(half.x, half.y) < 8, `${r.id}: a tongue ${t.inside(half.x, half.y).toFixed(1)} m out into ${t.of.id}`); assert.ok(Math.abs(shore.sea) > 0.95, `${r.id}: at the shore it still has its own colour`); }
  }
});

test('the mesh: whole numbers of rows, right way up, nothing missing', () => {
  const milk = milkOf(geo), list = geo.rivers.map((r) => ({ rows: riverRows(r, geo), milk: milk.get(r) })), m = riverMesh(list), n = list.reduce((s, q) => s + q.rows.length, 0) * 5;
  assert.equal(m.position.length, n * 3); assert.equal(m.flow.length, n * 4); assert.equal(m.way.length, n * 4); assert.ok(n * 3 < 200000);
  for (const a of [m.position, m.flow, m.way]) for (const v of a) if (!Number.isFinite(v)) assert.fail('not a number in the mesh');
  let up = 0; for (let i = 0; i < m.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => m.index[i + k] * 3), p = m.position, y = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]); if (y > 0) up++; }
  assert.ok(up > m.index.length / 3 * 0.995, `${up} of ${m.index.length / 3} triangles face up`);
});

test('meltwater is milky, and what it feeds is half as milky', () => {
  const m = milkOf({ rivers: [{ id: 'ice_beck', points: [[0, 0, 9], [0, -100, 5]] }, { id: 'service', points: [[900, 0, 9], [900, -100, 5]] }, { id: 'out', width: 9, points: [[0, -180, 5], [0, -400, 1]] }], lakes: [{ id: 'l', surface: 5, polygon: [[-50, -90], [50, -90], [50, -200], [-50, -200]] }], glaciers: [] });
  const by = Object.fromEntries([...m].map(([k, v]) => [k.id, v])); assert.equal(by.ice_beck, 1); assert.equal(by.service, 0); assert.equal(by.l, 0.5); assert.equal(by.out, 0.5);
});

test('the tiles: joined up, even and the same every time', () => {
  const a = rippleTile(64), b = rippleTile(64), n = 64, d = a[0].data; assert.deepEqual(d, b[0].data); assert.equal(a.length, 7); let s = 0, q = 0; for (let i = 0; i < d.length; i += 4) { s += d[i]; q += d[i + 2]; }
  assert.ok(Math.abs(s / (n * n)) < 0.05 && Math.abs(q / (n * n) - 1) < 1e-3, 'level on the whole, slope 1'); const top = a.at(-1).data; assert.ok(Math.abs(top[2] - 1) < 1e-3, 'the smallest size remembers the roughness');
  let seam = 0, inner = 0; for (let r = 0; r < n; r++) { seam += Math.abs(d[(r * n + n - 1) * 4 + 3] - d[r * n * 4 + 3]); inner += Math.abs(d[(r * n + 31) * 4 + 3] - d[(r * n + 32) * 4 + 3]); } assert.ok(seam < inner * 1.8, 'no seam');
  const f = frothTile(64); let m = 0; for (let i = 0; i < f.length; i += 4) m += f[i]; m /= n * n; assert.ok(m > 50 && m < 220, `foam averages ${m}`);
});

test('the small land for the mirror: every size down to one texel, peaks kept', () => {
  const n = 65, top = new Float32Array(n * n).map((_, i) => i % 65 + (i === 2145 + 1 ? 400 : 0)), W = { waterKind: new Uint8Array(n * n), frozen: new Uint8Array(n * n), ice: new Uint8Array(n * n) }, l = farLand({ n, top }, W);
  assert.deepEqual(l.map((q) => q.width), [16, 8, 4, 2, 1]); for (const q of l) { assert.equal(q.data.length, q.width * q.width * 4); for (const v of q.data) assert.ok(Number.isFinite(v)); }
  const high = (q) => { let m = -1e9; for (let i = 3; i < q.data.length; i += 4) m = Math.max(m, q.data[i]); return m; }; assert.ok(high(l[2]) > 0.3 * high(l[0]));
});

// ---- the shore, the shallows and the horizon round the water
const WORLD = generate(F, { step: 4 }), LAND = createLand(F, WORLD, null);
test('a cliff keeps the colour of its rock in the mirror, also in the smaller sizes', () => {
  const n = 65, top = new Float32Array(n * n).map((_, i) => i % 65 > 32 ? 160 : 0), W = { waterKind: new Uint8Array(n * n), frozen: new Uint8Array(n * n), ice: new Uint8Array(n * n) }, kind = () => ({ rock: 'granite', snow: 0 });
  const l = farLand({ n, top, kind }, W), at = (q, c, r) => [...q.data.slice((r * q.width + c) * 4, (r * q.width + c) * 4 + 3)], apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), grass = at(l[0], 2, 8), cliff = [7, 8].map((c) => at(l[0], c, 8)).sort((a, b) => apart(b, grass) - apart(a, grass))[0];
  assert.ok(apart(cliff, grass) > 0.03, 'rock and grass differ'); const small = [0, 1, 2, 3].map((c) => at(l[2], c, 2)).sort((a, b) => apart(b, grass) - apart(a, grass))[0]; assert.ok(apart(small, cliff) < 0.45 * apart(grass, cliff), 'four times smaller it is still rock');
});
test('the horizon round the water is never lower than the land: no hill is missing from the mirror', () => {
  const R = rims(farLand(LAND, WORLD), LAND, WORLD), n = R.height, S = (LAND.n - 1) * LAND.step; assert.equal(R.width, n * SIDES); assert.equal(R.data.length, n * n * SIDES); let looked = 0, short = 0, open = 0;
  const height = (x, y) => LAND.top[Math.round((4032 - y) / LAND.step) * LAND.n + Math.round((x + 4032) / LAND.step)];
  for (let q = 0; q < 4000; q++) {
    const h = (k) => Math.abs(Math.sin(q * 12.9898 + k * 78.233) * 43758.5453) % 1, x = -4000 + 8000 * h(1), y = -4000 + 8000 * h(2), w = LAND.water(x, y); if (!w || w.frozen) continue; looked++;
    const a = h(3) * 2 * Math.PI, ux = Math.cos(a), uz = Math.sin(a); let most = 0; for (let t = 60; t < 2400; t += 8) { const X = x + ux * t, Y = y - uz * t; if (Math.abs(X) > 4030 || Math.abs(Y) > 4030) break; most = Math.max(most, (height(X, Y) - w.level) / t); }
    const side = ((a / (Math.PI / 4)) % 8 + 8) % 8, k = Math.floor(side), c = Math.min(n - 1, Math.floor((x + S / 2) / 64)), r = Math.min(n - 1, Math.floor((S / 2 - y) / 64)), have = RIM_MOST / 255 * Math.max(R.data[(r * SIDES + k) * n + c], R.data[(r * SIDES + (k + 1) % SIDES) * n + c]); if (have < 0.05) open++;
    if (have + 0.055 < Math.min(most, 1.5)) short++;                  // 0.055: as far as the ripples smear at the least
  }
  assert.ok(looked > 300, `${looked} places`); assert.ok(short <= looked * 0.01, `too low at ${short} of ${looked} places`); assert.ok(open > looked * 0.1, 'and over the open sea it is low, or it would save nothing');
});
test('hollows below sea level that the sea cannot reach are not the sea', () => {
  const n = 101, top = new Float32Array(n * n).fill(5); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (c < 20) top[r * n + c] = -4; if (Math.hypot(c - 60, r - 50) < 12) top[r * n + c] = -3; }
  const p = ponds({ n, top }, 50), at = (c, r) => p[(r >> 1) * 50 + (c >> 1)]; assert.equal(at(60, 50), 255, 'the hollow'); assert.equal(at(6, 50), 0, 'the sea'); assert.equal(at(90, 90), 0, 'the dry land');
});
test('stones and reeds: the same ones every time, in shallow water, not on ice, and not too many', () => {
  const runs = WORLD.geometry.rivers.map((r) => ({ rows: riverRows(r, WORLD.geometry, LAND.base), frozen: r.frozen })), one = shallows(LAND, WORLD.geometry, runs), two = shallows(LAND, WORLD.geometry, runs); assert.deepEqual(one, two);
  assert.ok(one.stones.length > 500 && one.stones.length < 60000, `${one.stones.length} stones`); assert.ok(one.reeds.length > 500 && one.reeds.length < 60000, `${one.reeds.length} reeds`);
  for (const q of [...one.stones, ...one.reeds]) assert.ok(q.every(Number.isFinite)); for (const [x, y, foot, w, h, , , , , , level] of one.stones) { const deep = level - LAND.base(x, y); assert.ok(deep > -0.13 && deep < 0.81 && w < 1.6 && foot + h > level - 0.01 && h < 2.2, `a stone of ${h.toFixed(2)} m in ${deep.toFixed(2)} m of water`); }
  for (const [x, y, foot, h, , , level] of one.reeds) { const deep = level - LAND.base(x, y); assert.ok(deep > -0.07 && deep < 0.96 && h > deep && h < 3.2, `reeds of ${h.toFixed(2)} m in ${deep.toFixed(2)} m of water`); assert.ok(!LAND.water(x, y)?.frozen, 'on the ice'); assert.ok(Math.abs(foot - LAND.base(x, y)) < 0.4); }
});
test('over open water a mirrored line of sight may jump as far as offshore() says: there is no land that near', () => {
  const d = offshore(LAND, WORLD), S = Math.sqrt(d.length); assert.equal(S, (LAND.n - 1) / 4); let looked = 0, most = 0;
  for (let q = 0; q < 6000; q++) {
    const h = (k) => Math.abs(Math.sin(q * 12.9898 + k * 78.233) * 43758.5453) % 1, c = Math.floor(h(1) * S), r = Math.floor(h(2) * S), v = d[r * S + c]; if (!v) continue; looked++; most = Math.max(most, v);
    const x = 16 * c + 8 - 4032, y = 4032 - 16 * r - 8; for (let k = 0; k < 12; k++) { const a = h(3 + k) * 2 * Math.PI, t = v * h(20 + k), X = x + t * Math.cos(a), Y = y + t * Math.sin(a), w = Math.abs(X) < 4030 && Math.abs(Y) < 4030 ? LAND.water(X, Y) : 1; assert.ok(w, `land ${t.toFixed(0)} m from (${x}, ${y}), where it says ${v.toFixed(0)}`); }
  }
  assert.ok(looked > 800 && most > 300, `${looked} places, ${most.toFixed(0)} m at the most`);
});
test('in the small land open water is level, so that no deep bed pulls an island under in the smaller sizes', () => {
  const l = farLand(LAND, WORLD), lake = WORLD.geometry.lakes.find((q) => q.id === 'east_lake'), isle = F.features.find((q) => q.id === 'isle'), at = (k, x, y) => { const m = l[k], s = 8064 / m.width; return m.data[(Math.floor((4032 - y) / s) * m.width + Math.floor((x + 4032) / s)) * 4 + 3]; };
  for (const k of [0, 1, 2]) assert.ok(at(k, isle.x, isle.y) > lake.surface + 6, `size ${k}: the island stands ${(at(k, isle.x, isle.y) - lake.surface).toFixed(1)} m out of the lake`);
});
test('tall stones in the water stop a walker, just where they are drawn, and never at a ford', () => {
  const runs = WORLD.geometry.rivers.map((r) => ({ rows: riverRows(r, WORLD.geometry, LAND.base), frozen: r.frozen })), { stones } = shallows(LAND, WORLD.geometry, runs, F.trails), solids = solidsOf(stones), all = solids(0, 0, 1e9).map((b) => ({ ...b }));
  assert.ok(all.length > 500 && all.length < stones.length, `${all.length} of ${stones.length} stop you`); assert.deepEqual(waterSolids(LAND, WORLD.geometry, F.trails)(0, 0, 1e9), all, 'the same for the scripted walker');
  const near = new Map(stones.map((s) => [`${s[0]} ${s[1]}`, s])); let tall = 0; for (const s of stones) if (s[4] > STOPS_M + 0.3) tall++; assert.ok(all.length >= tall * 0.9, 'none of the tall ones is missing');
  for (const b of all) {
    for (const k of ['x', 'y', 'z0', 'z1', 'hx', 'hy', 'heading']) assert.ok(Number.isFinite(b[k]), k); const s = near.get(`${b.x} ${b.y}`), bed = LAND.base(b.x, b.y); assert.ok(s, 'where nothing is drawn');
    assert.ok(b.z1 - bed > STOPS_M && Math.abs(b.z1 - s[2] - s[4]) < 0.05 * s[4] && b.z0 < bed, 'as high as the drawn one'); assert.ok(b.hx === b.hy && b.hx * Math.SQRT2 < s[3] && b.hx > 0.4 * s[3], 'as wide as the drawn one');
    for (const t of F.trails) { const q = nearestOnLine(t.points, b.x, b.y); assert.ok(q.d > (t.width_m || 1) / 2 + 0.3 + b.hx * Math.SQRT2, `${t.id}: a stone in the way at (${b.x.toFixed(0)}, ${b.y.toFixed(0)})`); }
  }
  const o = all[7], list = solids(o.x + 2, o.y, 6, []), me = list.find((b) => b.x === o.x && b.y === o.y); assert.ok(me && list.every((b) => Math.abs(b.x - o.x - 2) <= 6 && Math.abs(b.y - o.y) <= 6)); assert.equal(solids(o.x + 2, o.y, 6, list), list, 'the same list again'); assert.equal(solids(3900, 3900, 5, list).length, 0); assert.ok(FORD_M > 1);
});
test('the picture of the reeds: air between the stalks, nothing cut off at the top', () => {
  const n = 64, d = reedTile(n); assert.deepEqual(d, reedTile(n)); let full = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) full++; full /= n * n; assert.ok(full > 0.08 && full < 0.7, `${full} of it is reed`); for (let x = 0; x < n; x++) assert.ok(d[((n - 1) * n + x) * 4 + 3] < 128, 'the top row is air');
});

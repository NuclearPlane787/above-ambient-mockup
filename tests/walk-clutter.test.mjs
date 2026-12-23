// The things of the middle distance: the same everywhere for everybody, on allowed ground only, room to walk between them, enough of
// them in sight, and whole shapes. Distances to rails, sites, trails, marks and water are measured here with other code than theirs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { buildCover } from '../src/walk/cover.js';
import { createLand } from '../src/walk/land.js';
import { createScatter, TREE_CELL_M, TREE_KINDS, STEM } from '../src/walk/scatter.js';
import { nearestOnLine, siteDistance } from '../src/geometry.js';
import { regionWeights } from '../src/climate.js';
import { hash } from '../src/gen/noise.js';
import { stonesOf } from '../src/walk/rocks.js';
import { createClutter, create, lay, shapeOf, bodyOfShape, outline, room, reachOf, LOOK, KINDS, SHAPES, CLUMPS, VARIANTS, CELL_M, KEEP, WAY_M, NEAR_M, ROOM } from '../src/walk/clutter.js';

const L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url))), W = generate(L, { step: 4 }), land = createLand(L, W, buildCover(L, W)), scatter = createScatter(land), clutter = createClutter(land, scatter);
const N = Math.ceil(4032 / CELL_M), RAD = Math.PI / 180, all = [], bySquare = new Map(); for (let j = -N; j < N; j++) for (let i = -N; i < N; i++) { const l = clutter.plan(i, j); bySquare.set(`${i},${j}`, l); all.push(...l); }
const line = (o) => [o.id, o.kind, o.v, o.snowy, o.x, o.y, o.z, o.yaw, o.s, o.light, o.snow, o.moss, ...o.rock, ...o.soil].join(' ');
// the outline of a thing on the ground, as points every half metre along its sides
const rim = (o) => { const c = Math.cos(o.yaw * RAD), s = Math.sin(o.yaw * RAD), out = [], put = (u, v) => out.push([o.x + u * c - v * s, o.y - u * s - v * c]), a = Math.ceil(o.hx / 0.25), b = Math.ceil(o.hz / 0.25); for (let i = -a; i <= a; i++) for (const w of [-1, 1]) put(i / a * o.hx, w * o.hz); for (let i = -b; i <= b; i++) for (const w of [-1, 1]) put(w * o.hx, i / b * o.hz); return out; };

test('the same place gives the same things, whatever was asked before', () => {
  assert.ok(all.length > 8000 && all.length < 90000, `${all.length} things`); const other = createClutter(land, createScatter(land)); const some = [...bySquare.keys()].filter((k, i) => i % 23 === 0).reverse(); let n = 0;
  for (const k of some) { const [i, j] = k.split(',').map(Number); assert.deepEqual(other.plan(i, j).map(line), bySquare.get(k).map(line)); n += bySquare.get(k).length; } assert.ok(n > 300);
  for (const o of all) for (const v of [o.x, o.y, o.z, o.yaw, o.s, o.hx, o.hz, o.h, o.gx, o.gy, o.snow, o.moss, o.light, ...o.rock, ...o.soil]) assert.ok(Number.isFinite(v), `${o.id} ${o.kind}`);
});

const boxed = (pts, half, gap) => { const out = []; for (let i = 0; i + 1 < pts.length; i += 12) { const p = pts.slice(i, i + 13), m = half + gap; out.push({ p, half, x0: Math.min(...p.map((q) => q[0])) - m, x1: Math.max(...p.map((q) => q[0])) + m, y0: Math.min(...p.map((q) => q[1])) - m, y1: Math.max(...p.map((q) => q[1])) + m }); } return out; };
const gapTo = (list, x, y) => { let d = Infinity; for (const b of list) if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) d = Math.min(d, nearestOnLine(b.p, x, y).distance - b.half); return d; };
test('none on steep ground, in water, on sites, rails, the runway, trails, or close to a waymark or the hut', () => {
  const rails = W.geometry.routes.filter((r) => r.kind === 'rail').flatMap((r) => boxed(r.line, 0, 12)), trails = (L.trails ?? []).flatMap((t) => boxed(t.points, t.width_m / 2, 12)), rivers = W.geometry.rivers.flatMap((r) => boxed(r.points, r.width / 2, 12)), station = L.sites.find((s) => s.id === 'station'), bad = {}, say = (k, o) => (bad[k] ??= []).push(`${o.kind} ${Math.round(o.x)},${Math.round(o.y)}`); let wet = 0;
  for (const o of all) {
    const pts = rim(o); if (land.slope(o.x, o.y).tan > Math.min(KEEP.slope, SHAPES[o.kind].flat ?? 1) + 1e-9) say('slope', o); if (Math.hypot(o.x - station.x, o.y - station.y) < 25) say('hut', o); if (Math.abs(o.x) > 4010 || Math.abs(o.y) > 4010) say('edge', o); let deep = 0;
    for (const [x, y] of pts) { const w = land.water(x, y); if (w) deep = Math.max(deep, w.frozen ? 9 : w.depth); if (gapTo(rails, x, y) < 5) say('rail', o); if (gapTo(trails, x, y) < KEEP.trail) say('trail', o); if (!w && gapTo(rivers, x, y) < 0.5 && !['granite', 'mossrock', 'blackstone'].includes(o.kind)) say('river', o); for (const m of L.marks) if (Math.abs(m.x - x) < 60 && Math.abs(m.y - y) < 60 && Math.hypot(m.x - x, m.y - y) < 8) say('mark', o); for (const s of L.sites) if (Math.abs(s.x - x) < 900 && Math.abs(s.y - y) < 900 && siteDistance(s, x, y) < 6) say('site', o); }
    if (deep) { wet++; if (deep > 0.9 || !['granite', 'mossrock', 'blackstone'].includes(o.kind)) say('water', o); }
  }
  assert.deepEqual(Object.fromEntries(Object.entries(bad).map(([k, l]) => [k, [l.length, ...new Set(l)].slice(0, 5)])), {}); assert.ok(wet < all.length * 0.02, `${wet} in the shallows`);
});

test('there is room to walk between any two that stop a walker, and between them and the trees', () => {
  const near = new Map(), key = (x, y) => `${Math.floor(x / 16)},${Math.floor(y / 16)}`; for (const o of all) { if (!o.stops) continue; const k = key(o.x, o.y); if (!near.has(k)) near.set(k, []); near.get(k).push(o); } let least = Infinity, tight = [], pairs = 0; const inside = (o, x, y) => { const c = Math.cos(o.yaw * RAD), s = Math.sin(o.yaw * RAD), dx = x - o.x, dy = y - o.y, u = Math.max(0, Math.abs(dx * c - dy * s) - o.hx), v = Math.max(0, Math.abs(dx * s + dy * c) - o.hz); return Math.hypot(u, v); }, T = {};
  for (const o of all) { if (!o.stops) continue; const pts = rim(o); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const p of near.get(key(o.x + i * 16, o.y + j * 16)) ?? []) { if (p.id <= o.id || Math.hypot(p.x - o.x, p.y - o.y) > o.hx + o.hz + p.hx + p.hz + 3) continue; pairs++; const d = Math.min(...pts.map(([x, y]) => inside(p, x, y))); if (d < least) least = d; if (d < WAY_M - 0.35) tight.push(`${o.kind} ${p.kind} ${d.toFixed(2)} at ${Math.round(o.x)},${Math.round(o.y)}`); }
    if (SHAPES[o.kind].low) continue; for (let iy = Math.floor((o.y - 12) / TREE_CELL_M); iy <= Math.floor((o.y + 12) / TREE_CELL_M); iy++) for (let ix = Math.floor((o.x - 12) / TREE_CELL_M); ix <= Math.floor((o.x + 12) / TREE_CELL_M); ix++) if (scatter.tree(ix, iy, T) && STEM[TREE_KINDS[T.kind]] && inside(o, T.x, T.y) < 2) tight.push(`${o.kind} and a trunk at ${Math.round(o.x)},${Math.round(o.y)}`); }
  assert.ok(pairs > 2000, `${pairs} pairs`); assert.deepEqual(tight.slice(0, 5), [], `${tight.length} too close, least ${least.toFixed(2)} m`);
});

test('from 200 random places there is nearly always something in sight, and it belongs to the country', (t) => {
  const by = {}; let none = 0, n = 0; for (let i = 0; n < 200; i++) {
    const x = (hash(i, 11, 77) - 0.5) * 7600, y = (hash(i, 12, 77) - 0.5) * 7600; if (land.water(x, y) || land.slope(x, y).tan > 0.45 || scatter.siteGap(x, y) < 2) continue; n++; const eye = land.height(x, y) + 1.7; let seen = 0;
    clutter.near(x, y, 200, (o) => { const d = Math.hypot(o.x - x, o.y - y); if (d < 15 || d > 200) return; const top = land.height(o.x, o.y) + o.h; for (let k = 1; k < 14; k++) { const f = k / 14; if (land.height(x + (o.x - x) * f, y + (o.y - y) * f) > eye + (top - eye) * f) return; } seen++; });
    const r = regionWeights(L, x, y).sort((a, b) => b.w - a.w)[0].region.id, e = (by[r] ??= { places: 0, seen: 0, few: 0 }); e.places++; e.seen += seen; if (seen < 2) { e.few++; none++; }
  }
  for (const [r, e] of Object.entries(by)) t.diagnostic(`${r}: ${e.places} places, ${(e.seen / e.places).toFixed(0)} things in sight between 15 and 200 m, fewer than two from ${e.few}`);
  assert.ok(none <= 14, `fewer than two things in sight from ${none} of 200 places`); for (const [r, e] of Object.entries(by)) if (e.places > 5) assert.ok(e.seen / e.places > 8, `${r}: ${(e.seen / e.places).toFixed(1)}`);
  const lands = {}; for (const o of all) (lands[o.land] ??= new Set()).add(o.kind); for (const r of L.regions) assert.ok(lands[r.id]?.size > 2, `${r.id} has its own things`); assert.ok(Object.keys(CLUMPS).every((k) => lands[k]), Object.keys(lands).join());
  for (const [a, b] of [['valley', 'north'], ['north', 'glacier'], ['valley', 'glacier'], ['coast', 'airfield'], ['knuckles', 'strand']]) { const mine = CLUMPS[a].map((c) => c[2][0][0]), theirs = CLUMPS[b].map((c) => c[2][0][0]); assert.ok(mine.filter((k) => theirs.includes(k)).length <= 1, `${a} and ${b} are told apart by their things`); }
});

test('every shape is closed, right side out, solid and of a fair size, near and far', () => {
  for (const kind of KINDS) for (let v = 0; v < VARIANTS; v++) for (const snowy of [false, true]) for (const far of [false, true]) {
    const s = shapeOf(kind, v, snowy, far), name = `${kind} ${v}${snowy ? ' snowy' : ''}${far ? ' far' : ''}`, tris = s.I.length / 3, id = new Map(), at = []; for (const a of [s.P, s.N, s.C, s.K, s.T]) assert.ok(a.every(Number.isFinite), `${name}: a number is missing`);
    for (let i = 0; i < s.P.length; i += 3) { const k = [0, 1, 2].map((c) => Math.round(s.P[i + c] * 2e4)).join(); if (!id.has(k)) id.set(k, id.size); at.push(id.get(k)); assert.ok(Math.abs(Math.hypot(s.N[i], s.N[i + 1], s.N[i + 2]) - 1) < 0.02, `${name}: a normal`); }
    const edges = new Map(); let volume = 0; for (let t = 0; t < s.I.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => s.P.subarray(s.I[t + k] * 3, s.I[t + k] * 3 + 3)); volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; const w = [at[s.I[t]], at[s.I[t + 1]], at[s.I[t + 2]]]; if (w[0] === w[1] || w[1] === w[2] || w[0] === w[2]) continue; for (let k = 0; k < 3; k++) { const e = `${w[k]} ${w[(k + 1) % 3]}`; edges.set(e, (edges.get(e) ?? 0) + 1); } }
    for (const [e, n] of edges) assert.equal(edges.get(e.split(' ').reverse().join(' ')), n, `${name} is open`); assert.ok(volume > 0, `${name} is inside out`); assert.ok(tris >= 40 && tris <= 760, `${name}: ${tris} triangles`); if (!far) continue;
    const least = Math.min(...Array.from({ length: s.P.length / 3 }, (_, i) => s.P[i * 3 + 1])); assert.ok(least < -0.03, `${name} reaches into the ground: ${least}`); assert.ok(s.h > 0.3 && s.h < 8, `${name}: ${s.h} m high`);
  }
});

test('what stops a walker and what throws a shadow', () => {
  const o = all.find((e) => e.kind === 'granite' && e.h > 1.6), list = clutter.solids(o.x + 2, o.y, 6, []); assert.ok(list.length > 0); for (const b of list) { for (const k of ['x', 'y', 'z0', 'z1', 'hx', 'hy', 'heading']) assert.ok(Number.isFinite(b[k]), k); assert.ok(b.z1 > b.z0 && b.hx > 0 && b.hy > 0); } const me = list.find((b) => Math.hypot(b.x - o.x, b.y - o.y) < 0.5); assert.ok(me && me.z1 - land.height(o.x, o.y) > 0.6);
  const same = list, again = clutter.solids(o.x + 2, o.y, 6, same); assert.equal(again, same); const far = clutter.solids(o.x + 200, o.y + 200, 0.5, list); assert.ok(far.length < 4);
  // the boxes lie inside what one sees of a shape between shin and head, and leave little of it open. A point is inside when more faces look up than down above it
  const inside = (s, x, h, z) => { let n = 0; for (let t = 0; t < s.I.length; t += 3) { if (s.K[s.I[t] * 4] === LOOK.snow) continue; const [a, b, c] = [0, 1, 2].map((k) => s.P.subarray(s.I[t + k] * 3, s.I[t + k] * 3 + 3)), e = (p, q) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]), i = e(a, b), j = e(b, c), k = e(c, a); if (!(i >= 0 && j >= 0 && k >= 0) && !(i <= 0 && j <= 0 && k <= 0)) continue; const A = i + j + k; if (!A) continue; if ((a[1] * j + b[1] * k + c[1] * i) / A > h) n += A < 0 ? 1 : -1; } return n > 0; };
  for (const kind of KINDS) for (const v of [1, 4]) {
    const s = shapeOf(kind, v), boxes = bodyOfShape(kind, v), at = (b, i, j) => { const c = Math.cos(b.yaw * RAD), e = Math.sin(b.yaw * RAD), u = (b.hx - 0.045) * i, w = (b.hy - 0.045) * j; return [b.x + u * c + w * e, b.y + w * c - u * e]; }, held = (x, y) => boxes.some((b) => { const c = Math.cos(b.yaw * RAD), e = Math.sin(b.yaw * RAD), dx = x - b.x, dy = y - b.y; return Math.abs(dx * c - dy * e) <= b.hx + 0.15 && Math.abs(dx * e + dy * c) <= b.hy + 0.15; }); if (s.stems) { assert.ok(boxes.every((b) => b.hx < Math.max(0.42, s.hx) && b.hy < 0.55), `${kind}: only its stems`); continue; }
    for (const b of boxes) for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const [x, y] = at(b, i, j); assert.ok([0.45, 0.85, 1.25, 1.6, 1.85].some((h) => inside(s, x, h, -y)), `${kind} ${v}: a box reaches past it`); }
    let all = 0, open = 0; for (let y = -s.hz; y <= s.hz; y += 0.2) for (let x = -s.hx; x <= s.hx; x += 0.2) if (inside(s, x, 0.7, -y)) { all++; if (!held(x, y)) open++; } assert.ok(open <= Math.max(4, all * 0.2), `${kind} ${v}: ${open} of ${all} places let one in`);
  }
  const cast = clutter.casters(o.x, o.y, 5, []); assert.ok(cast.length > 0); for (const e of cast) for (const k of ['x', 'y', 'z', 'r', 'h']) assert.ok(Number.isFinite(e[k]), k); assert.ok(cast.every((e) => e.r > 0 && e.h > 0));
});

test('the store hands out room and takes it back', () => {
  const r = room(1000), a = [], rnd = (i) => 5 + Math.floor(hash(i, 1, 9) * 60); for (let i = 0; i < 400; i++) { if (a.length && hash(i, 2, 9) < 0.45) { const [at, m] = a.splice(Math.floor(hash(i, 3, 9) * a.length), 1)[0]; r.give(at, m); } else { const m = rnd(i), at = r.take(m); if (at >= 0) { for (const [b, n] of a) assert.ok(at + m <= b || at >= b + n, 'two in one place'); a.push([at, m]); } } } for (const [at, m] of a) r.give(at, m); assert.equal(r.left, 1000); assert.equal(r.take(1000), 0); assert.equal(r.take(1), -1);
});

test('it fills up around the walker, stays inside its room, and follows', () => {
  const part = create({ land, light: { U: {} }, canvas: { height: 900 }, parts: { plants: { scatter } } }), fill = (x, y) => { for (let i = 0; i < 400; i++) { part.update({ x, y, dt: 0.0001 }); if (part.settled()) return i; } return -1; };
  for (const [x, y] of [[-2740, 2280], [-1250, -250], [250, 1500], [2650, -1850], [60, -1200], [3500, -2300], [-3500, -900]]) { assert.ok(fill(x, y) >= 0, 'it comes to rest'); assert.ok(part.count > 60, `${part.count} things round ${x},${y}`); const [v, i, d] = part.room; assert.ok(v > 5000 && i > 15000 && d > 10, `room left: ${v} ${i} ${d}`); assert.ok(part.triangles < 230000, `${part.triangles} triangles`); }
  assert.ok(part.object.children.length <= 3, 'draw calls'); assert.ok(reachOf(0.6) <= 200 && reachOf(4) === 400); part.dispose(); assert.equal(outline(all[0]).I.length > 0, true);
});

// A ride along a line at v m/s in steps of 0.1 s, as the browser test does it; jump: every 90 steps to a place 3 km away and back
const ctxOf = () => ({ land, light: { U: {} }, canvas: { height: 900 }, parts: { plants: { scatter } } });
function ride(part, pts, v, jump) {
  let n = 0; for (let i = 0; i + 1 < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[i + 1], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (v * 0.1))); for (let k = 0; k < m; k++) { const x = ax + (bx - ax) * k / m, y = ay + (by - ay) * k / m; part.update({ x, y, dt: 0.1 }); if (jump && ++n % 90 === 0) for (let j = 0; j < 6; j++) part.update({ x: x > 0 ? x - 3000 : x + 3000, y, dt: 0.1 }); } } return pts[pts.length - 1];
}
const rest = (part, [x, y]) => { for (let i = 0, calm = 0; i < 6000 && calm < 60; i++) { part.update({ x, y, dt: 0.1 }); calm = part.settled() ? calm + 1 : 0; } return [part.count, ...part.room]; };

test('it never runs out of room on a train or in the air, and at rest it holds what a fresh start there would', () => {
  const warn = console.warn; let said = 0; console.warn = () => { said++; }; try {
    const part = create(ctxOf()); for (const [id, v] of [['east_line', 22], ['east_line', 70], ['west_line', 22], ['west_line', 70], ['air_route', 70]]) for (const jump of [false, true]) { const end = ride(part, L.routes.find((r) => r.id === id).points, v, jump), here = rest(part, end), other = create(ctxOf()); assert.deepEqual(here, rest(other, end), `${id} at ${v} m/s${jump ? ' with jumps' : ''}`); other.dispose(); }
    assert.equal(part.missed, 0, 'something had to give way'); assert.equal(said, 0, 'it said there was no room'); part.dispose();
  } finally { console.warn = warn; }
  // the densest place of the whole land, with everything kept to the very edge of its reach, leaves a fifth of the room
  const cost = new Map(), size = (o, far) => { const k = `${o.kind} ${o.v} ${o.snowy} ${far}`; if (!cost.has(k)) { const s = shapeOf(o.kind, o.v, o.snowy, far); cost.set(k, [s.P.length / 3, s.I.length]); } return cost.get(k); }; let most = [0, 0]; const [V, I] = ROOM;
  for (let y = -3968; y <= 3968; y += 128) for (let x = -3968; x <= 3968; x += 128) { const sum = [0, 0]; clutter.near(x, y, 440, (o) => { const d = Math.hypot(o.x - x, o.y - y); if (d < reachOf(o.h) + 38) { const [a, b] = size(o, d > NEAR_M[1]); sum[0] += a; sum[1] += b; } }); most = most.map((e, i) => Math.max(e, sum[i])); } assert.ok(most[0] < V * 0.8 && most[1] < I * 0.8, `the densest place needs ${most} of ${ROOM}`);
});

test('with far too little room the nearest things win', () => {
  const warn = console.warn; console.warn = () => {}; try {
    const part = create(ctxOf(), [40000, 160000]); ride(part, [[-1792, -900], [-1792, -320]], 22, false); rest(part, [-1792, -320]); const list = part.laid().map(({ o, lod }) => ({ lod, d: Math.hypot(o.x + 1792, o.y + 320), reach: reachOf(o.h) })), here = list.filter((e) => e.lod), gone = list.filter((e) => !e.lod && e.d < e.reach);
    assert.ok(here.length > 100 && gone.length > 100, `${here.length} laid, ${gone.length} not`); const last = here.map((e) => e.d).sort((a, b) => a - b)[Math.floor(here.length * 0.95)], first = Math.min(...gone.map((e) => e.d)); assert.ok(first > last * 0.9, `the nearest one missing is ${first.toFixed(0)} m off, those there go to ${last.toFixed(0)} m`); part.dispose();
  } finally { console.warn = warn; }
});

test('an outline holds what is drawn between the ground and a walker\'s head, and the boxes that stop him', () => {
  // measured on points all over the triangles, not on corners alone: a tall pillar has none at that height
  for (const kind of KINDS) for (let v = 0; v < VARIANTS; v++) for (const far of [false, true]) {
    const s = shapeOf(kind, v, false, far), top = s.stems ? 1.08 : 1.85; let out = 0; for (let t = 0; t < s.I.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => s.P.subarray(s.I[t + k] * 3, s.I[t + k] * 3 + 3)); for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8 - i; j++) { const u = i / 8, w = j / 8, q = [0, 1, 2].map((k) => a[k] * (1 - u - w) + b[k] * u + c[k] * w); if (q[1] > -0.1 && q[1] < top) out = Math.max(out, Math.abs(q[0]) - s.hx, Math.abs(q[2]) - s.hz); } } assert.ok(out < 0.01, `${kind} ${v}${far ? ' far' : ''}: ${out.toFixed(2)} m of it outside its outline`);
    if (far) continue; const o = { hx: Math.max(s.hx, outline({ kind, v, snowy: false }).hx), hz: Math.max(s.hz, outline({ kind, v, snowy: false }).hz) }; for (const b of bodyOfShape(kind, v)) { const c = Math.abs(Math.cos(b.yaw * RAD)), e = Math.abs(Math.sin(b.yaw * RAD)); assert.ok(Math.abs(b.x) + b.hx * c + b.hy * e < o.hx + 0.12 && Math.abs(b.y) + b.hx * e + b.hy * c < o.hz + 0.12, `${kind} ${v}: a box outside its outline`); }
  }
});

test('nothing hangs in the air: as it is drawn near by, every foot of a thing is on the ground or in it', () => {
  const feet = new Map(), feetOf = (o, S) => { const k = `${o.kind}${o.v}${o.snowy}`; if (!feet.has(k)) { const low = new Map(); for (let i = 0; i < S.P.length; i += 3) { const c = `${Math.round(S.P[i] * 4)},${Math.round(S.P[i + 2] * 4)}`, e = low.get(c); if (e === undefined || S.P[i + 1] < S.P[e + 1]) low.set(c, i); } feet.set(k, [...low.values()].filter((i) => S.P[i + 1] <= 0.02)); } return feet.get(k); };
  const F = new Float32Array(7 * 2000), B = new Uint8Array(12 * 2000), T = new Int16Array(4 * 2000); let n = 0; const seen = new Set(); all.forEach((o, i) => { if (i % 4 && o.kind !== 'iceblock') return; const S = shapeOf(o.kind, o.v, o.snowy); assert.ok(S.P.length / 3 <= 2000); lay(o, land, S, { F, B, T }, 0); for (const q of feetOf(o, S)) { const f = q / 3 * 7, gap = F[f + 1] - land.height(F[f], -F[f + 2]); assert.ok(gap < 0.1, `${o.kind} ${o.id}: a foot ${gap.toFixed(2)} m above the ground`); } n++; seen.add(o.kind); }); assert.ok(n > 12000 && seen.size === KINDS.length, `${n} things of ${seen.size} kinds`);
});

test('no two alike: each is stretched, half of them are mirrored, and like never stands beside like', () => {
  const key = (o) => `${o.kind} ${o.v} ${o.k.map((e) => e.toFixed(3))}`, seen = new Map(); for (const o of all) seen.set(key(o), (seen.get(key(o)) ?? 0) + 1); assert.ok(Math.max(...seen.values()) <= 3); const back = all.filter((o) => o.k[2] < 0).length / all.length; assert.ok(back > 0.45 && back < 0.55, `${back} mirrored`);
  let pairs = 0, same = 0; for (const l of bySquare.values()) for (let i = 1; i < l.length; i++) if (l[i].kind === l[i - 1].kind && l[i].kind !== 'post') { pairs++; if (l[i].v === l[i - 1].v) same++; } assert.ok(same / pairs < 0.2, `${same} of ${pairs} neighbours of one shape`);
  const larch = all.filter((o) => o.land === 'lakeland'), stones = larch.filter((o) => o.kind === 'granite').length, saplings = larch.filter((o) => o.kind === 'seedstone').length; assert.ok(saplings > 20 && saplings * 8 <= stones + saplings, `${saplings} of ${stones + saplings} boulders carry a sapling`);
});

test('the Long Strand has things of its own, in sight from nearly everywhere on it, and they stand nowhere else', () => {
  const own = ['whalebone', 'timber', 'dune', 'post'], main = (x, y) => regionWeights(L, x, y).reduce((a, b) => (b.w > a.w ? b : a)).region.id; for (const o of all) if (own.includes(o.kind)) assert.equal(main((Math.floor(o.x / CELL_M) + 0.5) * CELL_M, (Math.floor(o.y / CELL_M) + 0.5) * CELL_M), 'airfield', `${o.kind} at ${Math.round(o.x)},${Math.round(o.y)}`);
  let places = 0, poor = 0; for (let i = 0; i < 4000 && places < 120; i++) { const x = hash(i, 5, 99) * 7600 - 3800, y = hash(i, 6, 99) * 7600 - 3800; if (main(x, y) !== 'airfield' || land.water(x, y)) continue; places++; const kinds = new Set(); let n = 0; clutter.near(x, y, 250, (o) => { if (own.includes(o.kind) && Math.hypot(o.x - x, o.y - y) < Math.min(250, reachOf(o.h))) { n++; kinds.add(o.kind); } }); if (n < 4 || kinds.size < 2) poor++; } assert.ok(places > 60 && poor < places * 0.1, `${poor} of ${places} places on the Strand with fewer than four such things`);
});

// ---- What one stands next to ----
const facing = (s, visit) => { for (let t = 0; t < s.I.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => s.P.subarray(s.I[t + k] * 3, s.I[t + k] * 3 + 3)), e = [0, 1, 2].map((k) => b[k] - a[k]), f = [0, 1, 2].map((k) => c[k] - a[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n); if (l) visit(s.K[s.I[t] * 4], (a[1] + b[1] + c[1]) / 3, n[1] / l, l / 2); } };
test('a boulder goes into the ground on every side: hardly any of it hangs over, near or far', () => {
  for (const kind of ['granite', 'mossrock', 'blackstone', 'seedstone', 'erratic', 'lavablock', 'drift']) for (let v = 0; v < VARIANTS; v++) for (const snowy of [false, true]) for (const far of [false, true]) {
    let all = 0, under = 0; facing(shapeOf(kind, v, snowy, far), (look, y, up, area) => { if (look > LOOK.lava || y < 0.04) return; all += area; if (up < -0.2) under += area; }); assert.ok(all > 0 && under < all * 0.12, `${kind} ${v}${snowy ? ' snowy' : ''}${far ? ' far' : ''}: ${(100 * under / all).toFixed(1)} % of what one sees looks down`);
  }
  // and on a slope too: the uphill side goes in, the downhill side keeps its foot
  let n = 0; const F = new Float32Array(7 * 2000), B = new Uint8Array(12 * 2000), T = new Int16Array(4 * 2000); for (const o of all) { if (!SHAPES[o.kind].sit || Math.hypot(o.gx, o.gy) < 0.25 || ++n % 9) continue; const S = shapeOf(o.kind, o.v, o.snowy), m = S.P.length / 3; lay(o, land, S, { F, B, T }, 0); let down = 9, up = 9; const l = Math.hypot(o.gx, o.gy); for (let i = 0; i < m; i++) { if (S.K[i * 4] === LOOK.tuft) continue; const f = i * 7, d = ((F[f] - o.x) * o.gx + (-F[f + 2] - o.y) * o.gy) / l, clear = F[f + 1] - land.height(F[f], -F[f + 2]); if (d < 0) down = Math.min(down, clear); else up = Math.min(up, clear); } assert.ok(down < 0.05 && up < 0.05, `${o.kind} ${o.id}: ${down.toFixed(2)} and ${up.toFixed(2)} m clear of the ground`); } assert.ok(n > 300, `${n} stones on slopes`);
});

test('mounds are low swells in the colour of the ground they lie on, and nobody bumps into grass', () => {
  for (const kind of ['dune', 'hummock', 'anthill']) for (let v = 0; v < VARIANTS; v++) { const s = shapeOf(kind, v); let mine = 0, n = 0; for (let i = 0; i < s.P.length / 3; i++) { if (s.K[i * 4] !== LOOK.sand && s.K[i * 4] !== LOOK.earth) continue; n++; if (s.K[i * 4 + 1] === 2) mine++; } assert.ok(n > 0 && mine > n * 0.6, `${kind} ${v}: ${mine} of ${n} corners take the ground's colour`); }
  for (const kind of ['dune', 'hummock']) for (let v = 0; v < VARIANTS; v++) for (const far of [false, true]) { const s = shapeOf(kind, v, false, far); let top = 0, steep = 0, body = 0; facing(s, (look, y, up, area) => { if (look >= LOOK.tuft) return; if (y > 0.02) { body += area; if (up < 0.45) steep += area; } }); for (let i = 0; i < s.P.length / 3; i++) if (s.K[i * 4] < LOOK.tuft) top = Math.max(top, s.P[i * 3 + 1]); assert.ok(top < s.h * 0.5, `${kind} ${v}: ${top.toFixed(2)} of ${s.h.toFixed(2)} m is body`); assert.ok(steep < body * 0.1, `${kind} ${v}: its flanks run out flat`); assert.equal(bodyOfShape(kind, v).length, 0); }
  const wide = shapeOf('mossrock', 1); let sheets = 0; for (let i = 0; i < wide.P.length / 3; i++) if (wide.K[i * 4] === LOOK.tuft) sheets++; assert.ok(sheets > 20, 'grass at its foot'); for (const b of bodyOfShape('mossrock', 1)) assert.ok(Math.abs(b.x) + b.hx < wide.hx + 0.13 && Math.abs(b.y) + b.hy < wide.hz + 0.13);
});

test('things lie where they could have come from, and a loose stone has weathered', () => {
  let drifts = 0, trunks = 0; for (const o of all) { if (o.kind === 'drift') { drifts++; assert.ok(o.snow > 0.25, `a snowdrift on the grass at ${Math.round(o.x)},${Math.round(o.y)}`); } if (o.kind === 'driftwood') { trunks++; assert.ok(land.height(o.x, o.y) < 45, `driftwood ${Math.round(land.height(o.x, o.y))} m above the sea`); } } assert.ok(drifts > 300 && trunks > 120, `${drifts} drifts, ${trunks} trunks`);
  const out = [0, 0, 0]; for (let i = 0; i < 400; i++) { const x = (hash(i, 21, 5) - 0.5) * 7800, y = (hash(i, 22, 5) - 0.5) * 7800; stonesOf(land)(land.kind(x, y), x, y, out); assert.ok(out.every((v) => v > 0.01 && v < 1) && Math.min(...out) > Math.max(...out) * 0.24, `${out.map((v) => v.toFixed(2))} at ${Math.round(x)},${Math.round(y)}`); }
});

test('in the shade below a wall it asks the ground\'s map how much sky it sees, and the dark round a foot has no hole in it', () => {
  const uLie = { value: 'the ground\'s own' }, part = create({ ...ctxOf(), parts: { plants: { scatter }, ground: { material: { uniforms: { uLie } } } } }), [things, dark] = part.object.children; assert.equal(things.material.uniforms.uLie, uLie); assert.match(things.material.vertexShader, /vSky = .*textureLod\(uLie/); const main = things.material.fragmentShader.slice(things.material.fragmentShader.lastIndexOf('void main')), all = main.match(/aaSoft\(/g) ?? [], asked = main.match(/aaSoft\(n\) \* open \* vSky/g) ?? []; assert.ok(all.length > 1); assert.equal(asked.length, all.length, 'every use of the sky\'s light');
  for (let i = 0; i < 400 && !(i > 3 && part.settled()); i++) part.update({ x: 1924, y: 612, dt: 0.0001 }); const p = dark.geometry.attributes.position, ring = 16; let n = 0; for (let e = 0; (e + 3) * ring <= p.count && n < 60; e += 3) { const at = (j, i) => [p.getX((e + j) * ring + i), p.getZ((e + j) * ring + i)], mid = [0, 1].map((c) => { let q = 0; for (let i = 0; i < ring; i++) q += at(1, i)[c] / ring; return q; }), far = (j) => { let q = 0; for (let i = 0; i < ring; i++) q = Math.max(q, Math.hypot(at(j, i)[0] - mid[0], at(j, i)[1] - mid[1])); return q; }; if (far(1) < 0.05) continue; n++; assert.ok(far(0) < far(1) * 0.4, `a hole of ${far(0).toFixed(2)} m in a ring of ${far(1).toFixed(2)} m`); } assert.ok(n > 5, `${n} rings`); part.dispose();
});

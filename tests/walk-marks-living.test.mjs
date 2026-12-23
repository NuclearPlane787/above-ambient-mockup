// The marks that aren't rock: shapes in Node. Every kind near and far, sizes, budgets, slopes, a body between the ribs, seeds.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { SHAPES, LOOK, PUFFS, steamThickness } from '../src/walk/marks-living.js';
import { createBody } from '../src/walk/body.js';
import { HALF_M } from '../src/constants.js'; import { MARKS, seedOf } from '../src/marks.js';

const KINDS = ['cairn', 'pole', 'snag', 'great_tree', 'great_larch', 'whale_ribs', 'root_plate', 'serac', 'floe', 'steam', 'salt_cone'], SIZES = Object.fromEntries(KINDS.map((k) => [k, MARKS[k].size]));
const SEEDS = [1, 7, 1234567, -99], each = (f) => { for (const k of KINDS) for (const size of [SIZES[k][0], (SIZES[k][0] + SIZES[k][1]) / 2, SIZES[k][1]]) for (const seed of SEEDS) f(k, size, seed, SHAPES[k](size, seed), `${k} ${size} m, seed ${seed}`); };
const TAN = Math.tan(20 * Math.PI / 180);
// how wide (seen from bearing a) and how high a shape stands above the ground; leaves count
function outline(meshes, a) { let lo = 1e9, hi = -1e9, top = 0; const c = Math.cos(a), s = Math.sin(a); for (const m of meshes) if (m) for (let i = 0; i < m.position.length; i += 3) { if (m.position[i + 1] < 0) continue; const u = m.position[i] * c + m.position[i + 2] * s; if (u < lo) lo = u; if (u > hi) hi = u; if (m.position[i + 1] > top) top = m.position[i + 1]; } return { wide: hi - lo, top }; }
// the pieces of a mesh that hang together, by shared places
function pieces(m) { const n = m.position.length / 3, up = new Int32Array(n).map((_, i) => i), find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }, at = new Map(); for (let i = 0; i < n; i++) { const k = `${Math.round(m.position[i * 3] * 1e3)},${Math.round(m.position[i * 3 + 1] * 1e3)},${Math.round(m.position[i * 3 + 2] * 1e3)}`; if (at.has(k)) up[find(i)] = find(at.get(k)); else at.set(k, i); } for (let i = 0; i < m.index.length; i += 3) { up[find(m.index[i])] = find(m.index[i + 1]); up[find(m.index[i + 1])] = find(m.index[i + 2]); } const out = new Map(); for (let i = 0; i < n; i++) { const r = find(i); if (!out.has(r)) out.set(r, []); out.get(r).push(i); } return [...out.values()]; }

test('every kind has a near and a far mesh of sound numbers, within the budget', () => {
  assert.deepEqual(Object.keys(SHAPES).sort(), [...KINDS].sort());
  each((k, size, seed, s, name) => {
    for (const [id, m, most] of [['near', s.near, 9000], ['far', s.far, 500]]) {
      const n = m.position.length / 3; assert.equal(m.normal.length, n * 3); assert.equal(m.color.length, n * 3); assert.equal(m.more.length, n * 4); assert.equal(m.index.length % 3, 0);
      const tris = m.index.length / 3 + (id === 'near' ? (s.leaves?.index.length ?? 0) / 3 : 0); assert.ok(tris > 20 && tris <= most, `${name}: ${id} has ${tris} triangles`);
      for (const v of m.index) if (!(v < n)) assert.fail(`${name}: ${id} points at a corner that isn't there`);
      for (let i = 0; i < n; i++) { const [x, y, z] = [0, 1, 2].map((q) => m.normal[i * 3 + q]), l = Math.hypot(x, y, z); if (!(Math.abs(l - 1) < 0.02)) assert.fail(`${name}: ${id} normal of length ${l}`); }
      for (const v of m.position) if (!Number.isFinite(v)) assert.fail(`${name}: ${id} has a place that is no number`);
      for (const v of m.color) if (!(v >= 0 && v <= 1.35)) assert.fail(`${name}: ${id} has a colour of ${v}`);
      for (let i = 0; i < n; i++) if (!Object.values(LOOK).includes(m.more[i * 4]) || !(m.more[i * 4 + 1] > 0 && m.more[i * 4 + 1] <= 1.0001)) assert.fail(`${name}: ${id} look ${m.more[i * 4]}, open ${m.more[i * 4 + 1]}`);
    }
  });
});

test('faces look outwards: most of each mesh agrees with its own normals', () => {
  each((k, size, seed, s, name) => { for (const id of ['near', 'far']) { const m = s[id], P = m.position, N = m.normal; let good = 0, all = 0; for (let i = 0; i < m.index.length; i += 3) { const [a, b, c] = [m.index[i] * 3, m.index[i + 1] * 3, m.index[i + 2] * 3], u = [0, 1, 2].map((q) => P[b + q] - P[a + q]), v = [0, 1, 2].map((q) => P[c + q] - P[a + q]), g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...g); if (l < 1e-9) continue; all += l; if (g[0] * (N[a] + N[b] + N[c]) + g[1] * (N[a + 1] + N[b + 1] + N[c + 1]) + g[2] * (N[a + 2] + N[b + 2] + N[c + 2]) > 0) good += l; } assert.ok(good / all > 0.97, `${name}: ${id}: ${(good / all * 100).toFixed(1)}% of the surface faces out`); } });
});

test('size is the height above the ground, and the far outline is the near one within 8%', () => {
  each((k, size, seed, s, name) => {
    const near = [s.near, s.leaves]; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI, n = outline(near, a), f = outline([s.far], a); if (k !== 'steam') assert.ok(Math.abs(n.top / size - 1) < 0.04, `${name} stands ${n.top.toFixed(2)} m high`); assert.ok(Math.abs(f.top / n.top - 1) < 0.08, `${name}: far is ${f.top.toFixed(2)} m high, near ${n.top.toFixed(2)}`); assert.ok(Math.abs(f.wide / n.wide - 1) < 0.08, `${name}: far is ${f.wide.toFixed(2)} m wide, near ${n.wide.toFixed(2)}, seen from ${i * 30} degrees`); }
  });
});

test('nothing floats: every piece reaches into the ground or hangs together with one that does, also on a 20 degree slope', () => {
  for (const [dir, ground] of [['level', () => 0], ...[0, 1, 2, 3].map((q) => [`uphill to ${q * 90} degrees`, (x, y) => TAN * (x * Math.sin(q * Math.PI / 2) + y * Math.cos(q * Math.PI / 2))])]) for (const k of KINDS) for (const size of SIZES[k]) {
    const s = SHAPES[k](size, 7, ground); for (const id of ['near', 'far']) {
      // pieces that touch another piece (their boxes overlap) hold each other up
      const m = s[id], P = m.position, list = pieces(m).map((v) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; let deep = 1e9; for (const i of v) { for (let q = 0; q < 3; q++) { b[q] = Math.min(b[q], P[i * 3 + q]); b[q + 3] = Math.max(b[q + 3], P[i * 3 + q]); } deep = Math.min(deep, P[i * 3 + 1] - ground(P[i * 3], -P[i * 3 + 2])); } return { b, held: deep < 0.01, leaf: m.more[v[0] * 4] === LOOK.leaf }; });
      for (let again = true; again;) { again = false; for (const o of list) if (!o.held && list.some((q) => q.held && [0, 1, 2].every((a) => o.b[a] <= q.b[a + 3] + 0.02 && q.b[a] <= o.b[a + 3] + 0.02))) { o.held = again = true; } }
      const loose = list.filter((o) => !o.held && !(id === 'far' && o.leaf)); assert.equal(loose.length, 0, `${k} ${size} m, ${id}, ${dir}: ${loose.length} of ${list.length} pieces float, the first at ${loose[0]?.b.map((v) => v.toFixed(2))}`);
    }
    // round its foot the shape goes deep enough for the slope, even when nobody says how the land lies
    if (dir === 'level') { let low = 0; const P = s.near.position; for (let i = 1; i < P.length; i += 3) low = Math.min(low, P[i]); assert.ok(low <= -0.6, `${k} ${size} m only reaches ${low.toFixed(2)} m down`); }
  }
});

// a flat land for the real body, with boxes put on it the way marks.js does: x east, y north, hx along the box's own x
const flat = { n: 2017, step: 4, top: new Float32Array(2017 * 2017), W: { waterKind: new Uint8Array(2017 * 2017), waterLevel: new Float32Array(2017 * 2017), frozen: new Uint8Array(2017 * 2017) }, height: () => 0, base: () => 0, detail: () => 0, slope: () => ({ x: 0, y: 0, tan: 0 }), water: () => null, ground: (x, y) => Math.abs(x) < HALF_M && Math.abs(y) < HALF_M ? 0 : 3, walkable: () => true, inside: () => true };
const solid = (b) => ({ x: b.x, y: b.y, hx: b.hx, hy: b.hy, heading: 90 + (b.yaw ?? 0), z0: b.z0, z1: b.z1 });
function walk(boxes, from, yaw, seconds) { const b = createBody(flat, from); b.solids.push(...boxes.map(solid)); b.put(from.x, from.y); for (let i = 0; i < seconds * 60; i++) b.step(1 / 60, { fwd: 1, side: 0, sprint: false, jump: false, yaw }); return b; }

test('a walker gets between the ribs of a whale, and not through a rib, a trunk, a stone or the ice', () => {
  for (const size of [3, 3.7, 5]) for (const seed of SEEDS) {
    const { boxes, near } = SHAPES.whale_ribs(size, seed), ribs = boxes.filter((b) => b.z0 < 0 && b.x > 0.2 && b.y < 0.2 * 24).sort((a, b) => a.y - b.y); assert.ok(ribs.length >= 6); let through = 0;
    for (let i = 0; i + 1 < ribs.length; i++) { const y = (ribs[i].y + ribs[i].hy + ribs[i + 1].y - ribs[i + 1].hy) / 2, free = ribs[i + 1].y - ribs[i + 1].hy - ribs[i].y - ribs[i].hy; if (free > 3) continue; assert.ok(free > 0.62, `${size} m, seed ${seed}: ${free.toFixed(2)} m between ribs ${i} and ${i + 1}`); const b = walk(boxes, { x: size * 1.1, y }, 270, size * 1.6); if (b.x < 0.3) through++; }
    assert.ok(through >= ribs.length - 3, `${size} m, seed ${seed}: got in at ${through} of ${ribs.length - 1} gaps`);
    const r = ribs[2], b = walk(boxes, { x: r.x + 2.5, y: r.y }, 270, 1.2); assert.ok(b.x > r.x - r.hx || Math.abs(b.y - r.y) > r.hy, 'walked through a rib'); assert.ok(near);
  }
  for (const k of ['cairn', 'pole', 'snag', 'great_tree', 'great_larch', 'serac', 'salt_cone', 'root_plate']) for (const seed of SEEDS) { const size = SIZES[k][1], { boxes } = SHAPES[k](size, seed), b0 = boxes[0], from = b0.x - b0.hx - 3, b = walk(boxes, { x: from, y: b0.y }, 90, 1.5); assert.ok(b.x < b0.x || Math.abs(b.y - b0.y) >= b0.hy, `${k}, seed ${seed}: walked into it, to ${b.x.toFixed(2)}, ${b.y.toFixed(2)}`); }
});

test('boxes cover trunk, bone, stone and ice, not leaves, twigs or steam', () => {
  each((k, size, seed, s, name) => {
    assert.ok(s.boxes.length && s.boxes.every((b) => [b.x, b.y, b.hx, b.hy, b.yaw, b.z0, b.z1].every(Number.isFinite) && b.hx > 0.02 && b.hy > 0.02 && b.z1 > b.z0), `${name}: a box that is none`); const wide = Math.max(...s.boxes.map((b) => Math.hypot(b.x, b.y) + Math.hypot(b.hx, b.hy)));
    if (k === 'great_tree') { assert.ok(wide < 3.2, `${name}: boxes reach ${wide.toFixed(1)} m`); assert.ok(s.boxes[0].hx * 2 > 1.7 && s.boxes[0].hx * 2 < 3, `${name}: trunk of ${(s.boxes[0].hx * 2).toFixed(2)} m`); } if (k === 'great_larch' || k === 'snag') assert.ok(wide < 3.2, `${name}: boxes reach ${wide.toFixed(1)} m`); if (k === 'steam') assert.ok(Math.max(...s.boxes.map((b) => b.z1)) < 0.8);
    // at chest height every box has something of the mesh in it
    const P = s.near.position; for (const b of s.boxes) { if (b.z0 > 1.3 || b.z1 < 0.4) continue; let in_ = false; for (let i = 0; i < P.length && !in_; i += 3) if (Math.abs(P[i] - b.x) < b.hx + 0.25 && Math.abs(-P[i + 2] - b.y) < b.hy + 0.25 && P[i + 1] > b.z0 - 0.3 && P[i + 1] < b.z1 + 0.6) in_ = true; assert.ok(in_, `${name}: nothing stands in the box at ${b.x.toFixed(2)}, ${b.y.toFixed(2)}`); }
  });
});

test('the same seed gives the same shape, two seeds differ, and asking for one part does not change another', () => {
  for (const k of KINDS) {
    const size = SIZES[k][0] + 0.3, a = SHAPES[k](size, 42), b = SHAPES[k](size, 42), c = SHAPES[k](size, 43); void b.far; void b.boxes; for (const id of ['near', 'far', 'leaves']) if (a[id]) { assert.deepEqual(a[id].position, b[id].position, `${k} ${id}`); assert.deepEqual(a[id].color, b[id].color, `${k} ${id}`); } assert.deepEqual(a.boxes, b.boxes);
    const p = a.near.position, q = c.near.position; let d = p.length !== q.length ? 1 : 0; for (let i = 0; i < p.length && !d; i++) if (Math.abs(p[i] - q[i]) > 0.02) d = 1; assert.ok(d, `${k}: two seeds, one shape`);
  }
});

test('extras: cloth, wires, leaves and steam are one draw call each and stand where the mark stands', async () => {
  const THREE = await import('../vendor/three.module.js'), { createLight } = await import('../src/walk/light.js'), light = createLight(), ctx = { THREE, light, camera: new THREE.PerspectiveCamera(), land: { kind: () => ({ snow: 0.4 }), temperature: () => -12 } }, place = { x: 120, y: -340, z: 55, yaw_deg: 40 }, state = { x: 130, y: -340, z: 55, t: 0, hour: 10, weather: 'clear', dt: 0.016 }, got = {};
  for (const k of KINDS) { const e = SHAPES[k](SIZES[k][1], 5).extra?.(ctx, place); if (!e) continue; state.t++; e.update(state); let calls = 0; e.object.traverse((o) => { if (o.isMesh) calls++; }); got[k] = calls; assert.deepEqual(e.object.position.toArray(), [120, 55, 340]); assert.ok(Math.abs(e.object.rotation.y + 40 * Math.PI / 180) < 1e-9); const n = new THREE.Vector3(0, 0, -1).applyEuler(e.object.rotation); assert.ok(Math.abs(n.x - Math.sin(40 * Math.PI / 180)) < 1e-6 && Math.abs(-n.z - Math.cos(40 * Math.PI / 180)) < 1e-6, 'the front faces the bearing'); assert.equal(e.object.visible, true); e.dispose(); }
  assert.deepEqual(got, { cairn: 1, pole: 1, great_tree: 1, great_larch: 1, steam: 1 }); assert.ok(PUFFS <= 40); assert.ok(steamThickness(-25) > steamThickness(0) && steamThickness(0) > steamThickness(25) && steamThickness(40) > 0.3);
});

test('on a slope the size is still the height over the land below, and the far shape still fits the near one', () => {
  for (const q of [0, 1, 2, 3]) { const ground = (x, y) => TAN * (x * Math.sin(q * Math.PI / 2) + y * Math.cos(q * Math.PI / 2)); for (const k of ['whale_ribs', 'root_plate', 'floe', 'salt_cone']) for (const size of [SIZES[k][0], SIZES[k][1]]) {
    const s = SHAPES[k](size, 5, ground); for (const id of ['near', 'far']) { const P = s[id].position; let top = 0; for (let i = 0; i < P.length; i += 3) top = Math.max(top, P[i + 1] - ground(P[i], -P[i + 2])); assert.ok(Math.abs(top / size - 1) < 0.05, `${k} ${size} m, ${id}, uphill to ${q * 90}: ${top.toFixed(2)} m high`); }
    for (const b of s.boxes) assert.ok(b.z0 < ground(b.x, b.y) + size && b.z1 > ground(b.x, b.y) - 1.2, `${k}: a box in the sky or deep in the hill`);
  } }
});

test('every one of these marks on the map keeps to the budget, and none is left without a shape', () => {
  const layout = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url), 'utf8')), mine = (layout.marks ?? []).filter((m) => SHAPES[m.kind]);
  for (const m of mine) { const s = SHAPES[m.kind](m.size_m, seedOf(m)), near = (s.near.index.length + (s.leaves?.index.length ?? 0)) / 3, far = s.far.index.length / 3; assert.ok(near <= 9000 && far <= 500, `${m.id}, ${m.size_m} m: ${near} near, ${far} far`); }
});

test('the module speaks the same surface numbers as the marks it is drawn with, and needs no page and no luck', async () => {
  const rock = await import('../src/walk/marks-rock.js'); assert.deepEqual(LOOK, rock.LOOK);
  const src = readFileSync(new URL('../src/walk/marks-living.js', import.meta.url), 'utf8'); assert.doesNotMatch(src, /Math\.random|\bdocument\b|\bwindow\b|\bfetch\(|https?:/); assert.deepEqual([...src.matchAll(/^import .* from '(.*)'/gm)].map((m) => m[1]), ['../gen/noise.js']);
});

test('steam: a plume one can steer by from two kilometres, soft, and never left out while a part of it is in sight', async () => {
  const THREE = await import('../vendor/three.module.js'), { createLight } = await import('../src/walk/light.js'), ctx = { THREE, light: createLight(), camera: new THREE.PerspectiveCamera(), land: { kind: () => ({ snow: 0 }), temperature: () => 12 } };
  for (const size of SIZES.steam) {
    const e = SHAPES.steam(size, 5).extra(ctx, { x: 0, y: 0, z: 0, yaw_deg: 0 }), m = []; e.object.traverse((o) => { if (o.isMesh) m.push(o); }); const s = m[0].geometry.boundingSphere ?? m[0].boundingSphere, V = m[0].material.vertexShader; assert.ok(m[0].material.transparent && !m[0].material.depthWrite);
    // its height as the shader has it, by the distance: the taller the further off, so that it stands about as high in the view
    const [, a, b] = V.match(/away = smoothstep\(([\d.]+), ([\d.]+), off\)/).map(Number), more = +V.match(/H = uPlume\.x \* \(1\.0 \+ ([\d.]+) \* away\)/)[1], tall = (d) => { const t = Math.min(1, Math.max(0, (d - a) / (b - a))); return size * (1 + more * t * t * (3 - 2 * t)); }; assert.equal(tall(100), size); for (let d = 150; d <= 2000; d += 50) { const deg = Math.atan(tall(d) / d) * 180 / Math.PI; assert.ok(size < 20 || (deg > 4.2 && deg < 16), `${size} m at ${d} m: ${deg.toFixed(1)} degrees`); }
    const lean = 0.8, out = Math.hypot(tall(1e4) - s.center.y, tall(1e4) * lean + tall(1e4) * 0.17 * 1.45); assert.ok(!m[0].frustumCulled || s.radius > Math.max(out, tall(1e4) - s.center.y), `${size} m: a plume ${tall(1e4)} m high must fit into ${s?.radius}`); e.dispose();
  }
});

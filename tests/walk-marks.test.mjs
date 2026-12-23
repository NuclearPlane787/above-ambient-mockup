// node --test tests/walk-marks.test.mjs: things to steer by. Every rock has a near and a far shape with one outline, stands in the
// ground on a slope, stops a walker where it is solid and lets him through where it is open. Made land, so it takes a few seconds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MARKS, seedOf, reachOf, markGap } from '../src/marks.js';
import { SHAPES, NEAR_TRIS, FAR_TRIS, LOOK, build, lieOf } from '../src/walk/marks-rock.js';
import { createBody } from '../src/walk/body.js';
import { hash } from '../src/gen/noise.js';

const ROCKS = ['erratic', 'split_rock', 'tor', 'hoodoo', 'arch', 'basalt', 'fins', 'glacier_table', 'lava_bomb', 'quartz'], LIVING = ['cairn', 'pole', 'snag', 'great_tree', 'great_larch', 'whale_ribs', 'root_plate', 'serac', 'floe', 'steam', 'salt_cone'];
const cache = new Map(), shape = (kind, size, seed) => { const k = `${kind} ${size} ${seed}`; if (!cache.has(k)) cache.set(k, SHAPES[kind](size, seed)); return cache.get(k); };
const each = (f) => { for (const kind of ROCKS) MARKS[kind].size.forEach((size, i) => f(kind, size, shape(kind, size, 101 + i), 101 + i)); };
const extent = (m) => { const e = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, top: -1e9, low: 1e9 }; for (let i = 0; i < m.position.length; i += 3) { const [x, y, z] = [m.position[i], m.position[i + 1], m.position[i + 2]]; e.top = Math.max(e.top, y); e.low = Math.min(e.low, y); if (y < 0) continue; e.x0 = Math.min(e.x0, x); e.x1 = Math.max(e.x1, x); e.z0 = Math.min(e.z0, z); e.z1 = Math.max(e.z1, z); } return e; };
// Flat land, as much of it as the body asks for
const flat = { n: 2017, step: 4, top: new Float32Array(2017 * 2017), W: { waterKind: new Uint8Array(1), waterLevel: [0], frozen: [0] }, height: () => 0, base: () => 0, detail: () => 0, slope: () => ({ x: 0, y: 0, tan: 0 }), ground: () => 0 }; flat.W.waterKind = {};
const walker = (boxes, x, y) => { const b = createBody(flat, { x: 500, y: 500 }); b.solids.push(...boxes); b.put(x, y); return b; };
const stand = (kind, size, seed, more) => build({ kind, size, seed, near: false, x: 0, y: 0, z: 0, yaw: 0, patch: { r: 40, n: 2, h: new Float32Array(4) }, ...more });

test('the table knows every kind of both lists, and every rock has a shape', () => {
  assert.deepEqual(Object.keys(MARKS).sort(), [...ROCKS, ...LIVING].sort()); assert.deepEqual(Object.keys(SHAPES).sort(), ROCKS.slice().sort());
  for (const [kind, m] of Object.entries(MARKS)) { assert.ok(m.name && m.size[0] > 0 && m.size[1] > m.size[0] && m.radius > 0 && /^M[-0-9.,MLCZ ]+$/.test(m.symbol) && m.look in LOOK, kind); const n = m.symbol.match(/-?\d*\.?\d+/g).map(Number); assert.ok(n.every((v) => Math.abs(v) <= 8) && n.length % 2 === 0, `${kind}: its symbol stays in its box`); }
  assert.notEqual(seedOf({ id: 'k1' }), seedOf({ id: 'k2' })); assert.equal(seedOf({ id: 'k1', x: 5 }), seedOf({ id: 'k1', x: 9 }));
  const gap = markGap([{ kind: 'arch', x: 100, y: -50, size_m: 20 }]), r = reachOf({ kind: 'arch', size_m: 20 }); assert.ok(Math.abs(gap(100 + r + 10, -50) - 10) < 1e-9 && gap(100, -50) < 0 && gap(900, 900) === Infinity); assert.equal(markGap(undefined)(0, 0), Infinity);
});
test('near and far: sound numbers, triangles in budget, the asked height, one outline', () => {
  each((kind, size, s) => {
    const a = extent(s.near), b = extent(s.far);
    for (const [m, most, id] of [[s.near, 9000, 'near'], [s.far, 500, 'far']]) {
      const n = m.position.length / 3; assert.ok(m.index.length / 3 <= most && m.index.length / 3 > most * 0.35, `${kind} ${size} ${id}: ${m.index.length / 3} triangles`); assert.ok(m.normal.length === n * 3 && m.color.length === n * 3 && m.more.length === n * 4);
      for (const v of [m.position, m.normal, m.color, m.more]) assert.ok(v.every(Number.isFinite), `${kind} ${id}`); assert.ok(m.color.every((v) => v >= 0 && v <= 1)); assert.ok(m.index.every((i) => i < n)); for (let i = 0; i < n; i += 7) assert.ok(Math.abs(Math.hypot(m.normal[i * 3], m.normal[i * 3 + 1], m.normal[i * 3 + 2]) - 1) < 1e-3);
    }
    assert.ok(Math.abs(a.top / size - 1) < 0.01, `${kind} is ${a.top.toFixed(2)} m high, ${size} asked`); assert.ok(NEAR_TRIS <= 9000 && FAR_TRIS <= 500);
    for (const [id, p, q] of [['height', a.top, b.top], ['width', a.x1 - a.x0, b.x1 - b.x0], ['depth', a.z1 - a.z0, b.z1 - b.z0]]) assert.ok(Math.abs(q / p - 1) < 0.08, `${kind} ${size}: far ${id} ${q.toFixed(2)}, near ${p.toFixed(2)}`);
    const reach = Math.max(...[a.x0, a.x1].flatMap((x) => [a.z0, a.z1].map(() => Math.abs(x))), Math.abs(a.z0), Math.abs(a.z1)); assert.ok(reach < reachOf({ kind, size_m: size }) * 1.35 && reach > reachOf({ kind, size_m: size }) * 0.4, `${kind} ${size} reaches ${reach.toFixed(1)} m, the table says ${reachOf({ kind, size_m: size }).toFixed(1)}`);
  });
});
test('from the front the far shape covers what the near one covers', () => {
  // both seen straight from the north, painted into squares of a 40th of the height
  const paint = (m, size) => { const N = 120, k = 40 / size, g = new Uint8Array(N * N), P = m.position; for (let t = 0; t < m.index.length; t += 3) { const [a, b, c] = [m.index[t] * 3, m.index[t + 1] * 3, m.index[t + 2] * 3], X = [P[a], P[b], P[c]].map((v) => v * k + N / 2), Y = [P[a + 1], P[b + 1], P[c + 1]].map((v) => v * k), d = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(d) < 1e-9) continue; for (let y = Math.max(0, Math.floor(Math.min(...Y))); y <= Math.min(N - 1, Math.max(...Y)); y++) for (let x = Math.max(0, Math.floor(Math.min(...X))); x <= Math.min(N - 1, Math.max(...X)); x++) { const q = x + 0.5, w = y + 0.5, e = ((X[1] - q) * (Y[2] - w) - (X[2] - q) * (Y[1] - w)) / d, f = ((X[2] - q) * (Y[0] - w) - (X[0] - q) * (Y[2] - w)) / d; if (e >= 0 && f >= 0 && e + f <= 1) g[y * N + x] = 1; } } return g; };
  each((kind, size, s) => { const a = paint(s.near, size), b = paint(s.far, size); let both = 0, any = 0; for (let i = 0; i < a.length; i++) { both += a[i] & b[i]; any += a[i] | b[i]; } assert.ok(both / any > 0.87, `${kind} ${size}: ${(100 * both / any).toFixed(0)}% of the outline is the same`); });
});
test('the same seed gives the same shape, two seeds differ', () => {
  for (const kind of ROCKS) { const size = MARKS[kind].size[0], a = shape(kind, size, 101), b = SHAPES[kind](size, 101), c = shape(kind, size, 77); assert.deepEqual(b.far.position, a.far.position, kind); assert.deepEqual(b.boxes, a.boxes); assert.notDeepEqual(c.far.position.slice(0, 60), a.far.position.slice(0, 60)); }
  const a = SHAPES.tor(9, 5), b = SHAPES.tor(9, 5); a.far; assert.deepEqual(a.near.position, b.near.position, 'whichever is asked for first');
});
test('on a slope of 20 degrees nothing floats and nothing is buried', () => {
  const T = Math.tan(20 * Math.PI / 180);
  for (const kind of ROCKS) for (const [i, way] of [0, 90, 215].entries()) {
    const size = MARKS[kind].size[1], gx = T * Math.sin(way * Math.PI / 180), gy = T * Math.cos(way * Math.PI / 180), r = 60, n = 17, h = new Float32Array(n * n); for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) h[b * n + a] = gx * (a / (n - 1) * 2 - 1) * r + gy * (b / (n - 1) * 2 - 1) * r;
    const own = shape(kind, size, 102), m = stand(kind, size, 102, { near: i === 0, patch: { r, n, h } }), was = i === 0 ? own.near : own.far, P = m.mesh.position; let foot = 0, top = -1e9;
    for (let v = 0; v < P.length; v += 3) { const x = P[v], y = P[v + 1], z = P[v + 2], land = gx * x - gy * z; top = Math.max(top, y - 0); if (was.position[v + 1] < -0.3) { foot++; assert.ok(y < land - 0.15, `${kind}, slope to ${way}: a point of its foot hangs ${(y - land).toFixed(2)} m over the ground`); } if (was.position[v + 1] < 0.1 * size) assert.ok(Math.abs(y - land - was.position[v + 1]) < 0.12 * size + 0.05); }
    assert.ok(foot > 8, `${kind} has a foot in the ground`); assert.ok(top > size * 0.9 && top < size * 1.4, `${kind} still stands ${top.toFixed(1)} m high`);
  }
  assert.equal(lieOf({ r: 10, n: 3, h: Float32Array.from([0, 1, 2, 0, 1, 2, 0, 1, 2]) })(5, -3), 1.5);
});
test('boxes cover what is solid at the height of a body, and not much more', () => {
  const inside = (b, x, y, more) => { const a = b.yaw * Math.PI / 180, dx = x - b.x, dy = y - b.y; return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= b.hx + more && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= b.hy + more; };
  each((kind, size, s) => {
    let solid = 0, missed = 0, open = 0, shut = 0; const R = reachOf({ kind, size_m: size }) * 1.1; for (let i = 0; i < 5000; i++) {
      const x = (hash(i, 1, 9) * 2 - 1) * R, y = (hash(i, 2, 9) * 2 - 1) * R, z = 0.4 + hash(i, 3, 9) * 1.2, d = s.solid(x, z, -y);
      if (d < -0.05) { solid++; if (!s.boxes.some((b) => z > b.z0 && z < b.z1 && inside(b, x, y, 0.3))) missed++; } else if ([0.4, 1, 1.6].every((h) => s.solid(x, h, -y) > 0.45)) { open++; if (s.boxes.some((b) => b.z0 < 1.8 && b.z1 > 0.4 && inside(b, x, y, 0))) shut++; }
    }
    assert.ok(solid > 60, `${kind}: ${solid} solid points looked at`); assert.ok(missed / solid < 0.03, `${kind} ${size}: ${(100 * missed / solid).toFixed(1)}% of what is solid lets you in`); assert.ok(shut / open < 0.05, `${kind} ${size}: ${(100 * shut / open).toFixed(1)}% of the open ground beside it is shut`); assert.ok(s.boxes.length <= 48, `${kind}: ${s.boxes.length} boxes`);
  });
});
test('you can walk through the arch and the split rock, and not through the others', () => {
  const cross = (kind, size, seed, yaw = 0) => { const s = shape(kind, size, seed), boxes = stand(kind, size, seed, { yaw }).boxes, R = reachOf({ kind, size_m: size }) + 6, mid = kind === 'arch' ? s.boxes[s.boxes.length - 1].x : 0, a = yaw * Math.PI / 180, at = (u, v) => [u * Math.cos(a) + v * Math.sin(a), -u * Math.sin(a) + v * Math.cos(a)], b = walker(boxes, ...at(mid, R)); for (let t = 0; t < 2 * R / 4.5 + 1; t += 1 / 60) b.step(1 / 60, { fwd: 1, side: 0, yaw: yaw + 180 }); const v = b.x * Math.sin(a) + b.y * Math.cos(a), u = b.x * Math.cos(a) - b.y * Math.sin(a); return { through: v < -R * 0.6, aside: Math.abs(u - mid) }; };
  for (const kind of ['arch', 'split_rock']) for (const size of MARKS[kind].size) for (const seed of [101, 102, 7, 8, 9]) { const r = cross(kind, size, seed, seed % 2 ? 0 : 130); assert.ok(r.through && r.aside < 0.7, `${kind} ${size} m, seed ${seed}: ${r.through ? 'through, but pushed ' + r.aside.toFixed(2) + ' m aside' : 'stopped'}`); }
  for (const kind of ['erratic', 'tor', 'basalt']) { const r = cross(kind, MARKS[kind].size[1], 101); assert.ok(!r.through || r.aside > 1, `${kind}: walked straight through`); }
});
test('the openings are as wide and high as they should be', () => {
  for (const size of MARKS.arch.size) for (const seed of [101, 102, 7, 8]) { const s = shape('arch', size, seed), l = s.boxes[s.boxes.length - 1], free = (x, y) => [-2, -1, 0, 1, 2].every((z) => s.solid(x, y, z) > 0); let high = 0, wide = 0; for (let y = 1; y < size; y += 0.1) { if (!free(l.x, y)) break; high = y; } for (let u = 0; u < size; u += 0.1) { if (!free(l.x + u, 2)) break; wide = u; } for (let u = 0; u < size; u += 0.1) { if (!free(l.x - u, 2)) { wide += u; break; } } assert.ok(high >= 6 && wide >= 6 && high < size, `arch ${size} m, seed ${seed}: ${wide.toFixed(1)} m wide, ${high.toFixed(1)} m high`); }
  for (const size of MARKS.split_rock.size) for (const seed of [101, 102, 7, 8]) { const s = shape('split_rock', size, seed); let least = 9; for (const y of [0.3, 1, 1.7]) for (let z = -size * 0.4; z <= size * 0.4; z += 0.2) { let w = 0; for (const e of [-1, 1]) for (let u = 0; u < 3; u += 0.02) { if (s.solid(e * u, y, z) < 0) break; w += 0.02; } least = Math.min(least, w); } assert.ok(least >= 1 && least < 1.8, `split rock ${size} m, seed ${seed}: ${least.toFixed(2)} m at its narrowest`); }
});
test('no boulder shows its underside: it is widest at the ground, and goes on well below it', () => {
  for (const kind of ['erratic', 'split_rock']) for (const size of MARKS[kind].size) for (const seed of [101, 102, 7, 8, 9]) {
    const s = shape(kind, size, seed), reach = (a, y) => { let r = size * 1.6; while (r > 0 && s.solid(Math.cos(a) * r, y, Math.sin(a) * r) > 0) r -= 0.04; return r; }; let worst = 0; for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, foot = reach(a, 0.05); worst = Math.max(worst, reach(a, 0.12 * size) - foot, reach(a, 0.3 * size) - foot); }
    assert.ok(worst < 0.1 * size, `${kind} ${size} m, seed ${seed}: hangs ${worst.toFixed(2)} m over its own foot`); for (const x of [-0.42, 0.42]) assert.ok(s.solid(x * size, -0.07 * size, 0) < 0, `${kind} ${size} m, seed ${seed}: reaches down into the ground`);
  }
});
test('no thin horn stands on the rim of a chip', () => {
  for (const kind of ['erratic', 'split_rock', 'tor']) for (const seed of [101, 7, 8]) {
    const { position: P, index: I } = shape(kind, MARKS[kind].size[1], seed).near, key = (i) => `${P[i * 3].toFixed(3)},${P[i * 3 + 1].toFixed(3)},${P[i * 3 + 2].toFixed(3)}`, by = new Map(); for (let t = 0; t < I.length; t += 3) for (let i = 0; i < 3; i++) { const a = key(I[t + i]); if (!by.has(a)) by.set(a, new Map()); for (const j of [1, 2]) { const b = I[t + (i + j) % 3]; by.get(a).set(key(b), b); } }
    let horns = 0; for (const [k, near] of by) { const p = k.split(',').map(Number), n = near.size, c = [0, 0, 0]; if (p[1] < 0.3 || n < 3) continue; for (const b of near.values()) for (let q = 0; q < 3; q++) c[q] += P[b * 3 + q] / n; let wide = 0; for (const b of near.values()) wide += Math.hypot(P[b * 3] - c[0], P[b * 3 + 1] - c[1], P[b * 3 + 2] - c[2]) / n; const out = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]); if (out > 0.25 && out > 1.1 * wide) horns++; }
    assert.equal(horns, 0, `${kind}, seed ${seed}: ${horns} horns`);
  }
});
test('snow is banked against a boulder where the land is white, and only there', () => {
  const r = 14, n = 17, h = new Float32Array(n * n); for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) h[b * n + a] = 0.2 * (a / (n - 1) * 2 - 1) * r; const lie = lieOf({ r, n, h }), job = { kind: 'erratic', size: 7, seed: 31, near: true, x: 100, y: 50, z: 10, yaw: 0, look: 'granite', soil: [0.7, 0.76, 0.84], rock: [0.3, 0.3, 0.3], share: 0.3, patch: { r, n, h } };
  const bare = build({ ...job, bank: 0.3 }).mesh, deep = build({ ...job, bank: 0.9 }).mesh, v0 = bare.position.length / 3, v1 = deep.position.length / 3; assert.deepEqual(build(job).mesh.position, bare.position); assert.ok(v1 > v0 + 100 && deep.index.length > bare.index.length && deep.index.length / 3 <= 9300 && deep.index.every((i) => i < v1)); assert.deepEqual(deep.position.slice(0, v0 * 3), bare.position, 'the rock itself is the same');
  let under = 0, high = 0; for (let i = v0; i < v1; i++) { const up = deep.position[i * 3 + 1] - 10 - lie(deep.position[i * 3] - 100, -(deep.position[i * 3 + 2] + 50)); assert.ok(up > -0.2 && up < 1.2 && deep.aN[i * 4 + 1] > 0, `a point of the bank ${up.toFixed(2)} m over the land`); if (up < -0.05) under++; if (up > 0.2) high++; } assert.ok(under >= 30 && high >= 40, 'it runs out under the snow of the land, and lies knee-high against the rock');
});
test('how much sky a place sees comes from the ground: the same map for near, far and leaves, and all of the sky without one', async () => {
  const { createLight } = await import('../src/walk/light.js'), { create } = await import('../src/walk/marks.js'), THREE = await import('../vendor/three.module.js'), uLie = { value: new THREE.DataTexture(new Uint8Array([0, 120, 0, 0]), 1, 1) }, land = { ...flat, water: () => null, kind: () => ({ id: 'tundra', mean: -5, wet: 0.4, snow: 0.5, trees: 0, geology: null, ice: false }) };
  for (const parts of [{ ground: { material: { uniforms: { uLie } } } }, {}]) {
    const ctx = { THREE, land, light: createLight(), layout: { marks: [{ id: 'a', kind: 'erratic', x: 30, y: 0, size_m: 5 }, { id: 'b', kind: 'great_tree', x: -60, y: 0, size_m: 20 }] }, camera: new THREE.PerspectiveCamera(62, 1.6, 0.1, 1000), canvas: { height: 900 }, cover: null, parts }, p = create(ctx), s = { x: 0, y: 0, z: 0, eye: 1.7, yaw: 0, pitch: 0, dt: 0.016, t: 0 }; let n = 0; while ((!p.settled() || n < 8) && n++ < 400) { s.t += 0.016; p.update(s); }
    const lit = []; p.object.traverse((m) => { if (m.material?.uniforms?.uBand || m.parent?.name === 'leaves') lit.push(m.material); }); assert.ok(lit.length >= 4, `${lit.length} materials`); for (const m of lit) { assert.ok(/uLie.*\.g, 0\.46\)/.test(m.vertexShader) && m.fragmentShader.includes('vSky'), 'it asks'); if (parts.ground) assert.equal(m.uniforms.uLie, uLie); else assert.deepEqual([...m.uniforms.uLie.value.image.data], [255, 255, 255, 255]); } p.dispose();
  }
});
test('the part: no list, an unknown kind and a full list; boxes reach the walker once, and go again', async () => {
  const { createLight } = await import('../src/walk/light.js'), { create } = await import('../src/walk/marks.js'), THREE = await import('../vendor/three.module.js');
  const land = { ...flat, water: () => null, kind: () => ({ id: 'tundra', mean: -5, wet: 0.4, snow: 0.5, trees: 0, geology: null, ice: false }) }, make = (marks) => { const ctx = { THREE, land, light: createLight(), layout: { marks }, camera: new THREE.PerspectiveCamera(62, 1.6, 0.1, 1000), canvas: { height: 900 }, cover: null, body: createBody(flat, { x: 900, y: 900 }) }; return [ctx, create(ctx)]; }, s = { x: 0, y: 0, z: 0, eye: 1.7, yaw: 0, pitch: 0, dt: 0.016 };
  for (const list of [undefined, null, [], [{ id: 'q', kind: 'nothing', x: 1, y: 1 }, { id: 'r', kind: 'arch' }, null]]) { const [ctx, p] = make(list); p.update(s); assert.ok(p.settled() && !ctx.body.solids.length); p.dispose(); }
  const [ctx, p] = make(ROCKS.map((kind, i) => ({ id: `m${i}`, kind, x: i * 60, y: 40, yaw_deg: 30 * i, size_m: MARKS[kind].size[0] }))); let n = 0; while (!p.settled() && n++ < 400) p.update(s); assert.ok(p.settled(), 'everything arrives'); assert.equal(p.pages.length, 1); assert.ok(p.pages[0].i / 3 <= 5000); assert.equal(p.list.filter((o) => o.mesh).length, p.list.filter((o) => o.d < 320).length, 'near shapes only for what is near');
  const boxes = ctx.body.solids.length; assert.ok(boxes > 20 && ctx.body.solids.every((b) => [b.x, b.y, b.z0, b.z1, b.hx, b.hy, b.heading].every(Number.isFinite) && b.z1 > b.z0 && b.hx > 0 && b.hy > 0)); for (let i = 0; i < 50; i++) p.update(s); assert.equal(ctx.body.solids.length, boxes);
  p.update({ ...s, x: 2500, y: 2500 }); assert.equal(p.list.filter((o) => o.mesh).length, 0, 'what you have left behind is let go'); p.dispose(); assert.equal(ctx.body.solids.length, 0);
});
test('the frame takes the living shapes too, if they are there', async (t) => {
  const living = await import('../src/walk/marks-living.js').then((m) => m.SHAPES, () => null); if (!living) return t.skip('no marks-living.js'); const r = 40, n = 17, h = new Float32Array(n * n); for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) h[b * n + a] = 0.3 * (a / (n - 1) * 2 - 1) * r;
  for (const kind of LIVING) for (const near of [true, false]) {
    const size = (MARKS[kind].size[0] + MARKS[kind].size[1]) / 2, m = build({ kind, size, seed: 7, near, x: 100, y: 50, z: 10, yaw: 30, look: MARKS[kind].look, soil: [0.1, 0.1, 0.05], patch: { r, n, h } }, living), { position: P, aN, aC, aU, index } = m.mesh, v = P.length / 3; assert.ok(index.length / 3 <= (near ? 9000 : 500) && index.every((i) => i < v), `${kind}: ${index.length / 3} triangles`); assert.ok(aN.length === v * 4 && aC.length === v * 4 && aU.length === v * 2 && P.every(Number.isFinite) && aU.every(Number.isFinite), kind);
    if (near) assert.equal(m.boxes, null); else assert.ok(m.boxes.length > 0 && m.boxes.every((b) => [b.x, b.y, b.z0, b.z1, b.hx, b.hy, b.heading].every(Number.isFinite) && b.z1 > b.z0 && Math.hypot(b.x - 100, b.y - 50) < size * 4), kind);
  }
});

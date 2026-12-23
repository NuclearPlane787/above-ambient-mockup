// The walk's ground without a GPU: the rings, the hills' shadow, the patterns and the tables the shader reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createShade, toHalf, fromHalf, SHADE_N, SHADE_M } from '../src/walk/shade.js';
import { pickBlocks, morphAt, squareOf, RANGE, SIDE, FAR_M, FRAGMENT, VERTEX, slopes, farCountry, moorColour, shores, banks, OUT_N, OUT_CELL, rockField, lie, layPaths, drawPaths, PATH_N, PATH_CELL, PATH_M } from '../src/walk/ground.js';
import { LAYERS, MAT, KIND_IDS, GEO_IDS, N, paintLayer, paintNoise, lookTable, kindLook, geoLook, guess, ROCKS, ROCK_IDS, GEO_ROCK, rockOf, dim } from '../src/walk/ground-look.js';
import { hash } from '../src/gen/noise.js';
import { settle, change } from '../src/walk/weather.js';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { buildCover } from '../src/walk/cover.js';
import { createLand } from '../src/walk/land.js';
import { rockMap, stonesOf, CELL, ROCK_N } from '../src/walk/rocks.js';

const cell = SHADE_M / SHADE_N, half = SHADE_M / 2, land = (f) => { const h = new Float32Array(SHADE_N * SHADE_N); for (let r = 0; r < SHADE_N; r++) for (let c = 0; c < SHADE_N; c++) h[r * SHADE_N + c] = f((c + 0.5) * cell - half, (r + 0.5) * cell - half); return h; };
const sun = (from, up) => { const a = from * Math.PI / 180, e = up * Math.PI / 180; return { x: Math.sin(a) * Math.cos(e), y: Math.sin(e), z: -Math.cos(a) * Math.cos(e) }; };   // compass and height, as three.js's axes
const lit = (s, x, z, y) => { const t = Math.min(1, Math.max(0, (y - (s.at(x, z) - 5) + 4) / 9)); return t * t * (3 - 2 * t); };   // aaSun() of light.js

test('half floats keep a height to half a metre in 1,000', () => {
  for (const v of [0, 1, -1, 0.5, 176.4, -20, 999, 1439, -1e4, 3000]) assert.ok(Math.abs(fromHalf(toHalf(v)) - v) <= Math.max(0.001, Math.abs(v) / 2048), `${v} -> ${fromHalf(toHalf(v))}`);
  assert.ok(fromHalf(toHalf(1e9)) > 6e4); assert.equal(fromHalf(toHalf(1e-12)), 0);
});
test('flat ground stays in full sun, however low the sun', () => {
  const h = land(() => 100); for (const up of [60, 20, 5, 2, 0.6]) for (const from of [0, 77, 180, 225, 301]) { const s = createShade(h); s.run(sun(from, up)); for (const [x, z] of [[0, 0], [2000, -3000], [-3900, 3900]]) assert.equal(lit(s, x, z, 100), 1, `${up} degrees up from ${from}`); }
});
test('a hill throws its shadow as far as the sun says, away from the sun', () => {
  const h = land((x, z) => Math.max(0, 300 - Math.hypot(x, z)));      // a cone 300 m high
  for (const [from, dx, dz] of [[180, 0, -1], [270, 1, 0], [225, Math.SQRT1_2, -Math.SQRT1_2], [100, -Math.sin(100 * Math.PI / 180), Math.cos(100 * Math.PI / 180)]]) {
    const s = createShade(h); s.run(sun(from, 15)); const far = 300 / Math.tan(15 * Math.PI / 180);   // 1,120 m
    assert.ok(lit(s, dx * far * 0.6, dz * far * 0.6, 0) < 0.05, `dark at 60% of the shadow, sun from ${from}`);
    assert.equal(lit(s, dx * far * 1.15, dz * far * 1.15, 0), 1, `lit past its end, sun from ${from}`); assert.equal(lit(s, -dx * 600, -dz * 600, 0), 1, `lit on the sun's side, sun from ${from}`); assert.ok(lit(s, 0, 0, 300) > 0.95, 'the top is lit');
  }
});
test('the valley goes dark before the peaks do', () => {
  const f = (x) => 500 * (0.5 - 0.5 * Math.cos(x / 1200 * Math.PI)), h = land((x) => f(x)), dark = {};   // ridges 2,400 m apart, 500 m high
  for (let up = 40; up >= -4; up -= 0.5) { const s = createShade(h); s.run(sun(270, up)); for (const [name, x] of [['valley', 0], ['slope', 700], ['peak', 1200]]) if (dark[name] == null && lit(s, x, 0, f(x)) < 0.5) dark[name] = up; }
  assert.ok(dark.valley > 10, `valley dark at ${dark.valley}`); assert.ok(dark.valley > (dark.peak ?? -9) + 8, `peak at ${dark.peak}`);
});
test('in slices the shadow is the same as at once, and no slice is slow', () => {
  const h = land((x, z) => 200 + 180 * Math.sin(x / 500) * Math.cos(z / 700) + 60 * Math.sin((x + z) / 170)), a = createShade(h), b = createShade(h), d = sun(228, 11); a.run(d); a.run(d); b.run(sun(90, 40)); b.start(d);
  const before = b.data.slice(), took = []; for (;;) { const t = performance.now(), done = b.step(); took.push(performance.now() - t); if (done) break; assert.deepEqual(b.data, before, 'the old shadow stays until the new one is whole'); }
  assert.deepEqual(b.data, a.data); assert.ok(took.length >= 5); took.sort((p, q) => p - q); assert.ok(took[took.length >> 1] < 2, `${took[took.length >> 1].toFixed(2)} ms a slice`);
});
test('country beyond the map throws its shadow onto it', () => {
  const s = createShade(land(() => 0), { outside: (x) => x < -half - 800 ? 700 : 0 }); s.run(sun(270, 20)); assert.ok(lit(s, -half + 200, 0, 0) < 0.05); assert.equal(lit(s, -half + 1600, 0, 0), 1);
});

test('the rings cover everything once, and meet where both are the same', () => {
  for (let k = 0; k + 2 < RANGE.length; k++) assert.ok(RANGE[k] + SIDE * squareOf(k + 1) <= 0.75 * RANGE[k + 1] + 0.01, `ring ${k} is too wide for the next one`);
  for (let t = 0; t < 6; t++) {
    const ex = (hash(t, 1, 5) - 0.5) * 8000, ez = (hash(t, 2, 5) - 0.5) * 8000, B = []; pickBlocks(ex, ez, (k, i, j) => B.push([k, i * SIDE * squareOf(k), j * SIDE * squareOf(k), SIDE * squareOf(k)]));
    assert.ok(B.length < 2600, `${B.length} blocks`); assert.equal(B.reduce((s, b) => s + b[3] * b[3], 0), (2 * FAR_M) ** 2);
    const find = (x, z) => B.filter((b) => x >= b[1] && x < b[1] + b[3] && z >= b[2] && z < b[2] + b[3]);
    for (let q = 0; q < 400; q++) { const r = 24000 * hash(q, t, 6) ** 4, a = hash(q, t, 7) * 6.283, x = ex + r * Math.cos(a), z = ez + r * Math.sin(a); if (Math.max(Math.abs(x), Math.abs(z)) >= FAR_M) continue; assert.equal(find(x, z).length, 1); }
    assert.equal(find(ex, ez)[0][0], 0, 'the finest squares are at the feet');
    for (const [k, x, z, b] of B) for (const [nx, nz] of [[x + b + 0.01, z + b * 0.4], [x - 0.01, z + b * 0.4], [x + b * 0.4, z + b + 0.01], [x + b * 0.4, z - 0.01]]) {
      const o = find(nx, nz)[0]; if (!o || o[0] === k) continue; assert.equal(Math.abs(o[0] - k), 1, 'neighbours are one size apart'); if (o[0] < k) continue;
      const along = nx > x + b || nx < x; for (let s = 0; s <= 8; s++) { const px = along ? (nx > x ? x + b : x) : x + b * s / 8, pz = along ? z + b * s / 8 : (nz > z ? z + b : z), d = Math.max(Math.abs(px - ex), Math.abs(pz - ez)); assert.equal(morphAt(k, d), 1, 'the finer side has slid onto the coarser one'); assert.equal(morphAt(k + 1, d), 0, 'and the coarser one has not begun to'); }
    }
  }
});

test('slopes() is the slope of the spline', () => {
  const n = 9, step = 4, top = new Float32Array(n * n); for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) top[r * n + c] = 0.05 * (c * step) ** 2 / 4 - 0.3 * r * step; const s = slopes({ n, step, top });
  for (let r = 2; r < 7; r++) for (let c = 2; c < 7; c++) { assert.ok(Math.abs(fromHalf(s[(r * n + c) * 2]) - 0.1 * c * step / 4) < 0.002); assert.ok(Math.abs(fromHalf(s[(r * n + c) * 2 + 1]) + 0.3) < 0.001); }
});

test('every pattern is a tile that joins up with itself, the same each time', () => {
  for (const id of LAYERS) {
    assert.ok(MAT[id]?.length === 4, id); const p = paintLayer(id), step = (r, c, r2, c2) => Math.abs(p[(r * N + c) * 4] - p[(r2 * N + c2) * 4]); let seam = 0, inside = 0, mean = 0, tilt = 0; const L = [40, 90, 150, 200, 260, 310, 400, 470];
    for (let i = 0; i < N; i++) { seam += step(i, 0, i, N - 1) + step(0, i, N - 1, i); }
    for (const l of L) { let s = 0; for (let i = 0; i < N; i++) s += step(i, l, i, l + 1) + step(l, i, l + 1, i); inside = Math.max(inside, s); } for (let i = 0; i < p.length; i += 4) { mean += p[i]; tilt += p[i + 1] + p[i + 2]; }
    assert.ok(seam < inside * 1.4 + 400, `${id} has a seam: ${seam} against ${inside}`); mean /= p.length / 4; tilt /= p.length / 2; assert.ok(Math.abs(mean - 127.5) < 6, `${id} is ${mean} on average`); assert.ok(Math.abs(tilt - 127.5) < 1.5, `${id} leans: ${tilt}`);
  }
  assert.deepEqual(paintLayer('gravel'), paintLayer('gravel')); const noise = paintNoise(); for (let c = 0; c < 4; c++) { let low = 0; for (let i = c; i < noise.length; i += 4) if (fromHalf(noise[i]) < 0.3) low++; assert.ok(Math.abs(low / (N * N) - 0.3) < 0.01, 'below 0.3 is 30% of it'); }
});
test('every country and every rock has a look, also one nobody has listed', () => {
  const T = lookTable(); assert.equal(T.height, KIND_IDS.length + GEO_IDS.length); assert.equal(T.data.length, T.width * T.height * 4); for (const v of T.data) assert.ok(Number.isFinite(v) && v >= 0 && v < Math.max(12, LAYERS.length));
  for (const id of KIND_IDS) { const q = kindLook(id); assert.ok(LAYERS.includes(q[0]) && LAYERS.includes(q[1]), id); } for (const id of GEO_IDS) assert.ok(LAYERS.includes(geoLook(id)[0]), id);
  const like = (id, q) => guess(id, { a: [120, 120, 90], ...q })[0]; assert.equal(like('x', { t: 8, m: 0.4 }), 'grass'); assert.equal(like('x', { t: -20, m: 0.5 }), 'gravel'); assert.equal(like('x', { t: 0, m: 0.05 }), 'sand'); assert.equal(like('x', { t: -9, m: 0.6, trees: 0.9 }), 'litter'); assert.equal(like('salt_pan', { t: 9, m: 0.1 }), 'cracks'); assert.equal(like('x', { t: -4, m: 0.5 }), 'heath');
});
test('light and haze come only from the shared functions', () => {
  assert.match(FRAGMENT, /aaOut\(aaHaze\(/); assert.match(FRAGMENT, /aaLit\(/); assert.ok(!/Math\.random/.test(FRAGMENT + VERTEX));
});
test('blocks picked with some slack are still fine enough after half a metre', () => {
  pickBlocks(1234.3, -876.1, (k, i, j) => { if (!k) return; const b = SIDE * squareOf(k); for (const [x, z] of [[1234.79, -876.59], [1233.81, -875.61]]) assert.ok(Math.max(i * b - x, x - i * b - b, j * b - z, z - j * b - b, 0) >= RANGE[k - 1], `level ${k} is too near`); }, 0.5);
});
test('beyond the border the same colours go on, then muted moor and snow, and no line is ruled', () => {
  // a map in two halves, the hardest case: golden and warm in the south, white and cold north of y = 750
  const n = 2017, top = new Float32Array(n * n).fill(300), albedo = new Uint8Array(n * n * 4), mix = new Uint8Array(n * n * 4), gold = [180, 140, 60, 0], white = [230, 236, 240, 255], north = (y) => y > 750;
  for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) { const q = north(4032 - r * 4) ? white : gold; for (let j = 0; j < 4; j++) albedo[i * 4 + j] = q[j]; }
  const { look, height } = farCountry({ n, step: 4, top, beyond: (x, y) => x > 4032 ? -400 : 0, W: { waterKind: new Uint8Array(n * n) }, base: () => 300, temperature: (x, y) => north(y) ? -14 : 8 }, { albedo, mix }), at = (x, y) => (Math.floor((FAR_M - y) / OUT_CELL) * OUT_N + Math.floor((x + FAR_M) / OUT_CELL)) * 4;
  for (const y of [-3000, -1700, 2300, 3300]) for (let j = 0; j < 3; j++) assert.ok(Math.abs(look[at(-4070, y) + j] - (north(y) ? white : gold)[j]) < 45, `colour ${j} just outside at y = ${y}: ${look[at(-4070, y) + j]}`);
  let most = 0; const line = []; for (let x = -7000; x > -20000; x -= 300) { let y = 9000; while (y > -9000 && look[at(x, y) + 3] > 127) y -= OUT_CELL; line.push(y); for (y = -6000; y < 6000; y += OUT_CELL) { const a = at(x, y), b = at(x, y + OUT_CELL); most = Math.max(most, Math.abs(look[a + 3] - look[b + 3])); assert.ok(Math.max(look[a], look[a + 1], look[a + 2]) - Math.min(look[a], look[a + 1], look[a + 2]) < 95, 'a loud colour far out'); } }
  assert.ok(Math.max(...line) - Math.min(...line) > 400, `the snow's edge runs straight: ${Math.max(...line) - Math.min(...line)} m`);
  assert.ok(most < 150, `snow begins in a step: ${most} of 255 within ${OUT_CELL} m`);
  assert.ok(height(9000, 0) < 0 && look[at(9000, 0) + 3] === 0, 'open sea stays sea, without snow'); assert.ok(height(-9000, 0) > 250); assert.deepEqual(moorColour(40), moorColour(12)); for (let t = -30; t < 20; t += 0.5) for (let j = 0; j < 3; j++) assert.ok(Math.abs(moorColour(t)[j] - moorColour(t + 0.5)[j]) < 6);
});
test('a bank is measured from the water beside it, and keeps its snow down to the edge', () => {
  const n = 40, W = { n, waterKind: new Uint8Array(n * n), waterLevel: new Float32Array(n * n), frozen: new Uint8Array(n * n) }, top = new Float32Array(n * n).fill(11), albedo = new Uint8Array(n * n * 4).fill(200);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (c < 10 || c > 29) { const i = r * n + c; W.waterKind[i] = 1; W.waterLevel[i] = c < 10 ? 10 : 12; albedo[i * 4 + 3] = 0; }
  const up = shores({ W, top }), at = (c) => (up[(20 * n + c) * 2] / 255 - 0.5) * 4, snow = banks({ albedo }, W); assert.ok(Math.abs(at(11) - 1) < 0.05, `${at(11)} m above the low water`); assert.ok(Math.abs(at(28) + 1) < 0.05, `${at(28)} m beside the high one`);
  assert.equal(snow[(20 * n + 9) * 4 + 3], 200); assert.equal(snow[(20 * n + 3) * 4 + 3], 0); assert.equal(albedo[(20 * n + 9) * 4 + 3], 0, 'the map itself is left as it is');
});
test('each rock stands in its own region, cliffs and geology can name another, and every rock is whole', () => {
  const box = (x0, x1) => [[x0, -4032], [x1, -4032], [x1, 4032], [x0, 4032]], climate = { mean_c: 0, swing_c: 5, wind_from_deg: 0, wind_m_s: 3 }, L = { regions: [{ id: 'valley', polygon: box(-4032, 0), climate, ref_m: 0 }, { id: 'plateau', polygon: box(0, 4032), climate, ref_m: 0 }], cliffs: [{ id: 'scarp', points: [[-3900, -3000], [-3900, 3000]] }], features: [{ kind: 'mesa', x: -2000, y: 0, r: 40, edge: 9 }] };
  const f = rockField(L), at = (x, y, geo) => ROCK_IDS[f(x, y, geo)]; assert.equal(at(-2500, 900), 'granite'); assert.equal(at(3000, 0), 'sandstone'); assert.equal(at(-3890, 0), 'scarp'); assert.equal(at(-2000, 20), 'sandstone', 'a mesa in the valley'); assert.equal(at(3000, 0, { kind: 'coal_measures', w: 0.9 }), 'coal'); assert.equal(at(3000, 0, { kind: 'coal_measures', w: 0.1 }), 'sandstone'); assert.equal(at(3000, 0, { kind: 'red_soil', w: 1 }), 'sandstone');
  for (const [id, r] of Object.entries(ROCKS)) { assert.ok(LAYERS.includes(r.side) && LAYERS.includes(r.top), id); for (const c of [r.c, r.d, r.stain]) for (const v of dim(c)) assert.ok(v >= 0 && v < 1, id); } assert.ok(ROCKS[rockOf({ id: 'salt_pans' })[0]] && ROCKS[rockOf({ id: 'nobody_knows' })[0]]); assert.equal(rockField({ regions: [] })(0, 0, null), 0);
});
test('a cliff is one rock without holes, a peak keeps the rock it is made of, and the shader is told where two rocks meet', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../world/layouts/${f}.json`, import.meta.url))), L = read(read('index')[0]?.id ?? 'f'), W = generate(L, { step: 4 }), land = createLand(L, W, buildCover(L, W)), m = rockMap(land), M = ROCK_N * ROCK_N, own = rockField(L);
  assert.equal(rockMap(land), m, 'made once');
  const holes = (rock) => {                                          // of the squares on walls, the share in patches of fewer than eight squares
    const seen = new Uint8Array(M); let small = 0, walls = 0; for (let k = 0; k < M; k++) { if (!m.wall[k]) continue; walls++; if (seen[k]) continue; const list = [k]; seen[k] = 1; let rim = false; for (let a = 0; a < list.length; a++) { const i = list[a], c = i % ROCK_N; for (const j of [c ? i - 1 : -1, c < ROCK_N - 1 ? i + 1 : -1, i - ROCK_N, i + ROCK_N]) if (j >= 0 && j < M && m.wall[j]) { if (rock[j] !== rock[k]) rim = true; else if (!seen[j]) { seen[j] = 1; list.push(j); } } } if (rim && list.length < 8) small += list.length; } return small / walls; };
  const raw = Uint8Array.from({ length: M }, (_, k) => own((k % ROCK_N) * CELL - 4032, 4032 - (k / ROCK_N | 0) * CELL, { kind: GEO_IDS[m.geo[k] - 1], w: m.share[k] })); assert.ok(holes(m.rock) < 0.002, `${holes(m.rock)} in holes`); assert.ok(holes(m.rock) < 0.25 * holes(raw), `${holes(m.rock)} against ${holes(raw)}`);
  for (let k = 0; k < M; k++) if (!m.wall[k]) assert.equal(m.rock[k], raw[k], 'level ground is what the geology says');
  let horns = 0; for (const f of L.features.filter((q) => q.kind === 'horn')) { const k = Math.round((4032 - f.y) / CELL) * ROCK_N + Math.round((f.x + 4032) / CELL), named = GEO_ROCK[GEO_IDS[m.geo[k] - 1]]; if (named && m.share[k] > 0.4) { horns++; assert.equal(ROCK_IDS[m.rock[k]], named, f.id); } } assert.ok(horns > 0, 'the White Tooth is quartz');
  const { hard } = lie(L, land); for (let r = 1; r < ROCK_N - 1; r++) for (let c = 1; c < ROCK_N - 1; c++) { const k = r * ROCK_N + c; let other = false; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) other ||= m.rock[k + v * ROCK_N + u] !== m.rock[k]; if ((hard[k * 2 + 1] & 127) !== m.rock[k] || hard[k * 2 + 1] > 127 !== other || (hard[k * 2] & 127) !== m.geo[k]) assert.fail(`square ${r}, ${c}`); }
  assert.equal(typeof stonesOf(land), 'function');
});
test('a path is drawn where the layout has it, as wide as it says, and a layout without any is fine', () => {
  const out = new Uint8Array(PATH_N * PATH_N), P = layPaths([{ id: 'a', width_m: 1, points: [[-100, 10], [0, 10], [60, 50]] }]), at = (x, y) => out[Math.floor((-y + PATH_M / 2) / PATH_CELL) * PATH_N + Math.floor((x + PATH_M / 2) / PATH_CELL)]; assert.ok(P.pieces > 80); assert.ok(drawPaths(P, 0, 0, out) > 500);
  for (let x = -95; x < -3; x += 7) { let most = 0, wide = 0; for (let y = 6; y < 14; y += PATH_CELL / 2) { const v = at(x, y); most = Math.max(most, v); if (v > 127) wide += PATH_CELL / 2; } assert.ok(most > 150, `nothing at ${x}: ${most}`); assert.ok(wide > 0.5 && wide < 2.1, `${wide} m wide at ${x}`); assert.equal(at(x, 20), 0); }
  assert.equal(drawPaths(P, 2000, 2000, out), 0); for (const none of [undefined, [], [{ id: 'b', points: [] }], [{ id: 'c', points: [[1, 1]] }]]) assert.equal(layPaths(none).pieces, 0);
});

test('a trail starts and ends in a few single steps, not in a blunt end', () => {
  const out = new Uint8Array(PATH_N * PATH_N), P = layPaths([{ id: 'a', width_m: 1, points: [[-60, 0], [0, 0], [60, 0]] }]); drawPaths(P, 0, 0, out);
  const most = (x) => { let m = 0; const c = Math.floor((x + PATH_M / 2) / PATH_CELL); for (let r = PATH_N / 2 - 8; r < PATH_N / 2 + 8; r++) m = Math.max(m, out[r * PATH_N + c]); return m; };
  assert.ok(most(-59.8) < 60 && most(59.8) < 60, `ends ${most(-59.8)} and ${most(59.8)}`); for (const x of [-50, -20, 0, 20, 50]) assert.ok(most(x) > 200, `at ${x}: ${most(x)}`);
});

test('a blizzard lays snow in about a minute, less where it is warm, and warmth takes it away again', () => {
  const run = (temp, on, off) => { const s = { weather: 'clear', temp }; let f = 0; change(s, 0); s.weather = 'blizzard'; for (let t = 0; t < on; t += 0.1) { change(s, 0.1); f = settle(f, s, 0.1); } const laid = f; s.weather = 'clear'; for (let t = 0; t < off; t += 0.1) { change(s, 0.1); f = settle(f, s, 0.1); } return [laid, f]; };
  const cold = run(-12, 70, 120), warm = run(15, 70, 120), clear = run(-12, 0, 60); assert.ok(cold[0] > 0.95 && cold[1] > 0.8, `cold ${cold}`); assert.ok(warm[0] < 0.4 && warm[1] === 0, `warm ${warm}`); assert.deepEqual(clear, [0, 0]);
});

// The game's shapes and what joins them to the walk, without a browser: node --test tests/play-looks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import * as N from '../src/play/numbers.js';
import { createLight } from '../src/walk/light.js';
import { RAMP, VISOR, lightness, rampAt, rampColour } from '../src/play/looks-ramp.js';
import { F, S, createShape, frame, rects } from '../src/play/looks-shape.js';
import { boxOf, piece, posts } from '../src/play/looks-parts.js';
import { beltPoints, belt, machine, store } from '../src/play/looks-machines.js';
import { TABLE } from '../src/play/looks-paint.js';
import { createLooks, viewOf } from '../src/play/looks.js';

const land = { height: (x, y) => 100 + 0.02 * x - 0.01 * y, temperature: () => -12 };
let next = 1; const P = (type, dir, i, j, k, w, h, more = {}) => ({ id: next++, type, mat: 'timber', frame: 1, dir, i, j, k, w, h, open: false, paid: {}, ...more });
// a closed box of w x d x h m, its corner at i, j
const hut = (i, j, w, d, h, mat = 'timber') => { const out = []; for (let a = 0; a < w; a += 4) for (let b = 0; b < d; b += 4) out.push(P('foundation', 'z', i + a, j + b, 0, Math.min(4, w - a), Math.min(4, d - b)), P('roof', 'z', i + a, j + b, h, Math.min(4, w - a), Math.min(4, d - b), { mat })); for (let k = 0; k < h; k += 4) { const t = Math.min(4, h - k); for (let a = 0; a < w; a += 4) for (const e of [0, d]) out.push(P('wall', 'y', i + a, j + e, k, Math.min(4, w - a), t, { mat })); for (let b = 0; b < d; b += 4) for (const e of [0, w]) out.push(P('wall', 'x', i + e, j + b, k, Math.min(4, d - b), t, { mat })); } return out; };
const room = (id, i, j, w, d, h) => { const cells = []; for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) for (let c = 0; c < h; c++) cells.push(i + a, j + b, c); return { id, frame: 1, cells: Int32Array.from(cells), volume: w * d * h, box: [i, j, 0, i + w, j + d, h], size: [w, d, h] }; };
const game = (pieces = [], machines = [], rooms = []) => ({ N, G: { frames: [{ id: 1, z: 101 }], pieces, machines, stores: [{ id: 900, i: -10, j: 0, z: 100, turn: 0, w: 2, d: 2, h: 2, home: true, goods: { timber: 500 } }], heaps: [], belts: [], crates: { kiln: 1 }, yard: { i: -10, j: 5, z: 100, turn: 3, w: 2, d: 4, h: 2 }, board: { i: -10, j: 12, z: 100, turn: 3, w: 1, d: 3, h: 2 }, rate: 1 }, build: { version: 1 }, sim: { version: 1, rooms, outside: -12, hole: null, heat: { T: () => 21 } }, tool: { on: false, ghost: null, taking: false }, look: null, visor: false });
const makeCtx = () => { const light = createLight(), scene = new THREE.Scene(); return { THREE, light, scene, camera: new THREE.PerspectiveCamera(), renderer: { getRenderTarget: () => null }, land, state: { x: 0, y: 0 }, parts: { blocks: { meshes: [] } } }; }, state = { x: 0, y: 0, t: 0, dt: 1 / 60 };
const M = (kind, i, j, turn = 0, more = {}) => { const [w, d, h] = N.MACHINES[kind].size, s = turn % 2; return { id: next++, kind, i, j, z: 101, turn, w: s ? d : w, d: s ? w : d, h, on: true, v: 1, temp: 20, doing: null, ...more }; };

test('the visor\'s ramp grows lighter all the way, and never goes from red to green', () => {
  let last = -1; for (let t = VISOR.from; t <= VISOR.to; t += 2) { const l = lightness(rampColour(t)); assert.ok(l > last, `${t} °C is no lighter than what is colder`); last = l; }
  assert.ok(lightness(rampColour(VISOR.to)) - lightness(rampColour(VISOR.from)) > 75); assert.equal(rampAt(-300), 0); assert.equal(rampAt(3000), 1); assert.equal(RAMP[0][0], 0); assert.equal(RAMP.at(-1)[0], 1);
  for (let t = VISOR.from; t <= VISOR.to; t += 5) { const [r, g, b] = rampColour(t); assert.ok(!(g > r + 8 && g > b + 8), `green at ${t} °C`); }
});
test('rectangles cover every cell of a wall but its holes, once', () => {
  for (const [w, h, hole] of [[4, 4, (a, b) => a === 1 && b < 2], [4, 2, () => false], [3, 4, (a, b) => a === 2 && b === 3], [2, 2, () => true]]) {
    const seen = new Int32Array(w * h); for (const [a, b, W, H] of rects(w, h, (a, b) => (hole(a, b) ? null : 'x'))) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) seen[(b + y) * w + a + x]++;
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) assert.equal(seen[b * w + a], hole(a, b) ? 0 : 1);
  }
  assert.equal(rects(4, 4, () => 'x').length, 1);
});
test('a box\'s faces look outwards, in every heading', () => {
  for (const h of [0, 90, 137, 270]) { const s = createShape(); s.box(frame(5, 7, 3, h), -1, 1, -2, 2, 0, 3, '#888888'); const { position: p, aN: n } = s.done(), mid = [5, 4.5, -7]; for (let i = 0; i < p.length / 3; i++) assert.ok([0, 1, 2].reduce((q, k) => q + n[i * 4 + k] * (p[i * 3 + k] - mid[k]), 0) > 0); }
});
const bounds = (d) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < d.position.length; i += 3) { const q = [d.position[i], -d.position[i + 2], d.position[i + 1]]; q.forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); } return [lo, hi]; };
test('every machine has a shape, stands on its own cells and is as high as it should be, whichever way it faces', () => {
  const seen = new Set(); for (const kind of Object.keys(N.MACHINES).filter((k) => N.MACHINES[k].era === 1)) for (const turn of [0, 1, 2, 3]) {
    const q = M(kind, 3, 8, turn), s = createShape(), m = createShape(0, 0, 0, true), out = machine(s, m, q, viewOf({ frames: [], pieces: [] }, N, land), { air: 1, hot: 2 }); for (const shape of [s, m]) { if (!shape.corners) continue; const d = shape.done(), [lo, hi] = bounds(d); for (const k of Object.keys(d)) assert.ok(d[k].every(Number.isFinite), `${kind}: ${k}`); assert.ok(lo[0] >= q.i - 0.12 && lo[1] >= q.j - 0.12 && hi[0] <= q.i + q.w + 0.12 && hi[1] <= q.j + q.d + 0.12, `${kind}, turned ${turn}, leaves its cells: ${lo} ${hi}`); assert.ok(lo[2] >= q.z - 0.05 && hi[2] <= q.z + q.h + 1.2, `${kind} is too high or sunk in`); }
    assert.ok(bounds(s.done())[1][2] > q.z + q.h * 0.8, `${kind} is too low`); assert.ok(s.triangles + m.triangles < 900, `${kind}: ${s.triangles + m.triangles} triangles`); if (N.MACHINES[kind].hardy) assert.ok(out.flues.length === 1 && out.fires.length > 0, `${kind} has no flue`); if (!turn) seen.add(s.triangles);
  }
  assert.equal(seen.size, 6);
});
test('a flue goes up through the roof above it, and no higher without one', () => {
  const v = viewOf({ frames: [{ id: 1, z: 101 }], pieces: hut(0, 0, 8, 8, 6) }, N, land), q = M('bloomery', 2, 2), [a] = machine(createShape(), createShape(0, 0, 0, true), q, v).flues, [b] = machine(createShape(), createShape(0, 0, 0, true), M('bloomery', 20, 2), v).flues; assert.ok(a.z > 107.5 && a.z < 109, `${a.z}`); assert.ok(b.z < 106.5, `${b.z}`);
});
test('a wall has a hole where a door is, and its two sides know their rooms', () => {
  const pieces = hut(0, 0, 4, 4, 4, 'brick'), wall = pieces.find((p) => p.type === 'wall' && p.dir === 'x' && p.i === 0), door = P('door', 'x', 0, 1, 0, 1, 2), G = { frames: [{ id: 1, z: 101 }], pieces: [...pieces, door] }, v = viewOf(G, N, land, [room('a', 0, 0, 4, 4, 4)]), s = createShape(); piece(s, wall, v); const d = s.done(), R = N.HEAT.r_in + N.WALLS.brick.d / N.WALLS.brick.k + N.HEAT.r_out; let inner = 0, outer = 0;
  for (let i = 0; i < d.index.length; i += 6) { const q = [0, 1, 2, 5].map((k) => d.index[i + k]), y = q.map((c) => -d.position[c * 3 + 2]), z = q.map((c) => d.position[c * 3 + 1]), mid = [y.reduce((a, b) => a + b) / 4, z.reduce((a, b) => a + b) / 4], n = d.aN[q[0] * 4]; if (Math.abs(n) < 100) continue; assert.ok(!(Math.min(...y) < 1.5 && Math.max(...y) > 1.5 && Math.min(...z) < 102 && Math.max(...z) > 102), `a face lies across the door: ${mid}`); const [here, there, w, flags] = d.aH.slice(q[0] * 4, q[0] * 4 + 4); if (n > 0) { inner++; assert.equal(here, 1); assert.equal(there, 0); assert.ok(Math.abs(w / 1000 - N.HEAT.r_in / R) < 0.002); assert.ok(flags & F.frost && flags & F.inside); } else { outer++; assert.equal(here, 0); assert.equal(there, 1); assert.ok(Math.abs(w / 1000 - N.HEAT.r_out / R) < 0.002); } }
  assert.ok(inner >= 2 && outer >= 2);
});
test('pieces are drawn where they are: every kind stays by its own box', () => {
  for (const p of [P('foundation', 'z', 2, 3, 0, 4, 4), P('roof', 'z', 2, 3, 4, 4, 4), P('floor', 'z', 2, 3, 3, 2, 4), P('wall', 'x', 2, 3, 0, 4, 3), P('wall', 'y', 2, 3, 0, 4, 3, { mat: 'panel' }), P('door', 'x', 2, 3, 0, 1, 2), P('door', 'y', 2, 3, 0, 1, 2), P('big_door', 'y', 2, 3, 0, 4, 4), P('wall_vent', 'x', 2, 3, 1, 1, 1), P('wall_vent', 'y', 2, 3, 1, 1, 1, { open: true }), P('roof_vent', 'z', 2, 3, 4, 2, 1), ...['n', 'e', 's', 'w'].map((dir) => P('stairs', dir, 2, 3, 0, 2, 3))]) {
    const s = createShape(); piece(s, p, viewOf({ frames: [{ id: 1, z: 101 }], pieces: [p] }, N, land)); const d = s.done(), [lo, hi] = bounds(d), b = boxOf(p, 101), e = p.type === 'roof' ? 0.35 : 0.2; assert.ok(s.triangles > 0, p.type); for (const k of Object.keys(d)) assert.ok(d[k].every(Number.isFinite), p.type);
    for (const k of [0, 1]) assert.ok(lo[k] >= b[k] - e && hi[k] <= b[k + 3] + e, `${p.type} ${p.dir}: ${lo} ${hi}, box ${b}`); assert.ok(hi[2] <= b[5] + 0.12 && lo[2] >= (p.type === 'foundation' ? 98 : b[2] - 0.35), `${p.type}: ${lo[2]} to ${hi[2]}, box ${b}`);
  }
});
test('a foundation\'s skirt reaches down into the land', () => { const p = P('foundation', 'z', 0, 0, 0, 4, 4), s = createShape(); piece(s, p, viewOf({ frames: [{ id: 1, z: 104 }], pieces: [p] }, N, land)); assert.ok(bounds(s.done())[0][2] < 100); });
test('an open door leaves its gap free; shut, it fills it', () => {
  const across = (open) => { const p = P('door', 'y', 0, 0, 0, 1, 2, { open }), s = createShape(); piece(s, p, viewOf({ frames: [{ id: 1, z: 101 }], pieces: [p] }, N, land)); const d = s.done(); let n = 0; for (let i = 0; i < d.index.length; i += 6) { const q = [0, 1, 2, 5].map((k) => d.index[i + k]), x = q.map((c) => d.position[c * 3]), z = q.map((c) => d.position[c * 3 + 1]); if (Math.min(...x) < 0.45 && Math.max(...x) > 0.55 && Math.min(...z) < 102 && Math.max(...z) > 102.1 && Math.abs(d.aN[q[0] * 4 + 2]) > 100) n++; } return n; }; assert.equal(across(true), 0); assert.ok(across(false) >= 2);
});
test('posts stand at corners and ends, not along a straight wall', () => {
  const straight = [P('wall', 'x', 0, 0, 0, 4, 4), P('wall', 'x', 0, 4, 0, 4, 4)], count = (list) => { const s = createShape(); posts(s, list, viewOf({ frames: [{ id: 1, z: 101 }], pieces: list }, N, land)); return s.triangles / 18; }; assert.equal(count(straight), 2); assert.equal(count(hut(0, 0, 8, 8, 4)), 4);
});
test('a corner post is as warm as the wall it stands in, on either side', () => {
  const G = { frames: [{ id: 1, z: 101 }], pieces: hut(0, 0, 4, 4, 4, 'steel') }, v = viewOf(G, N, land, [room('a', 0, 0, 4, 4, 4)]), s = createShape(), R = N.HEAT.r_in + N.WALLS.steel.d / N.WALLS.steel.k + N.HEAT.r_out; posts(s, G.pieces, v); const d = s.done(), seen = new Set();
  for (let i = 0; i < d.position.length / 3; i++) { if (Math.abs(d.aN[i * 4 + 1]) > 100) continue; const [here, there, w] = d.aH.slice(i * 4, i * 4 + 3); seen.add(here); assert.notEqual(here, there); assert.ok(Math.abs(w / 1000 - (here ? N.HEAT.r_in : N.HEAT.r_out) / R) < 0.002); } assert.deepEqual([...seen].sort(), [0, 1]);
});
test('a belt lies above the land all the way, and what is on it moves as far as the next lump', () => {
  const line = [[0, 0], [20, 5], [30, 40]], Q = beltPoints(line, { land: land.height }); for (const [x, y, z] of Q) assert.ok(z > land.height(x, y) + 0.3); const s = createShape(), m = createShape(0, 0, 0, true); belt(s, m, { line, from: { item: 'clay' } }, N.ITEMS.clay, { land: land.height }, 7); const d = m.done(); assert.ok(d.aM.length > 0); for (let i = 0; i < d.aM.length; i += 4) { assert.equal(d.aM[i + 3], 4); assert.ok(Math.abs(Math.hypot(d.aX[i], d.aX[i + 1], d.aX[i + 2]) - 1) < 0.02); } assert.ok(d.aH.every((v, i) => i % 4 > 1 || v === 7));
});
test('a store shows what lies in it', () => { const at = (goods) => { const s = createShape(); store(s, { i: 0, j: 0, z: 100, turn: 1, w: 2, d: 2, h: 2, goods }, viewOf({ frames: [], pieces: [] }, N, land), N.ITEMS); return s.triangles; }; assert.ok(at({ timber: 800, clay: 100 }) > at({})); assert.ok(at({ timber: 1000, brick: 50, rod: 20, clay: 5, slag: 9 }) < 1200); });

const factory = () => { const pieces = [], rooms = [], machines = []; for (let n = 0; pieces.length < 300; n++) { const i = (n % 4) * 16, j = Math.floor(n / 4) * 16; pieces.push(...hut(i, j, 12, 12, 6, n % 2 ? 'brick' : 'timber'), P('door', 'x', i, j + 5, 0, 1, 2, { open: true })); rooms.push(room(`r${n}`, i, j, 12, 12, 6)); } const kinds = ['bloomery', 'press', 'crusher', 'assembler', 'kiln', 'stove']; for (let n = 0; n < 30; n++) machines.push(M(kinds[n % 6], (n % 5) * 16 % 64 + 1 + (n % 3) * 4, Math.floor(n / 5) * 16 % 48 + 2, n % 4)); return game(pieces, machines, rooms); };
test('300 pieces and 30 machines: a few drawings, and little to do while nothing changes', () => {
  const ctx = makeCtx(), g = factory(), looks = createLooks(ctx, g); let drawn = 0; looks.object.traverse((m) => { if (m.isMesh && m.visible) drawn++; }); assert.ok(g.G.pieces.length >= 300 && g.G.machines.length === 30); assert.ok(drawn <= 20, `${drawn} meshes`); for (let i = 0; i < 60; i++) looks.update({ ...state, t: i / 60 }); const same = looks.meshes.built.geometry.attributes.position, t0 = performance.now(); for (let i = 0; i < 300; i++) looks.update({ ...state, t: 1 + i / 60 }); const each = (performance.now() - t0) / 300; assert.equal(looks.meshes.built.geometry.attributes.position, same, 'built again for nothing'); assert.ok(each < 2, `${each} ms a frame`);
  g.build.version++; looks.update(state); assert.notEqual(looks.meshes.built.geometry.attributes.position, same); assert.ok(looks.lastBuild < 120, `${looks.lastBuild} ms`); looks.dispose(); assert.equal(ctx.parts.blocks.meshes.length, 0);
});
test('temperatures go to the shaders: rooms, machines, and no numbers that are none', () => {
  const pieces = hut(0, 0, 8, 8, 4), g = game(pieces, [M('bloomery', 2, 2), M('press', 20, 2)], [room('a', 0, 0, 8, 8, 4)]), looks = createLooks(makeCtx(), g); g.sim.heat.T = () => 66; for (let i = 0; i < 600; i++) looks.update({ ...state, t: i / 60 }); const R = looks.rows; assert.equal(R[0], -12); assert.equal(R[4], 66); assert.equal(R[7], 1); const [a, b] = looks.plants; assert.equal(R[a.row * 4], 66); assert.equal(R[a.row * 4 + 3], 1); assert.ok(R[(a.row + 1) * 4] > 150, 'a bloomery at work is hot'); assert.ok(R[(a.row + 1) * 4 + 3] > 0.9, 'its fire burns'); assert.equal(R[b.row * 4], -12); assert.equal(R[(b.row + 1) * 4 + 3], 0); assert.ok(R[b.row * 4 + 2] > 1, 'the press moves'); assert.ok(R.every(Number.isFinite)); assert.ok(R.length === TABLE * 4);
  a.q.v = 0; b.q.v = 0; for (let i = 0; i < 60; i++) looks.update(state); const was = R[b.row * 4 + 2]; for (let i = 0; i < 60; i++) looks.update(state); assert.equal(R[b.row * 4 + 2], was, 'a press that stands does not press'); g.sim.heat.T = () => NaN; looks.update(state); assert.equal(R[4], -12);
});
test('smoke from flues, steam from an open door only when it is much warmer inside', () => {
  const door = P('door', 'x', 0, 2, 0, 1, 2, { open: true }), g = game([...hut(0, 0, 8, 8, 4), door], [], [room('a', 0, 0, 8, 8, 4)]), looks = createLooks(makeCtx(), g), run = (n) => { for (let i = 0; i < n; i++) looks.update({ ...state, t: i / 60 }); return looks.air.live; }; g.sim.heat.T = () => -9; assert.equal(run(240), 0); g.sim.heat.T = () => 40; assert.ok(run(240) > 3); g.sim.heat.T = () => -9; assert.equal(run(600), 0); door.open = false; g.build.version++; g.sim.heat.T = () => 40; assert.equal(run(240), 0);
  const k = game([], [M('kiln', 2, 2)]), more = createLooks(makeCtx(), k); for (let i = 0; i < 900; i++) more.update(state); assert.ok(more.air.live > 8); k.G.machines[0].v = 0; for (let i = 0; i < 3000; i++) more.update(state); assert.equal(more.air.live, 0);
});
test('the ghost: pale when it can be placed, red when not, gone when nothing is being built', () => {
  const g = game(), looks = createLooks(makeCtx(), g), tint = () => looks.meshes.ghost.material.uniforms.uTint.value, plan = (ok) => ({ ok, pieces: [{ type: 'wall', mat: 'brick', frame: 1, dir: 'x', i: 0, j: 0, k: 0, w: 4, h: 4 }], cost: {} }); assert.ok(!looks.meshes.ghost.visible); g.tool.on = true; g.tool.ghost = plan(true); looks.update(state); assert.ok(looks.meshes.ghost.visible); assert.ok(tint().b > 0.9); g.tool.ghost = plan(false); looks.update(state); assert.ok(tint().r > 0.9 && tint().b < 0.3); g.tool.ghost = { ok: true, pieces: [], machine: { kind: 'press', i: 4, j: 4, z: 101, turn: 1, w: 2, d: 2, h: 3 }, cost: {} }; looks.update(state); assert.ok(looks.meshes.ghost.geometry.index.count > 100); g.tool.ghost = { ok: true, pieces: [], store: { i: 4, j: 4, z: 101, turn: 1, w: 2, d: 2, h: 2 }, cost: {} }; looks.update(state); g.tool.ghost = { ok: true, pieces: [], belt: { item: 'clay', line: [[0, 0], [30, 0]], m: 30 }, cost: {} }; looks.update(state); assert.ok(looks.meshes.ghost.visible); const whole = looks.meshes.ghost.geometry.index.count; g.tool.ghost = { ok: true, pieces: [], belt: { item: null, line: [[3, 4], [3, 4]], m: 0 }, cost: {} }; looks.update(state); const e = looks.meshes.ghost.geometry; assert.ok(e.index.count > 0 && e.index.count < whole, 'one end of a belt is marked'); assert.ok(e.attributes.position.array.every(Number.isFinite)); g.tool.on = false; looks.update(state); assert.ok(!looks.meshes.ghost.visible);
});
test('what will be taken down is plain red; what can\'t be is striped', () => {
  const g = game(), looks = createLooks(makeCtx(), g), U = looks.meshes.ghost.material.uniforms, take = (why) => ({ tool: 'take', taking: true, ok: false, why, pieces: [], machine: { kind: 'kiln', i: 2, j: 2, z: 101, turn: 0, w: 3, d: 3, h: 3 }, cost: {} }); g.tool.on = g.tool.taking = true; g.tool.ghost = take(null); looks.update(state); assert.equal(U.uBad.value, 0); assert.ok(U.uTint.value.r > 0.9 && U.uTint.value.b < 0.3); g.tool.ghost = take('holds a roof'); looks.update(state); assert.equal(U.uBad.value, 1);
});
test('the gap in a box that isn\'t closed is marked, and the mark goes with it', () => { const g = game(), looks = createLooks(makeCtx(), g); g.sim.hole = { x: 4, y: 2.5, z: 102, w: 1, h: 2, text: 'a gap of 1 × 2 m in the east wall' }; looks.update(state); assert.ok(looks.meshes.mark.visible); g.sim.hole = null; looks.update(state); assert.ok(!looks.meshes.mark.visible); });
test('through the visor a puff carries its own temperature, and cools on its way', () => {
  const door = P('door', 'x', 0, 2, 0, 1, 2, { open: true }), g = game([...hut(0, 0, 8, 8, 4), door], [], [room('a', 0, 0, 8, 8, 4)]), looks = createLooks(makeCtx(), g), heats = () => { const a = looks.air.mesh.geometry.attributes.aLook.array; return Array.from({ length: looks.air.live }, (_, i) => a[i * 4 + 3]); }; g.sim.heat.T = () => 60; g.visor = true; for (let i = 0; i < 400; i++) looks.update({ ...state, t: i / 60 });
  assert.ok(looks.air.mesh.visible && looks.air.mesh.material.blending === THREE.NoBlending); const all = heats(); assert.ok(all.length > 5); assert.ok(Math.max(...all) <= rampAt(60) && Math.max(...all) > rampAt(30)); assert.ok(Math.min(...all) >= rampAt(-12) && Math.min(...all) < rampAt(20)); g.visor = false; looks.update(state); assert.equal(looks.air.mesh.material.blending, THREE.NormalBlending); assert.ok(heats().every((v) => v === 0));
});
test('the visor puts the walk\'s picture aside and gives it back', () => { const ctx = makeCtx(), g = game(), looks = createLooks(ctx, g), before = ctx.scene.onBeforeRender; g.visor = true; looks.update(state); assert.ok(looks.visor.on); assert.equal(looks.uniforms.uVisor.value, 1); g.visor = false; looks.update(state); assert.ok(!looks.visor.on); assert.equal(looks.uniforms.uVisor.value, 0); looks.dispose(); assert.notEqual(ctx.scene.onBeforeRender, before); });
test('every surface the shapes use has a pattern in the shader', () => { for (const [name, k] of Object.entries(S)) assert.ok(k >= 0 && k <= 12, name); });

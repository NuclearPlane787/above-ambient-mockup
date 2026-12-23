// node --test tests/walk-body.test.mjs: the walker's body on made land and on the chosen world, and its keys on a pretend page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { buildCover } from '../src/walk/cover.js';
import { createLand } from '../src/walk/land.js';
import { createBody } from '../src/walk/body.js';
import { hash } from '../src/gen/noise.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../world/layouts/${f}`, import.meta.url), 'utf8')), index = read('index.json'), layout = read((index.find((e) => e.chosen) ?? index[0]).file);
const N = 2017, STEP = 4, HALF = 4032, TAN = (d) => Math.tan(d * Math.PI / 180), F = 1 / 60;
// Made land: height(x, y); water(x, y) -> [level, frozen] or null
function made(height, water = () => null) {
  const h = new Float32Array(N * N), waterKind = new Uint8Array(N * N), waterLevel = new Float32Array(N * N), frozen = new Uint8Array(N * N);
  for (let r = 0, i = 0; r < N; r++) for (let c = 0; c < N; c++, i++) { const x = c * STEP - HALF, y = HALF - r * STEP; h[i] = height(x, y); const w = water(x, y); if (w && h[i] < w[0]) { waterKind[i] = 1; waterLevel[i] = w[0]; frozen[i] = w[1] ? 1 : 0; } }
  return createLand(layout, { n: N, step: STEP, h, waterKind, waterLevel, frozen, ice: new Uint8Array(N * N), geometry: {} });
}
const go = (yaw, more) => ({ fwd: 1, side: 0, sprint: false, jump: false, yaw, ...more });
const run = (b, s, g, each) => { for (let t = 0; t < s - 1e-9; t += F) { b.step(F, typeof g === 'function' ? g(t) : g); each?.(t); } return b; };
const from = (x, y, yaw, d) => [x + Math.sin(yaw * Math.PI / 180) * d, y + Math.cos(yaw * Math.PI / 180) * d];

// One made land for most tests, its places far apart:
const RAMP = 30, MESA = { x: 0, y: 0, top: 60, high: 40 }, LAKE = { x: 1500, y: 0, r: 100 }, ICE = { x: -1500, y: 0, r: 100 }, CLIFF = { x: 2500 }, PIT = { x: 0, y: 1500 }, GULLY = { x: 1500, y: 1500 };
const land = made((x, y) => {
  if (x > CLIFF.x) return y > -1000 ? 400 : 100;                                                // a cliff of 300 m, facing west: from 400 down to 100
  if (y < -1000) return 100 + (y + 1000) * -TAN(RAMP) * (x < 0 ? 1 : 0) * (y > -1400 ? 1 : 400 / Math.max(400, -y - 1000));   // west: a ramp of 30 degrees up to the south
  const d = Math.hypot(x - MESA.x, y - MESA.y); if (d < 400) return 100 + Math.max(0, Math.min(MESA.high, (MESA.top + MESA.high / TAN(40) - d) * TAN(40)));   // a hill with walls of 40 degrees all round
  const l = Math.hypot(x - LAKE.x, y - LAKE.y); if (l < 200) return 100 - Math.max(0, LAKE.r - l) * 0.2;
  const i = Math.hypot(x - ICE.x, y - ICE.y); if (i < 200) return 100 - Math.max(0, ICE.r - i) * 0.2;
  const p = Math.hypot(x - PIT.x, y - PIT.y); if (p < 100) return 100 - Math.max(0, 10 - p) * 1.5;    // a hole with steep sides, no floor to speak of
  const g = Math.abs(x - GULLY.x); if (g < 100 && Math.abs(y - GULLY.y) < 60) return 100 - Math.max(0, 9 - g) * 1.4 * Math.min(1, (60 - Math.abs(y - GULLY.y)) / 20);   // a gully, closed at both ends
  return 100;
}, (x, y) => (Math.hypot(x - LAKE.x, y - LAKE.y) < 150 ? [99.5, false] : Math.hypot(x - ICE.x, y - ICE.y) < 150 ? [99.5, true] : null));

test('walks 4.5 m/s and sprints 8, reached in a moment, diagonal keys no faster', () => {
  for (const [more, v] of [[{}, 4.5], [{ sprint: true }, 8], [{ side: 1 }, 4.5], [{ fwd: -1, side: -1, sprint: true }, 8], [{ fwd: 0, side: 1 }, 4.5]]) {
    const b = createBody(land, { x: -700, y: 700 }); run(b, 0.15, go(33, more)); assert.ok(b.speed > v * 0.9, `${b.speed} after 0.15 s`); run(b, 0.85, go(33, more)); const x = b.x, y = b.y; run(b, 10, go(33, more));
    const d = Math.hypot(b.x - x, b.y - y); assert.ok(Math.abs(d / (v * 10) - 1) < 0.002, `${JSON.stringify(more)}: ${d} m in 10 s`); assert.ok(Math.abs(b.speed - v) < 0.01);
  }
  const b = createBody(land, { x: -700, y: 700 }); run(b, 1, go(0)); const y = b.y; run(b, 1, { fwd: 0, side: 0, yaw: 0 }); assert.equal(b.speed, 0); assert.ok(b.y - y < 0.4, 'stops within a step');
});
test('on a slope the speed is over the ground, up, down and across', () => {
  for (const yaw of [180, 0, 90, 270, 135, 20]) {
    const [x0, y0] = from(-2000, -1200, yaw, -40), b = createBody(land, { x: x0, y: y0 }); run(b, 1, go(yaw)); let d = 0, p = [b.x, b.y, b.z]; run(b, 8, go(yaw), () => { d += Math.hypot(b.x - p[0], b.y - p[1], b.z - p[2]); p = [b.x, b.y, b.z]; assert.ok(b.onGround); });
    assert.ok(Math.abs(d / 36 - 1) < 0.02, `heading ${yaw}: ${d.toFixed(2)} m in 8 s, 36 wanted`); assert.ok(Math.abs(b.speed / 4.5 - 1) < 0.02);
  }
});
test('the same walk at 10, 30, 60 and 144 frames a second', () => {
  const ends = [10, 30, 60, 144].map((f) => { const b = createBody(land, { x: -120, y: -30 }); for (let i = 0; i < 12 * f; i++) b.step(1 / f, go(70, { sprint: i >= 6 * f })); return b; });
  for (const b of ends) assert.ok(Math.hypot(b.x - ends[0].x, b.y - ends[0].y, b.z - ends[0].z) < 0.02, `${b.x}, ${b.y}, ${b.z} against ${ends[0].x}, ${ends[0].y}, ${ends[0].z}`);
});
test('jumps 1.1 m high and lands where it should', () => {
  for (const f of [10, 60, 144]) {
    const b = createBody(land, { x: -700, y: 700 }); let top = 0, air = 0; for (let i = 0; i < 1.5 * f; i++) { b.step(1 / f, { yaw: 0, fwd: 0, side: 0, jump: i === 0 }); top = Math.max(top, b.z - 100); if (!b.onGround) air += 1 / f; }
    assert.ok(top > (f === 10 ? 1.0 : 1.08) && top < 1.11, `${top} m at ${f} frames a second`); assert.ok(b.onGround && Math.abs(b.z - 100) < 1e-6); assert.ok(Math.abs(air - 0.947) < 1 / f + 0.02, `${air} s in the air`);
  }
});
test('no way up a wall of 40 degrees, from any side, walking, sprinting or jumping', () => {
  const foot = MESA.top + MESA.high / TAN(40); let worst = 0;
  for (let a = 0; a < 360; a += 7.5) for (const more of [{}, { sprint: true }, { sprint: true, jump: true }, { side: 0.6, jump: true }]) {
    const [x, y] = from(MESA.x, MESA.y, a, foot + 12), b = createBody(land, { x, y }); run(b, 14, (t) => go(a + 180 + (more.jump ? 25 * Math.sin(t) : 0), more), () => { worst = Math.max(worst, b.z - 100); });
  }
  assert.ok(worst < 4.4, `never higher than a jump and a bit above the last square you can walk: ${worst}`);   // that square may itself rise 2.8 m; the hill is 40
});
test('along the foot of a wall it slides, and never stops dead', () => {
  const foot = MESA.top + MESA.high / TAN(40); let slow = Infinity;
  for (let a = 0; a < 360; a += 7.5) for (const turn of [45, -45, 60, -60]) {
    const [x, y] = from(MESA.x, MESA.y, a, foot + 6), b = createBody(land, { x, y }); run(b, 4, go(a + 180 + turn)); let d = 0, p = [b.x, b.y]; run(b, 3, go(a + 180 + turn), () => { d += Math.hypot(b.x - p[0], b.y - p[1]); p = [b.x, b.y]; }); slow = Math.min(slow, d / 3);
  }
  assert.ok(slow > 0.8, `the slowest slide made ${slow.toFixed(2)} m/s`);
});
test('put on the wall it slides down, steadily, steering a little', () => {
  for (let a = 0; a < 360; a += 30) for (const g of [{ fwd: 0, side: 0, yaw: 0 }, go(a + 180), go(a + 90)]) {
    const [x, y] = from(MESA.x, MESA.y, a, MESA.top + 24), b = createBody(land, { x, y }); assert.equal(land.ground(x, y), 1); let z = b.z, t0 = 0;
    run(b, 21, g, (t) => { assert.ok(b.z < z + 0.55, `up again by ${b.z - z}`); z = Math.min(z, b.z); if (!t0 && land.ground(b.x, b.y) === 0) t0 = t; });
    assert.ok(t0 > 2 && t0 < 20, `heading ${a}, ${JSON.stringify(g)}: down after ${t0} s`);
  }
});
test('deep water is no way through, and carries a swimmer ashore', () => {
  for (let a = 0; a < 360; a += 11) for (const turn of [0, 40, -70]) {
    const [x, y] = from(LAKE.x, LAKE.y, a, 130), b = createBody(land, { x, y }); run(b, 25, (t) => go(a + 180 + turn, { sprint: t > 8 }), () => assert.notEqual(land.ground(b.x, b.y), 2, `walked into deep water at ${b.x}, ${b.y}`));
  }
  const b = createBody(land, { x: LAKE.x + 60, y: 5 }); assert.equal(land.ground(b.x, b.y), 2); assert.ok(b.z > 98.2 && b.z < 99.5, 'floats'); run(b, 40, { yaw: 0, fwd: 0, side: 0 }); assert.equal(land.ground(b.x, b.y), 0);
  // wading costs a little
  const w = createBody(land, { x: LAKE.x + 95, y: 0 }); run(w, 1, go(0)); assert.ok(w.speed < 4.5 && w.speed > 3, `${w.speed} m/s knee-deep`);
});
test('a running jump into deep water ends back on your own shore', () => {
  const strait = made((x) => 100 - Math.max(0, 9 - Math.abs(x)) * 0.8, (x) => Math.abs(x) < 9 ? [99.5, false] : null), b = createBody(strait, { x: -30, y: 0 }); let most = -99;
  run(b, 40, (t) => go(90, { sprint: true, jump: t % 0.5 < 0.02 }), () => { most = Math.max(most, b.x); }); assert.ok(most < 9, `got as far as ${most.toFixed(1)} m of a strait that ends at 9`); run(b, 12, go(270)); assert.ok(b.x < -9 && strait.ground(b.x, b.y) === 0, `stands at ${b.x.toFixed(1)}`);
});
test('set down among overlapping boxes, you can always walk away; also when they come after you', () => {
  const pile = [], R = (k) => hash(k, 3, 88); for (let i = 0; i < 40; i++) pile.push({ x: -2500 + (R(i) - 0.5) * 9, y: 600 + (R(i + 50) - 0.5) * 9, z0: 90, z1: 104, hx: 0.6 + R(i + 100) * 1.6, hy: 0.6 + R(i + 150) * 1.6, heading: R(i + 200) * 180 });
  const base = land.height(-2500, 600); for (const p of pile) { p.z0 = base - 1; p.z1 = base + 4; }
  for (const late of [false, true]) for (let i = 0; i < 24; i++) {
    const x = -2500 + (R(i + 300) - 0.5) * 8, y = 600 + (R(i + 350) - 0.5) * 8, b = createBody(land, { x, y }); b.solids.push(...pile); if (!late) b.put(x, y);
    let far = 0; for (let k = 0; k < 16 && far < 8; k++) { run(b, 2.5, go(k * 137)); far = Math.max(far, Math.hypot(b.x + 2500, b.y - 600)); } assert.ok(far >= 8, `held at ${b.x.toFixed(1)}, ${b.y.toFixed(1)}, set down at ${x.toFixed(1)}, ${y.toFixed(1)}${late ? ', boxes late' : ''}`);
  }
});
test('a frozen lake carries you', () => {
  const b = createBody(land, { x: ICE.x - 130, y: 0 }); run(b, 58, go(90), () => { if (Math.abs(b.x - ICE.x) < 85) assert.ok(Math.abs(b.z - 99.5) < 1e-3); }); assert.ok(b.x > ICE.x + 120, 'right across');
});
test('falls 300 m and lands on the ground, unhurt', () => {
  for (const f of [10, 60]) for (const sprint of [false, true]) {
    const b = createBody(land, { x: 2520, y: 1000 }); assert.equal(b.z, 400); let low = Infinity, t = 0; for (; t < 40 && !(b.onGround && b.z < 101); t += 1 / f) { b.step(1 / f, go(270, { sprint })); low = Math.min(low, b.z - land.height(b.x, b.y)); }
    run(b, 0.05, go(270)); assert.ok(t < 20 && Math.abs(b.z - 100) < 1e-6, `at ${b.z} after ${t} s`); assert.ok(low > -1e-6, `never under the ground: ${low}`); run(b, 2, go(270)); assert.ok(b.speed > 4.4, 'and walks on');
  }
});
test('the edge of the world stops you 6 m inside, and you slide along it', () => {
  const b = createBody(land, { x: -4000, y: 3990 }); run(b, 30, go(300, { sprint: true })); assert.ok(Math.abs(b.x + 4026) < 0.01 && Math.abs(b.y - 4026) < 0.01, `${b.x}, ${b.y}`);
});
test('out of a hole, and out of a closed gully', () => {
  for (const [x, y] of [[PIT.x, PIT.y], [PIT.x + 3, PIT.y - 2], [GULLY.x, GULLY.y], [GULLY.x + 1, GULLY.y + 20]]) for (const yaw of [0, 77, 200]) {
    const b = createBody(land, { x, y }); assert.ok(b.z < 97); run(b, 45, go(yaw)); assert.ok(b.z > 99.9, `still in it at ${b.x.toFixed(1)}, ${b.y.toFixed(1)}, ${b.z.toFixed(1)}`);
  }
});
test('boxes: no way in from any side, along their sides, up on a low one, off it again', () => {
  const b = createBody(land, { x: -700, y: 700 }); b.solids.push({ x: -700, y: 720, z0: 99, z1: 104, hx: 6, hy: 3, heading: 30 }); const box = b.solids[0], s = Math.sin(Math.PI / 6), c = Math.cos(Math.PI / 6);
  const inside = (x, y, r) => { const u = (x - box.x) * s + (y - box.y) * c, v = (x - box.x) * c - (y - box.y) * s; return Math.abs(u) < box.hx + r && Math.abs(v) < box.hy + r; };
  for (let a = 0; a < 360; a += 5) { const [x, y] = from(box.x, box.y, a, 14); b.put(x, y); run(b, 5, go(a + 180 + (a % 3) * 12, { sprint: a % 2 === 0, jump: a % 4 === 0 }), () => assert.ok(!inside(b.x, b.y, 0.2), `inside from ${a}`)); }
  b.put(-700 - c * 8, 720 + s * 8); run(b, 2, go(120)); const v = Math.hypot(b.vx, b.vy); assert.ok(v < 0.05, `head on it stops: ${v}`); run(b, 1, go(75)); assert.ok(b.speed > 2.5, `slides along at ${b.speed}`);
  b.solids.push({ x: -700, y: 640, z0: 99, z1: 100.35, hx: 2, hy: 2, heading: 90 }, { x: -700, y: 600, z0: 99, z1: 100.9, hx: 2, hy: 2, heading: 90 }); let top = 0;
  b.put(-700, 646); run(b, 1.2, go(180), () => { top = Math.max(top, b.z); }); assert.ok(Math.abs(b.z - 100.35) < 1e-6 && b.onGround, `up on the step: ${b.z}`); run(b, 2, go(180)); assert.ok(Math.abs(b.z - 100) < 1e-6);
  b.put(-700, 606); run(b, 3, go(180)); assert.ok(b.y > 602 && b.z < 100.01, 'a higher one needs a jump'); run(b, 0.3, go(180, { jump: true })); run(b, 1, go(180, { fwd: 0 })); assert.ok(Math.abs(b.z - 100.9) < 1e-6, `jumped on: ${b.z}`);
});
test('nonsense in the keys or the time does no harm', () => {
  const b = createBody(land, { x: 10, y: 10 }); for (const g of [undefined, null, {}, { yaw: NaN, fwd: NaN, side: 'x' }, { yaw: Infinity, fwd: 9, side: -9 }, go(1e9)]) for (const dt of [0, NaN, -1, 5, undefined, 0.016]) b.step(dt, g);
  for (const k of ['x', 'y', 'z', 'eyeZ', 'vx', 'vy', 'vz', 'speed']) assert.ok(Number.isFinite(b[k]), k); b.put(NaN, 1e9); assert.ok(Number.isFinite(b.x + b.y + b.z));
});

test('the chosen world: 20,000 random steps from 50 random places, always on its ground, never NaN, never stuck', () => {
  const world = generate(layout, { step: 4 }), real = createLand(layout, world, buildCover(layout, world)); let k = 0, steps = 0, below = 0, off = 0, stuck = []; const rnd = () => hash(++k, 77, 2026);
  for (let p = 0; p < 50; p++) {
    const b = createBody(real, { x: (rnd() - 0.5) * 8000, y: (rnd() - 0.5) * 8000 }); let g = go(0), air = 0;
    for (let i = 0; i < 400; i++, steps++) {
      if (i % 25 === 0) g = { fwd: Math.floor(rnd() * 3) - 1, side: Math.floor(rnd() * 3) - 1, sprint: rnd() < 0.4, jump: rnd() < 0.3, yaw: rnd() * 360 };
      b.step(0.005 + rnd() * 0.095, g); assert.ok(Number.isFinite(b.x + b.y + b.z + b.eyeZ + b.speed)); const h = real.height(b.x, b.y); below = Math.min(below, b.z - h); air = b.onGround ? 0 : air + 1;
      if (b.onGround && b.mode === 'walk') off = Math.max(off, b.z - h);
    }
    // wherever that ended: does some direction lead on, to ground for walking?
    let out = false; const x = b.x, y = b.y; for (let t = 0; t < 20 && !out; t++) { const yaw = t * 150; run(b, 6, go(yaw), () => { if (Math.hypot(b.x - x, b.y - y) > 8 && b.onGround && real.ground(b.x, b.y) === 0) out = true; }); }
    if (!out) stuck.push(`(${x.toFixed(1)}, ${y.toFixed(1)}) -> (${b.x.toFixed(1)}, ${b.y.toFixed(1)}) ${b.mode}`);
  }
  assert.equal(steps, 20000); assert.ok(below > -1e-6, `under the ground by ${-below} m`); assert.ok(off < 0.02, `off the ground by ${off} m while on it`); assert.deepEqual(stuck, []);
});

// ---- the keys, on a pretend page: Node has events but no browser ----
async function page(state = {}) {
  const target = (more) => Object.assign(new EventTarget(), more), said = [], asked = [], handlers = {};
  const canvas = target({ style: {}, tabIndex: -1, setPointerCapture() {}, requestPointerLock(o) { asked.push(o); return canvas.answer(); }, answer: async () => { doc.pointerLockElement = canvas; doc.dispatchEvent(new Event('pointerlockchange')); } });
  const doc = globalThis.document = target({ pointerLockElement: null, activeElement: null, hidden: false, exitPointerLock() { doc.pointerLockElement = null; doc.dispatchEvent(new Event('pointerlockchange')); } }), win = globalThis.window = target({});
  const bus = { on(n, f) { (handlers[n] ??= new Set()).add(f); return () => handlers[n].delete(f); }, emit(n, v) { said.push([n, v]); for (const f of handlers[n] ?? []) f(v); } }, st = { yaw: 150, pitch: 0, panel: null, paused: false, ...state };
  const { createInput } = await import('../src/walk/input.js'), input = createInput({ canvas, state: st, bus }); let now = 1000;
  const send = (to, type, more = {}) => { const e = new Event(type, { cancelable: true }); for (const [k, v] of Object.entries({ timeStamp: now += 50, ...more })) Object.defineProperty(e, k, { value: v }); to.dispatchEvent(e); return e; };
  return { canvas, doc, win, bus, st, input, said, asked, down: (code, more) => send(win, 'keydown', { code, ...more }), up: (code) => send(win, 'keyup', { code }), send, wait: (ms) => { now += ms; }, keys: () => said.filter((s) => s[0] === 'key').map((s) => s[1]) };
}
test('a wide basin with walls all round is no trap: whichever way you push, a way out opens', () => {
  const land = made((x, y) => { const d = Math.hypot(x, y); return 100 + Math.max(0, Math.min(120, (d - 180) * TAN(50))) - Math.max(0, d - 420) * 0.02; });   // 360 m across, walls of 50 degrees and 120 m: from inside nothing open is near
  for (const yaw of [0, 95, 250]) { const b = createBody(land, { x: 10, y: -20 }); let worst = 0; run(b, 200, (t) => { worst = Math.max(worst, b.z); return go(yaw, { sprint: true }); }); assert.ok(worst > 210, `heading ${yaw}: never higher than ${worst.toFixed(0)} m, now at ${b.x.toFixed(0)}, ${b.y.toFixed(0)}`); }
});
test('keys: WASD and arrows, Shift, a double tap of W, Space, opposite keys', async () => {
  const p = await page(), r = () => { const { fwd, side, sprint, jump } = p.input.read(1 / 60); return [fwd, side, sprint, jump]; }; assert.deepEqual(r(), [0, 0, false, false]);
  p.down('KeyW'); assert.deepEqual(r(), [1, 0, false, false]); p.down('KeyD'); p.down('ShiftLeft'); assert.deepEqual(r(), [1, 1, true, false]); p.up('ShiftLeft'); p.down('KeyA'); assert.deepEqual(r(), [1, 0, false, false]); p.up('KeyD'); p.up('KeyA'); p.up('KeyW'); assert.deepEqual(r(), [0, 0, false, false]);
  p.wait(1000); p.down('ArrowUp'); p.up('ArrowUp'); p.down('ArrowUp'); assert.deepEqual(r(), [1, 0, true, false]); p.wait(5000); assert.deepEqual(r(), [1, 0, true, false]); p.up('ArrowUp'); p.wait(1000); p.down('ArrowUp'); assert.deepEqual(r(), [1, 0, false, false]); p.up('ArrowUp');
  p.down('Space'); p.up('Space'); assert.deepEqual(r(), [0, 0, false, true], 'a tap between two frames counts'); assert.deepEqual(r(), [0, 0, false, false]); assert.deepEqual(p.keys(), [], 'moving keys are not passed on'); assert.ok(p.down('ArrowDown').defaultPrevented && p.down('Space').defaultPrevented);
});
test('keys: nothing sticks, nothing acts in a text field or behind a panel, the others go out once a press', async () => {
  const p = await page(), still = () => { const g = p.input.read(1 / 60); return !g.fwd && !g.side && !g.sprint && !g.jump; };
  for (const leave of [() => p.send(p.win, 'blur'), () => { p.doc.hidden = true; p.send(p.doc, 'visibilitychange'); p.doc.hidden = false; }, () => p.down('MetaLeft', { metaKey: true }), () => p.bus.emit('pause', true)]) { p.down('KeyW'); p.down('ShiftLeft'); p.down('Space'); assert.ok(!still()); p.down('Space'); leave(); assert.ok(still()); assert.ok(!p.down('KeyW', { repeat: true }).defaultPrevented || still(), 'a repeat presses nothing'); p.up('KeyW'); }
  p.down('KeyE'); p.down('KeyE', { repeat: true }); p.down('Digit3'); p.down('ShiftLeft'); p.up('ShiftLeft'); p.down('KeyR', { metaKey: true }); p.down('KeyF', { ctrlKey: true }); p.down('Escape'); assert.deepEqual(p.keys(), ['KeyE', 'Digit3', 'Escape']);
  p.doc.activeElement = { tagName: 'INPUT', type: 'text' }; assert.ok(!p.down('KeyW').defaultPrevented); p.down('KeyM'); assert.ok(still()); assert.equal(p.keys().length, 3); p.doc.activeElement = { tagName: 'INPUT', type: 'range' }; p.down('ArrowUp'); assert.ok(still(), 'a slider keeps its arrows'); p.down('KeyW'); assert.ok(!still()); p.up('KeyW'); p.doc.activeElement = null;
  p.down('KeyW'); p.st.panel = 'map'; assert.ok(still()); p.down('KeyM'); assert.equal(p.keys().at(-1), 'KeyM', 'M still closes the map'); p.st.panel = null; assert.ok(!still(), 'W is still down'); p.up('KeyW'); assert.ok(still());
  p.input.dispose(); p.down('KeyW'); p.down('KeyE'); assert.ok(still()); assert.equal(p.keys().length, 4);
});
test('keys: none of them reach the walk while the planner is on screen', async () => {
  const p = await page(), still = () => { const g = p.input.read(1 / 60); return !g.fwd && !g.side && !g.sprint && !g.jump; }; p.down('KeyW'); assert.ok(!still()); p.input.enable(false); assert.ok(still(), 'what was held is let go');
  for (const k of ['KeyW', 'Space', 'ArrowUp', 'KeyM', 'KeyG', 'KeyE', 'KeyN', 'Escape']) { assert.ok(!p.down(k).defaultPrevented, `${k} belongs to the planner`); assert.ok(!p.up(k).defaultPrevented); } assert.ok(still()); assert.deepEqual(p.keys(), []);
  p.input.enable(true); p.down('KeyW'); assert.ok(!still()); p.up('KeyW'); p.down('KeyM'); assert.deepEqual(p.keys(), ['KeyM']); p.input.dispose();
});
test('the look: locked, dragged, wild jumps, a refused lock, panels', async () => {
  const p = await page(), at = () => { const g = p.input.read(1 / 60); return [Math.round(g.yaw * 100) / 100, Math.round(g.pitch * 100) / 100]; }, tick = (ms = 0) => new Promise((r) => setTimeout(r, ms)); assert.deepEqual(at(), [150, 0]);
  // a drag turns the view and doesn't take the pointer
  p.send(p.canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 100, clientY: 100 }); p.send(p.canvas, 'pointermove', { pointerId: 1, clientX: 200, clientY: 90 }); p.send(p.canvas, 'pointerup', { pointerId: 1 }); p.send(p.canvas, 'click', { button: 0 }); assert.deepEqual(at(), [168, 1.8]); assert.equal(p.asked.length, 0);
  // a click takes it; in the lock every movement turns, but for a wild one
  p.send(p.canvas, 'pointerdown', { button: 0, pointerId: 1, clientX: 100, clientY: 100 }); p.send(p.canvas, 'pointerup', { pointerId: 1 }); p.send(p.canvas, 'click', { button: 0 }); await tick(); assert.ok(p.input.locked); p.input.look(350, 80); p.send(p.doc, 'mousemove', { movementX: 100, movementY: -100 }); assert.deepEqual(at(), [2, 89]);
  p.send(p.doc, 'mousemove', { movementX: 900, movementY: 3 }); assert.deepEqual(at(), [2, 89]); p.st.sensitivity = 2; p.send(p.doc, 'mousemove', { movementX: -10, movementY: 10 }); assert.deepEqual(at(), [359.6, 86.6]);
  // the map frees the pointer and gives it back; Escape in the lock frees it and is not passed on
  p.st.panel = 'map'; at(); assert.ok(!p.input.locked); p.send(p.canvas, 'click', { button: 0 }); assert.equal(p.asked.length, 1); p.st.panel = null; at(); await tick(); assert.ok(p.input.locked); p.down('Escape'); assert.ok(!p.input.locked); assert.deepEqual(p.keys(), []);
  // refused, as right after Escape: it asks again by itself
  const yes = p.canvas.answer; let no = 2; p.canvas.answer = () => (no-- > 0 ? Promise.reject(Object.assign(new Error('no'), { name: 'SecurityError' })) : yes()); p.send(p.canvas, 'click', { button: 0 }); await tick(20); assert.ok(!p.input.locked); await tick(1100); assert.ok(p.input.locked); assert.deepEqual(p.asked.slice(-3), [{ unadjustedMovement: true }, undefined, { unadjustedMovement: true }]);
  p.input.unlock(); p.canvas.answer = () => (p.asked.at(-1) ? Promise.reject(Object.assign(new Error('no'), { name: 'NotSupportedError' })) : yes()); p.input.lock(); await tick(20); assert.ok(p.input.locked, 'the plain lock at once where the other is not known');
  assert.ok(p.send(p.canvas, 'wheel').defaultPrevented, 'two fingers scroll nothing'); p.input.dispose(); assert.ok(!p.input.locked);
});

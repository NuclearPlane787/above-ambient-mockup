// The eye that gets used to shade: open in a dark shaded wood, closed in the sun, on snow and at night.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lookAhead, opening, createEye, lift, soften } from '../src/walk/eye.js';
import * as THREE from '../vendor/three.module.js';
import { createLight, LIGHT_GLSL } from '../src/walk/light.js';
import { create as createWeather, settle, laid, share } from '../src/walk/weather.js';
import { lightAt, SUNSET } from '../src/walk/sun.js';
import { HALF_M, SIZE_M } from '../src/constants.js';

const step = 32, n = SIZE_M / step + 1, land = { n, step, top: new Float32Array(n * n).fill(100) };
const cover = (r, g, b, snow, trees) => { const albedo = new Uint8Array(n * n * 4), mix = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { albedo.set([r, g, b, snow], i * 4); mix[i * 4 + 2] = trees; } return { albedo, mix }; };
const sun = { rounds: 1, at: () => -1e4 }, shade = { rounds: 1, at: () => 180 }, wood = cover(80, 70, 40, 0, 0), white = cover(80, 70, 40, 255, 0);

test('in the sun nothing changes', () => { const o = lookAhead(land, wood, sun, 0, 0, 0); assert.ok(o.dark < 0.01, `${o.dark}`); assert.equal(opening(o, 0.5, 0), 1); });
test('a dark place in a hill\'s shadow opens the picture by more than half', () => { const o = lookAhead(land, wood, shade, 0, 0, 90); assert.ok(o.dark > 0.99); const k = opening(o, 0.5, 0); assert.ok(k > 1.5 && k <= 1.75, `${k}`); });
test('snow in the shade is bright enough, and the night has its own light', () => { assert.ok(opening(lookAhead(land, white, shade, 0, 0, 0), 0.5, 0) < 1.05); assert.equal(opening(lookAhead(land, wood, shade, 0, 0, 0), 0.5, 1), 1); assert.equal(opening(lookAhead(land, wood, shade, 0, 0, 0), -0.7, 1), 1); });
test('under a low sun, and just after it has set, it opens a little wherever you look', () => { for (const high of [0.03, 0.07]) { const k = opening(lookAhead(land, wood, shade, 0, 0, 0), high, 0); assert.ok(k > 1.12 && k < 1.35, `${k} at ${high}`); } const o = lookAhead(land, wood, sun, 0, 0, 0); assert.ok(opening(o, -0.02, 0) > 1.12, 'no sun left to stand in'); assert.equal(opening(o, 0.07, 0), 1, 'but not where the sun still shines'); });
test('a slope that is turned away from the sun is as dark as one that a hill shades', () => {
  const ramp = { ...land, top: Float32Array.from({ length: n * n }, (_, i) => 100 + 0.7 * step * (i % n)) }, from = (x, y) => { const l = Math.hypot(x, y); return { x: x / l, y: y / l, z: 0 }; };   // it rises to the east by 35 degrees
  assert.ok(lookAhead(ramp, wood, sun, 0, 0, 0, {}, from(1, 0.5)).dark > 0.99, 'sun in the east'); assert.ok(lookAhead(ramp, wood, sun, 0, 0, 0, {}, from(-1, 0.5)).dark < 0.01, 'sun in the west'); const half = lookAhead(ramp, wood, sun, 0, 0, 0, {}, from(1, 1.2)).dark; assert.ok(half > 0.5 && half < 0.9, `${half}`); assert.ok(lookAhead(land, wood, sun, 0, 0, 0, {}, from(1, 0.5)).dark < 0.01, 'level ground');
});
test('trees count as half a shade', () => { const o = lookAhead(land, cover(80, 70, 40, 0, 255), sun, 0, 0, 0); assert.ok(o.dark > 0.5 && o.dark < 0.6, `${o.dark}`); });
test('at the map\'s corners it looks at places that exist', () => { for (const [x, y] of [[-HALF_M, -HALF_M], [HALF_M, HALF_M], [HALF_M, -HALF_M]]) for (const yaw of [0, 90, 180, 270]) { const o = lookAhead(land, wood, shade, x, y, yaw); assert.ok(Number.isFinite(o.dark) && Number.isFinite(o.tone)); } });
test('it opens within a second or two, at once after a jump, and multiplies the light it is given', () => {
  const calls = {}, U = { uExposure: { value: 1 }, uSunDir: { value: { y: 0.5 } }, uNight: { value: 0 } }, parts = { ground: { shade: sun } }, bus = { on: (k, f) => { calls[k] = f; return () => {}; } };
  const eye = createEye({ land, light: { U }, cover: wood, bus, parts }), s = { x: 0, y: 0, yaw: 0, t: 0, dt: 0.05 }, go = () => { U.uExposure.value = 1; s.t += s.dt; eye.update(s); return U.uExposure.value; };
  assert.equal(go(), 1); parts.ground.shade = shade; const first = go(); assert.ok(first < 1.1, `${first}`); let v = 0; for (let i = 0; i < 80; i++) v = go(); assert.ok(v > 1.55, `${v}`);
  parts.ground.shade = sun; go(); calls.teleport(); assert.equal(go(), 1); eye.dispose();
});
test('after a jump of the hour it waits for the hills\' new shade and does not get used to the old one', () => {
  const U = { uExposure: { value: 1 }, uSunDir: { value: { x: 0, y: 0.5, z: 0.866 } }, uNight: { value: 0 } }, dir = { x: 0, y: 0.5, z: 0.866 }, now = { ...sun, dir, busy: false }, parts = { ground: { shade: now } };
  const eye = createEye({ land, light: { U }, cover: wood, bus: { on: () => () => {} }, parts }), s = { x: 0, y: 0, yaw: 0, t: 0, dt: 0.0001, hour: 13 }, go = () => { U.uExposure.value = 1; s.t += s.dt; eye.update(s); return U.uExposure.value; }; assert.equal(go(), 1);
  s.hour = 9; Object.assign(U.uSunDir.value, { x: 0.7, y: 0.25, z: 0.669 }); assert.equal(go(), 1); now.busy = true; now.at = shade.at; assert.ok(go() > 1.5, 'goes along with what it is given'); Object.assign(dir, U.uSunDir.value); now.busy = false; now.at = sun.at; assert.equal(go(), 1, 'and with the end of it'); now.at = shade.at; assert.ok(go() < 1.01, 'from then on it takes its time');
});

const grey = (v) => 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z, light = (hour, clear = 1) => {   // the light of an hour as sky.js hands it on, before and after
  const { U } = createLight(), l = lightAt(hour), s = l.sunAt; U.uSunDir.value.fromArray(l.dir); U.uSunAt.value.set(s.x, s.y, s.z); U.uSunCol.value.fromArray(l.col); U.uSkyCol.value.fromArray(l.sky); U.uGndCol.value.fromArray(l.ground); U.uDusk.value.fromArray(l.dusk); U.uNight.value = l.night; U.uClear.value = clear;
  const was = { sky: U.uSkyCol.value.clone(), gnd: U.uGndCol.value.clone() }; soften(U); const soft = (x, y, z) => { const t = x * U.uSide.value.x + z * U.uSide.value.y, c = was.sky.clone().copy(U.uGndCol.value).lerp(U.uSkyCol.value, 0.5 + 0.5 * y); return c.addScaledVector((t > 0 ? U.uSideSun : U.uSideAway).value, Math.abs(t)); }; return { U, was, soft, l };
};
test('the sky counts for more on the land by day, most under a low sun, and not at night, when it is less blue, or in a blizzard', () => {
  assert.equal(lift(-0.4), 1); assert.ok(lift(0.53) >= 1.2 && lift(0.53) < 1.4); assert.ok(lift(0.07) > 1.6 && lift(0.07) < 2); for (let y = -1; y < 1; y += 0.01) { assert.ok(Math.abs(lift(y + 0.01) - lift(y)) < 0.12, `jumps at ${y}`); assert.ok(lift(y) >= 1 && lift(y) <= 2.3); }
  for (const [h, a, b] of [[13, 1.2, 1.4], [17.1, 1.6, 2], [23, 0.95, 1.001]]) { const q = light(h), k = grey(q.U.uSkyCol.value) / grey(q.was.sky); assert.ok(k > a && k < b, `${k} at ${h}`); } const b = light(13, 0); assert.deepEqual(b.U.uSkyCol.value.toArray(), b.was.sky.toArray()); assert.equal(b.U.uSideSun.value.length(), 0); assert.equal(b.U.uSide.value.w, 0);
  const noon = light(13); assert.ok(noon.U.uSkyCol.value.z / noon.U.uSkyCol.value.x < 0.9 * noon.was.sky.z / noon.was.sky.x, 'less blue'); assert.ok(noon.U.uSkyCol.value.z > noon.U.uSkyCol.value.x, 'but still bluer than the sun');
  const late = light(23), now = late.U.uSkyCol.value, was = late.was.sky; assert.ok(Math.abs(now.x - was.x) < 1e-6 * was.x && Math.abs(now.y - was.y) < 1e-6 * was.y, 'red and green as they were at night'); assert.ok(Math.abs(now.z / was.z - 0.8) < 1e-3, `blue a fifth less: ${now.z / was.z}`);
});
test('soft light has a brighter side, where the sun stands or has just set, and nothing goes below what it was', () => {
  for (const h of [8, 9, 13, 16, 17.1, SUNSET, SUNSET + 0.15]) { const q = light(h), a = q.l.sunAt, f = Math.hypot(a.x, a.z), to = q.soft(a.x / f, 0, a.z / f), from = q.soft(-a.x / f, 0, -a.z / f), old = 0.5 * (grey(q.was.sky) + grey(q.was.gnd)); assert.ok(grey(to) > (a.y > 0.4 ? 1.12 : 1.2) * grey(from), `${h}: ${grey(to)} against ${grey(from)}`); assert.ok(grey(from) > 0.95 * old, `${h}: ${grey(from)}, was ${old}`); for (const v of [...to.toArray(), ...from.toArray()]) assert.ok(v > 0 && v < 1.5); assert.ok(q.soft(0, 1, 0).distanceTo(q.U.uSkyCol.value) < 1e-9, 'level ground sees the whole sky'); }
  const away = light(16), l = away.l.sunAt, f = Math.hypot(l.x, l.z), v = away.soft(-l.x / f, 0, -l.z / f), flat = away.soft(0, 1, 0); assert.ok(v.x / v.z > 1.15 * flat.x / flat.z, 'sunlit country throws back warm light'); const night = light(23), m = night.U.uSunDir.value, g = Math.hypot(m.x, m.z); assert.ok(grey(night.soft(m.x / g, 0, m.z / g)) < 1.35 * grey(night.soft(-m.x / g, 0, -m.z / g)), 'at night hardly any');
});

test('broad shade at midday gets more soft light than a tree\'s narrow shadow, less under a low sun, none at night or in a blizzard', () => {
  const at = (h, c) => light(h, c).U.uSide.value.w, noon = at(13), low = at(16.8); assert.ok(noon > 0.6 && noon < 0.75, `${noon}`); assert.ok(low > 0.3 && low < 0.5, `${low}`); assert.equal(at(23), 0); assert.equal(at(13, 0), 0);
  const [, deep, edge] = LIGHT_GLSL.match(/aaRim = \(1\.0 - s\) \* \(([\d.]+) \+ ([\d.]+) \* q \* q\)/).map(Number); assert.ok(Math.abs(deep + edge - 1) < 1e-9 && deep >= 0.7, 'also deep inside'); const [, away] = LIGHT_GLSL.match(/vec3 aaSoft\(vec3 n\) .*max\(aaRim \* k, ([\d.]+) - \1 \* k\)/).map(Number); assert.ok(away > 0.15 && away < deep / 2, 'a side turned away from the sun gets less than half of it, so that things keep their shape');
  const { U } = light(13), sun = grey(U.uSunCol.value) * U.uSunDir.value.y, sky = grey(U.uSkyCol.value), broad = sky * (1 + noon * deep); assert.ok(broad / (sun + sky) > 0.4 && broad / (sun + sky) < 0.6, `broad shade is ${broad / (sun + sky)} of the sunlit ground`); assert.ok(sky / (sun + sky) < 0.38, 'a tree\'s shadow stays dark');
});

test('new snow belongs to a place and its weather: a jump brings what lies there, at once, and leaves the rest behind', () => {
  assert.ok(laid({ weather: 'blizzard', temp: -12 }) > 0.99); assert.ok(Math.abs(laid({ weather: 'blizzard', temp: 22 }) - 0.3) < 1e-9); for (const weather of ['clear', 'heat', 'coldnight']) assert.equal(laid({ weather, temp: -12 }), 0, weather);
  const box = [[-4032, -4032], [4032, -4032], [4032, 4032], [-4032, 4032]], layout = { regions: [{ id: 'valley', polygon: box, climate: { mean_c: -12, swing_c: 8, wind_from_deg: 270, wind_m_s: 5 } }] }, go = new Set(), bus = { on(name, f) { assert.equal(name, 'teleport'); go.add(f); return () => go.delete(f); } };
  const state = { x: 10, y: 20, z: 100, eye: 1.7, yaw: 0, pitch: 0, hour: 13, t: 0, dt: 0.05, weather: 'clear', temp: -12, kind: { snow: 1 } }, ctx = { state, layout, bus, land: { height: () => 100, base: () => 100 }, light: createLight(), camera: new THREE.PerspectiveCamera(62, 1.6, 0.1, 40000), renderer: { domElement: { width: 1440, height: 900 }, getPixelRatio: () => 1 }, parts: {} };
  const w = createWeather(ctx), U = ctx.light.U, veil = w.object.children.find((m) => m.material.name === 'veil'), V = veil.material.uniforms, step = (n) => { for (let i = 0; i < n; i++) { state.t += 0.05; w.update(state); } return U.uFresh.value; }, jump = () => { for (const f of go) f(); };
  assert.equal(step(20), 0); assert.equal(veil.visible, false, 'no veils in clear air'); state.weather = 'blizzard'; const slow = step(160); assert.ok(slow > 0 && slow < 0.2, `where you stand it takes its time: ${slow}`); jump(); assert.ok(step(1) > 0.95, 'elsewhere it lies already'); assert.ok(step(100) > 0.95, 'and stays');
  const v = V.uBlown.value.clone(); assert.ok(veil.visible && V.uAmount.value > 0.5); step(1); assert.ok(V.uBlown.value.x !== v.x && V.uBlown.value.y !== v.y, 'the wind carries them'); state.weather = 'heat'; state.temp = 20; jump(); assert.equal(step(1), 0, 'none in a heat wave'); assert.equal(share(state, 'heat'), 1, 'and it is hot at once'); assert.equal(share(state, 'blizzard'), 0); assert.equal(step(200), 0); assert.equal(veil.visible, false); w.dispose(); assert.equal(go.size, 0, 'it lets go of the bus');
  let f = 1, t = 0; const hot = { weather: 'heat', temp: 18 }; while (f > 0 && t < 200) { f = settle(f, hot, 0.1); t += 0.1; } assert.ok(t > 20 && t < 45, `a heat wave takes it in ${t} s`);
});

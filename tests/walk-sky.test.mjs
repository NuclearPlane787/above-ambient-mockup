// node --test tests/walk-sky.test.mjs: the sun, the moon, the light of every hour, the haze and the weather.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { sunAt, moonAt, lightAt, newLight, cloudsAt, through, shown, smooth, SUNRISE, SUNSET, NOON, SUN_TOP, MOON_TOP, MOON_LIT, HAZE, CLOUD_KM, HEAPS } from '../src/walk/sun.js';
import { LIGHT_GLSL, createLight } from '../src/walk/light.js';
import { create as createSky, puffTexture, flocksNear, BIRDS, BIRDS_M } from '../src/walk/sky.js';
import { create as createWeather, tempOffset, change, share, gustAt, CHANGE_S, SIGHT_M, WEATHERS } from '../src/walk/weather.js';

const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a}, wanted ${b} within ${d}`), minutes = (f) => { for (let m = 0; m < 1440; m++) f(m / 60, m); };
const SNOW = [0.775, 0.823, 0.888], SOIL = [0.2, 0.17, 0.11], grey = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const lit = (l, albedo, ndl = Math.max(0, l.dir[1])) => albedo.map((a, i) => shown(a * (l.col[i] * ndl + l.sky[i]), l.exposure));   // flat ground, or a face turned to the light by ndl

test('the sun rises at 07:30 in the south-east, stands 32 degrees up in the south at 12:30 and sets at 17:30 in the south-west', () => {
  const up = sunAt(SUNRISE), top = sunAt(NOON), down = sunAt(SUNSET);
  near(up.alt, 0, 0.05, 'height at sunrise'); near(down.alt, 0, 0.05, 'height at sunset'); near(top.alt, SUN_TOP, 0.05, 'height at noon'); near(top.az, 180, 0.01, 'bearing at noon');
  assert.ok(up.az > 100 && up.az < 135, `sunrise at ${up.az}`); assert.ok(down.az > 225 && down.az < 260, `sunset at ${down.az}`); assert.ok(up.x > 0 && up.z > 0 && down.x < 0 && down.z > 0, 'x is east, z is south');
  minutes((h) => { const s = sunAt(h); near(Math.hypot(s.x, s.y, s.z), 1, 1e-9, 'length'); assert.ok(s.alt <= SUN_TOP + 1e-6); if (h > SUNRISE + 0.01 && h < SUNSET - 0.01) assert.ok(s.alt > 0, `down at ${h}`); else if (h < SUNRISE - 0.01 || h > SUNSET + 0.01) assert.ok(s.alt < 0, `up at ${h}`); });
});
test('the moon is up all night, 35 degrees at its highest, a little past half', () => {
  let top = -90; minutes((h) => { const m = moonAt(h), n = moonAt(h + 1 / 60); top = Math.max(top, m.alt); near(Math.hypot(m.x, m.y, m.z), 1, 1e-9, 'length'); assert.ok(Math.hypot(m.x - n.x, m.y - n.y, m.z - n.z) < 0.006 || (h > 12 && h < 13), `jumps at ${h}`); if (h > 18 || h < 7) assert.ok(m.alt > 8, `only ${m.alt} up at ${h}`); });
  near(top, MOON_TOP, 0.05, 'highest'); assert.ok(MOON_LIT > 0.5 && MOON_LIT < 0.75); assert.ok(moonAt(20).x > 0 && moonAt(5).x < 0, 'from east to west');
});
test('light changes softly at every minute, and sun and moon never swap while either shines', () => {
  let was = structuredClone(lightAt(23 + 59 / 60)), swaps = 0;
  minutes((h) => {
    const l = lightAt(h);
    for (const k of ['col', 'sky', 'ground', 'zenith', 'horizon', 'glow', 'dusk', 'belt', 'cloud']) l[k].forEach((v, i) => { assert.ok(Number.isFinite(v) && v >= 0, `${k} at ${h}`); assert.ok(Math.abs(v - was[k][i]) < 0.13, `${k} jumps by ${v - was[k][i]} at ${h}`); });
    for (const k of ['day', 'night', 'stars', 'moon', 'exposure']) assert.ok(Math.abs(l[k] - was[k]) < 0.08, `${k} jumps at ${h}`);
    if (l.byMoon !== was.byMoon) { swaps++; assert.equal(grey(l.col) + grey(l.glow) + grey(was.col) + grey(was.glow), 0, `swap in the light at ${h}`); }
    else assert.ok(Math.hypot(...l.dir.map((v, i) => v - was.dir[i])) < 0.02, `the light turns too fast at ${h}`);
    was = structuredClone(l);
  });
  assert.equal(swaps, 2); const five = lightAt(SUNSET + 4 / 60).col, gone = lightAt(SUNSET + 6 / 60).col; assert.ok(five[0] > 0 && gone[0] === 0, 'the last light goes about five minutes after sunset');
});
test('morning and evening differ: dawn is pinker than dusk at the same height of the sun', () => {
  const up = lightAt(SUNRISE - 0.1), down = lightAt(SUNSET + 0.1); near(up.sunAt.alt, down.sunAt.alt, 1e-9, 'height'); assert.ok(up.dusk[2] / up.dusk[0] > 1.3 * down.dusk[2] / down.dusk[0]); assert.ok(up.dusk[0] > 1.5 * up.dusk[2], 'still warm');
});
test('every hour is light enough to walk, night is blue and darker than day', () => {
  let least = 9; minutes((h) => { least = Math.min(least, grey(lit(lightAt(h), SOIL))); }); assert.ok(least > 0.13, `darkest ground shows as ${least}`);
  const n = lit(lightAt(0.5), SNOW), d = lit(lightAt(NOON), SNOW); assert.ok(n[2] > n[0] * 1.3, 'blue'); assert.ok(grey(n) < 0.55 * grey(d));
  const l = lightAt(23), hill = grey(lit(l, SOIL)), sky = grey(l.horizon.map((v) => shown(v, l.exposure))); assert.ok(Math.abs(hill - sky) > 0.015 && sky > 0.15, `hill ${hill}, sky ${sky}`);
});
test('noon: sunlit snow is bright but keeps its shape, its shadows are blue, soil shadows are not black', () => {
  const l = lightAt(NOON), flat = lit(l, SNOW), face = lit(l, SNOW, 1), shade = lit(l, SNOW, 0), dark = lit(l, SOIL, 0);
  assert.ok(grey(flat) > 0.86 && grey(flat) < 0.95, `flat ${grey(flat)}`); assert.ok(Math.max(...face) < 0.985 && grey(face) > grey(flat) + 0.03, `facing ${face}`); assert.ok(shade[2] > shade[0] * 1.25 && grey(shade) > 0.45 && grey(shade) < 0.7, `shade ${shade}`); assert.ok(grey(dark) > 0.2);
  const low = lightAt(16.5); assert.ok(low.col[0] / low.col[2] > 1.5 && grey(low.col) < grey(l.col), 'a low sun is warm and weak');
});
test('haze: distance shows, and at 5 km at least 45% of the contrast is left at every hour', () => {
  minutes((h) => { assert.ok(through(5000, 0, 0, lightAt(h).haze) >= 0.45, `at ${h}`); });
  const at = (d) => through(d, 120, 300, HAZE.noon); assert.ok(at(2000) - at(5000) > 0.15, `${at(2000)} at 2 km, ${at(5000)} at 5 km`); assert.ok(through(5000, 0, 900, HAZE.noon) > through(5000, 0, 0, HAZE.noon), 'summits are clearer'); near(through(5000, 100, 100.5, HAZE.noon), through(5000, 100, 100, HAZE.noon), 1e-3, 'level views');
});
test('light.js keeps its names, and every uniform in the shader has a value', () => {
  const { U } = createLight(), declared = [...LIGHT_GLSL.matchAll(/^uniform \w+ ([^;]+);/gm)].flatMap((m) => m[1].split(',').map((v) => v.trim()));
  assert.deepEqual(declared.sort(), Object.keys(U).sort());
  for (const f of ['vec3 aaSky(vec3 d)', 'float aaHazeAmount(vec3 wp)', 'vec3 aaHaze(vec3 c, vec3 wp)', 'float aaSun(vec3 wp)', 'vec3 aaLit(vec3 albedo, vec3 n, vec3 wp, float open)', 'vec4 aaOut(vec3 c)', 'vec3 aaLinear(vec3 srgb)']) assert.ok(LIGHT_GLSL.includes(f), f);
  for (const u of ['uSunDir', 'uSunCol', 'uSkyCol', 'uGndCol', 'uZenith', 'uHorizon', 'uGlow', 'uHazeDen', 'uHazeTop', 'uExposure', 'uTime', 'uDay', 'uNight', 'uShadeOn', 'uWind', 'uShade']) assert.ok(U[u], u);
});
test('the weather moves over about six seconds, and the temperature with it', () => {
  const s = { weather: 'clear' }; assert.equal(tempOffset(s), 0); s.weather = 'blizzard'; let was = 0, t = 0; const half = [];
  while (share(s, 'blizzard') < 1 && t < 60) { change(s, 0.1); t += 0.1; const v = tempOffset(s); assert.ok(v <= was + 1e-9 && was - v < 0.3, 'falls evenly'); was = v; if (Math.abs(t - CHANGE_S / 2) < 0.06) half.push(v); }
  near(t, CHANGE_S, 0.25, 'seconds'); near(tempOffset(s), -9, 1e-9, 'blizzard'); near(half[0], -4.5, 0.4, 'half way');
  s.weather = 'heat'; for (let i = 0; i < 20; i++) change(s, 0.1); s.weather = 'clear'; for (let i = 0; i < 80; i++) change(s, 0.1); assert.equal(tempOffset(s), 0);
  assert.equal(tempOffset({ weather: 'heat' }), 14); assert.equal(tempOffset({ weather: 'coldnight' }), -14); assert.equal(tempOffset({}), 0);
  let lo = 1, hi = 0; for (let i = 0; i < 3000; i++) { const g = gustAt(i / 10); lo = Math.min(lo, g); hi = Math.max(hi, g); } assert.ok(lo < 0.1 && hi > 0.9);
});
test('sky and weather set the shared light: a blizzard hides, heat and cold are still, all of it finite', () => {
  const box = [[-4032, -4032], [4032, -4032], [4032, 4032], [-4032, 4032]], layout = { regions: [{ id: 'valley', polygon: box, climate: { mean_c: -12, swing_c: 8, wind_from_deg: 270, wind_m_s: 5 } }] };
  const make = (weather, hour) => {
    const state = { x: 10, y: 20, z: 100, eye: 1.7, yaw: 0, pitch: 0, hour, t: 0, dt: 0.05, weather, kind: { snow: 1 } }, ctx = { state, layout, land: { height: () => 100, base: () => 100 }, light: createLight(), camera: new THREE.PerspectiveCamera(62, 1.6, 0.1, 40000), renderer: { domElement: { width: 1440, height: 900 }, getPixelRatio: () => 1 }, parts: {} };
    ctx.parts.sky = createSky(ctx); const w = createWeather(ctx), seen = []; for (let i = 0; i < 400; i++) { state.t += 0.05; ctx.parts.sky.update(state); w.update(state); seen.push(3.4 / ctx.light.U.uHazeDen.value); }
    for (const [k, u] of Object.entries(ctx.light.U)) for (const v of u.value?.toArray?.() ?? (typeof u.value === 'number' ? [u.value] : [])) assert.ok(Number.isFinite(v), `${k} in ${weather} at ${hour}`);
    const out = { U: ctx.light.U, seen, w, ok: w.settled() }; w.dispose(); ctx.parts.sky.dispose(); return out;
  };
  const clear = make('clear', 13), wind = clear.U.uWind.value; near(wind.x, 1, 1e-6, 'a west wind blows east'); assert.ok(wind.z > 3 && wind.z < 7);
  for (const h of [1, 13]) { const b = make('blizzard', h); assert.ok(b.ok); assert.ok(Math.min(...b.seen) >= SIGHT_M[0] - 1 && Math.max(...b.seen) <= SIGHT_M[1] + 1 && Math.max(...b.seen) - Math.min(...b.seen) > 40, 'sight comes and goes'); near(b.U.uWind.value.z, 18, 6, 'wind'); assert.ok(b.U.uSunCol.value.x < 0.05); near(b.U.uZenith.value.y / b.U.uHorizon.value.y, 0.9, 0.12, 'one grey'); }
  const heat = make('heat', 13), cold = make('coldnight', 1), night = make('clear', 1); assert.equal(heat.U.uWind.value.z, 0); assert.equal(cold.U.uWind.value.z, 0); assert.ok(heat.U.uHazeDen.value > clear.U.uHazeDen.value && cold.U.uHazeDen.value < 0.5 * night.U.uHazeDen.value); assert.equal(WEATHERS.length, 4); assert.equal(smooth(0, 1, 0.5), 0.5); assert.ok(newLight());
});

// ---- clouds and birds
const flat = (q) => [...q.high, ...q.highMix, ...q.field, ...q.fieldMix, ...q.heaps.flat(), q.share];
test('clouds: the same day and hour always have the same sky, another hour or another day has another', () => {
  const wind = { x: 0.8, z: -0.6 };
  for (const h of [9, 13, 17.1, 22, 72 + 13]) { assert.deepEqual(flat(cloudsAt(h, wind)), flat(cloudsAt(h, wind))); assert.ok(flat(cloudsAt(h, wind)).every(Number.isFinite), `hour ${h}`); }
  const apart = (a, b) => { const p = cloudsAt(a, wind), q = cloudsAt(b, wind); return Math.hypot(...['highMix', 'fieldMix'].map((k) => p[k][0] - q[k][0]), ...p.heaps.map((c, i) => c[2] - q.heaps[i][2])); };
  for (const [a, b] of [[9, 13], [13, 17.1], [17.1, 22], [13, 37], [13, 61], [37, 61]]) assert.ok(apart(a, b) > 0.15, `${a} and ${b} look alike`);
});
test('clouds: a quarter to half of the sky, and nothing jumps from one minute to the next', () => {
  const wind = { x: 0.8, z: -0.6 }, gap = (a, b) => { const d = Math.abs(a - b); return Math.min(d, CLOUD_KM - d); }; let was = structuredClone(cloudsAt(0, wind)), least = 1, most = 0;
  for (let m = 1; m < 5 * 1440; m++) {
    const q = structuredClone(cloudsAt(m / 60, wind)); least = Math.min(least, q.share); most = Math.max(most, q.share); assert.equal(q.heaps.length, HEAPS);
    for (const [k, mix] of [['high', 'highMix'], ['field', 'fieldMix']]) {
      for (const i of [0, 1]) assert.ok(q[k][i] >= 0 && q[k][i] < CLOUD_KM && gap(q[k][i], was[k][i]) < 0.05, `${k} jumps in minute ${m}`); assert.ok(q[k][2] >= 0 && q[k][2] < 0.95 && Math.abs(q[k][2] - was[k][2]) < 0.02, `${k}: ${q[k][2]} of it in minute ${m}`);
      if (q[mix][0] === was[mix][0]) assert.ok(q[k][3] >= was[k][3] && q[k][3] - was[k][3] < 0.05); else { assert.deepEqual(q[mix].slice(0, 2), was[mix].slice(2)); assert.ok(was[k][3] > 0.99 && q[k][3] < 0.01, 'a pattern goes only when the next has taken its place'); }
    }
    q.heaps.forEach((c, i) => { const b = was.heaps[i]; assert.ok(c[1] >= 0 && c[1] <= 1 && Math.abs(c[1] - b[1]) < 0.06); if (c[2] !== b[2]) assert.ok(c[1] < 0.02 && b[1] < 0.02, 'heaps change places only when there are none'); else assert.ok(Math.abs(c[0] - b[0]) < 0.05); });
    was = q;
  }
  assert.ok(least > 0.25 && most < 0.55, `${least} to ${most} of the sky`); const noon = cloudsAt(12.5).heaps.reduce((s, c) => s + c[1], 0), night = cloudsAt(1).heaps.reduce((s, c) => s + c[1], 0); assert.ok(noon > 1.5 * night, 'heaps grow with the sun');
});
test('clouds hang over the land: other places, hours and days have other skies, and none of it jumps while you walk or wait', () => {
  const box = [[-4032, -4032], [4032, -4032], [4032, 4032], [-4032, 4032]], state = { x: 0, y: 0, z: 100, eye: 1.7, yaw: 0, pitch: 0, hour: 9, days: 0, t: 0, dt: 0, weather: 'clear', kind: { snow: 0 } }, ctx = { state, layout: { regions: [{ id: 'valley', polygon: box, climate: { mean_c: -12, swing_c: 8, wind_from_deg: 240, wind_m_s: 5 } }] }, light: createLight(), camera: new THREE.PerspectiveCamera(62, 1.6, 0.1, 40000), renderer: { domElement: { width: 1440, height: 900 }, getPixelRatio: () => 1 }, parts: {} }, sky = createSky(ctx), U = sky.object.children[0].material.uniforms;
  const at = (x, y, hour, days = 0) => { Object.assign(state, { x, y, hour, days }); sky.update(state); return { here: U.uHere.value.toArray(), comb: U.uComb.value.toArray(), high: U.uHigh.value.z, field: U.uField.value.z }; };
  assert.deepEqual(at(2200, -500, 9).here, [2.2, 0.5], 'kilometres, z to the south'); assert.deepEqual(at(2200, -500, 9), at(2200, -500, 9));
  const skies = []; for (let d = 0; d < 4; d++) for (const h of [9, 13, 17.1]) { const q = at(0, 0, h, d); assert.ok(q.high >= 0.05 && q.high < 0.8 && q.field >= 0.05 && q.field < 0.7, `day ${d}, ${h}: ${q.high}, ${q.field}`); assert.ok(Math.abs(Math.hypot(q.comb[0], q.comb[1]) - 1) < 1e-9); skies.push(q); }
  const span = (k) => Math.max(...skies.map((q) => q[k])) - Math.min(...skies.map((q) => q[k])); assert.ok(span('high') > 0.15 && span('field') > 0.15, 'some days have more of them, some hardly any');
  let was = at(0, 0, 0); for (let m = 1; m < 3 * 1440; m++) { const q = at(0, 0, m / 60 % 24, Math.floor(m / 1440)); assert.ok(Math.abs(q.high - was.high) < 0.03 && Math.abs(q.field - was.field) < 0.03, `minute ${m}`); const turn = Math.hypot(q.comb[0] - was.comb[0], q.comb[1] - was.comb[1]); if (turn > 1e-9) assert.ok(Math.min(q.high, was.high) < 0.01, `the threads turn in minute ${m} while they can be seen`); was = q; }
  // however many days have gone by, what hangs overhead moves with the wind up there and no faster: 1.9 km an hour of the day
  for (const day of [0, 3, 30, 200]) { let w = at(0, 0, 0, day); for (let m = 1; m < 1440; m++) { const q = at(0, 0, m / 60, day); if (q.comb[0] === w.comb[0]) { const step = Math.hypot(...[2, 3].map((i) => { const d = Math.abs(q.comb[i] - w.comb[i]); return Math.min(d, 2520 - d); })); assert.ok(step < 1.9 / 60 * 1.01, `day ${day}, minute ${m}: ${step} km in a minute`); } w = q; } }
  sky.dispose();
});
test('the clouds\' own noise joins up with itself and is the same every time', () => {
  const t = puffTexture(), d = t.image.data, n = t.image.width; assert.deepEqual(d.slice(0, 4096), puffTexture().image.data.slice(0, 4096));
  for (let k = 0; k < 4; k++) { let m = 0, seam = 0, inner = 0; for (let i = k; i < d.length; i += 4) m += d[i]; m /= n * n; assert.ok(m > 90 && m < 165, `channel ${k} averages ${m}`); for (let r = 0; r < n; r++) { seam += Math.abs(d[(r * n + n - 1) * 4 + k] - d[r * n * 4 + k]) + Math.abs(d[((n - 1) * n + r) * 4 + k] - d[r * 4 + k]); inner += Math.abs(d[(r * n + 200) * 4 + k] - d[(r * n + 201) * 4 + k]) + Math.abs(d[(200 * n + r) * 4 + k] - d[(201 * n + r) * 4 + k]); } assert.ok(seam < inner * 1.8, `channel ${k} has a seam: ${seam} against ${inner}`); }
});
test('birds: the same few flocks every day, clear of the ground, gulls by the water, never too many', () => {
  const land = { base: (x, y) => 200 + 180 * Math.sin(x / 700) * Math.cos(y / 900), water: (x) => x > 1500 ? { level: 60 } : null }, start = { x: -1000, y: -400 }, seen = new Map(), kinds = new Set(); let most = 0, none = 0, spots = 0;
  for (let x = -3900; x <= 3900; x += 300) for (let y = -3900; y <= 3900; y += 300) {
    const f = flocksNear(land, x, y, start); spots++; let n = 0, close = 0; for (const q of f) {
      n += q.n; kinds.add(q.kind); const id = `${q.x.toFixed(2)} ${q.y.toFixed(2)}`, s = JSON.stringify(q); assert.equal(seen.get(id) ?? s, s, 'a flock is the same from wherever you look'); seen.set(id, s); if (Math.hypot(q.x - x, q.y - y) < BIRDS_M) close++;
      for (let a = 0; a < 6.3; a += 0.5) for (const r of [0.6, 1]) assert.ok(q.z - land.base(q.x + Math.cos(a) * q.r * r, q.y + Math.sin(a) * q.r * r) > 9, 'over the ground'); if (q.kind === 0) assert.ok(q.x > 1380, 'gulls keep to the water');
    }
    most = Math.max(most, n); if (!close) none++;
  }
  assert.ok(most <= BIRDS, `${most} birds`); assert.ok(kinds.size === 3); assert.ok(none > 0.2 * spots, `${none} of ${spots} places have none in sight: birds are only in a few`); assert.ok(flocksNear(land, start.x, start.y, start).some((q) => Math.hypot(q.x - start.x, q.y - start.y) < 1100), 'some near where everybody starts');
});

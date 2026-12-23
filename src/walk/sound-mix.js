// What is heard and how loud, from the state, the land and the hour. Sums only, no Web Audio: sound.js plays what this file
// says, and the tests read it in Node. A level is a loudness (RMS, 1 = full scale) at the volume the walk starts with.
import { HALF_M, SPEEDS_M_S } from '../constants.js';
import { hash } from '../gen/noise.js';

export const LAYERS = ['wind', 'whistle', 'rustle', 'roar', 'river', 'lake', 'sea', 'crickets', 'shimmer', 'train', 'rope', 'plane'];
export const STRIDE_M = { walk: 1.6, sprint: 2.2 };                  // metres from one step to the next: a jog's 2.8 a second at 4.5 m/s, 3.6 at a run
export const STEP = 0.036, LIGHT = 0.55, MOST = 0.02, QUIET = 0.0002;   // a step's level over its loudest tenth of a second, the other foot's share of it; the most for wind and water; what counts as silence
export const RAIL_M = 25, AXLES_M = [3.95, 2.45, -2.45, -3.95];      // the length of a rail, and a car's axles from its middle: they knock at every joint
const TICK_S = 0.1, CHANGE_S = 6, RAD = Math.PI / 180, SEED = 5150;  // layers are worked out ten times a second; weather changes over 6 s, as in weather.js
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = (a, b, v) => { const t = (v - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };

// ---- the ground under a step ----
// How loud each kind of step is against STEP. No layer but the blizzard and the rides may be louder than the quietest of them.
export const STEPS = { snow: 1, coldsnow: 1, ice: 0.8, grass: 0.85, turf: 0.85, floor: 0.95, rock: 0.9, cinder: 0.95, sand: 0.8, splash: 1 };
const KINDS = { gold_grass: 'grass', steppe: 'grass', bleached: 'grass', sage: 'grass', dune_grass: 'sand', cold_desert: 'sand', meadow: 'turf', green_cliffs: 'turf', black_shore: 'turf', gallery: 'floor', larch: 'floor', birch: 'floor', pine_valley: 'floor', dwarf_pine: 'floor', heather: 'floor', russet: 'floor', tundra: 'floor', fellfield: 'rock', blue_ice: 'rock', cold_shore: 'cinder', cinder: 'cinder' };
const ROCKS = { black_sand: 'sand', dry_lake: 'sand', salt_flat: 'sand', lava: 'cinder', volcanic: 'cinder' };
// k: land.kind() of the place. cell: 0..1, one number for each patch of ground: thin snow lies in patches.
export function groundOf(k, temp = 0, cell = 0.5) {
  if (!k) return 'floor';
  if (k.snow > 0.2 + 0.45 * cell) return temp < -7 ? 'coldsnow' : 'snow';
  if (k.ice) return 'ice'; if (k.rock > 0.5) return ROCKS[k.geology] === 'cinder' ? 'cinder' : 'rock';
  return ROCKS[k.geology] ?? KINDS[k.id] ?? (k.mean < -14 ? 'rock' : k.wet < 0.26 ? k.mean > 3 ? 'grass' : 'sand' : 'floor');   // a kind of country this list doesn't know
}
export const strideAt = (speed) => STRIDE_M.walk + (STRIDE_M.sprint - STRIDE_M.walk) * clamp((speed - SPEEDS_M_S.walk) / (SPEEDS_M_S.sprint - SPEEDS_M_S.walk), 0, 1);

// ---- water ----
// How loud a stream is on its bank, from how much water falls how steeply, and how bright (Hz)
export const streamLevel = (flow, fall) => 0.0081 * Math.pow(clamp(flow, 0.3, 12) / 3, 0.25) * (0.7 + 2.1 * Math.sqrt(clamp(fall, 0, 0.3) / 0.1));
export const streamBright = (fall) => 1100 + 4300 * Math.sqrt(clamp(fall, 0, 0.16) / 0.16);
export const RIVER = 0, LAKE = 1, SEA = 2, ICE = 3;                  // ICE: a frozen lake, silent but for its booms
const NEAR = [5, 5, 30, 5], EVEN = [8, 5, 30, 5], FAR = [95, 26, 420, 200], CELL = 128, REACH = 480, SIDE = Math.ceil(2 * HALF_M / CELL);

// Every shore and stream as points, sorted once into a coarse grid, so asking what is near costs a few microseconds.
export function createShores(geo = {}) {
  const P = [], half = (a, i, c) => { const n = a.length, p = a[(i + n - 1) % n], q = a[(i + 1) % n], m = a[i]; return 0.5 * ((c || i > 0 ? Math.hypot(p[0] - m[0], p[1] - m[1]) : 0) + (c || i < n - 1 ? Math.hypot(q[0] - m[0], q[1] - m[1]) : 0)); };
  const spaced = (line, closed, step) => { const out = [], m = closed ? line.length : line.length - 1; for (let i = 0; i < m; i++) { const a = line[i], b = line[(i + 1) % line.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let j = 0; j < n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * j / n]); } if (!closed) out.push(line[line.length - 1]); return out; };
  for (const r of geo.rivers ?? []) if (!r.frozen && r.points?.length > 1) {
    const L = spaced(r.points, false, 7), n = L.length;
    for (let i = 0; i < n; i++) { const a = L[Math.max(0, i - 4)], b = L[Math.min(n - 1, i + 4)], fall = Math.max(0, (a[2] - b[2]) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1)), l = streamLevel(r.flow_m3_s ?? r.width / 3, fall); P.push([L[i][0], L[i][1], L[i][2], RIVER, l * l * half(L, i, false), streamBright(fall), (r.width ?? 6) / 2]); }
  }
  for (const l of geo.lakes ?? []) if (l.polygon?.length > 2) { const L = spaced(l.polygon, true, 7); L.forEach((p, i) => P.push([p[0], p[1], l.surface ?? 0, l.frozen ? ICE : LAKE, half(L, i, true), 700, 0])); }
  for (const s of geo.sea ?? []) if (s.polygon?.length > 2) { const L = spaced(s.polygon, true, 16); L.forEach((p, i) => { if (Math.abs(p[0]) < HALF_M - 4 && Math.abs(p[1]) < HALF_M - 4) P.push([p[0], p[1], 0, SEA, half(L, i, true), 900, 0]); }); }   // the map's own edge is no coast
  const at = (v) => clamp(Math.floor((v + HALF_M) / CELL), 0, SIDE - 1), first = new Int32Array(SIDE * SIDE + 1), F = P.map((p) => at(p[1]) * SIDE + at(p[0])), n = P.length, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), S = new Float32Array(n), B = new Float32Array(n), H = new Float32Array(n), K = new Uint8Array(n);
  for (const f of F) first[f + 1]++; for (let i = 0; i < SIDE * SIDE; i++) first[i + 1] += first[i];
  const fill = first.slice(); P.forEach((p, k) => { const i = fill[F[k]]++; X[i] = p[0]; Y[i] = p[1]; Z[i] = p[2]; K[i] = p[3]; S[i] = p[4]; B[i] = p[5]; H[i] = p[6]; });
  const out = [0, 1, 2, 3].map(() => ({ sum: 0, east: 0, north: 0, bright: 0, wide: 0, d: Infinity }));
  // Every stretch within reach adds its share, near ones the most: so a sound moves smoothly along a bend, and a stream that
  // runs past on both sides comes from both. sum: the loudness squared; east, north: where it comes from (0 when all around); d: the nearest.
  function hear(x, y, z) {
    for (const o of out) { o.sum = o.east = o.north = o.bright = o.wide = 0; o.d = Infinity; }
    const c0 = at(x - REACH), c1 = at(x + REACH), r0 = at(y - REACH), r1 = at(y + REACH);
    for (let r = r0; r <= r1; r++) for (let i = first[r * SIDE + c0], e = first[r * SIDE + c1 + 1]; i < e; i++) {
      const dx = X[i] - x, dy = Y[i] - y, dz = Z[i] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > REACH * REACH) continue;
      const k = K[i], o = out[k], d = Math.sqrt(d2), n = NEAR[k], q = S[i] * EVEN[k] / Math.PI / (d2 + n * n) * Math.exp(-2 * d / FAR[k]);
      o.sum += q; o.east += q * dx / (d + n); o.north += q * dy / (d + n); o.bright += q * B[i]; o.wide += 2 * q * H[i]; if (d - H[i] < o.d) o.d = Math.max(0, d - H[i]);
    }
    for (const o of out) if (o.sum > 0) { o.east /= o.sum; o.north /= o.sum; o.bright /= o.sum; o.wide /= o.sum; }
    return out;
  }
  return { hear, count: n };
}
// The surf: one wave after another, each its own height, 0..1; it comes in, breaks and runs back
const WAVE_S = 9;
export function surf(t) { const k = Math.floor(t / WAVE_S), u = t / WAVE_S - k, h = 0.55 + 0.45 * hash(k, 1, SEED); return h * (u < 0.34 ? smooth(0, 0.34, u) : Math.exp(-(u - 0.34) * 3.6) * (1 - smooth(0.86, 1, u))); }

// ---- high and low ----
// How high a place stands over the valley floors within some 600 m, and how far it stands out from what is around it
export function createRelief(land) {
  const M = 64, n = 2 * HALF_M / M + 1, z = new Float32Array(n * n), { top } = land, N = land.n, k = Math.round(M / land.step);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) z[r * n + c] = Math.max(0, top[Math.min(N - 1, r * k) * N + Math.min(N - 1, c * k)]);
  const pass = (a, R, f) => { const t = new Float32Array(n * n), o = new Float32Array(n * n); for (let q = 0; q < n * n; q++) { const r = q / n | 0, c = q % n; let v = null, m = 0; for (let i = Math.max(0, c - R); i <= Math.min(n - 1, c + R); i++) { v = f(v, a[r * n + i]); m++; } t[q] = f === low ? v : v / m; } for (let q = 0; q < n * n; q++) { const r = q / n | 0, c = q % n; let v = null, m = 0; for (let i = Math.max(0, r - R); i <= Math.min(n - 1, r + R); i++) { v = f(v, t[i * n + c]); m++; } o[q] = f === low ? v : v / m; } return o; };
  const low = (v, w) => v === null || w < v ? w : v, sum = (v, w) => (v ?? 0) + w, floor = pass(pass(z, 9, low), 5, sum), mean = pass(z, 3, sum);
  const read = (a, x, y) => { const c = clamp((x + HALF_M) / M, 0, n - 1.001), r = clamp((HALF_M - y) / M, 0, n - 1.001), i = c | 0, j = r | 0, u = c - i, v = r - j, q = j * n + i; return (a[q] * (1 - u) + a[q + 1] * u) * (1 - v) + (a[q + n] * (1 - u) + a[q + n + 1] * u) * v; };
  return { above: (x, y, h) => h - read(floor, x, y), out: (x, y, h) => h - read(mean, x, y) };
}

// ---- what lives here ----
const GRASS = { gold_grass: 1, steppe: 1, gallery: 0.5, sage: 0.4, dune_grass: 0.5 }, MEADOW = new Set(['meadow', 'green_cliffs', 'steppe', 'heather', 'gold_grass']);
export const BIRDS = ['pine', 'dwarf', 'larch', 'birch', 'leaf', 'juniper', 'meadow'];
// Who might call here and now: the name of a call or null. day 0..1
export function callerAt({ kind, day, storm, still, seaM, iceM, temp, up }, draw = 0.5) {
  if (!kind || storm > 0.15 || up > 25) return null;
  if (day < 0.1 && iceM < 420 && (still > 0.5 || temp < -19)) return 'boom';
  if (still > 0.2 || kind.ice || kind.id === 'blue_ice' || day < 0.45) return null;
  if (seaM < 260 && draw < (kind.trees > 0.2 ? 0.4 : 0.85)) return 'gull';
  if (kind.trees > 0.1) return BIRDS.includes(kind.tree) ? kind.tree : 'leaf';
  return MEADOW.has(kind.id) && kind.snow < 0.2 ? 'meadow' : null;
}
export const LASTS_S = { gull: 3, boom: 5 }, PAUSE_S = { bird: [16, 44], gull: [12, 38], boom: [55, 160] };   // a call's own length, and the silence after it: least and most

// ---- all of it ----
// from: { land, light, layout, world } and, for the rides, parts (the walk's ctx will do). step(state) once a frame.
// -> { layers: { name: { level, freq, pan, rate } }, events, count, muffle 0..1, quiet }. events[0..count): { name, level, rate, pan, at (s from now) }.
export function createMix(from) {
  const { land } = from, wind = from.light?.U?.uWind?.value ?? null, dayU = from.light?.U?.uDay ?? null, shores = createShores((from.world ?? land.W).geometry), relief = createRelief(land);
  const layers = Object.fromEntries(LAYERS.map((k) => [k, { level: 0, freq: 800, pan: 0, rate: 1 }])), events = Array.from({ length: 12 }, () => ({ name: '', level: 0, rate: 1, pan: 0, at: 0 }));
  const out = { layers, events, count: 0, muffle: 0, quiet: true, storm: 0, heat: 0, still: 0, high: 0, ridge: 0, air: 0, near: null };
  let at = -1e9, last = 0, foot = 0, phase = 0, aloft = 0, callAt = 6, calls = 0, near = null, turn = 0, x = NaN, y = NaN, z = 0, own = 0, up = 0, rode = null, rodeS = 0, rodeV = 0, sides = [], climbed = 0, grass = 0;
  const say = (name, level, rate = 1, pan = 0, when = 0) => { if (out.count >= events.length) return; const e = events[out.count++]; e.name = name; e.level = level; e.rate = rate; e.pan = pan; e.at = when; };
  const move = (v, to, dt) => to > v ? Math.min(to, v + dt / CHANGE_S) : Math.max(to, v - dt / CHANGE_S);
  let b = null, h = 0, c = 0;                                         // straight shares of blizzard, heat and cold night
  const set = (k, level, freq, pan = 0, rate = 1) => { const l = layers[k]; l.level = level > QUIET ? level : 0; if (freq) l.freq = freq; l.pan = clamp(pan, -0.9, 0.9); l.rate = rate; };

  // ---- steps: one each time a stride has been walked, at the moment it was ----
  function feet(s) {
    if (s.riding) { phase = 0; aloft = 0; return; }
    if (!s.onGround) { aloft += s.dt; return; }
    const v = s.speed; if (aloft > 0.16) { step(s, 0, Math.min(1.5, 1.05 + 0.5 * aloft), 0.84, true); phase = 0; } aloft = 0;                    // down from a jump: both feet, heavier
    if (!s.moving || !(v > 0.3)) { phase = 0.6 * STRIDE_M.walk; return; }                                                                  // the first step comes soon after you set off
    let stride = strideAt(v) * (0.94 + 0.12 * hash(foot, 1, SEED)); phase += v * s.dt;
    while (phase >= stride && out.count < 6) { phase -= stride; step(s, clamp(s.dt - phase / v, 0, s.dt), 0.92 + 0.16 * smooth(4.5, 8, v), 1); stride = strideAt(v) * (0.94 + 0.12 * hash(foot, 1, SEED)); }
  }
  function step(s, when, loud, rate, both = false) {                  // one foot falls lighter than the other, or a quick walk rattles
    const n = foot++, left = !both && n % 2 === 1, w = land.water(s.x, s.y), depth = w && !w.frozen ? w.level - s.z : 0, q = hash(n, 2, SEED), vary = 0.95 + 0.1 * hash(n, 3, SEED);
    const built = !w && s.z - land.height(s.x, s.y) > 0.3;                                                                                 // on a platform, a stair, a roof
    const g = w?.frozen ? 'ice' : depth > 0.04 ? 'splash' : built ? 'rock' : groundOf(s.kind, s.temp, hash(Math.floor(s.x / 2), Math.floor(s.y / 2), SEED));
    if (depth > 1.1 && n % 2) return;                                                                                                      // swimming: a stroke now and then
    const colder = g === 'coldsnow' ? 1.04 - 0.2 * smooth(-7, -32, s.temp) : 1;                                                            // the colder the snow, the deeper it creaks
    say(g, STEP * STEPS[g] * loud * (left ? LIGHT : 1) * (0.9 + 0.2 * q) * (g === 'splash' ? 0.6 + 0.4 * smooth(0, 0.35, depth) : 1), rate * vary * colder * (depth > 1.1 ? 0.75 : 1), both ? 0 : left ? -0.09 : 0.09, when);
  }

  // ---- calls: never two at once, with long silences ----
  function life(s, day) {
    if (s.t < callAt) { if (callAt - s.t > 400) callAt = s.t + 6; return; }                                                                // the clock was set back
    const n = calls++, r = hash(n, 5, SEED), who = near && s.riding?.kind !== 'air' && callerAt({ kind: s.kind, day, storm: out.storm, still: out.still, seaM: near[SEA].d, iceM: near[ICE].d, temp: s.temp, up }, hash(n, 4, SEED));
    if (!who) { callAt = s.t + 3 + 4 * r; return; }
    const p = PAUSE_S[who] ?? PAUSE_S.bird, far = hash(n, 6, SEED), hush = 1 - 0.35 * out.heat;
    callAt = s.t + (LASTS_S[who] ?? 2.5) + p[0] + (p[1] - p[0]) * r;
    if (who === 'boom') { const o = near[ICE]; say('boom', 0.013 * (0.6 + 0.4 * r) * Math.exp(-o.d / 300), 0.9 + 0.2 * far, side(o, s.yaw), 0); return; }
    if (who === 'gull') { const o = near[SEA]; say('gull', 0.011 * (0.5 + 0.5 * far) * Math.exp(-o.d / 320), 0.94 + 0.12 * r, clamp(side(o, s.yaw) + 0.8 * (r - 0.5), -0.8, 0.8), 0); return; }
    say(`bird_${who}`, 0.0095 * (0.4 + 0.6 * far) * hush, 0.96 + 0.08 * r, 1.4 * (hash(n, 7, SEED) - 0.5), 0);
  }
  const side = (o, yaw) => 0.9 * (o.east * Math.cos(yaw * RAD) - o.north * Math.sin(yaw * RAD));                                           // -1 left, 1 right

  // ---- rides ----
  function ride(s) {
    const r = s.riding; if (!r) { rode = null; rodeV = 0; sides = []; if (beside.level > 0.0005) { beside.m += beside.v * s.dt; if (beside.m > RAIL_M / 2) { beside.m %= RAIL_M / 2; say('joint', beside.level, 1.02, beside.pan, 0); } } return; }
    if (rode !== r.id || r.s < rodeS - 1) { rode = r.id; rodeS = r.s; rodeV = 0; const g = from.parts?.rides?.list?.find((q) => q.id === r.id); sides = (g?.rope?.towers ?? []).map((t) => ({ t, was: 0 })); climbed = g?.climb_m ?? 0; return; }
    if (s.dt > 0) { const v = (r.s - rodeS) / s.dt; rodeV += (clamp(v, 0, 120) - rodeV) * Math.min(1, s.dt * 4); }
    if (r.kind === 'rail') for (const a of AXLES_M) { const k = Math.floor((r.s + a) / RAIL_M); if (k > Math.floor((rodeS + a) / RAIL_M) && r.s + a > 0) say('joint', 0.032 * (0.35 + 0.65 * clamp(rodeV / 22, 0, 1)) * (a > 0 ? 0.8 : 1) * (0.9 + 0.2 * hash(k, 8, SEED)), (a === AXLES_M[0] || a === AXLES_M[2] ? 0.95 : 1.03) + 0.04 * hash(k, 9, SEED), a > 0 ? 0.12 : -0.12, 0); }
    if (r.kind === 'ropeway') for (const o of sides) { const dx = s.x - o.t.x, dy = s.y - o.t.y, a = o.t.heading * RAD, now = dx * Math.sin(a) + dy * Math.cos(a) > 0 ? 1 : -1; if (o.was && now !== o.was && dx * dx + dy * dy < 400) say('rattle', 0.025, 0.95 + 0.1 * hash(Math.round(o.t.x), 1, SEED), 0.1, 0); o.was = now; }
    rodeS = r.s;
  }
  const beside = { level: 0, pan: 0, v: 0, m: 0 };
  // A train that goes by while you stand: from.parts.rides.moving, when there is one: [{ x, y, z, speed }]
  function passing(s) {
    const list = from.parts?.rides?.moving; if (!list?.length || s.riding) return false; let best = null, bd = 700;
    for (const m of list) { const d = Math.hypot(m.x - s.x, m.y - s.y); if (d < bd) { bd = d; best = m; } } if (!best) return false;
    const q = 22 / (22 + bd), v = clamp(best.speed / 22, 0, 1.2), a = Math.atan2(best.x - s.x, best.y - s.y) - s.yaw * RAD;
    const pan = 0.9 * Math.sin(a) * smooth(1, 12, bd); set('train', 0.032 * v * Math.pow(q, 1.15), 130 + 420 * q * v, pan); beside.level = 0.034 * v * Math.pow(q, 1.4); beside.pan = pan; beside.v = best.speed; return true;
  }

  // ---- the layers, ten times a second ----
  function tick(s, day) {
    const S = out.storm, H = out.heat, C = out.still, k = s.kind, riding = s.riding?.kind ?? null, trees = k?.trees ?? 0, snow = k?.snow ?? 0, wx = wind;
    const gust = wx ? wx.w : 0.4; let W = wx ? wx.z : from.wind_m_s ?? 4; if (S > 0) W = Math.max(W, 15 * S);
    if (turn++ % 2 === 0 || !near) { near = shores.hear(s.x, s.y, s.z + s.eye); out.near = near; const e = s.z + s.eye; out.high = smooth(5, 260, relief.above(s.x, s.y, e)); out.ridge = smooth(3, 26, relief.out(s.x, s.y, e)); up = riding ? Math.max(0, s.z - land.base(s.x, s.y) - 4) : 0; }
    const shut = riding === 'air' ? 0.12 : riding === 'ropeway' ? 0.55 : riding === 'rail' ? 0.6 : 0.75, air = out.air = Math.sqrt(W * W + own * own * shut * shut), loud = Math.min(1.25, Math.pow(air / 11, 1.5)), open = 0.6 + 0.3 * out.high + 0.25 * out.ridge;
    const far = (1 - 0.94 * C) * (1 - 0.55 * S) * (1 - 0.35 * snow) * (riding === 'air' ? 0.25 : riding ? 0.6 : 1);                         // what the snow, the storm and the still cold leave of the water's sounds
    set('wind', Math.min(MOST + 0.006 * S, 0.0215 * loud * open * (1 - 0.35 * trees) * (riding ? 1 : 1 - C)), 190 + 62 * Math.min(air, 20) + 240 * gust * Math.min(1, air / 8), 0);
    const bare = k?.id === 'cold_desert' ? 1 : 0.35 * out.ridge * (1 - trees); set('whistle', 0.0034 * bare * smooth(6, 12, W) * (0.35 + 0.65 * gust) * (1 - C) * (riding ? 0.3 : 1) + 0.0042 * S * (0.4 + 0.6 * gust), 560 + 26 * Math.min(W, 24) + 150 * Math.sin(s.t * 0.37) + 90 * Math.sin(s.t * 0.93 + 1) + 160 * gust, 0.35 * Math.sin(s.t * 0.11));
    const g = GRASS[k?.id] ?? 0; grass += (g - grass) * 0.2; const leaf = trees * (k?.tree === 'pine' || k?.tree === 'dwarf' ? 0.8 : 1); set('rustle', 0.0068 * Math.pow(Math.min(W, 14) / 7, 1.25) * Math.max(leaf, 0.75 * grass) * (0.55 + 0.6 * gust) * (1 - C) * (1 - 0.5 * S) * (1 - 0.5 * snow) * (up > 25 ? 0 : 1), leaf > 0.75 * grass ? (k?.tree === 'pine' || k?.tree === 'dwarf' ? 1000 : 2300) : 3600, 0);
    set('roar', 0.034 * S * (0.62 + 0.38 * gust) * (riding === 'air' ? 0.6 : 1), 170 + 110 * gust, 0);
    const [r, l, q] = near, wave = surf(s.t);
    set('river', Math.min(MOST, Math.sqrt(r.sum) * far), clamp(r.bright * (0.45 + 0.55 * Math.exp(-r.d / 70)), 500, 6000), side(r, s.yaw), clamp(1.16 - 0.02 * r.wide, 0.8, 1.1));
    set('lake', Math.min(MOST, Math.sqrt(l.sum) * 0.011 * (0.35 + 0.65 * Math.min(1, W / 8)) * far), 700 + 300 * gust, side(l, s.yaw));
    set('sea', Math.min(MOST, Math.sqrt(q.sum) * 0.0255 * (0.34 + 0.66 * wave) * far), 380 + 3300 * wave * wave * (0.25 + 0.75 * Math.exp(-q.d / 90)), side(q, s.yaw));
    const alive = (up > 12 ? 0 : 1) * (1 - S) * (1 - C) * (1 - smooth(0.1, 0.4, snow)), dusk = smooth(16.6, 18, s.hour) * (1 - smooth(20.6, 22.2, s.hour));
    set('crickets', 0.0038 * grass * dusk * alive, 0, 0); set('shimmer', 0.0034 * H * grass * smooth(0.5, 0.95, day) * alive * (0.45 + 0.55 * smooth(-0.6, 0.9, Math.sin(s.t * 0.19) + 0.4 * Math.sin(s.t * 0.43 + 2))), 0, 0.2);
    const v = clamp(rodeV / 22, 0, 1.1);
    if (riding === 'rail') set('train', 0.005 + 0.019 * Math.pow(v, 1.15), 120 + 230 * v, 0); else if (!passing(s)) { set('train', 0, 0, 0); beside.level = 0; }
    set('rope', riding === 'ropeway' ? 0.005 + 0.009 * clamp(rodeV / 5, 0, 1) : 0, 0, 0, 0.8 + 0.2 * clamp(rodeV / 5, 0, 1));
    if (riding === 'air') { const run = smooth(0, 45, rodeV) * (0.5 + 0.5 * smooth(30, 460, s.riding.s)), climb = climbed > 0 ? 1 - smooth(climbed, climbed + 900, s.riding.s) : 1 - smooth(40, 240, up); set('plane', 0.012 + 0.017 * run + 0.004 * climb * run, 260 + 230 * run + 90 * climb * run, 0, 0.66 + 0.26 * run + 0.13 * climb * run); } else set('plane', 0, 0, 0);
    out.muffle = S;
  }

  function stepAll(s) {
    out.count = 0; if (s.paused) { if (!out.quiet) { out.quiet = true; for (const n of LAYERS) layers[n].level = 0; at = -1e9; } return out; }
    out.quiet = false; const dt = s.dt, w = s.weather;
    if (b === null) { b = w === 'blizzard' ? 1 : 0; h = w === 'heat' ? 1 : 0; c = w === 'coldnight' || w === 'cold' ? 1 : 0; }
    b = move(b, w === 'blizzard' ? 1 : 0, dt); h = move(h, w === 'heat' ? 1 : 0, dt); c = move(c, w === 'coldnight' || w === 'cold' ? 1 : 0, dt); out.storm = smooth(0, 1, b); out.heat = smooth(0, 1, h); out.still = smooth(0, 1, c);
    if (x === x && dt > 0.001) { const d = Math.hypot(s.x - x, s.y - y, s.z - z); if (d < 20 + 100 * dt) own += (d / dt - own) * Math.min(1, dt * 3); else { near = null; at = -1e9; } } x = s.x; y = s.y; z = s.z;   // the player's own speed, also on rides; further than that is a jump
    const day = dayU ? dayU.value : smooth(7, 8.2, s.hour) * (1 - smooth(17, 18.2, s.hour));
    ride(s); feet(s); if (s.t - at >= TICK_S || s.t < last) { at = s.t; tick(s, day); } last = s.t; life(s, day);
    return out;
  }
  return { step: stepAll, out, shores, relief };
}

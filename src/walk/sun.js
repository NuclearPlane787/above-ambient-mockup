// The sun, the moon and the light by the hour: pure sums, no three.js, so Node tests them. sky.js hands the results to the shaders.
// Directions are in three.js's axes (x east, y up, z south); az is a compass bearing, alt degrees above the horizon.
// Colours are linear light, about 1 = white on the screen at noon.
import { hash } from '../gen/noise.js';
const RAD = Math.PI / 180;
export const SUNRISE = 7.5, SUNSET = 17.5, NOON = 12.5, SUN_TOP = 32, MOON_TOP = 35;
export const MOON_RISE = 16.5, MOON_SET = 8.5;                       // before sunset and after sunrise: no part of the night is without it
export const MOON_LIT = 0.64;                                        // the share of its disc that shines: a little past half

// The one place on Earth (north of the tropics) where the day is 10 hours long and the sun stands 32 degrees up at noon
const LAT = (() => { let a = 29, b = 57; for (let i = 0; i < 60; i++) { const m = (a + b) / 2, day = Math.tan(m * RAD) * Math.tan((90 - SUN_TOP - m) * RAD); if (day > Math.cos((SUNSET - NOON) * 15 * RAD)) a = m; else b = m; } return a; })();
export const LATITUDE = LAT;
const P = Math.sin(LAT * RAD), Q = Math.cos(LAT * RAD), below = (top) => top - 90 + LAT;   // declination of something that culminates at top

// turn: degrees past the south, positive to the west
function place(turn, declination, out) {
  const h = turn * RAD, d = declination * RAD, s = Math.sin(d), c = Math.cos(d), up = P * s + Q * c * Math.cos(h), east = -c * Math.sin(h), north = Q * s - P * c * Math.cos(h);
  out.x = east; out.y = up; out.z = -north; out.alt = Math.asin(up < -1 ? -1 : up > 1 ? 1 : up) / RAD; out.az = (Math.atan2(east, north) / RAD + 360) % 360;
  return out;
}
export const sunAt = (hour, out = {}) => place((hour - NOON) * 15, below(SUN_TOP), out);
// The moon goes round a little slower than a real one, so that it is up from dusk to dawn: highest in the south at half past midnight.
const MOON_HALF = Math.acos(-(P / Q) * Math.tan(below(MOON_TOP) * RAD)) / RAD, MOON_RATE = MOON_HALF / ((MOON_SET + 24 - MOON_RISE) / 2), MOON_NOON = (MOON_SET + 24 + MOON_RISE) / 2 - 24;
export function moonAt(hour, out = {}) { let t = hour - MOON_NOON; t -= 24 * Math.round(t / 24); return place(t * MOON_RATE, below(MOON_TOP), out); }
// How far the stars have turned about the pole, which stands LATITUDE degrees up in the north (radians)
export const starTurn = (hour) => hour * 15 * RAD;

export const smooth = (a, b, v) => { const t = (v - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };
// Tables by the sun's height in degrees, highest first; straight lines between the rows
const TABLES = {
  sun: [[32, 2.0, 1.86, 1.63], [20, 1.98, 1.76, 1.44], [14, 1.93, 1.62, 1.2], [9, 1.82, 1.4, 0.92], [5, 1.62, 1.06, 0.56], [2, 1.32, 0.7, 0.29], [0, 0.98, 0.42, 0.14], [-2, 0.7, 0.24, 0.07]],
  sky: [[32, 0.27, 0.36, 0.55], [20, 0.258, 0.338, 0.51], [10, 0.235, 0.295, 0.435], [5, 0.215, 0.255, 0.375], [2, 0.195, 0.22, 0.332], [0, 0.17, 0.187, 0.292], [-2, 0.132, 0.147, 0.24], [-4, 0.09, 0.105, 0.186], [-6, 0.058, 0.073, 0.138], [-9, 0.03, 0.043, 0.088], [-12, 0.023, 0.034, 0.072], [-18, 0.021, 0.031, 0.067]],
  ground: [[32, 0.185, 0.17, 0.145], [10, 0.13, 0.112, 0.092], [2, 0.078, 0.07, 0.072], [0, 0.062, 0.059, 0.071], [-4, 0.032, 0.035, 0.054], [-9, 0.014, 0.018, 0.033], [-18, 0.0105, 0.014, 0.027]],
  zenith: [[32, 0.029, 0.115, 0.388], [10, 0.036, 0.117, 0.362], [5, 0.046, 0.117, 0.328], [2, 0.048, 0.106, 0.29], [0, 0.045, 0.091, 0.246], [-2, 0.035, 0.069, 0.192], [-4, 0.0245, 0.048, 0.138], [-6, 0.0155, 0.031, 0.094], [-9, 0.0066, 0.014, 0.047], [-12, 0.0033, 0.0072, 0.026], [-18, 0.0023, 0.0053, 0.0195]],
  horizon: [[32, 0.445, 0.585, 0.75], [20, 0.455, 0.575, 0.715], [10, 0.465, 0.54, 0.645], [5, 0.44, 0.465, 0.545], [2, 0.355, 0.375, 0.465], [0, 0.25, 0.274, 0.375], [-2, 0.16, 0.185, 0.292], [-4, 0.1, 0.123, 0.212], [-6, 0.063, 0.08, 0.145], [-9, 0.036, 0.048, 0.089], [-12, 0.0235, 0.0345, 0.0685], [-18, 0.0195, 0.0295, 0.0605]],
  // the horizon under the sun, before it rises and after it sets; the fourth number is how much of it shows
  dusk: [[16, 0.62, 0.62, 0.62, 0], [10, 0.78, 0.67, 0.53, 0.3], [5, 0.96, 0.66, 0.39, 0.62], [2, 1.02, 0.57, 0.26, 0.82], [0, 0.96, 0.45, 0.175, 0.9], [-2, 0.77, 0.32, 0.12, 0.92], [-4, 0.47, 0.19, 0.09, 0.9], [-6, 0.245, 0.108, 0.072, 0.85], [-9, 0.085, 0.052, 0.062, 0.7], [-12, 0.036, 0.038, 0.066, 0.45], [-16, 0.0195, 0.0295, 0.0605, 0]],
  // opposite the sun: a rosy band above the shadow the Earth throws on its own air
  belt: [[6, 0.46, 0.46, 0.54, 0], [2, 0.5, 0.39, 0.44, 0.5], [-1, 0.4, 0.265, 0.325, 0.72], [-4, 0.19, 0.135, 0.205, 0.6], [-7.5, 0.055, 0.06, 0.11, 0]],
  glow: [[32, 0.4, 0.37, 0.31], [14, 0.52, 0.42, 0.29], [9, 0.6, 0.44, 0.26], [5, 0.68, 0.43, 0.2], [2, 0.7, 0.36, 0.13], [0, 0.62, 0.27, 0.08], [-2, 0.5, 0.18, 0.05]],
  cloud: [[32, 0.9, 0.93, 0.97], [10, 0.93, 0.87, 0.79], [5, 0.98, 0.79, 0.61], [2, 1.0, 0.66, 0.44], [0, 0.96, 0.5, 0.32], [-2, 0.8, 0.35, 0.25], [-4, 0.47, 0.21, 0.2], [-6, 0.19, 0.115, 0.15], [-9, 0.055, 0.052, 0.085], [-12, 0.024, 0.029, 0.05], [-18, 0.018, 0.024, 0.042]],
};
function look(name, alt, out) {
  const T = TABLES[name], n = T[0].length - 1; let i = 0; while (i < T.length - 1 && alt < T[i + 1][0]) i++;
  const a = T[i], b = T[Math.min(i + 1, T.length - 1)], k = a === b || alt >= a[0] ? 0 : Math.min(1, (a[0] - alt) / (a[0] - b[0]));
  for (let j = 0; j < n; j++) out[j] = a[j + 1] + (b[j + 1] - a[j + 1]) * k;
  return out;
}
const BY_HEIGHT = ['sky', 'ground', 'zenith', 'horizon', 'dusk', 'belt', 'cloud'], MOON_LIGHT = [0.112, 0.15, 0.228], MOON_GLOW = [0.012, 0.016, 0.026];
export const HAZE = { noon: 1.48e-4, low: 1.57e-4, night: 1.1e-4, top: 900 };   // per metre at sea level; at 5 km about half of a hill's contrast is left

export const newLight = () => ({ sunAt: {}, moonAt: {}, dir: [0, 1, 0], byMoon: false, col: [0, 0, 0], sky: [0, 0, 0], ground: [0, 0, 0], zenith: [0, 0, 0], horizon: [0, 0, 0], glow: [0, 0, 0], dusk: [0, 0, 0, 0], belt: [0, 0, 0, 0], cloud: [0, 0, 0], day: 1, night: 0, stars: 0, moon: 0, exposure: 1, haze: HAZE.noon });
// Everything the hour decides, in clear weather. snow (0..1): how white the country around is, for the light it throws back up.
export function lightAt(hour, snow = 0, out = newLight()) {
  const s = sunAt(hour, out.sunAt), m = moonAt(hour, out.moonAt), a = s.alt;
  for (const k of BY_HEIGHT) look(k, a, out[k]);
  // morning air is clean and cold: its colours are paler and pinker than the evening's, so you can tell the two apart
  const early = hour < NOON ? (1 - smooth(7, 22, a)) * smooth(-16, -9, a) : 0; if (early > 0) { out.dusk[0] *= 1 - 0.05 * early; out.dusk[2] *= 1 + 0.42 * early; out.dusk[3] *= 1 - 0.14 * early; out.cloud[1] *= 1 + 0.05 * early; out.cloud[2] *= 1 + 0.2 * early; }
  // About five minutes of soft light each side of the horizon for the sun; the moon comes in only when the sun's light is gone
  const sun = smooth(-0.9, 1.7, a), moon = (1 - smooth(-8.5, -3.2, a)) * smooth(1, 7, m.alt), by = a < -2;
  look('sun', a, out.col); look('glow', a, out.glow); if (early > 0) { out.col[2] *= 1 + 0.16 * early; out.glow[2] *= 1 + 0.35 * early; } out.byMoon = by; out.moon = moon;
  for (let j = 0; j < 3; j++) { out.col[j] = by ? MOON_LIGHT[j] * moon : out.col[j] * sun; out.glow[j] = by ? MOON_GLOW[j] * moon : out.glow[j] * sun; }
  const d = by ? m : s, y = Math.max(d.y, -0.016), f = Math.sqrt((1 - y * y) / Math.max(1e-9, d.x * d.x + d.z * d.z)); out.dir[0] = d.x * f; out.dir[1] = y; out.dir[2] = d.z * f;   // no lower than its light lasts: the peaks still have the sun when the valley has lost it
  // snow throws light back up: what a flat field gets, nine tenths of it, over a part of what the bare ground gives
  if (snow > 0) for (let j = 0; j < 3; j++) { const up = (out.col[j] * Math.max(0, y) + out.sky[j]) * 0.42; out.ground[j] += (Math.max(up, out.ground[j]) - out.ground[j]) * snow; }
  out.day = smooth(-5, 8, a); out.night = 1 - smooth(-10, -2, a); out.stars = 1 - smooth(-12, -5, a);
  out.exposure = 0.94 + 0.24 * (1 - smooth(1, 26, a)) + 0.24 * (1 - smooth(-12, -1, a));   // the eye opens as the light goes
  out.haze = HAZE.night + (HAZE.low - HAZE.night) * smooth(-9, -1, a) + (HAZE.noon - HAZE.low) * smooth(4, 24, a);
  return out;
}
// ---- the clouds of an hour, clear weather. Pure sums of the time alone: the same day and hour always have the same sky, the next hour
// has another. hours: since midnight before day 0. Three kinds: high streaks, broken fields below them, and rings of low heaps, which
// grow in the morning, stand highest in the early afternoon and go with the sun. wind: { x, z } where it blows to, length 1.
export const CLOUD_KM = 72, HEAPS = 3;                                // all their patterns join up with themselves after this many km
const SEED = 4100, turned = (t, s) => { const k = Math.floor(t), u = smooth(0, 1, t - k); return hash(k, s, SEED) * (1 - u) + hash(k + 1, s, SEED) * u; }, lap = (v) => ((v % CLOUD_KM) + CLOUD_KM) % CLOUD_KM;
export const newClouds = () => ({ high: [0, 0, 0, 0], highMix: [0, 0, 0, 0], field: [0, 0, 0, 0], fieldMix: [0, 0, 0, 0], heaps: Array.from({ length: HEAPS }, () => [0, 0, 0, 0]), share: 0 });
// one layer: where the wind has carried it, how much of it there is; and two patterns, the one that goes and the one that comes
function layer(to, mix, k, hours, wind, km, every, amount) {
  const t = hours / every + k * 0.37, n = Math.floor(t); to[0] = lap(hours * km * wind.x + 13 * k); to[1] = lap(hours * km * wind.z + 29 * k); to[2] = amount; to[3] = smooth(0, 1, t - n); mix[0] = hash(n, 10 + k, SEED); mix[1] = hash(n, 20 + k, SEED); mix[2] = hash(n + 1, 10 + k, SEED); mix[3] = hash(n + 1, 20 + k, SEED);
}
export function cloudsAt(hours, wind = { x: 1, z: 0 }, out = newClouds()) {
  const h = ((hours % 24) + 24) % 24, up = smooth(8, 12.5, h) * (1 - smooth(15.5, 18.5, h)), share = (0.42 + 0.10 * turned(hours / 5.3, 1)) * (1 - 0.3 * (1 - smooth(5, 7.5, h) + smooth(18, 20.5, h))), lean = turned(hours / 3.1, 2), few = 0.55 + 0.45 * turned(hours / 4.3, 3);
  // what the heaps don't cover the two others share between them
  const heap = (0.35 + 0.65 * up) * few, rest = 1 - 0.12 * heap * up; out.share = share;
  layer(out.high, out.highMix, 0, hours, wind, 1.9, 2.3, share * rest * (0.75 + 0.6 * lean)); layer(out.field, out.fieldMix, 1, hours, wind, 1.2, 1.7, share * rest * (1.2 - 0.55 * lean));
  for (let i = 0; i < HEAPS; i++) {                                   // each ring of heaps lives for three hours: it builds, stands and dissolves, then another stands elsewhere
    const t = hours / 3 + i / HEAPS, n = Math.floor(t), u = t - n, q = out.heaps[i]; q[0] = (u - 0.5) * 3 * 0.75; q[1] = heap * smooth(0, 0.3, u) * (1 - smooth(0.72, 1, u)); q[2] = hash(n, 30 + i, SEED); q[3] = 0.75 + 0.5 * hash(n, 40 + i, SEED);
  }
  return out;
}
// The same sums as light.js's shader, for the tests: how much of a thing d metres off comes through the haze, from height a to height b
export function through(d, a, b, density, top = HAZE.top) { const k = (b - a) / top, m = Math.exp(-Math.max(a, 0) / top) * (Math.abs(k) < 0.001 ? 1 : (1 - Math.exp(-k)) / k); return Math.exp(-d * density * m); }
// ... and from light to what the screen shows, 0..1
export function shown(c, exposure = 1) { c = Math.max(c, 0) * exposure; c = Math.min(c, 0.45) + 0.55 * (1 - Math.exp(-Math.max(c - 0.45, 0) / 0.55)); return Math.pow(c, 1 / 2.2); }

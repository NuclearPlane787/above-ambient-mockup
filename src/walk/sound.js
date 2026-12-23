// The sounds of the walk, all made here in code: wind, water, your own steps, the rides, a few birds, and mostly quiet.
// sound-mix.js decides what is heard; this file makes the material (plain arrays, so Node can test them) and plays it.
// N turns it off and on. Nothing starts before the first key or click, and if anything fails the walk goes on in silence.
import { hash } from '../gen/noise.js';
import { createMix, LAYERS } from './sound-mix.js';

export const RATE = 48000, LOUD = 0.1;                               // every sound is made this loud: a loop on average, a single sound in its loudest tenth of a second
export const START_VOLUME = 0.5, FADE_S = 0.15, KEY = 'walk-sound', MOST_NODES = 40;
const HOLD_S = 0.45, TAU = 2 * Math.PI, MOST = 0.34;                              // without a new frame for this long, the sound fades: so it stops when the walk does
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, num = Number.isFinite;

// ---- tools for making sounds ----
const blank = (s) => new Float32Array(Math.round(s * RATE)), rnd = (i, seed) => hash(i, seed, 9001) * 2 - 1, pick = (i, seed, k) => hash(i, seed, 9100 + k);
function white(n, seed) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = rnd(i, seed); return a; }
function pink(n, seed) {                                             // as much in every octave (Paul Kellet's three filters)
  const a = new Float32Array(n); let p = 0, q = 0, r = 0; for (let i = 0; i < n; i++) { const w = rnd(i, seed); p = 0.99765 * p + w * 0.099046; q = 0.963 * q + w * 0.2965164; r = 0.57 * r + w * 1.0526913; a[i] = p + q + r + w * 0.1848; } return a;
}
// A two-pole filter in place, the same sums as the browser's BiquadFilterNode (there a low pass counts its q in decibels)
export function filter(a, type, f, q = 0.707) {
  const w = TAU * Math.min(f, RATE * 0.49) / RATE, c = Math.cos(w), k = Math.sin(w) / (2 * q), d = 1 / (1 + k), a1 = -2 * c * d, a2 = (1 - k) * d, b0 = (type === 'lowpass' ? (1 - c) / 2 : type === 'highpass' ? (1 + c) / 2 : k) * d, b1 = type === 'lowpass' ? 2 * b0 : type === 'highpass' ? -2 * b0 : 0, b2 = type === 'bandpass' ? -b0 : b0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; a[i] = y; } return a;
}
const band = (a, lo, hi) => filter(filter(a, 'highpass', lo), 'lowpass', hi);
export const rms = (a, from = 0, to = a.length) => { let s = 0; for (let i = from; i < to; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, to - from)); };
export function loudest(a, s = 0.1) { const n = Math.min(a.length, Math.round(s * RATE)); let t = 0, m = 0; for (let i = 0; i < a.length; i++) { t += a[i] * a[i]; if (i >= n) t -= a[i - n] * a[i - n]; if (t > m) m = t; } return Math.sqrt(m / n); }
const scale = (a, k) => { for (let i = 0; i < a.length; i++) a[i] *= k; return a; }, even = (...c) => { let s = 0; for (const a of c) s += rms(a) ** 2; const k = LOUD / Math.sqrt(s / c.length); for (const a of c) scale(a, k); return c; };
function loop(a, n) { const m = a.length - n, o = a.slice(0, n); for (let i = 0; i < m; i++) { const u = i / m * Math.PI / 2; o[i] = a[i] * Math.sin(u) + a[n + i] * Math.cos(u); } return o; }   // its end runs into its start without a seam
function tone(a, at, f, tau, gain, { bend = 0, rise = 0.0012, round = false } = {}) {   // a tone that dies away. bend: by how much of itself it has risen after tau; round: past the end it goes on at the start
  const n = a.length, len = Math.round(Math.min(7 * tau, round ? n / RATE : n / RATE - at) * RATE), up = Math.max(1, rise * RATE), k = Math.exp(-1 / (tau * RATE)); let i = Math.round(at * RATE), p = 0, e = gain;
  for (let j = 0; j < len; j++, i++) { p += TAU * f * (1 + bend * j / (tau * RATE)) / RATE; if (i >= n) i -= n; a[i] += (j < up ? 0.5 - 0.5 * Math.cos(Math.PI * j / up) : 1) * e * Math.sin(p); e *= k; }
}
// A puff of noise: it swells for `rise` seconds and dies away over `fall`
function puff(a, at, rise, fall, lo, hi, gain, seed) {
  const n = Math.round(Math.min(rise + 6 * fall, a.length / RATE - at) * RATE), w = band(white(n, seed), lo, hi), k = gain / (rms(w) || 1), i0 = Math.round(at * RATE), up = rise * RATE; let e = 1; const d = Math.exp(-1 / (fall * RATE));
  for (let i = 0; i < n; i++) { const g = i < up ? 0.5 - 0.5 * Math.cos(Math.PI * i / up) : (e *= d); a[i0 + i] += w[i] * k * g; }
}
// Many small cracks, as snow, grit and dry stalks make them: thick where hump(0..1) is high, few of them loud
function cracks(a, count, from, to, lo, hi, tau, gain, seed, hump) { for (let i = 0; i < count; i++) { const u = pick(i, seed, 1); tone(a, from + (to - from) * u, lo * Math.pow(hi / lo, pick(i, seed, 2)), tau * (0.5 + pick(i, seed, 4)), gain * hump(u) * Math.pow(pick(i, seed, 3), 2.2), { rise: 0.0004 }); } }
const heelToe = (u) => Math.exp(-((u - 0.16) ** 2) / 0.012) + 0.8 * Math.exp(-((u - 0.62) ** 2) / 0.035);
// A whistled note that glides from f to g; bow: how it bends on the way
function note(a, at, len, f, g, gain, { bow = 0, over = 0.06, shake = 0 } = {}) { const n = Math.round(len * RATE), i0 = Math.round(at * RATE); let p = 0; for (let i = 0; i < n && i0 + i < a.length; i++) { const u = i / n; p += TAU * (f + (g - f) * u + bow * f * Math.sin(Math.PI * u)) * (1 + shake * Math.sin(u * len * TAU * 27)) / RATE; a[i0 + i] += gain * Math.pow(Math.sin(Math.PI * u), 0.8) * (Math.sin(p) + over * Math.sin(2 * p)); } }
// Far off: the highs are gone and hills or trunks answer
function away(a, hi, echoes) { const d = filter(a.slice(), 'lowpass', hi * 0.6), o = filter(a.slice(), 'lowpass', hi); for (const [t, g] of echoes) { const k = Math.round(t * RATE); for (let i = k; i < o.length; i++) o[i] += g * d[i - k]; } return o; }
// As loud as the others, no peak far above the rest (they sting), and nothing at both ends
function finish(a, soft = 0.012) { const n = a.length, m = Math.round(soft * RATE), f = Math.round(0.0015 * RATE); let k = LOUD / (loudest(a) || 1); for (let i = 0; i < n; i++) a[i] = MOST * Math.tanh(a[i] * k / MOST); k = LOUD / (loudest(a) || 1); for (let i = 0; i < n; i++) a[i] *= k * Math.min(1, i / f, (n - 1 - i) / m); return a; }

// ---- the single sounds: how many different ones, and how each is made ----
const thud = (a, f, gain, seed) => { tone(a, 0.004, f, 0.03, gain, { bend: -0.12, rise: 0.006 }); puff(a, 0.002, 0.008, 0.026, 40, 330, gain * 0.55, seed); };
export const SINGLES = {
  snow: [5, (v) => { const a = blank(0.26); puff(a, 0.002, 0.016, 0.045, 260, 2600, 0.16, 100 + v); cracks(a, 95, 0.004, 0.2, 700, 4200, 0.0024, 0.42, 200 + v, heelToe); thud(a, 95, 0.22, 300 + v); return finish(filter(a, 'lowpass', 5200)); }],
  // Very cold snow sticks and slips under the sole: a creak of quick little pulls, higher as the weight goes on
  coldsnow: [6, (v) => { const a = blank(0.3), s = blank(0.3); puff(a, 0.002, 0.018, 0.05, 240, 2200, 0.13, 110 + v); cracks(a, 80, 0.004, 0.22, 620, 3600, 0.0026, 0.36, 210 + v, heelToe); thud(a, 90, 0.2, 310 + v);
    let t = 0.03 + 0.015 * pick(v, 7, 1); const len = 0.1 + 0.05 * pick(v, 7, 2), t0 = t, f0 = 165 + 70 * pick(v, 7, 3); while (t < t0 + len) { const u = (t - t0) / len, j = Math.round(t * RATE); tone(s, t, 1250 + 420 * u + 120 * rnd(j, 8), 0.0022, 0.5 * Math.sin(Math.PI * u) * (0.7 + 0.3 * pick(j, 8, 2)), { rise: 0.0005 }); tone(s, t, 2150 + 500 * u, 0.0013, 0.2 * Math.sin(Math.PI * u), { rise: 0.0004 }); t += (1 + 0.16 * rnd(j, 9)) / (f0 * (1 + 0.5 * u)); }
    filter(s, 'lowpass', 3800); for (let i = 0; i < a.length; i++) a[i] += 0.62 * s[i]; return finish(filter(a, 'lowpass', 4800)); }],
  ice: [4, (v) => { const a = blank(0.2), q = 0.94 + 0.12 * pick(v, 11, 1); tone(a, 0.003, 1720 * q, 0.011, 0.3, { rise: 0.0016 }); tone(a, 0.003, 2790 * q, 0.007, 0.16, { rise: 0.0014 }); tone(a, 0.003, 176, 0.026, 0.5, { rise: 0.003 }); puff(a, 0.012, 0.012, 0.018, 1800, 5200, 0.07, 120 + v); tone(a, 0.062 + 0.012 * pick(v, 11, 2), 1980 * q, 0.008, 0.13, { rise: 0.0016 }); return finish(filter(a, 'lowpass', 6000)); }],
  grass: [5, (v) => { const a = blank(0.27), n = a.length; puff(a, 0.002, 0.045, 0.042, 1500, 6200, 0.3, 130 + v); const b = filter(white(n, 230 + v), 'lowpass', 90), k = 1 / rms(b); for (let i = 0; i < n; i++) a[i] *= Math.max(0.1, 1 + 0.55 * b[i] * k); cracks(a, 26, 0.02, 0.17, 1800, 5200, 0.0014, 0.3, 240 + v, () => 1); thud(a, 88, 0.16, 330 + v); return finish(filter(a, 'lowpass', 6500)); }],
  turf: [4, (v) => { const a = blank(0.24); puff(a, 0.002, 0.03, 0.036, 700, 3600, 0.17, 140 + v); thud(a, 92, 0.28, 340 + v); cracks(a, 10, 0.02, 0.13, 1200, 3000, 0.0016, 0.12, 250 + v, () => 1); return finish(filter(a, 'lowpass', 4200)); }],
  floor: [5, (v) => { const a = blank(0.24); thud(a, 96 + 12 * pick(v, 12, 1), 0.3, 350 + v); puff(a, 0.004, 0.016, 0.03, 220, 1300, 0.19, 150 + v); cracks(a, 18, 0.012, 0.15, 900, 3200, 0.0018, 0.24, 260 + v, heelToe); return finish(filter(a, 'lowpass', 3800)); }],
  rock: [5, (v) => { const a = blank(0.2); tone(a, 0.003, 235 + 30 * pick(v, 13, 1), 0.014, 0.42, { rise: 0.0022 }); thud(a, 120, 0.18, 360 + v); cracks(a, 38, 0.004, 0.12, 1500, 5600, 0.0011, 0.36, 270 + v, (u) => Math.exp(-3 * u) + 0.3); puff(a, 0.03, 0.02, 0.02, 1500, 5000, 0.05, 160 + v); return finish(filter(a, 'lowpass', 6500)); }],
  cinder: [5, (v) => { const a = blank(0.26); cracks(a, 74, 0.003, 0.19, 650, 3600, 0.0022, 0.42, 280 + v, heelToe); thud(a, 100, 0.2, 370 + v); puff(a, 0.003, 0.015, 0.035, 500, 2800, 0.09, 170 + v); return finish(filter(a, 'lowpass', 5000)); }],
  sand: [4, (v) => { const a = blank(0.26); puff(a, 0.002, 0.034, 0.044, 420, 2300, 0.26, 180 + v); puff(a, 0.07, 0.03, 0.03, 700, 3000, 0.09, 190 + v); thud(a, 76, 0.16, 380 + v); return finish(filter(a, 'lowpass', 3400)); }],
  splash: [5, (v) => { const a = blank(0.5); puff(a, 0.002, 0.014, 0.062, 420, 4200, 0.2, 195 + v); puff(a, 0.09, 0.03, 0.06, 900, 5000, 0.06, 198 + v); for (let i = 0; i < 20; i++) { const u = pick(i, 290 + v, 1); tone(a, 0.02 + 0.3 * u * u, 380 * Math.pow(4.2, pick(i, 290 + v, 2)), 0.011 + 0.013 * pick(i, 290 + v, 3), 0.17 * (1 - 0.6 * u) * pick(i, 290 + v, 4), { bend: 0.16, rise: 0.002 }); } return finish(filter(a, 'lowpass', 5000), 0.05); }],
  joint: [3, (v) => { const a = blank(0.24), q = 1 + 0.05 * rnd(v, 14); tone(a, 0.003, 92 * q, 0.034, 0.5, { rise: 0.004, bend: -0.05 }); tone(a, 0.003, 238 * q, 0.022, 0.46, { rise: 0.002 }); tone(a, 0.003, 610 * q, 0.01, 0.24, { rise: 0.0014 }); tone(a, 0.003, 1130 * q, 0.005, 0.08, { rise: 0.0012 }); puff(a, 0.002, 0.004, 0.014, 180, 1800, 0.18, 400 + v); return finish(filter(a, 'lowpass', 2200)); }],
  rattle: [2, (v) => { const a = blank(1.1); for (let i = 0; i < 11; i++) { const t = 0.02 + 0.074 * i + 0.012 * rnd(i, 410 + v), g = Math.sin(Math.PI * (i + 0.7) / 11.5) * (0.6 + 0.4 * pick(i, 410 + v, 1)); tone(a, t, 410 + 30 * rnd(i, 411), 0.02, 0.26 * g, { rise: 0.002 }); tone(a, t, 735, 0.013, 0.13 * g, { rise: 0.0016 }); tone(a, t + 0.004, 122, 0.03, 0.3 * g, { rise: 0.004 }); } puff(a, 0.01, 0.35, 0.12, 70, 420, 0.1, 420 + v); return finish(filter(a, 'lowpass', 2200), 0.05); }],
  bird_pine: [3, (v) => { const a = blank(1.9), q = 1 + 0.03 * rnd(v, 20); for (let i = 0; i < 3 + v % 2; i++) { note(a, 0.02 + i * 0.29, 0.085, 4250 * q, 4050 * q, 0.5); note(a, 0.125 + i * 0.29, 0.13, 3250 * q, 3080 * q, 0.62); } return finish(away(a, 5200, [[0.11, 0.2], [0.23, 0.13], [0.41, 0.07]]), 0.2); }],
  bird_dwarf: [3, (v) => { const a = blank(1.6), q = 1 + 0.04 * rnd(v, 21); for (let i = 0; i < 2; i++) note(a, 0.02 + i * 0.42, 0.24, 2150 * q, 2620 * q, 0.6, { bow: 0.05 }); return finish(away(a, 4200, [[0.17, 0.14], [0.36, 0.07]]), 0.2); }],
  bird_larch: [3, (v) => { const a = blank(2), q = 1 + 0.03 * rnd(v, 22); let t = 0.02; for (let i = 0; i < 9; i++) { const f = (4300 - 190 * i) * q, l = 0.075 - 0.003 * i; note(a, t, l, f, f * 0.86, 0.45 + 0.03 * i, { bow: 0.04 }); t += 0.125 - 0.006 * i; } note(a, t, 0.17, 2500 * q, 3050 * q, 0.6, { bow: -0.08 }); return finish(away(a, 5000, [[0.09, 0.18], [0.21, 0.12], [0.37, 0.06]]), 0.2); }],
  bird_birch: [3, (v) => { const a = blank(2.4), q = 1 + 0.03 * rnd(v, 23); let t = 0.02; for (let i = 0; i < 8; i++) { const u = i / 7, f = (3900 - 1500 * u) * q; note(a, t, 0.12 + 0.03 * u, f * 1.06, f * 0.95, 0.35 + 0.25 * Math.sin(Math.PI * u), { bow: 0.03 }); t += 0.17 + 0.035 * u; } return finish(away(a, 4800, [[0.1, 0.17], [0.24, 0.1], [0.4, 0.05]]), 0.2); }],
  bird_leaf: [4, (v) => { const a = blank(2.3), q = 1 + 0.05 * rnd(v, 24), S = [[1750, 1690, 0.24], [2150, 2050, 0.2], [1560, 1900, 0.3], [2380, 2010, 0.18]]; let t = 0.02; for (let i = 0; i < 4; i++) { const [f, g, l] = S[(i * (v % 2 ? 3 : 1) + v) % 4]; note(a, t, l, f * q, g * q, 0.6, { bow: 0.05 * rnd(i, 30 + v), over: 0.1, shake: 0.004 }); t += l + 0.05 + 0.05 * pick(i, 30 + v, 1); } return finish(away(a, 4200, [[0.13, 0.2], [0.27, 0.12], [0.46, 0.07]]), 0.2); }],
  bird_juniper: [2, (v) => { const a = blank(1.6), q = 1 + 0.04 * rnd(v, 25); for (const t of [0.02, 0.14, 0.26]) note(a, t, 0.035, 2900 * q, 2700 * q, 0.45); note(a, 0.45, 0.26, 2550 * q, 2050 * q, 0.55, { bow: 0.06 }); return finish(away(a, 4400, [[0.16, 0.1], [0.35, 0.05]]), 0.2); }],
  bird_meadow: [3, (v) => { const a = blank(2.6); let t = 0.02; for (let i = 0; t < 1.9; i++) { const f = 2700 + 1500 * pick(i, 40 + v, 1), l = 0.045 + 0.05 * pick(i, 40 + v, 2), u = t / 1.9; note(a, t, l, f, f * (0.84 + 0.34 * pick(i, 40 + v, 3)), 0.5 * Math.sin(Math.PI * (0.08 + 0.88 * u))); t += l + 0.012 + 0.02 * pick(i, 40 + v, 4); } return finish(away(a, 4600, [[0.07, 0.08]]), 0.25); }],
  gull: [4, (v) => { const a = blank(2.8), q = 1 + 0.06 * rnd(v, 26), cry = (at, len, g) => { const n = Math.round(len * RATE), i0 = Math.round(at * RATE); let p = 0; for (let i = 0; i < n && i0 + i < a.length; i++) { const u = i / n, f = q * (u < 0.22 ? 760 + 470 * Math.sin(u / 0.22 * Math.PI / 2) : 1230 - 420 * Math.pow((u - 0.22) / 0.78, 1.3)), e = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.9) * (1 + 0.16 * Math.sin(TAU * 41 * i / RATE)); p += TAU * f / RATE; a[i0 + i] += g * e * (0.55 * Math.sin(p) + 0.62 * Math.sin(2 * p + 0.4) + 0.3 * Math.sin(3 * p + 1) + 0.12 * Math.sin(4 * p)); } }; let t = 0.02; for (let i = 0; i < 2 + v % 3; i++) { const l = (i ? 0.3 : 0.5) + 0.1 * pick(i, 50 + v, 1); cry(t, l, 0.5 - 0.06 * i); t += l + 0.09; } return finish(away(a, 2900, [[0.14, 0.12], [0.33, 0.06]]), 0.3); }],
  // Lake ice: high tones run through a sheet of ice faster than low ones, so a crack far off arrives as a falling note, then the deep boom
  boom: [3, (v) => { const a = blank(5), q = 1 + 0.12 * rnd(v, 27); let p = 0; const n = Math.round(1.2 * RATE); for (let i = 0; i < n; i++) { const t = i / RATE; p += TAU * q * (74 + 760 * Math.exp(-t / 0.075)) / RATE; a[i + 960] += 0.36 * Math.min(1, t / 0.03) * Math.exp(-t / 0.26) * Math.sin(p); } for (const [f, d, g, t] of [[52, 0.8, 0.6, 0.09], [71, 0.55, 0.42, 0.12], [97, 0.4, 0.22, 0.1], [61, 0.7, 0.24, 0.62]]) tone(a, t, f * q, d, g, { rise: 0.07, bend: -0.02 }); return finish(away(a, 900, [[0.31, 0.24], [0.74, 0.15], [1.3, 0.09]]), 0.6); }],
};

// ---- the loops: one array for each side they are heard on ----
export const LOOPS = {
  air: () => even(...[1, 2].map((s) => { const n = 9 * RATE, a = pink(n + RATE, s); return loop(filter(a, 'highpass', 62), n); })),
  // Running water is bubbles: each rings for a moment, the small ones higher and shorter
  brook: () => { const n = 7 * RATE, a = new Float32Array(n); for (let i = 0; i < 620; i++) { const s = pick(i, 60, 1); tone(a, pick(i, 60, 2) * 7, 330 * Math.pow(7.5, s), 0.019 - 0.013 * s, (0.5 - 0.3 * s) * Math.pow(pick(i, 60, 3), 2), { bend: 0.12, rise: 0.002, round: true }); } for (const [w, g] of [[pink(n + RATE, 61), 0.95], [white(n + RATE, 68), 0.5]]) { const b = loop(g > 0.6 ? band(w, 240, 3000) : band(w, 1900, 7000), n), k = g * rms(a) / rms(b); for (let i = 0; i < n; i++) a[i] += k * b[i]; } return even(a); },   // the upper noise is white water: the filter lets it through where a stream is steep
  lap: () => { const n = 13 * RATE, a = new Float32Array(n + 2 * RATE); let t = 0.05; for (let i = 0; t < 12.6; i++) { const g = 0.45 + 0.55 * pick(i, 62, 1), at = Math.min(t, 12.6); puff(a, at, 0.24, 0.17, 170, 900, 0.3 * g, 620 + i); for (let j = 0; j < 7; j++) tone(a, at + 0.12 + 0.6 * pick(j, 630 + i, 1), 300 * Math.pow(3.4, pick(j, 630 + i, 2)), 0.02, 0.17 * g * pick(j, 630 + i, 3), { bend: 0.2, rise: 0.003 }); t += 1.15 + 1.3 * pick(i, 62, 2); } const o = a.slice(0, n); for (let i = n; i < a.length; i++) o[i - n] += a[i]; const w = loop(band(pink(n + RATE, 63), 150, 700), n), k = 0.3 * rms(o) / rms(w); for (let i = 0; i < n; i++) o[i] += k * w[i]; return even(o); },
  crickets: () => { const s = 8, n = s * RATE, L = new Float32Array(n), R = new Float32Array(n); [[4180, 19, 0.9, 0.35, 0], [4460, 23, 0.3, 0.8, 0.13], [4730, 17, 0.45, 0.5, 0.31]].forEach(([f, times, l, r, late], c) => { for (let i = 0; i < times; i++) { const part = Math.sin(TAU * (i / times + 0.3 * c)); if (part < -0.55) continue; const g = 0.6 + 0.4 * part; for (let j = 0; j < 3; j++) { const i0 = Math.round((i / times * s + late + j * 0.027) * RATE), m = Math.round(0.017 * RATE); for (let q = 0; q < m; q++) { const v = g * (0.7 + 0.15 * j) * Math.sin(Math.PI * q / m) ** 2 * Math.sin(TAU * f * q / RATE), k = (i0 + q) % n; L[k] += l * v; R[k] += r * v; } } } }); return even(L, R); },
  cicada: () => even(...[[64, 97, 5200], [65, 103, 5700]].map(([seed, beat, f]) => { const n = 6 * RATE, a = loop(filter(filter(white(n + RATE, seed), 'bandpass', f, 2.2), 'bandpass', f, 2.2), n); for (let i = 0; i < n; i++) a[i] *= (0.28 + 0.72 * (0.5 + 0.5 * Math.cos(TAU * beat * i / RATE)) ** 2) * (0.75 + 0.25 * Math.sin(TAU * 2 * i / n + seed)); return a; })),
  // An engine's beat, as a wave read at two speeds that drift against each other; both fit the loop
  drone: () => { const T = 2048, w = new Float32Array(T), n = 4 * RATE, a = new Float32Array(n); for (let h = 1; h <= 16; h++) for (let i = 0; i < T; i++) w[i] += Math.exp(-(((h - 2.4) / 3.6) ** 2)) / Math.sqrt(h) * Math.sin(TAU * h * i / T + 1.7 * h * h); const read = (c, i) => { const p = (c * T * i / n) % T, j = p | 0; return w[j] + (w[(j + 1) % T] - w[j]) * (p - j); }, s = loop(band(white(n + RATE / 2, 66), 120, 900), n), k = 0.4 * rms(w) / rms(s); for (let i = 0; i < n; i++) a[i] = read(320, i) + 0.62 * read(323, i) + k * s[i] * (1 + 0.6 * Math.sin(TAU * 320 * i / n)); return even(a); },
  hum: () => { const n = 4 * RATE, a = new Float32Array(n); for (const [c, g] of [[392, 0.5], [394, 0.3], [784, 0.3], [1176, 0.13], [1573, 0.05]]) for (let i = 0; i < n; i++) a[i] += g * Math.sin(TAU * c * i / n + c); const s = loop(band(pink(n + RATE / 2, 67), 260, 1100), n), k = 0.42 * rms(a) / rms(s); for (let i = 0; i < n; i++) a[i] += k * s[i] * (1 + 0.45 * Math.sin(TAU * 26 * i / n)); return even(a); },
};

// ---- how each layer is played: its loop, a filter that follows the mix, whether it is panned; storm: heard over the blizzard ----
const PLAY = {
  wind: { loop: 'air', type: 'lowpass', q: 0.6, glide: 0.35, storm: true }, whistle: { loop: 'air', type: 'bandpass', q: 15, glide: 0.5, pan: true, storm: true }, rustle: { loop: 'air', type: 'bandpass', q: 0.8, glide: 0.4 }, roar: { loop: 'air', type: 'lowpass', q: 0.9, glide: 0.35, storm: true },
  river: { loop: 'brook', type: 'lowpass', q: 0.6, glide: 0.3, pan: true, twice: 0.79 }, lake: { loop: 'lap', type: 'lowpass', q: 0.7, glide: 0.3, pan: true }, sea: { loop: 'air', type: 'lowpass', q: 0.7, glide: 0.25, pan: true },
  crickets: { loop: 'crickets', glide: 0.8 }, shimmer: { loop: 'cicada', glide: 0.8 }, train: { loop: 'air', type: 'lowpass', q: 1, glide: 0.25, pan: true }, rope: { loop: 'hum', glide: 0.4 }, plane: { loop: 'drone', type: 'lowpass', q: 0.8, glide: 0.35 },
};
const TONES = [90, 180, 360, 720, 1440, 2880, 5760, 11520];          // Hz: how much a filter takes away is measured at these, so a level in the mix is the level you hear
const measured = (p, a) => TONES.map((f) => LOUD / Math.max(1e-4, rms(filter(a.slice(0, RATE), p.type, f, p.q), RATE / 8)));

// The material is made once, while the first walk loads (about a quarter of a second), and handed to the browser then too, so no frame pays for it. Later walks use the same.
const loops = {}, singles = {}, trims = {}; let made = false;
const buffer = (chans) => { if (chans.ready) return chans.ready; const list = Array.isArray(chans) ? chans : [chans], b = new AudioBuffer({ numberOfChannels: list.length, length: list[0].length, sampleRate: RATE }); list.forEach((c, i) => b.copyToChannel(c, i)); return chans.ready = b; };
function make() {
  if (!made) { for (const [k, f] of Object.entries(LOOPS)) loops[k] = f(); for (const [k, p] of Object.entries(PLAY)) if (p.type) trims[k] = measured(p, loops[p.loop][0]); for (const [k, [n, f]] of Object.entries(SINGLES)) singles[k] = Array.from({ length: n }, (_, v) => f(v)); made = true; }
  if (typeof AudioBuffer === 'function') for (const c of [...Object.values(loops), ...Object.values(singles).flat()]) buffer(c);
}

// lab: an OfflineAudioContext to play into, for the tests. It starts at once and is never put to sleep.
export function create(ctx, lab = null) {
  try { return build(ctx, lab); } catch (e) { console.warn(`walk: no sound: ${e.message}`); return { update() {}, settled: () => true, dispose() {}, muted: true, volume: 0, set() {}, mute() {}, layers: {} }; }
}
function build(ctx, lab) {
  const { bus, store } = ctx, mix = createMix(ctx), on = {}, offs = [], was = {};
  let A = null, muffle = null, gate = null, master = null, nodes = 0, dead = false, failed = false, muted = false, volume = START_VOLUME, touched = false, pressed = !!lab;
  let shut = true, openAt = 0, holdAt = 0, layersAt = -1, skew = NaN, seen = 0, nap = 0, resumeAt = 0, plays = 0, most = 0;

  // ---- the material ----
  function trim(k, f) { const t = trims[k]; if (!t) return 1; const u = clamp(Math.log2(f / TONES[0]), 0, TONES.length - 1.001), i = u | 0; return t[i] + (t[i + 1] - t[i]) * (u - i); }

  // ---- what is kept ----
  function read(v) { if (touched || !v || typeof v !== 'object') return; if (typeof v.muted === 'boolean') muted = v.muted; if (num(v.volume)) volume = clamp(v.volume, 0, 1); if (master) master.gain.value = loud(); }
  function save() { touched = true; try { store?.set?.(KEY, { v: 1, muted, volume })?.catch?.(() => {}); } catch { /* it just isn't kept */ } }
  const loud = () => Math.pow(volume / START_VOLUME, 1.8);

  // ---- starting and stopping ----
  function begin() {
    if (A || dead || failed) return;
    try {
      A = lab ?? new AudioContext({ latencyHint: 'balanced' }); muffle = new BiquadFilterNode(A, { type: 'lowpass', frequency: 20000, Q: -3, channelCount: 2, channelCountMode: 'explicit' }); gate = new GainNode(A, { gain: 0 }); master = new GainNode(A, { gain: loud() });
      // always two channels: when the last stereo sound ends, a filter that falls back to one clicks
      muffle.connect(gate).connect(master).connect(A.destination); nodes = 3; shut = true; skew = NaN; if (!lab) nap = setTimeout(watch, 1500);
    } catch (e) { fail(e); }
  }
  function fail(e) { failed = true; console.warn(`walk: no sound: ${e.message}`); try { if (!lab) A?.close?.(); } catch { /* it never opened */ } A = null; }
  const wanted = () => !muted && !dead && !ctx.state?.paused && !(typeof document !== 'undefined' && document.hidden && !lab);
  // From where the sound is now to nothing, on the sound's own clock, so it also happens when the page has stopped
  function hush() { if (!A || shut) return; const g = gate.gain, t = A.currentTime, v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.linearRampToValueAtTime(0, t + FADE_S); shut = true; if (!lab) { clearTimeout(nap); nap = setTimeout(sleep, FADE_S * 1000 + 150); } }
  function sleep() { if (A && shut && A.state === 'running') A.suspend().catch(() => {}); }
  function watch() { if (!A || dead || shut) return; if (performance.now() - seen > 900) { shut = true; sleep(); } else nap = setTimeout(watch, 1500); }   // the walk has gone back to the planner
  function open(t) {                                                  // called ten times a second: a promise to go on for a little longer
    const g = gate.gain; if (!shut && t > holdAt) shut = true;       // no frame came in time and it has begun to fade
    if (shut) { const v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.linearRampToValueAtTime(1, t + FADE_S); openAt = t + FADE_S; shut = false; if (!lab) { clearTimeout(nap); nap = setTimeout(watch, 1500); } }
    else if (t < openAt) return; else g.cancelScheduledValues(t);
    holdAt = Math.max(openAt, t) + HOLD_S; g.setValueAtTime(1, holdAt); g.linearRampToValueAtTime(0, holdAt + FADE_S);
  }
  const wake = () => { pressed = true; if (!wanted()) return; if (!A) begin(); else if (A.state === 'suspended' && (lab || performance.now() - seen < 1000)) A.resume().catch(() => {}); };   // back in the planner no frames come: it sleeps on, and update() wakes it

  // ---- the layers ----
  function start(k, t) {
    const p = PLAY[k], b = buffer(loops[p.loop]), list = [], o = { list, src: [], level: 0, freq: 0, pan: 0, rate: 1, until: 0 }, put = (n) => { list.push(n); nodes++; return n; }, gain = put(new GainNode(A, { gain: 0 })), to = p.storm ? gate : muffle; o.gain = gain.gain; let into = gain;
    if (p.type) { const l = mix.out.layers[k]; into = put(new BiquadFilterNode(A, { type: p.type, frequency: l.freq, Q: p.type === 'lowpass' ? 20 * Math.log10(p.q) : p.q })); into.connect(gain); o.tone = into.frequency; o.freq = l.freq; }
    for (const rate of p.twice ? [1, p.twice] : [1]) { const s = put(new AudioBufferSourceNode(A, { buffer: b, loop: true, playbackRate: rate })); s.connect(into); s.start(t, hash(plays++, 1, 9200) * b.duration); o.src.push(s); }
    if (p.pan) { const s = put(new StereoPannerNode(A, { pan: mix.out.layers[k].pan })); gain.connect(s).connect(to); o.side = s.pan; o.pan = mix.out.layers[k].pan; } else gain.connect(to);
    return on[k] = o;
  }
  function stop(k) { const o = on[k]; delete on[k]; for (const s of o.src) s.stop(); for (const n of o.list) n.disconnect(); nodes -= o.list.length; }
  function apply(t) {
    for (const k of LAYERS) {
      const l = mix.out.layers[k], p = PLAY[k]; let o = on[k];
      if (!l.level) { if (o) { if (o.level) { o.gain.setTargetAtTime(0, t, 0.2); o.level = 0; o.until = t + 1.8; } else if (t > o.until) stop(k); } continue; }
      if (!o) { if (nodes > MOST_NODES - 14) continue; o = start(k, t); }                                                    // there is always room for steps
      const g = l.level / LOUD * trim(k, l.freq) * (p.twice ? Math.SQRT1_2 : 1) * (p.pan && loops[p.loop].length === 1 ? Math.SQRT2 : 1);
      // (one channel spread over two sides loses 3 dB on each, so it is given back)
      if (Math.abs(g - o.level) > 0.015 * o.level) { o.gain.setTargetAtTime(g, t, p.glide); o.level = g; }
      if (o.tone && Math.abs(l.freq - o.freq) > 0.015 * o.freq) { o.tone.setTargetAtTime(l.freq, t, p.glide); o.freq = l.freq; }
      if (o.side && Math.abs(l.pan - o.pan) > 0.01) { o.side.setTargetAtTime(l.pan, t, 0.09); o.pan = l.pan; }
      if (Math.abs(l.rate - o.rate) > 0.002) { for (const s of o.src) s.playbackRate.setTargetAtTime(l.rate, t, 0.5); o.rate = l.rate; }
    }
    const f = 20000 * Math.pow(0.055, mix.out.muffle); if (Math.abs(f - (was.muffle ?? 20000)) > 0.01 * f) { muffle.frequency.setTargetAtTime(f, t, 0.2); was.muffle = f; }
  }
  function play(e, t) {
    const set = singles[e.name]; if (!set || nodes > MOST_NODES - 3) return;
    let v = Math.floor(hash(plays++, 2, 9200) * set.length); if (v === was[e.name]) v = (v + 1) % set.length; was[e.name] = v;     // never the same one twice running
    const s = new AudioBufferSourceNode(A, { buffer: buffer(set[v]), playbackRate: e.rate }), g = new GainNode(A, { gain: e.level / LOUD * Math.SQRT2 }), p = new StereoPannerNode(A, { pan: clamp(e.pan, -1, 1) }); s.connect(g).connect(p).connect(muffle); s.start(t + e.at); nodes += 3;
    s.onended = () => { s.disconnect(); g.disconnect(); p.disconnect(); nodes -= 3; };
  }

  // ---- once a frame ----
  function update(state) {
    if (dead || failed || muted) return; if (!wanted()) return hush();
    if (!A) { if (!pressed && !(typeof navigator !== 'undefined' && navigator.userActivation?.hasBeenActive)) return; begin(); if (!A) return; }
    if (!lab && A.state !== 'running') { const n = performance.now(); if (n > resumeAt) { resumeAt = n + 500; A.resume().catch(() => {}); } return; }
    try {
      const out = mix.step(state); let t = A.currentTime, at = t;
      if (!lab) { const p = seen = performance.now(), d = t - p / 1000; skew = Math.abs(d - skew) < 0.1 ? skew + (d - skew) * 0.04 : d; at = Math.max(t, p / 1000 + skew) + 0.02; }   // the sound's clock moves in jumps; steps keep time by a smooth one
      for (let i = 0; i < out.count; i++) play(out.events[i], at);
      if (t - layersAt >= 0.095 || t < layersAt) { layersAt = t; open(t); apply(t); } if (nodes > most) most = nodes;
    } catch (e) { fail(e); }
  }
  function mute(yes = !muted) { yes = !!yes; if (yes === muted) return; muted = yes; save(); if (muted) hush(); else { pressed = true; wake(); } bus?.emit?.('say', muted ? 'Sound off' : 'Sound on'); }
  function set(v) { v = Number(v); if (!num(v)) return; volume = clamp(v, 0, 1); if (master) master.gain.setTargetAtTime(loud(), A.currentTime, 0.05); save(); }

  try { const v = store?.get?.(KEY); if (typeof v?.then === 'function') v.then(read, () => {}); else read(v); } catch { /* nothing kept */ }
  if (bus?.on) offs.push(bus.on('key', (k) => { if ((typeof k === 'string' ? k : k?.code) === 'KeyN') mute(); }), bus.on('pause', (p) => { if (p) hush(); }));
  if (!lab && typeof window !== 'undefined') {
    const names = ['pointerdown', 'pointerup', 'keydown'], opt = { capture: true, passive: true }, seenIt = () => { if (document.hidden) hush(); };
    for (const n of names) window.addEventListener(n, wake, opt); document.addEventListener('visibilitychange', seenIt); window.addEventListener('pagehide', hush);
    offs.push(() => { for (const n of names) window.removeEventListener(n, wake, opt); document.removeEventListener('visibilitychange', seenIt); window.removeEventListener('pagehide', hush); });
  }
  make(); if (lab) begin();
  return {
    update, settled: () => true, mute, set, get muted() { return muted; }, get volume() { return volume; }, get layers() { return mix.out.layers; }, get nodes() { return nodes; }, get mostNodes() { return most; }, get audio() { return A; }, mix,
    dispose() { if (dead) return; hush(); dead = true; for (const f of offs) f?.(); clearTimeout(nap); const a = A; if (a && !lab) setTimeout(() => { a.close().catch(() => {}); }, FADE_S * 1000 + 100); },
  };
}

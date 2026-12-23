// The hills' shadow over the whole map, for one direction of the sun: at each point the height (m) below which a hill
// stands in the sun's way. Swept line by line away from the sun, a few lines at a time, so no frame waits for it.
// Pure sums: no DOM, no three.js. Axes of the direction are three.js's: x east, y up, z south.
export const SHADE_N = 505, SHADE_M = 8064;
// aaSun() (light.js) goes from dark to bright between 4 m below and 5 m above the stored height. Storing it 5 m lower keeps
// ground that only just catches the sun fully lit, also when the sun is low.
export const SHADE_BIAS_M = 5, NONE = -1e4;
const EARTH_M = 6.371e6;

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function toHalf(v) {                                           // a number as a 16-bit float's bits
  f32[0] = v; const b = u32[0], s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 112;
  if (e >= 31) return s | 0x7bff;                                     // too large: the largest there is
  if (e <= 0) return e < -10 ? s : s | (((b & 0x7fffff) | 0x800000) >> (14 - e));
  return Math.min(s | 0x7bff, (s | (e << 10) | ((b >>> 13) & 0x3ff)) + ((b >>> 12) & 1));
}
export function fromHalf(h) { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; return s * (e ? (1 + m / 1024) * 2 ** (e - 15) : m / 1024 * 2 ** -14); }

// heights: n x n metres, row 0 north, column 0 west, each value in the middle of its square (as the GPU reads a texture).
// outside(x, z): height of the country beyond the edge (three.js axes), or null when there is none to cast a shadow.
export function createShade(heights, { n = SHADE_N, size = SHADE_M, outside = null } = {}) {
  const cell = size / n, S = [new Float32Array(n), new Float32Array(n)], work = new Uint16Array(n * n), data = new Uint16Array(n * n).fill(toHalf(NONE)), dir = { x: 0, y: 1, z: 0 };
  let line = -1, major = 1, back = 1, k = 0, run = 0, drop = 0, floor = NONE, ux = 0, uz = 0, tan = 1, rounds = 0;
  function start(d) {
    const flat = Math.max(1e-4, Math.sqrt(d.x * d.x + d.z * d.z)), ax = Math.abs(d.x), az = Math.abs(d.z);
    dir.x = d.x; dir.y = d.y; dir.z = d.z; ux = d.x / flat; uz = d.z / flat; tan = Math.max(-0.06, d.y / flat); line = 0;
    major = az >= ax ? 1 : 0;                                         // 1: go row by row, 0: column by column
    const m = Math.max(1e-4, major ? az : ax); k = (major ? d.x : d.z) / m; back = (major ? d.z : d.x) > 0 ? 1 : -1;   // the sun's side is `back`, k squares over
    run = cell * Math.sqrt(1 + k * k); drop = run * tan;
    const e = Math.min(0, Math.atan(d.y / flat)); floor = e < 0 ? Math.min(3000, e * e / 2 * EARTH_M) : NONE;   // the sun has set down here, but not yet for the peaks
  }
  function edge(x, z) {                                               // the shadow that the country beyond throws onto the map's edge
    let v = floor; if (outside && tan < 0.7) for (let t = 90; t < 7000; t *= 1.22) { const q = outside(x + ux * t, z + uz * t) - t * tan; if (q > v) v = q; }
    return v;
  }
  function step(lines = 60) {                                         // -> true when the whole map is done
    if (line < 0) return true;
    for (let to = Math.min(n, line + lines); line < to; line++) {
      const u = back > 0 ? n - 1 - line : line, was = S[(line + 1) & 1], now = S[line & 1];
      for (let b = 0; b < n; b++) {
        const q = b + k; let v;
        if (!line || q < 0 || q > n - 1) v = major ? edge((b + 0.5) * cell - size / 2, (u + 0.5) * cell - size / 2) : edge((u + 0.5) * cell - size / 2, (b + 0.5) * cell - size / 2);
        else { const f = q >= n - 1 ? n - 2 : q | 0, t = q - f; v = was[f] * (1 - t) + was[f + 1] * t - drop; if (v < floor) v = floor; }
        const i = major ? u * n + b : b * n + u, z = heights[i];
        work[i] = toHalf(v - SHADE_BIAS_M); now[b] = v > z ? v : z;
      }
    }
    if (line < n) return false;
    data.set(work); line = -1; rounds++; return true;
  }
  return {
    n, data, dir, start, step,
    get busy() { return line >= 0; }, get rounds() { return rounds; },
    run(d) { start(d); step(n); },                                    // all at once: about 5 ms
    at(x, z) { const g = (v) => Math.min(n - 1, Math.max(0, Math.floor((v + size / 2) / cell))); return fromHalf(data[g(z) * n + g(x)]) + SHADE_BIAS_M; },
  };
}

// The land as something that throws shadows: its own heights, or the water's level where water covers it
export function shadeHeights(land, n = SHADE_N, size = SHADE_M) {
  const { W } = land, out = new Float32Array(n * n), cell = size / n;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const x = (c + 0.5) * cell - size / 2, y = size / 2 - (r + 0.5) * cell, i = Math.round((size / 2 - y) / W.step) * W.n + Math.round((x + size / 2) / W.step), b = land.base(x, y);
    out[r * n + c] = W.waterKind[i] && W.waterLevel[i] > b ? W.waterLevel[i] : b;
  }
  return out;
}

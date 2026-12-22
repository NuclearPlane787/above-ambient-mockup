// The brush's layer: height added by hand on a 32 m grid, kept in the layout as
//   "sculpt": { "cell": 32, "rows": { "118": [[col, dm, dm, …], …] } }     row 0 = north, col 0 = west, decimetres.
// Only + - * / on the way to the heights, so Node and every browser agree to the last bit.
import { SIZE_M, HALF_M } from '../constants.js';

export const CELL = 32, NODES = SIZE_M / CELL + 1;
const LIMIT_DM = 15000;

export function decodeSculpt(sculpt) {                     // -> decimetres at every node, or null when there is nothing
  if (!sculpt?.rows || sculpt.cell !== CELL) return null;
  const g = new Float32Array(NODES * NODES); let any = false;
  for (const [row, runs] of Object.entries(sculpt.rows)) {
    const r = Number(row); if (!Number.isInteger(r) || r < 0 || r >= NODES) continue;
    for (const [col, ...dm] of runs) dm.forEach((v, k) => { const c = col + k; if (v && c >= 0 && c < NODES) { g[r * NODES + c] = v; any = true; } });
  }
  return any ? g : null;
}
export function encodeSculpt(g) {                          // -> the layout's object, or null when every node is 0
  const rows = {}; let any = false;
  for (let r = 0; r < NODES; r++) {
    const runs = []; let run = null, gap = 0;
    for (let c = 0; c < NODES; c++) {
      const v = Math.round(g[r * NODES + c]);
      if (!v) { if (run && ++gap > 3) run = null; continue; }
      if (!run) runs.push(run = [c]); else while (gap--) run.push(0);
      run.push(v); gap = 0; any = true;
    }
    if (runs.length) rows[r] = runs;
  }
  return any ? { cell: CELL, rows } : null;
}
export function sculptProblem(s) {                         // why a layout file's sculpt can't be used, or null
  if (s === undefined) return null;
  if (s?.cell !== CELL || !s.rows || typeof s.rows !== 'object') return `"sculpt" needs "cell": ${CELL} and "rows".`;
  for (const [r, runs] of Object.entries(s.rows)) if (!/^\d+$/.test(r) || r >= NODES || !Array.isArray(runs) || runs.some((q) => !Array.isArray(q) || q.some((v) => !Number.isInteger(v) || Math.abs(v) > LIMIT_DM))) return `"sculpt" row ${r} is not a list of [column, decimetres, …].`;
  return null;
}

// Catmull-Rom between nodes: smooth, and exactly the stored height at each node.
const w4 = (t, w) => { const u = t * t, v = u * t; w[0] = 0.5 * (2 * u - t - v); w[1] = 0.5 * (2 - 5 * u + 3 * v); w[2] = 0.5 * (t + 4 * u - 3 * v); w[3] = 0.5 * (v - u); };
const A = new Float64Array(4), B = new Float64Array(4);
export function sculptAt(g, x, y) {                        // metres added at a point
  const fc = (x + HALF_M) / CELL, fr = (HALF_M - y) / CELL, c = Math.min(NODES - 2, Math.max(0, Math.floor(fc))), r = Math.min(NODES - 2, Math.max(0, Math.floor(fr)));
  let any = false, s = 0;
  for (let a = -1; a < 3 && !any; a++) for (let b = -1; b < 3; b++) if (g[Math.min(NODES - 1, Math.max(0, r + a)) * NODES + Math.min(NODES - 1, Math.max(0, c + b))]) { any = true; break; }
  if (!any) return 0;
  w4(fc - c, A); w4(fr - r, B);
  for (let a = 0; a < 4; a++) {
    const R = Math.min(NODES - 1, Math.max(0, r + a - 1)) * NODES; let q = 0;
    for (let b = 0; b < 4; b++) q += A[b] * g[R + Math.min(NODES - 1, Math.max(0, c + b - 1))];
    s += B[a] * q;
  }
  return s / 10;
}
export function applySculpt(h, n, step, layout) {          // adds the layer to h; no layer, no change
  const g = decodeSculpt(layout.sculpt); if (!g) return;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const d = sculptAt(g, c * step - HALF_M, HALF_M - r * step); if (d) h[r * n + c] += d; }
}

// ---- the brush. ground(x, y) gives the height shown now, with the stroke so far; amount grows with strength and time.
export const MODES = ['raise', 'lower', 'smooth', 'flatten'];
export function dab(g, { mode, x, y, radius, amount, level, ground }) {
  const c0 = Math.max(0, Math.ceil((x - radius + HALF_M) / CELL)), c1 = Math.min(NODES - 1, Math.floor((x + radius + HALF_M) / CELL)), r0 = Math.max(0, Math.ceil((HALF_M - y - radius) / CELL)), r1 = Math.min(NODES - 1, Math.floor((HALF_M - y + radius) / CELL));
  const next = [];
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const nx = c * CELL - HALF_M, ny = HALF_M - r * CELL, q = 1 - ((nx - x) * (nx - x) + (ny - y) * (ny - y)) / (radius * radius); if (q <= 0) continue;
    const w = q * q; let d;
    if (mode === 'raise' || mode === 'lower') d = (mode === 'raise' ? 30 : -30) * amount * w;
    else {
      const here = ground(nx, ny), far = CELL * 2;
      const to = mode === 'flatten' ? level : (ground(nx - far, ny) + ground(nx + far, ny) + ground(nx, ny - far) + ground(nx, ny + far) + 2 * (ground(nx - CELL, ny) + ground(nx + CELL, ny) + ground(nx, ny - CELL) + ground(nx, ny + CELL))) / 12;
      d = (to - here) * Math.min(1, 4 * amount * w);
    }
    next.push([r * NODES + c, d * 10]);
  }
  for (const [i, d] of next) g[i] = Math.max(-LIMIT_DM, Math.min(LIMIT_DM, g[i] + d));
  return { x0: c0 * CELL - HALF_M - 2 * CELL, x1: c1 * CELL - HALF_M + 2 * CELL, y0: HALF_M - r1 * CELL - 2 * CELL, y1: HALF_M - r0 * CELL + 2 * CELL };   // the ground it touched
}

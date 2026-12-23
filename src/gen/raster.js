// Drawing lines and polygons into a square height grid (row 0 = north, column 0 = west).
import { HALF_M } from '../constants.js';

// cb(index, x, y) for each grid point inside the polygon
export function fillPolygon(poly, n, step, cb) {
  let y0 = Infinity, y1 = -Infinity;
  for (const p of poly) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  const r0 = Math.max(0, Math.ceil((HALF_M - y1) / step)), r1 = Math.min(n - 1, Math.floor((HALF_M - y0) / step));
  for (let r = r0; r <= r1; r++) {
    const y = HALF_M - r * step, xs = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y)) xs.push((b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]);
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] + HALF_M) / step)), c1 = Math.min(n - 1, Math.floor((xs[k + 1] + HALF_M) / step));
      for (let c = c0; c <= c1; c++) cb(r * n + c, c * step - HALF_M, y);
    }
  }
}
// For each grid point within `reach` of the line: cb(index, distance, z, x, y, side, z2, px, py). z and z2 are columns 2 and 3
// at the nearest point (px, py); side is +1 to the left of the line's direction.
export function stampLine(pts, reach, n, step, cb, closed = false) {
  const best = new Map(), m = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const c0 = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - reach + HALF_M) / step)), c1 = Math.min(n - 1, Math.floor((Math.max(a[0], b[0]) + reach + HALF_M) / step));
    const r0 = Math.max(0, Math.ceil((HALF_M - Math.max(a[1], b[1]) - reach) / step)), r1 = Math.min(n - 1, Math.floor((HALF_M - Math.min(a[1], b[1]) + reach) / step));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const x = c * step - HALF_M, y = HALF_M - r * step;
      let t = l2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - a[0] - t * dx, ey = y - a[1] - t * dy, d2 = ex * ex + ey * ey;
      if (d2 > reach * reach) continue;
      const k = r * n + c, old = best.get(k);
      if (old && old[0] <= d2) continue;
      best.set(k, [d2, a[2] + (b[2] - a[2]) * t, x, y, dx * (y - a[1]) - dy * (x - a[0]) >= 0 ? 1 : -1, a[3] + (b[3] - a[3]) * t, a[0] + t * dx, a[1] + t * dy]);
    }
  }
  for (const [k, v] of best) cb(k, Math.sqrt(v[0]), v[1], v[2], v[3], v[4], v[5], v[6], v[7]);
}
// Distance in metres from every point to the nearest point where mask is 0 (exact, Felzenszwalb and Huttenlocher).
export function distanceInside(mask, n, step) {
  const INF = 1e12, f = new Float64Array(n * n), g = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), out = new Float32Array(n * n);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] ? INF : 0;
  const pass = (off, stride) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 0; q < n; q++) g[q] = f[off + q * stride];
    for (let q = 1; q < n; q++) {
      let s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (k > 0 && s <= z[k]) { k--; s = ((g[q] + q * q) - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      if (s <= z[k]) { v[k] = q; } else { k++; v[k] = q; z[k] = s; }
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const d = q - v[k]; f[off + q * stride] = d * d + g[v[k]]; }
  };
  for (let c = 0; c < n; c++) pass(c, n);
  for (let r = 0; r < n; r++) pass(r * n, 1);
  for (let i = 0; i < f.length; i++) { const d = Math.sqrt(f[i]) * step; out[i] = d < 1e5 ? d : 1e5; }
  return out;
}

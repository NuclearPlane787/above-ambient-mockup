// Plane geometry shared by the generator, the checks and the planner. x east, y north, metres.
// Only + - * / and sqrt where a result feeds the heights, so every engine gives the same bits.

export const dist = (ax, ay, bx, by) => Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));

export function inPolygon(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
// Nearest point of a polyline: { d, i, t, x, y, side } (side > 0 when (x, y) is left of the line's direction).
export function nearestOnLine(pts, x, y, closed = false) {
  let best = { d: Infinity, i: 0, t: 0, x: 0, y: 0, side: 0 };
  const m = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    let t = l2 ? ((x - a[0]) * dx + (y - a[1]) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a[0] + t * dx, py = a[1] + t * dy, d = dist(x, y, px, py);
    if (d < best.d) best = { d, i, t, x: px, y: py, side: dx * (y - a[1]) - dy * (x - a[0]) };
  }
  return best;
}
export const polygonDistance = (poly, x, y) => inPolygon(poly, x, y) ? 0 : nearestOnLine(poly, x, y, true).d;
// The outline of a line with a width: down one side and back up the other. A point's fourth number is its own width.
export function banks(pts, width) {
  const left = [], right = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], k = (p[3] ?? width) / 2 / (Math.sqrt(dx * dx + dy * dy) || 1);
    left.push([p[0] - dy * k, p[1] + dx * k]); right.push([p[0] + dy * k, p[1] - dx * k]);
  });
  return [...left, ...right.reverse()];
}
export function lineLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  return s;
}
export function centroid(poly) {
  let x = 0, y = 0; for (const p of poly) { x += p[0]; y += p[1]; }
  return [x / poly.length, y / poly.length];
}
// Catmull-Rom through the points (any number of columns: x, y, z...), about `step` m apart.
export function spline(pts, step = 16, closed = false) {
  const n = pts.length; if (n < 3) return resample(pts, step, closed);
  const out = [], k = pts[0].length, at = (i) => closed ? pts[(i + n) % n] : pts[i < 0 ? 0 : i >= n ? n - 1 : i];
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const q = Math.max(1, Math.ceil(dist(p1[0], p1[1], p2[0], p2[1]) / step));
    for (let j = 0; j < q; j++) {
      const t = j / q, t2 = t * t, t3 = t2 * t, r = [];
      for (let c = 0; c < k; c++) {
        // z (column 2) goes straight from point to point, so a downhill line stays downhill
        r.push(c === 2 ? p1[2] + (p2[2] - p1[2]) * t
          : 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3));
      }
      out.push(r);
    }
  }
  if (!closed) out.push(pts[n - 1].slice());
  return out;
}
export function resample(pts, step, closed = false) {
  const out = [], m = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], q = Math.max(1, Math.ceil(dist(a[0], a[1], b[0], b[1]) / step));
    for (let j = 0; j < q; j++) out.push(a.map((v, c) => v + (b[c] - v) * j / q));
  }
  if (!closed && pts.length) out.push(pts[pts.length - 1].slice());
  return out;
}
// A track through corner points: straights joined by arcs of `radius` (smaller where a corner has no room for it; the
// rail check then reports it). Points about `step` m apart. Arcs are cut by repeated chord bisection: no trig.
export function track(pts, radius = 200, step = 12) {
  if (pts.length < 3) return resample(pts.map((p) => [p[0], p[1]]), step);
  const out = [[pts[0][0], pts[0][1]]];
  const push = (p) => { const q = out[out.length - 1]; if (dist(q[0], q[1], p[0], p[1]) > 0.5) out.push(p); };
  const line = (p) => { for (const q of resample([out[out.length - 1], p], step).slice(1)) push(q); };
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const la = dist(a[0], a[1], b[0], b[1]), lc = dist(c[0], c[1], b[0], b[1]);
    if (la < 1 || lc < 1) continue;
    const ux = (a[0] - b[0]) / la, uy = (a[1] - b[1]) / la, vx = (c[0] - b[0]) / lc, vy = (c[1] - b[1]) / lc;
    const cos = ux * vx + uy * vy;                         // angle between the two legs at the corner
    if (cos < -0.9999) { line([b[0], b[1]]); continue; }
    const tanHalf = Math.sqrt((1 - cos) / (1 + cos) || 0); // tan(half the inside angle)
    const room = Math.min(i === 1 ? la : la / 2, i === pts.length - 2 ? lc : lc / 2);
    const back = Math.min(radius / (tanHalf || 1e-9), room), r = back * tanHalf;
    const p = [b[0] + ux * back, b[1] + uy * back], q = [b[0] + vx * back, b[1] + vy * back];
    const hx = ux + vx, hy = uy + vy, hl = Math.sqrt(hx * hx + hy * hy) || 1, cd = Math.sqrt(back * back + r * r);
    const ox = b[0] + hx / hl * cd, oy = b[1] + hy / hl * cd;
    line(p);
    const arc = (s, e, n) => {
      if (n === 0 || dist(s[0], s[1], e[0], e[1]) <= step) return [e];
      const mx = (s[0] + e[0]) / 2 - ox, my = (s[1] + e[1]) / 2 - oy, ml = Math.sqrt(mx * mx + my * my) || 1;
      const m = [ox + mx / ml * r, oy + my / ml * r];
      return [...arc(s, m, n - 1), ...arc(m, e, n - 1)];
    };
    for (const s of arc(p, q, 8)) push(s);
  }
  line([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  return out;
}
// Corner points of a site's flat rectangle. heading_deg: compass heading of the first side (default 90, along east).
export function siteFrame(site) {
  const a = ((site.heading_deg ?? 90) * Math.PI) / 180;
  // rounded, so the last digits of an engine's trig never reach the heights
  const ux = Math.round(Math.sin(a) * 1e9) / 1e9, uy = Math.round(Math.cos(a) * 1e9) / 1e9;
  return { ux, uy, vx: -uy, vy: ux, hl: (site.flat_m?.[0] ?? 100) / 2, hw: (site.flat_m?.[1] ?? 100) / 2 };
}
export function siteCorners(site) {
  const f = siteFrame(site);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => [site.x + f.ux * f.hl * s + f.vx * f.hw * t, site.y + f.uy * f.hl * s + f.vy * f.hw * t]);
}
// Distance outside a site's rectangle (0 inside).
export function siteDistance(site, x, y, f = siteFrame(site)) {
  const dx = x - site.x, dy = y - site.y;
  const a = Math.abs(dx * f.ux + dy * f.uy) - f.hl, b = Math.abs(dx * f.vx + dy * f.vy) - f.hw;
  const p = a > 0 ? a : 0, q = b > 0 ? b : 0;
  return Math.sqrt(p * p + q * q);
}

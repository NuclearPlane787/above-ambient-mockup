// Landforms with a shape of their own, put on after the water has carved: real cliffs, craters, lava flows, horns, fins of
// rock, whalebacks, dunes and terraces. Only + - * / and sqrt, so Node and every browser agree to the last bit.
import { HALF_M } from '../constants.js';
import { noise2, fbm, ridged, hashText } from './noise.js';
import { stampLine, fillPolygon, distanceInside } from './raster.js';
import { spline, dist } from '../geometry.js';

const smooth = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

// A drawn cliff as rock: buttresses and gullies that run down the wall, three steps of uneven height with sloping ledges
// between them, a notched rim, and fans of fallen rock below the gullies. cliff.wall = { butt: metres the wall steps in and
// out, fan: how much rubble (0..1), notch: how deep the gullies cut the rim (share of the height) }
export function walls(h, g, n, step, seed) {
  const keep = new Uint8Array(n * n);                                                    // railway shelves near a wall stay as drawn
  if (g.cliffs.some((c) => c.wall)) for (const v of g.valleys) if (!v.path && !v.loose) stampLine(v.line, (v.floor ?? 40) + 16, n, step, (i, d) => { keep[i] = d < (v.floor ?? 40) + 4 ? 2 : 1; });
  for (const c of g.cliffs) {
    const o = c.wall; if (!o) continue;
    const B = o.butt ?? 30, F = o.fan ?? 0.8, N = o.notch ?? 0.2, tall = c.line.reduce((m, p) => Math.max(m, p[2] - p[3]), 0), S = seed + hashText(o.like ?? 'wall') % 97;
    const reach = Math.min(300, 80 + B * 1.5 + tall * 0.3 * F / 0.6), out = new Map();
    stampLine(c.line, reach, n, step, (i, d, top, x, y, side, foot, px, py) => {
      const H = top - foot; if (H < 2 || keep[i] === 2) return;
      // along the wall: long bays and buttresses, short ribs, thin flutes; all of them die out where the rubble begins
      const away = side < 0 ? smooth((d - 24) / 46) : smooth((d - 60) / 50), lx = px + (x - px) * away, ly = py + (y - py) * away, k = Math.min(1, H / 90), a = noise2(lx / 165, ly / 165, S + 1), b = noise2(px / 64, py / 64, S + 2), gully = smooth((a * 0.9 + 0.1) / 0.75);
      const f = noise2(px / 24 * (1 - away) + x / 40 * away, py / 24 * (1 - away) + y / 40 * away, S + 3) * (1 - 0.8 * away), bays = k * B * 0.95 * a, sd = d * side - bays - k * (B * 0.5 * b + 5 * f + 2.5 * noise2(x / 13, y / 13, S + 4)) * (1 - away);
      const s1 = 0.3 + 0.15 * noise2(px / 230, py / 230, S + 5), s2 = 0.36 + 0.14 * noise2(px / 190, py / 190, S + 6), g1 = (27 + 17 * noise2(px / 120, py / 120, S + 7)) * k, g3 = (29 + 20 * noise2(px / 140, py / 140, S + 8)) * k, q = step * 2.1;
      const riser = (z) => smooth(z / q * 0.5 + 0.5), steps = s1 * riser(sd + g1) + s2 * riser(sd) + (1 - s1 - s2) * riser(sd - g3), t = 0.86 * steps + 0.14 * smooth((sd + g1 + q) / (g1 + g3 + 2 * q));
      const here = h[i], out0 = side < 0 ? foot + (here - foot) * smooth((d - 18) / 30) : foot, in0 = side > 0 ? top + (here - top) * smooth((d - 18) / 30) : top;
      // fallen rock: a cone below each bay, hummocky, a little steeper at the top than at its toe, and gone at the end of the reach
      const falls = side < 0 ? (foot - h[i]) / Math.max(d, 50) : 0, m = -(d * side - bays) - g1 + 4, Z = H * F * (0.06 + 0.26 * gully) * smooth(1 - falls / 0.5), tal = foot + Z - (m > 0 ? 0.66 * m - 0.0004 * m * m : 0) + 2.6 * fbm(x / 30, y / 30, S + 9, 2) * smooth(m / 30) - smooth((d - reach + 50) / 50) * 400;
      const lo = side < 0 && d > 46 ? (out0 > tal ? out0 : tal) : (foot > tal ? Math.max(foot, out0 < foot ? out0 : foot) : tal), hi = in0 - N * H * gully * smooth(1 - (sd - g3) / 75), v = lo + (hi - lo) * t;
      out.set(i, keep[i] ? here + (v - here) * 0.5 : v);
    });
    for (const [i, v] of out) h[i] = v;
  }
}
// Paths drawn across those walls stay: their floors are put back, uneven, with banks that lean into the rubble.
export function paths(h, g, C, n, step, seed) {
  for (const v of g.valleys) if (v.path) stampLine(v.line, (v.floor ?? 24) + 46, n, step, (i, d, z, x, y) => {
    const w = (v.floor ?? 24) * (0.62 + 0.5 * noise2(x / 85, y / 85, seed + 301)), t = smooth((d - w) / 44), a = z + 1.6 * fbm(x / 30, y / 30, seed + 302, 2) + d * 0.03; h[i] = a + (h[i] - a) * t;
  });
}

const FORMS = {
  // Gullies down a cone: { x, y, r, depth, calm: [[east, north, share], ...] where young ground has none yet }
  gullies(h, f, n, step, s, each) {
    each(f.r, (i, x, y) => {
      const dx = x - f.x, dy = y - f.y, d = Math.sqrt(dx * dx + dy * dy) || 1, t = d / f.r; if (t >= 1 || t < 0.12) return;
      const ux = dx / d + 0.16 * fbm(x / 420, y / 420, s, 2), uy = dy / d + 0.16 * fbm(x / 420, y / 420, s + 1, 2), where = smooth((t - 0.14) / 0.3) * smooth((1 - t) / 0.42);
      let calm = 1; for (const [a, b, k] of f.calm ?? []) calm *= 1 - k * smooth((dx / d * a + dy / d * b - 0.55) / 0.4);
      const big = ridged(ux * 2.3 + 11, uy * 2.3 + 11, s + 2, 2), small = ridged(ux * 6.4 + 31, uy * 6.4 + 31, s + 3, 2), cut = 0.75 * smooth((big - 0.5) / 0.45) + 0.4 * smooth((small - 0.5) / 0.45) * (0.4 + 0.6 * smooth(t * 1.8));
      h[i] -= f.depth * cut * where * calm * (0.75 + 0.5 * noise2(x / 210, y / 210, s + 4)) - 7 * fbm(x / 60, y / 60, s + 5, 3) * where;
    });
  },
  // A crater with a ragged rim, broken open on one side: { x, y, r, depth, floor, lift, breach: [east, north, half width] }
  crater(h, f, n, step, s, each) {
    const [bx, by, bw] = f.breach ?? [0, 0, 0], R = f.r; let m = 0, k = 0;
    each(R + step * 2, (i, x, y) => { const d = dist(x, y, f.x, f.y); if (Math.abs(d - R) < step) { m += h[i]; k++; } });
    const rim = k ? m / k : 0, floor = rim - (f.depth ?? 120);                             // the rim keeps to the ground the water has left
    each(R * 2.5, (i, x, y) => {
      const dx = x - f.x, dy = y - f.y, d = Math.sqrt(dx * dx + dy * dy) || 1, w = 1 + 0.2 * noise2(x / 130, y / 130, s) + 0.07 * noise2(x / 34, y / 34, s + 1), t = d / (R * w), along = (dx * bx + dy * by) / d;
      const lift = (f.lift ?? 40) * (0.5 - 0.7 * along) * (0.75 + 0.6 * noise2(dx / d * 2.2 + 7, dy / d * 2.2 + 7, s + 2)) + 14 * fbm(x / 55, y / 55, s + 3, 2);          // the side across from the breach stands highest
      const wall = rim + lift; let z = h[i];
      if (t < 2.4) { const outer = wall - (t - 1) * R * w * 1.35; if (t >= 1) z = z > outer ? z : outer; else { const u = smooth((t - 0.42) / 0.5); z = floor + 10 * fbm(x / 60, y / 60, s + 4, 2) + (wall - floor) * (0.35 * smooth((t - 0.3) / 0.35) + 0.65 * u * u); } }
      if (bw && along > 0) { const off = Math.abs(dx * by - dy * bx + 34 * noise2(x / 150, y / 150, s + 6)), far = dx * bx + dy * by, z0 = floor + 4 - Math.max(0, far - R * 0.35) * (f.fall ?? 0.55) + 7 * fbm(x / 40, y / 40, s + 7, 2), W = bw * (0.75 + 0.6 * far / R + 0.45 * noise2(x / 80, y / 80, s + 5)), open = smooth((W - off) / (W * 0.7)) * smooth((R * 1.85 - far) / (R * 0.8)); if (z > z0) z += (z0 - z) * open; }
      h[i] = z;
    });
  },
  // Lava (or an old landslide): a tongue that lies on the ground along `points` [x, y, half width, thickness], steep at its edges
  flow(h, f, n, step, s) {
    stampLine(flowLine(f), Math.max(...f.points.map((p) => p[2])) * 1.5, n, step, (i, d, w, x, y, side, thick) => {
      const u = d / flowWidth(w, x, y, s), t = smooth((1 - u) * 3.2); if (t <= 0) return;
      const levee = 0.28 * smooth(1 - Math.abs(u - 0.74) / 0.2), rough = (f.rough ?? 3) * (ridged(x / 44, y / 44, s + 3, 3) - 0.45) + (f.rough ?? 3) * 0.6 * noise2(x / 13, y / 13, s + 4);
      h[i] += (thick * (0.86 + levee) + rough) * t;
    });
  },
  // Ice-smoothed rock: a long gentle back, steep at its lee end. dir: the way the ice went. { r: half length, w: half width, height }
  whale(h, f, n, step, s, each) {
    const [ux, uy] = f.dir, a = f.r, b = f.w;
    each(a * 1.15, (i, x, y) => {
      const w = f.wobble ?? 0.1, dx = x - f.x + a * w * noise2(x / (a * 0.5), y / (a * 0.5), s + 5), dy = y - f.y + a * w * noise2(x / (a * 0.5), y / (a * 0.5), s + 6);
      const p = dx * ux + dy * uy, q = dx * -uy + dy * ux + b * 0.14 * noise2(x / 150, y / 150, s), u = p > 0 ? p / (a * 0.42) : p / a, v = q / (b * (1 + 0.12 * noise2(x / 90, y / 90, s + 1))), t = u * u + v * v; if (t >= 1) return;
      const lee = p > 0 ? 6 * (ridged(x / 26, y / 26, s + 2, 2) - 0.4) * smooth(u * 2) : 0; const z = f.height * (1 - t) * (1.25 - 0.25 * (1 - t)) * (1 + w * 1.6 * noise2(x / (a * 0.6), y / (a * 0.6), s + 7)) + 3.5 * fbm(x / 45, y / 45, s + 3, 2) * smooth((1 - t) * 3) + lee; h[i] = f.base == null ? h[i] + z : Math.max(h[i], f.base + z);
    });
  },
  // A stack: a column the sea or the wind has left, sheer all round, its top broken into steps. { r, height, base, lean: [east, north] }
  stack(h, f, n, step, s, each) {
    const base = f.base ?? 0, [ax, ay] = f.lean ?? [0.3, 0.2];
    each(f.r * 1.7, (i, x, y) => {
      const dx = (x - f.x) / (f.stretch ?? 1), dy = y - f.y, d = Math.sqrt(dx * dx + dy * dy), t = d / (f.r * (1 + 0.3 * noise2(x / (f.r * 0.9), y / (f.r * 0.9), s) + 0.12 * noise2(x / 11, y / 11, s + 1)));
      const v = (dx * ax + dy * ay) / (f.r * Math.sqrt(ax * ax + ay * ay)) + 0.35 * noise2(x / (f.r * 0.7), y / (f.r * 0.7), s + 2), top = f.height * (0.7 + 0.17 * smooth(v * f.r / 7 + 1.4) + 0.13 * smooth(v * f.r / 6 - 1.2) + 0.035 * noise2(x / 9, y / 9, s + 4)), z = t < 1 ? top * (0.3 * smooth((1 - t) * 9) + 0.7 * smooth((1 - t) * 3.4 - 0.25)) : -12 * smooth((t - 1) * 2);          // rubble round its foot, then the bed
      if (t < 1.35 && base + z > h[i]) h[i] = base + z;
    });
  },
  // A pointed peak with flat faces and sharp edges: faces [[east, north, steepness], ...], each the way a face looks; chip: a broken top
  horn(h, f, n, step, s, each) {
    each(f.r, (i, x, y) => {
      const w = Math.min(14, f.r * 0.07), dx = x - f.x + w * noise2(x / (w * 5), y / (w * 5), s), dy = y - f.y + w * noise2(x / (w * 5), y / (w * 5), s + 1); let m = 0; for (const [a, b, k] of f.faces) { const v = (dx * a + dy * b) * k; if (v > m) m = v; }
      { const e = Math.sqrt((x - f.x) * (x - f.x) + (y - f.y) * (y - f.y)) / f.r - 0.6 + 0.1 * noise2(x / 60, y / 60, s + 5); if (e > 0) m += 8 * f.r * e * e; }     // its foot dives into the ground before the horn's square ends
      if (f.chip) { const v = (f.chip[2] + dx * f.chip[0] + dy * f.chip[1]) * (1 + 0.25 * noise2(x / 17, y / 17, s + 4)); if (v > m) m = v; }     // a piece broken off the top: [east, north, metres missing at the middle]
      const z = f.top - m + w * (2.2 * (ridged(x / (w * 5.5), y / (w * 5.5), s + 2, 3) - 0.5) + 0.7 * noise2(x / 13, y / 13, s + 3)) * smooth(m / (w * 3)); if (z > h[i]) h[i] = z;
    });
  },
  // A slab of tilted rock along `points` [x, y, crest above the ground]: sheer to the left of the line, a slope to the right
  fin(h, f, n, step, s) {
    const top = Math.max(...f.points.map((p) => p[2])), src = new Map(), face = f.face ?? 3.4, dip = f.dip ?? 0.95, base = f.base;
    stampLine(spline(f.points.map((p) => [p[0], p[1], p[2], p[3] ?? 0]), 12), top / dip + 20, n, step, (i, d, z, x, y, side, _, px, py) => {
      const crest = z * (0.95 + 0.09 * noise2(px / 95, py / 95, s) + 0.05 * noise2(px / 26, py / 26, s + 1)), e = d + 4 * noise2(x / 24, y / 24, s + 2), v = crest - (side > 0 ? e * face : e * dip * (0.9 + 0.25 * noise2(x / 60, y / 60, s + 3))); if (v > 0) src.set(i, v);
    });
    for (const [i, v] of src) h[i] = base != null ? Math.max(h[i], base + v) : h[i] + v;
  },
};
export const flowLine = (f) => spline(f.points.map((p) => [p[0], p[1], p[2], p[3]]), 14);
export const flowWidth = (w, x, y, s) => w * (1 + 0.32 * noise2(x / 130, y / 130, s + 1) + 0.12 * noise2(x / 38, y / 38, s + 2));

export function landforms(h, L, n, step) {
  const seed = (L.seed || 1) * 1000;
  for (const f of L.features || []) {
    const make = FORMS[f.kind]; if (!make) continue;
    make(h, f, n, step, seed + hashText(f.id || f.kind) % 9973, (R, cb) => {
      const c0 = Math.max(0, Math.ceil((f.x - R + HALF_M) / step)), c1 = Math.min(n - 1, Math.floor((f.x + R + HALF_M) / step)), r0 = Math.max(0, Math.ceil((HALF_M - f.y - R) / step)), r1 = Math.min(n - 1, Math.floor((HALF_M - f.y + R) / step));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cb(r * n + c, c * step - HALF_M, HALF_M - r * step);
    });
  }
}
// What a stretch of low country is made of, small enough to walk over: area.texture = { kind, h: metres, l: metres from crest to
// crest, dir: [east, north] the way the crests march }
export function textures(h, L, C, n, step) {
  const seed = (L.seed || 1) * 1000;
  for (const a of L.areas || []) {
    if (!a.texture || !(a.polygon?.length > 2)) continue;
    // a square window round the area, so the distances to its edge are cheap
    const X = a.polygon.map((p) => p[0]), Y = a.polygon.map((p) => p[1]), c0 = Math.max(0, Math.floor((Math.min(...X) + HALF_M) / step) - 1), r0 = Math.max(0, Math.floor((HALF_M - Math.max(...Y)) / step) - 1);
    const m = Math.min(n - Math.min(c0, r0), Math.ceil(Math.max(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)) / step) + 4), mask = new Uint8Array(m * m);
    fillPolygon(a.polygon, n, step, (i) => { const r = ((i / n) | 0) - r0, c = i % n - c0; if (r < m && c < m) mask[r * m + c] = 1; }); const d = distanceInside(mask, m, step);
    for (const o of [].concat(a.texture)) { const s = seed + hashText(a.id + o.kind) % 9973, [ux, uy] = o.dir ?? [1, 0], l = o.l ?? 90;
    for (let q = 0; q < mask.length; q++) {
      const row = ((q / m) | 0) + r0, col = q % m + c0, i = row * n + col; if (!mask[q] || row >= n || col >= n || C.pin[i] === 1) continue;
      const x = col * step - HALF_M, y = HALF_M - row * step, edge = smooth(d[q] / (o.fade ?? 110)); let v = 0;
      if (o.kind === 'dunes' || o.kind === 'ridges') {             // dunes lean over; beach ridges are even and lie close together
        const p = (x * ux + y * uy) / l + (o.kind === 'dunes' ? 1.1 : 0.55) * noise2(x / (l * 4.5), y / (l * 4.5), s) + 0.16 * noise2(x / (l * 0.9), y / (l * 0.9), s + 1), t = p - Math.floor(p);
        v = o.kind === 'dunes' ? (t < 0.68 ? smooth(t / 0.68) : 1 - smooth((t - 0.68) / 0.32)) : smooth(1 - Math.abs(t - 0.5) * 2); v = (v - 0.35) * (0.35 + 0.65 * smooth(0.55 + 0.9 * noise2(x / (l * 3.4), y / (l * 3.4), s + 2)));
      } else if (o.kind === 'hummocks') v = Math.max(0, fbm(x / l, y / l, s, 3) + 0.12) * 1.5 + 0.12 * noise2(x / 15, y / 15, s + 4);
      else if (o.kind === 'channels') v = -smooth((ridged(x / l, y / l, s, 2) - (o.cut ?? 0.74)) * 7);                                            // old creeks
      else if (o.kind === 'terraces') { const T = o.l, H = h[i] + 5 * noise2(x / 420, y / 420, s), z = H / T + 0.55 * noise2(H / (T * 1.9), 7.5, s + 3), k = Math.floor(z), u = z - k; h[i] += (k + smooth(smooth(u)) - z) * T * (o.h ?? 0.8) * (0.35 + 0.65 * smooth(0.5 + noise2(H / (T * 2.7), 3.5, s + 4))) * edge; continue; }     // old shorelines: some bold, some faint, never at even steps
      h[i] += o.h * v * edge;
    } }
  }
}

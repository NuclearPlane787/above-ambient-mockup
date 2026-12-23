// The formations that are part of the land itself: the Sleeper, the Bear, the Great Dune and the White Steps are nothing but height; the
// Stopper, the Blade and the Island are meshes (SHAPES, as in every other shapes file) on ground made ready for them; the Cleft and the Giant Steps are meshes on the land as it is.
// Axes as in kit.js: u to the right, v to the back, the front looks along -v; yaw_deg is the compass bearing it looks to. Metres.
// What reaches the heights uses only + - * / and sqrt, so Node and every browser agree to the last bit.
import { fbm, noise2, hash } from '../gen/noise.js';
import { distanceInside } from '../gen/raster.js';
import { siteDistance, nearestOnLine } from '../geometry.js';
import { HALF_M } from '../constants.js';
import { ROCK, LOOK, buildShape, block, chunk, rough, union, cut, both, smax, st, mix, mix3, clamp, n3, RAD } from './kit.js';

// ---- hills ----
// Every point of a spine [[u, v, top], ...] throws a cone, its tip rounded over r metres; the hill is whatever stands highest. So nothing on it is steeper than `slope`
const beads = (spine) => { const P = []; spine.forEach((a, i) => { const b = spine[i + 1]; if (!b) { P.push(a); return; } const m = Math.max(1, Math.ceil(Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])) / 2.5)); for (let j = 0; j < m; j++) P.push(a.map((q, c) => q + (b[c] - q) * j / m)); }); return P; };      // a spine as points 2.5 m apart
function hill(spine, slope, r) {
  const P = beads(spine); return (u, v) => { let z = -1e9; for (const p of P) { const a = u - p[0], b = v - p[1], e = p[2] - slope * (Math.sqrt(a * a + b * b + r * r) - r); if (e > z) z = e; } return z; };
}
const twin = (spine) => [spine, spine.map(([u, v, z]) => [u, -v, z])];                                    // the same on both sides
// Hills grown together over k metres, a little uneven, with a soft foot: exactly 0 outside it
const figure = (hills, { k = 4, uneven = 0, seed = 1 } = {}) => (u, v) => { let z = -1e9; for (const f of hills) z = z < -1e8 ? f(u, v) : smax(z, f(u, v), k); if (z <= -6) return 0; z = smax(z, 0, 6); return uneven ? z + uneven * fbm(u / 26, v / 26, seed, 2) * st(1, 12, z) : z; };

// ---- figures ----
// A round knob: a ball's top as wide as R, with steep sides under it
const knob = (u0, v0, top, R, steep) => (u, v) => { const d = Math.sqrt((u - u0) * (u - u0) + (v - v0) * (v - v0)); return top - (d < R ? 0.5 * d * d / R : 0.5 * R + steep * (d - R)); };
// Somebody asleep on their back. The face is what you know it by, two fifths of the whole length: brow, nose, lips and chin against the sky, then the gap of the throat.
// The knees are drawn up and apart, so that from the feet or the head the nose stands between two knees
const sleeper = figure([
  hill([[-73, 0, 23], [-58, 0, 42.5], [-55, 0, 39], [-51, 0, 23]], 2.7, 2.2),                                                  // the nose, the one sharp thing in the face
  knob(-87, 0, 31.5, 13, 3), knob(-43, 0, 28.5, 5, 3.4), knob(-26, 0, 32.5, 8, 3.2),                                           // the brow, the lips, the chin
  hill([[-84, 0, 18], [-34, 0, 17]], 1.5, 10),                                                                                 // the head under it
  hill([[8, 0, 20], [22, 0, 20], [34, 0, 16]], 1.05, 14), ...twin([[0, 31, 13], [28, 34, 9]]).map((l) => hill(l, 1.1, 5)),     // the chest and the belly, the arms beside them
  hill([[42, -18, 12], [66, -28, 32], [81, -26, 8]], 1.9, 4), hill([[42, 18, 12], [63, 28, 26], [78, 26, 8]], 1.9, 4),         // the knees, one higher than the other
  ...[-1, 1].map((k) => knob(94, 21 * k, 17, 5, 2.6)),                                                                         // the feet, toes up
], { k: 2, uneven: 0.8, seed: 611 });
// A bear that lies and looks out to sea: the head is up, round, with two round ears, on a neck lower than itself; the muzzle ends in a sheer drop over the paws
const bear = figure([
  hill([[-90, 0, 20], [-70, 0, 27], [-42, 0, 30.5], [-18, 0, 29], [0, 0, 21]], 1.25, 18), hill([[2, 0, 17], [30, 0, 18]], 1.5, 8),      // one long back, higher over the shoulders, and a neck lower than both
  knob(50, 0, 43.5, 20, 3.2), ...[-1, 1].map((k) => knob(47, 18.5 * k, 51, 7.5, 4.5)),                                         // the skull, two round ears
  hill([[72, 0, 29], [92, 0, 27]], 3.6, 7),                                                                                    // the muzzle
  ...twin([[52, 27, 13], [113, 24, 9]]).map((l) => hill(l, 1.4, 6)),                                                           // the forelegs, stretched out in front
  ...twin([[-78, 32, 20], [-56, 36, 18]]).map((l) => hill(l, 1.25, 9)), ...twin([[-50, 45, 9], [-22, 47, 7]]).map((l) => hill(l, 1.2, 4)),     // the haunches, the hind feet
], { k: 2.5, uneven: 0.8, seed: 617 });
// One dune with three points round a bowl that the sea wind has blown out. The crest bends like an S; along it you climb gently to each point, and past it the sand is cut
// off, steep as the marram's roots hold it: three waves running after one another. They stand in a triangle, so there is no side from which it's one hill
const CREST = [[-132, 44, 1], [-120, 30, 6.5], [-104, 12, 15], [-88, -6, 24.5], [-72, -22, 34.8], [-58, -34, 44], [-53, -26, 26], [-42, -6, 15], [-28, 16, 10], [-8, 40, 16.5], [8, 53, 26], [24, 60, 35.5],
  [31, 55, 21], [44, 41, 11], [58, 20, 7], [70, -6, 12], [80, -28, 19.5], [90, -46, 29], [97, -56, 17], [110, -72, 8], [126, -88, 2]], LEE = [[0.78, 0.63], [0.41, -0.91], [-0.89, 0.45]];      // LEE: where each point is cut off
const CREST_AT = beads(CREST.map((p, i) => [...p, ...LEE[i < 9 ? 0 : i < 15 ? 1 : 2]]));
function dune(u, v) {
  let z = -1e9; for (const [pu, pv, top, a, b] of CREST_AT) { const x = u - pu, y = v - pv, d = Math.sqrt(x * x + y * y + 1.4) - 1.2, fall = d < 65 ? d - 0.0046 * d * d : 45.565 + 0.402 * (d - 65), e = top - fall * (1 + 1.3 * st(-0.1, 0.6, (x * a + y * b) / (d + 1.2))); if (e > z) z = e; }
  const x = u - 18, y = v + 10, floor = 4.6 - 0.12 * Math.max(0, Math.sqrt(x * x + y * y) - 50); if (floor > z) z = floor;      // the bowl's floor is sand too: no tree stands in it
  return z <= -4 ? 0 : smax(z, 0, 4);
}

// ---- steps ---- (w: metres up the slope from the foot of the first; gives the height above that foot, NONE where there is no step)
const NONE = -1e9;
// White terraces, spread like a fan below a spring: round lobes with a raised rim, a basin behind each rim. A rim is highest where its lobe
// reaches farthest out, so it stands up in the outline too: teeth from the side, scallops from the front, where the granite steps are plain
const T = { n: 6, rise: 8.6, deep: 19 }, T_LONG = T.n * T.deep;
function terrace(u, w0) {
  const top = T_LONG + 8, w = top - Math.sqrt(0.2 * u * u + (top - w0) * (top - w0)); let k = -1, e = NONE, lobe = 0;
  for (let i = 0; i < T.n; i++) { const wide = 38 + 16 * hash(i, 3, 641), p = u / wide + hash(i, 5, 641) * 7, c = Math.floor(p), q = (p - c) * 2 - 1, d = w - (i * T.deep + 5 - (11 + 7 * (hash(c, i, 642) - 0.5)) * (1 - q * q)); if (d >= -2) { k = i; e = d; lobe = 1 - q * q; } }
  return k < 0 ? NONE : (k + st(-2, 1.6, e)) * T.rise + (1.2 + 2.6 * lobe) * st(-2, 1, e) * st(10, 3.5, e) - 0.8 * st(5, 9, e) * st(24, 15, e) - Math.max(0, Math.abs(u) - 76) * 1.4;
}
const backFall = (z, past) => past > 0 ? z - past * 1.05 : z;                                             // on flat ground they need a back

// ---- the ground each stands on ----
const scree = (len, wide, high, seed) => (u, v) => { const a = Math.max(0, Math.abs(u) - len), d = Math.sqrt(a * a + v * v), t = 1 - d / (wide * (0.8 + 0.5 * noise2(u / 19, v / 19, seed))); return t <= 0 ? 0 : high * t * (0.6 + 0.4 * t) * st(0.5, 6, Math.abs(v)) * (1 + 0.25 * noise2(u / 9, v / 9, seed + 1)); };

// The pyramid's faces: which way each looks (degrees from u towards v) and how steep it is, and where they meet
const ISLAND = [[14, 48], [98, 61], [187, 63], [278, 58]], ISLAND_TOP = [-11, 60, 2], r9 = (v) => Math.round(v * 1e9) / 1e9, FEET = ISLAND.map(([az, steep]) => [r9(Math.cos(az * RAD)), r9(Math.sin(az * RAD)), r9(60 / Math.tan(steep * RAD))]);
// Round it the wind has blown the ice clear: a trench, deep on the west side and shallow on the east, where you can walk into it. In the middle the ground stays, so the foot of the rock is the ice's own height
function moat(u, v) {
  let e = -1e9; for (const [a, b, d] of FEET) e = Math.max(e, (u - ISLAND_TOP[0]) * a + (v - ISLAND_TOP[2]) * b - d); e = 0.45 * e + 0.55 * (Math.sqrt((u - 6) * (u - 6) + v * v) - 45); const k = 0.66 - 0.34 * u / Math.sqrt(u * u + v * v + 60), wide = 1 + 0.18 * noise2(u / 34, v / 34, 653);
  return -14.5 * k * st(-26, -3, e) * st(27 * wide, 9, e) + 3.2 * k * st(20 * wide, 31 * wide, e) * st(56, 32 * wide, e);
}

// How far the bumps under a shape are smoothed away: all of them inside an ellipse a x b, none at 1.5 times that
const bed = (a, b, out = 1.5) => (u, v) => st(out, 1, Math.sqrt(u * u / (a * a) + v * v / (b * b)));
// make(here, u, v, plane, level): the new height. here: the land as it was, plane(u, v): the level ground laid through it, level: 1 where the bumps go
const rises = (land, z, w, k, most = 17) => z < land - k ? land : land + (Math.min(smax(land, z, k), land + most) - land) * w;      // the higher of the two, so that a step ends where the hillside meets it; over a gully they hang down into it
const laid = (over) => (here, u, v, plane, level) => here + (plane(u, v) - here) * level + over(u, v);
const apron = (u, v) => { const d = Math.sqrt(u * u + v * v), t = 1 - d / (40 + 7 * noise2(u / 15, v / 15, 651)); return t <= 0 ? 0 : 9 * t * st(3, 17, d) * (1 + 0.3 * noise2(u / 8, v / 8, 652)); };      // rubble all round the Stopper. Under each mesh the ground stays as high as it was: that is where its foot is measured from
export const LAND = {
  stopper: { size: [84, 5, 84], reach: 60, bed: bed(30, 30), over: apron, make: laid(apron), colour: ROCK.granite },
  blade: { size: [250, 7, 60], reach: 145, bed: bed(104, 24), over: scree(90, 30, 9, 655), make: laid(scree(90, 30, 9, 655)), colour: ROCK.slate },
  island: { size: [200, 4, 200], reach: 112, bed: bed(62, 62), over: moat, make: laid(moat), colour: ROCK.ice },
  sleeper: { size: [200, 41, 96], reach: 150, place: { x: -2985, y: -632, yaw_deg: 30, height_m: 41, width_m: 200 }, bed: bed(102, 56), over: sleeper, make: laid(sleeper), colour: ROCK.moss },
  bear: { size: [242, 50, 108], reach: 165, place: { x: 3628, y: -2384, yaw_deg: 0, height_m: 50, width_m: 245 }, bed: bed(118, 62), over: bear, make: laid(bear), colour: ROCK.moss },
  dune: { size: [264, 44, 230], reach: 170, place: { x: 2118, y: -2491, yaw_deg: 150, height_m: 44, width_m: 264, what: 'One dune with a sharp crest shaped like an S, climbing to a point, with a lower point beside it' }, bed: bed(132, 80), over: dune, make: laid(dune), colour: ROCK.sand },
  white_steps: {
    size: [156, 55, T_LONG], reach: 125, side: true, place: { x: -3222, y: 212, yaw_deg: 172, height_m: 55, width_m: 150, what: 'White terraces going down the hillside towards Brackwater, each with a raised rim and a dry basin behind it' }, bed: bed(80, 62, 1.45), colour: ROCK.salt, over: (u, v) => Math.max(0, backFall(terrace(u, v + T_LONG / 2), v - T_LONG / 2)),
    make: (here, u, v, plane, level) => rises(here + (plane(u, v) - here) * level, plane(0, -T_LONG / 2) + terrace(u, v + T_LONG / 2), st(T_LONG / 2 + 18, T_LONG / 2 + 2, v), 2),
  },
};

// Every formation of the layout that is part of the land, put into the heights. W: { waterKind, geometry: { routes }, sites? }: what it must leave alone
export function shapeLand(L, h, n, step, W = {}) {
  for (const f of L.formations ?? []) {
    const S = LAND[f.id]; if (!S || (f.made !== 'land' && f.made !== 'land and mesh') || !Number.isFinite(f.x) || !Number.isFinite(f.y)) continue;
    const a = (f.yaw_deg ?? 0) * RAD, c = r9(Math.cos(a)), s = r9(Math.sin(a)), R = S.reach;      // rounded: an engine's trig never reaches the heights
    const c0 = Math.max(0, Math.ceil((f.x - R + HALF_M) / step)), c1 = Math.min(n - 1, Math.floor((f.x + R + HALF_M) / step)), r0 = Math.max(0, Math.ceil((HALF_M - f.y - R) / step)), r1 = Math.min(n - 1, Math.floor((HALF_M - f.y + R) / step)); if (c0 > c1 || r0 > r1) continue;
    const free = room(L, f, W, n, step), M = [0, 0, 0, 0, 0, 0, 0, 0, 0], todo = [];
    for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) {
      const i = r * n + q, x = q * step - HALF_M, y = HALF_M - r * step, dx = x - f.x, dy = y - f.y, d = Math.sqrt(dx * dx + dy * dy); if (d >= R) continue; const k = free(i, x, y) * st(R, R - 14, d); if (k <= 0) continue;
      const u = dx * c - dy * s, v = -dx * s - dy * c, w = S.bed ? S.bed(u, v) : 0, z = h[i]; todo.push([i, u, v, w, k, z]);
      if (w > 0) { M[0] += w; M[1] += w * u; M[2] += w * v; M[3] += w * u * u; M[4] += w * u * v; M[5] += w * v * v; M[6] += w * z; M[7] += w * u * z; M[8] += w * v * z; }
    }
    const plane = levelled(M, S.tilt ?? 1); for (const [i, u, v, w, k, z] of todo) { const to = S.make(z, u, v, plane, w); h[i] = z + (to - z) * k; }
  }
}
// The plane that lies best through the ground (least squares)
function levelled([n, a, b, aa, ab, bb, z, az, bz], tilt) {
  if (n < 3) return () => (n ? z / n : 0); const A = aa - a * a / n, B = ab - a * b / n, C = bb - b * b / n, P = az - a * z / n, Q = bz - b * z / n, D = A * C - B * B, p = D > 1e-6 ? (P * C - Q * B) / D * tilt : 0, q = D > 1e-6 ? (Q * A - P * B) / D * tilt : 0, o = (z - p * a - q * b) / n; return (u, v) => o + p * u + q * v;
}
// How free a place is to be changed, 0..1: 0 in and by water, on a railway's shelf and on a site; it grows over the next 25 m or so
function room(L, f, W, n, step) {
  const R = LAND[f.id].reach + 70, m = Math.ceil(2 * R / step) + 3, c0 = Math.round((f.x + HALF_M) / step) - (m >> 1), r0 = Math.round((HALF_M - f.y) / step) - (m >> 1), dry = new Uint8Array(m * m).fill(1); let any = false;
  if (W.waterKind) for (let r = 0; r < m; r++) for (let c = 0; c < m; c++) { const a = r + r0, b = c + c0; if (a >= 0 && b >= 0 && a < n && b < n && W.waterKind[a * n + b]) { dry[r * m + c] = 0; any = true; } }
  const far = any ? distanceInside(dry, m, step) : null, rails = (W.geometry?.routes ?? []).filter((r) => r.kind === 'rail').map((r) => r.line).filter((l) => nearestOnLine(l, f.x, f.y).d < R + 60), sites = (L.sites ?? []).filter((q) => q.z != null && siteDistance(q, f.x, f.y) < R + 40);
  return (i, x, y) => {
    let k = far ? st(7, 30, far[(((i / n) | 0) - r0) * m + i % n - c0]) : 1; for (const q of sites) k = Math.min(k, st((q.margin ?? 12) + 8, (q.margin ?? 12) + 40, siteDistance(q, x, y))); for (const l of rails) if (k > 0) k = Math.min(k, st(32, 52, nearestOnLine(l, x, y).d)); return k;
  };
}

// ---- the five that are meshes ---- (the form is CONTRACT.md's)
const line = (P) => (x) => { let i = 0; while (i < P.length - 2 && x > P[i + 1][0]) i++; const [a, b] = [P[i], P[i + 1]], t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1); return mix(a[1], b[1], t); };      // straight from point to point
const smoothLine = (P) => (x) => { let i = 0; while (i < P.length - 2 && x > P[i + 1][0]) i++; const [a, b] = [P[i], P[i + 1]]; return mix(a[1], b[1], st(a[0], b[0], x)); };
const CUT = smoothLine([[-46, -42.4], [-3, -43.9], [46, -42.3]]);                                         // the middle of the cut through the Cleft, u for each v: where the trail runs, but straighter, so that you see through it
export const SHAPES = {
  // A plug of hard rock, wider at its top than at its foot: straight flat-faced ribs all round, a flat top, one part of the rim broken off and lying below
  stopper: {
    look: 'granite', colour: ROCK.granite, size: [46, 32, 46], cell: 0.75, tris: 7000, crease: 28, place: { yaw_deg: 200, what: 'A round plug of rock, wider at its flat top than at its foot, with straight ribs all round. Alone on the valley floor' },
    make(q) {
      const n = 19, ribs = Array.from({ length: n }, () => ({ out: q.span(-0.8, 0.8), top: q.span(-1.2, 0.5), tip: q.span(-0.5, 0.5) })), gone = 4, tau = Math.PI * 2;
      const plug = (x, y, z) => {
        const r = Math.hypot(x, z), a = (Math.atan2(z, x) / tau + 1) % 1 * n, k = Math.floor(a), R = ribs[k], e = Math.abs(a - k - 0.5) * 2, broken = k < gone, high = broken ? 13 + 3.1 * k : 32 + 0.04 * x + R.top * st(10, 17, r);
        const wide = (18.4 + 4.3 * st(-2, 30, y) + R.out) / Math.cos((a - k - 0.5) * tau / n) - 2.3 * st(0.62, 1, e) + R.tip * (a - k - 0.5), side = (r - wide) * 0.84;                       // flat faces, a groove between each two
        return broken ? Math.max(side, Math.min(y - high, Math.max(r - 13.5 - R.out, y - 31.2) * 0.9)) : Math.max(side, (y - high) * 0.95);
      };
      const log = (at, yaw, pitch, l) => chunk(q, { at, half: [2.7, 2.7, l], yaw, pitch, chips: 6, bite: 0.3, worn: 0.2 });
      const f = rough(q, union(plug, log([26, 3.6, 8], 62, 8, 7.5), log([22.5, 5, 16], 20, -14, 6), log([29, 3, 0], 100, 4, 4.5)), { swell: 0.25, wide: 9, chip: 0.28, size: 3.4 });
      return { f, box: [-27, 0, -27, 38, 36, 27], paint: (x, y, z) => { const r = Math.hypot(x, z), a = (Math.atan2(z, x) / tau + 1) % 1 * n, scar = a < gone && y > 12 && r < 20.5 ? 0.85 : 0, c = mix3(mix3(ROCK.granite, ROCK.slate, 0.4 * st(0.35, -0.45, n3(x / 5, y / 30, z / 5))), ROCK.fresh, scar); return [...c, LOOK.granite, 0]; } };
    },
  },
  // One wall of dark rock, 200 m long and 10 m thick. Its crest climbs from the south to a point at the north end
  blade: {
    look: 'dark', colour: ROCK.slate, size: [200, 60, 12], cell: 1.1, tris: 8000, crease: 32, place: { yaw_deg: 270, what: 'A single wall of dark rock, 10 m thick, running south to north and rising to a point. From the side a wall, from its end a needle' },
    make(q) {
      const crest = line([[-100, -30], [-98.5, 13], [-80, 18], [-74, 24], [-46, 29], [-40, 27], [-18, 36], [-12, 40], [12, 45], [17, 43], [44, 54], [67, 62], [71, 61], [83, 39], [88, 35], [97, 8], [98.5, -30]]), o = q.spot();
      const wall = (x, y, z) => { const top = crest(x) + 1.1 * n3(x / 5 + o[0], 1.5, 0), t = clamp(y / 62, 0, 1), bend = 1.8 * n3(x / 46 + o[1], y / 90, 3.5), half = mix(5.4, 1.5, t) + 0.8 * n3(x / 17 + o[2], y / 24, z > bend ? 5.5 : 9.5) + 1.6 * st(9, 0, y), d = Math.max(Math.abs(z - bend) - half, (y - top) * 0.42); return d * 0.95; };
      const f = rough(q, wall, { swell: 0.35, wide: 12, chip: 0.75, size: 5.5 });
      return { f, box: [-105, 0, -13, 105, 66, 13], paint: (x, y, z, nx, ny) => { const c = mix3([0.115, 0.108, 0.112], [0.17, 0.15, 0.135], st(-0.2, 0.7, n3(x / 9, y / 34, z / 9))); return [...mix3(c, ROCK.rust, 0.35 * st(0.45, 0.75, n3(x / 7 + 40, y / 22, 2))), LOOK.dark, 0]; } };
    },
  },
  // A black pyramid that the ice flows round: four faces, none like another, its top far over to one side, corners broken off it. foot: its faces go on down into the trench
  island: {
    look: 'dark', colour: ROCK.black, size: [106, 60, 96], cell: 1.2, tris: 6000, crease: 26, foot: -17, place: { x: 1354, y: 2382, yaw_deg: 0, height_m: 60, width_m: 106 },
    make(q) {
      const plane = (az, steep, [px, py, pz]) => { const a = az * RAD, s = steep * RAD, n = [Math.cos(a) * Math.sin(s), Math.cos(s), Math.sin(a) * Math.sin(s)], c = n[0] * px + n[1] * py + n[2] * pz; return (x, y, z) => n[0] * x + n[1] * y + n[2] * z - c; };
      const peak = both(...ISLAND.map(([az, steep]) => plane(az, steep, ISLAND_TOP)), plane(338, 71, [31, 14, -20]), plane(62, 74, [22, 24, 17]), plane(232, 66, [-24, 21, -19])), o = q.spot();
      const beds = (x, y, z) => 0.75 * n3((x * 0.9 - z * 0.3) / 60 + o[0], (y + 0.42 * x + 0.2 * z) / 4.6, z / 60 + o[1]), ribs = (x, y, z) => 1.5 * Math.abs(n3((x + 0.3 * y) / 15 + o[1], y / 70, (z - 0.2 * y) / 15 + o[2]));      // layers that lean, and shallow gullies down the faces
      const f = rough(q, (x, y, z) => peak(x, y, z) + (beds(x, y, z) + ribs(x, y, z)) * st(60, 44, y), { swell: 0.5, wide: 18, chip: 0.55, size: 5.5 });
      return { f, box: [-60, -20, -60, 66, 63, 60], paint: (x, y, z, nx, ny) => [...mix3(ROCK.black, [0.105, 0.095, 0.098], st(0, 0.55, n3(x / 60, (y + 0.42 * x + 0.2 * z) / 4.6, z / 60))), LOOK.dark, 0] };
    },
  },
  // A dome of granite with one clean cut through it, on the beck's side: the trail runs in the cut
  cleft: {
    look: 'granite', colour: ROCK.granite, size: [116, 50, 86], cell: 1.0, tris: 9000, crease: 34, place: { x: 770, y: -744, yaw_deg: 10, height_m: 50, width_m: 116, what: 'A granite dome cut from top to bottom by a slot 6 m wide: a slice of it stands by itself beside the beck. The trail goes through' },
    make(q) {
      // three shells that don't quite fit each other: where one ends and the next begins runs a long curved edge, as where sheets of it have peeled off
      const shell = (x0, z0, west, east, high, deep, p) => (x, y, z) => { const a = Math.abs(x - x0) / (x < x0 ? west : east), b = Math.max(0, y) / high, c = Math.abs(z - z0) / deep, k = Math.pow(Math.pow(a, p) + Math.pow(b, p) + Math.pow(c, p), 1 / p); return (k - 1) * 37; }, o = q.spot();
      const dome = union(shell(-16, 0, 38.6, 77, 47.5, 42.5, 2.8), shell(-12, 7, 41, 58, 50, 34, 2.5), shell(2, -9, 48, 55, 45, 35, 3)), lip = (x, y, z) => 3.2 * st(-0.5, 1.1, 27 + 13 * n3(x / 36 + o[0], 5, z / 36 + o[1]) + 0.2 * x - y), f0 = (x, y, z) => dome(x, y, z) + lip(x, y, z) * st(-40, -30, x);
      // the cut's inner wall leans back above the trail, so that the gap shows in the outline from more than its own line
      const lean = (y) => 0.24 * Math.max(0, y - 13), slot = (x, y, z) => { const d = x - CUT(z) - 0.5 * n3(3.5, y / 21, z / 24) - 0.015 * y; return Math.max(-d, d - lean(y)) - (3.1 + 0.026 * Math.max(0, y) + 0.25 * n3(x / 9, y / 13, z / 8 + 7)); };
      const f = rough(q, cut(f0, slot), { swell: 0.35, wide: 11, chip: 0.22, size: 4 });
      return { f, box: [-58, 0, -47, 66, 54, 47], paint: (x, y, z, nx, ny) => { const inCut = st(4.6, 3.6, Math.max(CUT(z) - x, x - CUT(z) - lean(y)) - 0.03 * y), wet = 0.6 * st(0.1, 0.6, n3(x / 5 + 11, y / 70, z / 5)) * st(0.8, 0.4, ny); return [...mix3(mix3(mix3(ROCK.granite, ROCK.fresh, 0.45), ROCK.fresh, inCut), ROCK.slate, wet * (1 - inCut)), LOOK.granite, 0]; } };
    },
  },
  // Seven ledges of granite that climb twice as fast as the hill they stand on, so the top stands free of it and ends in a sheer back. Its joints dip, as sheets of granite do, and no two
  // ledges alike. Each is narrower than the one below and farther to the right, split into blocks that don't line up; the last is a tooth that stands apart, and one block lies at the foot
  giant_steps: {
    look: 'granite', colour: ROCK.granite, size: [130, 57, 54], cell: 1.2, tris: 9000, crease: 32, foot: -10, place: { yaw_deg: 169, height_m: 57, width_m: 130 },
    make(q) {
      // Two flights that face each other across a split and go down into it: four ledges on the right, three on the left. The staircase that climbs to one end is The White Steps'
      const STEPS = [      // its top, how it dips to the right and to the back (degrees), then its blocks: from, to (u), front, back (v), how much higher than the ledge
        [11, -8, 7, [9, 40, -28, 21, 0], [37, 66, -22, 29, 1.6]], [21.5, -11, -8, [22, 48, -18, 26, 0.8], [45, 65, -25, 18, 0]], [31, -7, 11, [35, 66, -10, 25, 0]], [40.5, -15, -7, [46, 64, -5, 21, 0]],
        [9.5, 9, -8, [-41, -9, -18, 29, 0.8], [-63, -38, -28, 19, 0]], [19, 13, 9, [-62, -25, -23, 14, 0]], [28.5, 10, -12, [-61, -40, -8, 20, 0]]];
      const parts = STEPS.flatMap(([top, dip, back, ...B]) => B.map(([a, b, z0, z1, more]) => both(block([(a + b) / 2, 0, (z0 + z1) / 2], [(b - a) / 2, 90, (z1 - z0) / 2], { yaw: q.span(-10, 10), pitch: q.span(-5, 5), roll: q.span(-5, 5), round: 2 }), (x, y, z) => (y - top - more - Math.tan(dip * RAD) * (x - (a + b) / 2) * 0.6 - Math.tan(back * RAD) * (z - (z0 + z1) / 2)) * 0.96)));
      const tooth = chunk(q, { at: [56, 44, 9], half: [7.2, 13, 8.2], yaw: 24, pitch: 7, roll: 13, chips: 7, bite: 0.32, worn: 0.25 }), fallen = chunk(q, { at: [-28, -11, -40], half: [8.6, 6.2, 5.8], yaw: 27, pitch: 6, roll: 13, chips: 7, bite: 0.32, worn: 0.25 });
      const f = rough(q, union(...parts, tooth, fallen), { swell: 1.3, wide: 14, chip: 0.6, size: 5 });
      return { f, box: [-72, -34, -56, 74, 64, 38], paint: (x, y, z, nx, ny, nz) => { const wet = 0.5 * st(0.15, 0.6, n3(x / 5 + 7, y / 60, z / 5)) * st(0.6, 0.2, ny), scar = st(0.5, 0.9, nz) * 0.8; return [...mix3(mix3(mix3(ROCK.granite, ROCK.fresh, 0.35), ROCK.fresh, scar), ROCK.slate, wet), LOOK.granite, 0]; } };
    },
  },
};

// The shape on flat ground as triangles, in kit.js's form: for outlines and symbols. cell: its grid in metres. A staircase says most from its side (LAND.side): it's turned so that its front shows that
export function landMesh(id, cell = 4) {
  if (SHAPES[id]) return buildShape(id, SHAPES[id]);
  const S = LAND[id], [w, , d] = S.size, nu = Math.ceil((w + 24) / cell) + 1, nv = Math.ceil((d + 24) / cell) + 1, at = new Int32Array(nu * nv).fill(-1), P = [], N = [], C = [], X = [], I = [], U = (i) => (i - (nu - 1) / 2) * cell, V = (j) => (j - (nv - 1) / 2) * cell, z = new Float64Array(nu * nv), look = id === 'dune' ? LOOK.plain : id === 'white_steps' ? LOOK.bedded : LOOK.granite, turn = S.side ? (u, y, v) => [-v, y, u] : (u, y, v) => [u, y, v];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) z[j * nu + i] = i && j && i < nu - 1 && j < nv - 1 ? S.over(U(i), V(j)) : 0; const get = (i, j) => z[Math.min(nv - 1, Math.max(0, j)) * nu + Math.min(nu - 1, Math.max(0, i))];
  const corner = (i, j) => { const k = j * nu + i; if (at[k] >= 0) return at[k]; const gx = (get(i + 1, j) - get(i - 1, j)) / (2 * cell), gz = (get(i, j + 1) - get(i, j - 1)) / (2 * cell), l = Math.sqrt(1 + gx * gx + gz * gz); P.push(...turn(U(i), z[k], V(j))); N.push(...turn(-gx / l, 1 / l, -gz / l)); C.push(...S.colour); X.push(look, 1, 0, z[k]); return at[k] = P.length / 3 - 1; };
  for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) { const q = [get(i, j), get(i + 1, j), get(i, j + 1), get(i + 1, j + 1)]; if (Math.max(...q) < 0.4) continue; const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), e = corner(i + 1, j + 1); if (Math.abs(q[0] - q[3]) < Math.abs(q[1] - q[2])) I.push(a, c, e, a, e, b); else I.push(a, c, b, b, c, e); }
  return { position: new Float32Array(P), normal: new Float32Array(N), color: new Float32Array(C), more: new Float32Array(X), index: new Uint16Array(I) };
}

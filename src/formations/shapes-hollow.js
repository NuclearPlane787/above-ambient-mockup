// Frost Hollow's seven: The Latch, The Tent, The Quarters, The Anvil, The Eyelet, The Comb, The Beak. Grey granite, burst by frost.
// Four of them stand on the rim of the walls and are read from the valley floor, 200 to 300 m below: their outline comes first.
// Each is drawn as an outline, given broken faces that aren't quite parallel, then weathered. How a shapes file works: CONTRACT.md.
import { chunk, rough, union, smax, n3, LOOK, clamp, mix, mix3, st, egg, both, spin, shift } from './kit.js';

// ---- what these seven share ----
// An outline with any corners, [[u, v], ...]: metres to it, negative inside
const drawn = (P) => { const n = P.length; return (x, y) => { let d = Infinity, s = 1; for (let i = 0, j = n - 1; i < n; j = i++) { const [ax, ay] = P[i], [bx, by] = P[j], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), u = wx - ex * t, v = wy - ey * t; d = Math.min(d, u * u + v * v); const a = y >= ay, b = y < by, c = ex * wy > ey * wx; if ((a && b && c) || (!a && !b && !c)) s = -s; } return s * Math.sqrt(d); }; };
// A slab: that outline in x and y, between faces [nx, ny, nz, d]. edge: [t, k]: its rim is only t m thick each way and gets k m thicker for
// every metre in, so it looks broken and not sawn. soft: how round its faces meet, in m
const plate = (P, faces, edge = null, soft = 0) => { const g = drawn(P), F = faces.map(([a, b, c, d]) => { const l = Math.hypot(a, b, c); return [a / l, b / l, c / l, d / l]; }), [t, k] = edge ?? [0, 0], l = Math.hypot(1, k); return (x, y, z) => { const o = g(x, y); let m = o; if (edge) { const e = (k * o + Math.abs(z) - t) / l; if (e > m) m = e; } for (const [a, b, c, d] of F) { const e = a * x + b * y + c * z - d; m = soft ? smax(m, e, soft) : e > m ? e : m; } return m; }; };
// An upright piece with flat sides, each its own way out. steps, from below: [y, x, z, radius]: where its middle runs and how thick it is there
const shaft = (q, steps, { n = 7, uneven = 0.16, turn = q.span(0, 6) } = {}) => {
  const A = Array.from({ length: n }, (_, i) => { const a = turn + (i + q.span(-0.28, 0.28)) / n * Math.PI * 2; return [Math.cos(a), Math.sin(a), q.span(1 - uneven, 1 + uneven)]; }), top = steps[steps.length - 1][0];
  return (x, y, z) => { let i = 0; while (i < steps.length - 2 && steps[i + 1][0] < y) i++; const a = steps[i], b = steps[i + 1], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1), X = x - mix(a[1], b[1], t), Z = z - mix(a[2], b[2], t), r = mix(a[3], b[3], t); let d = -Infinity; for (const [c, s, k] of A) { const e = X * c + Z * s - r * k; if (e > d) d = e; } return Math.max(d * 0.86, y - top); };
};
const put = (f, [x, y, z], yaw = 0, pitch = 0, roll = 0, lean = 0) => shift(lean ? spin(spin(f, yaw, pitch, roll), 0, 0, lean) : spin(f, yaw, pitch, roll), x, y, z);      // lean: last, to the side, whichever way it was turned
// Chips are taken out of a broken face, they don't grow on it: rough(), but nowhere more than `most` m outside the face it had.
// share(x, y, z), 0..1: how much of it, so that a thin point isn't chipped off
const worn = (q, f, how, share = null, most = 0.25) => { let was = 0; const r = rough(q, (x, y, z) => (was = f(x, y, z)), how); return (x, y, z) => { const d = Math.max(r(x, y, z), was - most); return share && d !== was ? was + (d - was) * share(x, y, z) : d; }; };
// Blocks that came down and lie about: [x, z, size]
const fallen = (q, ground, list) => list.map(([x, z, s]) => chunk(q, { at: [x, ground(x, z) + s * 0.3, z], half: [s * q.span(0.8, 1.15), s * q.span(0.6, 0.8), s * q.span(0.75, 1)], yaw: q.span(0, 180), roll: q.span(-22, 22), pitch: q.span(-18, 18), chips: 9, bite: 0.5, worn: 0.1 }));

// Granite: grey, darker and browner where rain runs and lichen sits, paler where it broke not long ago. fresh(x, y, z, nx, ny, nz): 0..1
const GREY = [0.285, 0.266, 0.251], OLD = [0.155, 0.144, 0.134], PALE = [0.44, 0.392, 0.345], LICHEN = [0.26, 0.24, 0.13];
const granite = (q, fresh = () => 0, bands = 0) => {
  const o = q.spot();
  return (x, y, z, nx, ny, nz) => {
    const w = n3(x * 0.06 + o[0], y * 0.035 + o[1], z * 0.06 + o[2]), s = n3(x * 0.31 + o[1], y * 0.05, z * 0.31 + o[0]), l = n3(x * 0.16 + o[2], y * 0.16 + o[0], z * 0.16 + o[1]);
    const c = mix3(mix3(GREY, OLD, clamp(0.4 * st(-0.2, 0.7, w) + 0.3 * st(0.1, 0.6, s) * (1 - Math.abs(ny)) + 0.25 * st(0.3, 0.9, ny), 0, 0.8)), LICHEN, 0.5 * st(0.25, 0.6, l) * st(0, 0.6, ny));
    return [...mix3(c, PALE, clamp(fresh(x, y, z, nx, ny, nz), 0, 1)), LOOK.granite, bands];
  };
};

export const SHAPES = {
  // A round boulder caught between a tall horn and a short one, with air under it
  latch: {
    look: 'granite', size: [60, 30, 24], cell: 0.8, tris: 6800, foot: -60, climb: false,
    place: { x: -1957, y: 604, yaw_deg: 0 },            // on the crest's highest tooth, so that sky shows under the boulder from both sides of the Gate
    make(q) {
      const tall = shaft(q, [[-60, -13, 2, 2.6], [-30, -20, 2.4, 6.4], [-14, -22.4, 2.6, 7.8], [-4, -21.8, 2.6, 7.4], [4, -20, 2.6, 6.7], [12, -17.2, 2.6, 5.8], [19, -15, 2.4, 4.9], [24, -14.9, 2, 3.8], [28, -15.8, 1.6, 2.2], [30.6, -15.2, 1.6, 0.6]], { n: 6, turn: 0.35 });
      const short = shaft(q, [[-60, 13, -2, 2.6], [-30, 19.4, -2.4, 6.4], [-14, 21.6, -2.6, 7.8], [-5, 21, -2.8, 7.4], [2, 19.4, -2.8, 6.7], [8, 16.8, -2.8, 5.9], [13, 15.6, -2.8, 4.8], [17, 17, -2.6, 3.2], [21, 20, -2.4, 0.8]], { n: 6, turn: 1.1 });
      const boulder = both(put(egg([0, 0, 0], [12.4, 10, 11.4]), [0, 17.6, 0], 12, 0, -19), chunk(q, { at: [0, 17.6, 0], half: [11.6, 9.4, 10.4], yaw: 24, roll: -15, chips: 18, bite: 0.4, worn: 0.6 }));
      const f = union(worn(q, union(tall, short), { swell: 0.7, wide: 11, chip: 0.8, size: 4.6 }), worn(q, boulder, { swell: 0.4, wide: 8, chip: 0.5, size: 4 }));
      return { f, box: [-37, 0, -20, 37, 33, 20], paint: granite(q, (x, y, z, nx) => (Math.abs(x) > 8 && Math.abs(x) < 17 && y > 5 && x * nx < 0 ? 0.6 : 0)) };
    },
  },
  // Two slabs that lean on each other and cross at the top. The trail goes through, from front to back
  tent: {
    look: 'granite', size: [45, 34, 34], cell: 0.75, tris: 6400, foot: -5,
    place: { x: -1828, y: 2345, yaw_deg: 208, what: 'Two slabs leaning on each other on a bench above the East Stream. The trail goes through' },      // at the draft's spot one slab stood in the stream's bed
    make(q, { ground }) {
      // each slab: its foot at x0, leaning by a degrees; along: up the slab, across: through it. Both still carry a piece of the next bed on their backs
      const lean = (P, faces, edge, x0, y0, a) => { const g = plate(P, faces, edge), s = Math.sin(a * Math.PI / 180), c = Math.cos(a * Math.PI / 180); return (x, y, z) => { const X = x - x0, Y = y - y0; return g(z, X * s + Y * c, X * c - Y * s); }; };
      const long = lean([[-13.5, -14], [-13, 14], [-11.4, 33], [-8.6, 45], [-5, 47], [0, 43.4], [4, 38], [8.6, 34.4], [10.6, 20], [11.6, -14]], [[0.02, 0.05, 1, 4], [-0.03, 0.03, -1, 3.1], [0, 1, 1.8, 45], [0, 1, -0.6, 46.8]], [2.2, 0.9], -17.2, -3, 36);
      const back = lean([[-12, -14], [-11.6, 12], [-9, 23], [-4, 27.6], [1, 25], [5, 30.4], [8, 27], [9.6, 14], [10, -14]], [[0.02, 0, 1, 0], [-0.05, 0.07, -1, 6.6]], null, -17.2, -3, 36);
      const other = lean([[-8.5, -14], [-8, 12], [-6.5, 33], [9.2, 33.6], [10.4, 36.6], [13.4, 38.8], [17.2, 33], [18.6, 18], [19, -14]], [[-0.03, 0.025, 1, 2.6], [0.02, 0.055, -1, 4.2], [0, 1, -1.5, 37.4], [0, 1, 0.6, 38.4]], [2.2, 0.9], 16.4, -3, -29);
      const step = lean([[-7, -14], [-6, 9], [-1, 15.6], [6, 13.4], [11, 19], [16.4, 16], [17.4, -14]], [[0.03, 0.1, 1, 6], [0, 0, -1, 0]], null, 16.4, -3, -29);
      const f = union(worn(q, union(long, back, other, step), { swell: 0.6, wide: 10, chip: 0.6, size: 4.2 }), ...fallen(q, ground, [[-18, -17, 2.4], [18, 21, 1.9]]));
      return { f, box: [-30, 0, -22, 30, 37, 26], paint: granite(q, (x, y, z, nx, ny) => 0.55 * st(-0.2, -0.6, ny)) };
    },
  },
  // One round boulder that the frost burst into four. Two lanes cross in it
  quarters: {
    look: 'granite', size: [60, 28, 56], cell: 0.95, tris: 7200, foot: -1.5, place: { yaw_deg: 20 },
    make(q, { ground }) {
      const whole = rough(q, egg([0, 10.6, 0], [24.4, 17.6, 23]), { swell: 1, wide: 14, chip: 1, size: 8 }), o = q.spot();
      // the lanes: where they cross, and which way each looks
      const cx = 2.5, cz = -1.5, L1 = [Math.cos(0.05), Math.sin(0.05)], L2 = [Math.sin(0.09), Math.cos(0.09)];
      // a quarter: moved out by `out` m, tipped outwards by `tip` degrees over its own outer foot, sunk by `drop` m. f: metres to it; broken: which way the two faces look that it broke along
      const part = (sx, sz, out, tip, drop) => {
        const e = Math.hypot(1, 0.9), ex = sx / e, ez = sz * 0.9 / e, a = tip * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), px = cx + ex * 15, pz = cz + ez * 15;
        const f = (x, y, z) => { const X = x - ex * out - px, Z = z - ez * out - pz, Y = y + drop, r = X * ex + Z * ez, r1 = r * c - Y * s, y1 = r * s + Y * c, u = X + ex * (r1 - r) + px, v = Z + ez * (r1 - r) + pz, w = 0.7 * n3(u * 0.13 + o[0], y1 * 0.13, v * 0.13 + o[1]); return Math.max(whole(u, y1, v), -sx * ((u - cx) * L1[0] + (v - cz) * L1[1]) + w, -sz * ((u - cx) * L2[0] + (v - cz) * L2[1]) - w); };
        const broken = [[L1, -sx], [L2, -sz]].map(([[p, q], k]) => { const r = (p * ex + q * ez) * k; return [p * k + ex * r * (c - 1), -r * s, q * k + ez * r * (c - 1)]; });
        return { f, broken };
      };
      // one still stands, the other three have leaned away from it, each further than the last
      const parts = [part(-1, 1, 3.2, 4, 0), part(1, 1, 3.6, 22, 8.6), part(-1, -1, 3.4, 30, 9.4), part(1, -1, 4, 50, 12.6)];
      const f = union(...parts.map((p) => p.f), ...fallen(q, ground, [[7.5, -31, 2.1], [-31.5, 3, 1.6]]));
      return { f, box: [-42, 0, -42, 44, 32, 42], paint: granite(q, (x, y, z, nx, ny, nz) => 0.85 * parts.reduce((m, p) => Math.abs(p.f(x, y, z)) < 1 ? Math.max(m, ...p.broken.map(([a, b, c]) => st(0.78, 0.92, a * nx + b * ny + c * nz))) : m, 0)) };
    },
  },
  // A long flat block with one pointed end, tipped a little, on a thin foot that isn't under its middle
  anvil: {
    look: 'granite', size: [34, 30, 17], cell: 0.55, tris: 5600, foot: -1.5,
    place: { x: -2998, y: 2360, yaw_deg: 107 },            // right on the tarn's shore: broadside to the station, its point out towards the water
    make(q, { ground }) {
      const block = plate([[14.4, 27.4], [12, 28], [2, 29], [-8, 29.4], [-19.2, 30.3], [-19.8, 29.4], [-13.4, 26.3], [-6, 23.1], [1, 21.3], [8, 20.8], [13.4, 21.3], [14.8, 23]], [[0, 0.04, -1, 8.6], [0, 0.03, 1, 9.2], [-0.4, 0, 1, 9.2], [-0.34, 0, -1, 7.9], [1, 0, 0.8, 18.4], [0.9, 0.1, -1, 21]]);
      const foot = shaft(q, [[-8, 6.4, 0.8, 9], [0, 5.6, 0.6, 6.4], [5, 4.6, 0.3, 4.4], [11, 3.4, 0, 3.1], [16.4, 2.8, -0.2, 2.8], [19.6, 2.8, 0, 3.8], [22.6, 2.6, 0.2, 5.8]], { n: 6 });
      const f = union(worn(q, union(block, foot), { swell: 0.45, wide: 8, chip: 0.5, size: 3.3 }), ...fallen(q, ground, [[12.6, -5.5, 2], [11.5, 6.5, 1.3], [-4.5, -5.5, 1.1]]));
      return { f, box: [-24, 0, -14, 23, 33, 15], paint: granite(q, (x, y, z, nx, ny) => 0.75 * st(20, 15, y) * st(1.5, 5, y) + 0.5 * st(12.6, 14, x) * st(0.6, 0.9, nx)) };
    },
  },
  // A thin fin with a long tail and a high end, and in the high end one round hole
  eyelet: {
    look: 'granite', size: [90, 45, 15], cell: 0.85, tris: 6400, foot: -60, climb: false,
    place: { x: -1375, y: 715, yaw_deg: 305 },
    make(q) {
      const fin = plate([[-40, -60], [-46, -20], [-50, -2], [-50.5, 5], [-43, 9], [-32.5, 10.8], [-22.6, 13.6], [-14, 18.4], [-7.6, 26], [-4, 34.4], [1.4, 41.8], [7.6, 45.4], [14.4, 44.2], [22, 41.8], [28.6, 35.6], [30.4, 28], [32.6, 20.6], [29, 12], [30.6, 5.6], [37, 2], [43, -4], [44, -14], [38, -60]], [[0.02, 0.08, -1, 5.4], [-0.03, 0.07, 1, 5.2], [0.09, 0.03, -1, 6.2], [-0.1, 0.05, 1, 6.6], [0, -0.55, -1, 2.4]], [2.8, 0.9], 0.8);
      const eye = (x, y, z) => { const u = x - 14.4, v = y - 26.2, a = Math.atan2(v, u); return Math.hypot(u, v) - 11 - 0.8 * Math.cos(2 * a - 2.2) - 0.5 * Math.cos(3 * a + 0.8) - 0.05 * Math.abs(z); };      // round, but nobody drilled it
      const bow = (f) => (x, y, z) => f(x, y, z - 0.0052 * x * x) * 0.92;          // it follows the bend of the rim
      const f = worn(q, bow(both(fin, (x, y, z) => { const e = -eye(x, y, z); return Math.max(e, (0.8 * e + Math.abs(z) - 2.9) / 1.28); })), { swell: 0.6, wide: 12, chip: 0.65, size: 4.6 });
      return { f, box: [-56, 0, -12, 52, 48, 24], paint: granite(q, (x, y, z) => 0.6 * st(2.6, 0.4, eye(x, y, z - 0.0052 * x * x))) };
    },
  },
  // Seven thin slabs in a row, each its own height and its own way of leaning; one of them is snapped off
  comb: {
    look: 'granite', size: [130, 40, 20], cell: 1, tris: 7800, foot: -60, climb: false,
    place: { yaw_deg: 22 },
    make(q, { ground }) {
      // x, top, half its thickness, how it leans, half its depth, turn, how its top is broken
      const T = [[-60, 19, 2.5, 8, 6, -4, 1.6], [-43, 32, 3.5, -6, 7.4, -13, -1.2], [-25, 0, 3.8, 3, 7.6, -7, 0], [-5, 28, 2.7, 11, 6.4, -16, -1.9], [16, 40.5, 4.1, -3, 8.4, -9, 1.1], [35, 24, 2.4, 13, 6.2, -14, 1.5], [56, 34, 3.2, -15, 6.8, -5, -1.4]];
      const teeth = T.map(([x, top, t, roll, d, yaw, tilt], i) => {
        const y0 = clamp(ground(x, 0), -26, 12) - 4, snapped = i === 2, h = snapped ? 14 : top - y0, m = i % 2 ? 1 : -1;
        const P = snapped ? [[-d * 1.2, -50], [-d * 0.98, h * 0.6], [-d * 0.6, h - 3.4], [-1, h - 0.8], [d * 0.4, h - 4.5], [d * 0.96, h - 2], [d * 1.2, -50]] : [[-d * 1.25, -50], [-d, h * 0.42], [-d * 0.84, h * 0.76], [-d * 0.34, h], [d * 0.12, h - 1.6], [d * 0.62, h * 0.8], [d * 0.94, h * 0.5], [d * 1.2, -50]];
        const slab = put(plate(P.map(([u, v]) => [u * m, v]), [[0.03, 0.016, 1, t + 0.5], [-0.02, 0.022, -1, t + 0.7], [0.14 * m, 0.03, 1, t + 1.4], [0, 1, snapped ? 0.5 : tilt, h + 0.6]], [t * 0.95, 1.5]), [x, y0, q.span(-1.2, 1.2)], 90 + yaw, 0, 0, roll);
        return (u, v, w) => { const far = Math.abs(u - x) - 22; return far > 5 ? far : slab(u, v, w); };          // the others needn't be asked
      });
      const f = worn(q, union(...teeth), { swell: 0.4, wide: 12, chip: 0.7, size: 5.2 });
      return { f, box: [-76, 0, -18, 76, 43, 18], paint: granite(q, (x, y, z, nx, ny) => (x > -33 && x < -16 && ny > 0.3 ? 0.9 : 0)) };
    },
  },
  // A horn that bends right over at the top, like the beak of a bird of prey
  beak: {
    look: 'granite', size: [70, 55, 24], cell: 0.95, tris: 6200, foot: -60, climb: false,
    place: { x: -3692, y: 1074, yaw_deg: 50 },            // on the rim's edge: from the draft's spot, 187 m off and behind the rim, the valley floor sees next to nothing of it
    make(q) {
      const horn = plate([[17, -60], [17.4, -8], [15.6, 4], [15.4, 11], [19, 16], [25.6, 20.4], [24.4, 22.4], [17.4, 23.4], [14.6, 26.6], [17.4, 32.4], [23.4, 35.8], [30, 35.4], [36, 31.4], [39.4, 26.2], [41.6, 19.8], [43.8, 19.2], [45, 27], [42.2, 36.4], [36.4, 45.4], [28.2, 51.8], [18.4, 55.2], [8, 53.6], [-2, 48], [-10, 39], [-16, 27.6], [-21, 14], [-25.6, 0], [-28.6, -12], [-30, -60]], [[0, 0.09, 1, 9.4], [0.02, 0.1, -1, 9.6], [0.2, 0.1, 1, 13.3], [0.22, 0.09, -1, 13.9], [-0.2, 0.16, 1, 12], [-0.22, 0.12, -1, 12], [0.1, -0.62, -1, 11.4]], [2.6, 0.75], 1.6);
      const f = worn(q, horn, { swell: 0.8, wide: 13, chip: 0.9, size: 5.6 }, (x) => st(41, 30, x));
      return { f, box: [-40, 0, -20, 49, 58, 20], paint: granite(q, (x, y, z, nx, ny) => 0.5 * st(-0.1, -0.6, ny)) };
    },
  },
};

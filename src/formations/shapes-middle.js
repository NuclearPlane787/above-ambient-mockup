// Seven formations of the middle country, the green coast and the north rim: The Plates, The Weeping Wall, The Flowerpot,
// The Bridge, The Stone Wood, The Crane, The Window. How a shape is written: CONTRACT.md. Front: -z, metres, the foot at 0.
import { chunk, rough, union, n3, LOOK, ROCK, clamp, mix, mix3, st, limb, turnedOn, cut, spin } from './kit.js';

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)), TAU = Math.PI * 2, LEAF = [0.022, 0.048, 0.024], GRASS = [0.1, 0.13, 0.045], FALL = [0.72, 0.79, 0.82];
// A function of x along a wall, looked up: it's asked a million times
const byStep = (f) => { const T = Float64Array.from({ length: 1001 }, (_, i) => f(i / 4 - 125)); return (x) => { const v = clamp((x + 125) * 4, 0, 999.99), i = v | 0; return T[i] + (T[i + 1] - T[i]) * (v - i); }; };
// Weathered stone, in beds of about `bed` m, each a shade of its own. Undersides and here and there a fresh break are paler, tops go over to `top`
function stone(q, { base, fresh, top, bed = 3, dip = 0, spread = 0.1, look, bands = 0, much = 0.6 }) {
  const T = range(64, () => 1 + q.span(-spread, spread)), o = q.spot();
  return (x, y, z, nx, ny, nz) => {
    const t = T[Math.floor((y + dip * x) / bed + 0.35 * n3(x / 19 + o[0], y / 19, z / 19 + o[1]) + 64) & 63], blot = n3(x / 7 + o[1], y / 5 + o[2], z / 7 + o[0]), c = mix3(mix3(base, fresh, clamp(0.6 * st(0, -0.7, ny) + 0.5 * st(0.25, 0.6, blot), 0, 1)), top, much * st(0.45, 0.85, ny + 0.2 * blot));
    return [c[0] * t, c[1] * t, c[2] * t, look, bands];
  };
}

// ---- The Plates ----
// One thin plate: a broken rim of flat faces, thinner outwards and its edge a little up, like a dish. tip: degrees, to: which way; gone: where a corner has broken out of it, degrees
function plate(q, [a, b, c], r, thick, tip, to, gone = null) {
  const n = 8 + Math.floor(q.span(0, 4)), turn = q.span(0, 6), E = range(n, (i) => { const t = turn + (i + q.span(-0.33, 0.33)) * TAU / n; return [Math.cos(t), Math.sin(t), r * q.span(0.8, 1)]; }), h = thick / 2, G = [-58, 44].map((s) => [Math.cos((gone + s) * TAU / 360), Math.sin((gone + s) * TAU / 360), 0.32 * r]);
  const f = (x, y, z) => { const o = (x * x + z * z) / (r * r); if (o > 2.6) return Math.hypot(x, y, z) - r * 1.1; let d = Math.abs(y - 0.07 * r * Math.min(1.2, o)) - h * (1 - 0.45 * Math.min(1.2, o)); if (d > 3) return d * 0.92; for (const [u, v, e] of E) { const w = u * x + v * z - e; if (w > d) d = w; } if (gone !== null) d = Math.max(d, Math.min(G[0][0] * x + G[0][1] * z - G[0][2], G[1][0] * x + G[1][1] * z - G[1][2])); return d * 0.92; };
  const g = spin(f, to, tip), reach = h + 0.085 * r + 1.3 * r * Math.sin(tip * TAU / 360);   // no part of it is higher or lower than that: most points needn't be turned at all
  return (x, y, z) => { const over = Math.abs(y - b) - reach; return over > 3 ? over * 0.92 : g(x - a, y - b, z - c); };
}
//            x     y     z     r    thick tip  to: small ones and big ones in turn, so that the gaps stay open
const PILE = [[-1, 0.6, 1, 17, 3.4, 4, 150], [1.5, 4.6, 0, 5, 5, 6, 200], [4, 9, -1.5, 19.5, 2.8, 9, 118, 250], [0.5, 12.6, 0.5, 4.6, 4.6, 9, 250], [2, 15.4, 2.5, 11, 2.4, 7, 350], [0, 18, 0, 4.2, 4, 12, 40], [-5, 21.8, 0.5, 24, 3.1, 9, 262, 40], [-2.5, 25.2, -1, 5, 3.6, 8, 60], [2, 28, -3, 13.5, 2.4, 12, 65], [1, 31.3, 0.3, 4.4, 5.2, 10, 290], [4.5, 34.4, 1.5, 19, 2.7, 11, 300, 160], [0.5, 37.2, 0.5, 4, 2.4, 10, 270], [-4, 39.4, 1, 9.5, 2.2, 18, 262]];

// ---- The Flowerpot ----
// A conifer: a bare foot and a few skirts of branches, each narrower than the one below. lean: m to the side for each m up
function conifer(q, [a, b, c], h, r, lean = 0) {
  const n = h > 10 ? 4 : 3, P = [[b - 3, 0.42], [b + 0.15 * h, 0.4]], turn = q.span(0, 6), lx = lean + q.span(-0.05, 0.05), lz = q.span(-0.05, 0.05);
  for (let i = 0; i < n; i++) { const y0 = b + h * (0.17 + 0.78 * i / n), y1 = b + h * (0.17 + 0.78 * (i + 1) / n), R = r * (1 - 0.8 * i / n) * q.span(0.88, 1.08); P.push([y0, R * 0.82], [y0 + 0.35, R], [y1 - 0.02, i === n - 1 ? 0.45 : R * 0.42]); } P.push([b + h, 0.12]);
  const f = turnedOn([a, c], P, (t, y) => 0.13 * r * Math.sin(3 * t + turn + y * 0.7) * (y > b + 0.17 * h ? 1 - (y - b) / h : 0)); return (x, y, z) => { const k = y - b; return f(x - lx * k, y, z - lz * k); };
}
//             x    z    height radius lean: the one at the edge hangs out over it
const WOOD = [[-9, -4, 13.5, 2.7], [-5.5, 3, 11, 2.5], [-4.5, -9, 9, 2.2], [-11.5, 3.5, 9.5, 2.4], [-0.5, -3, 12, 2.6], [-1.5, 8.5, 8, 2.2], [3, 4, 7.5, 2], [2.5, -10, 6, 1.8], [-14, -1.5, 6.5, 1.9], [-7.5, 10, 6.5, 1.9], [7, -3, 5.2, 1.7], [13, 1.5, 10, 2.1, 0.24]];

export const SHAPES = {
  plates: {
    look: 'bedded', colour: ROCK.lime, size: [50, 42, 44], cell: 0.6, tris: 6600, crease: 46, free: true, place: { yaw_deg: 40 },
    make(q) {
      const f = rough(q, union(chunk(q, { at: [-1, -5.5, 1], half: [13.5, 6, 13], yaw: 20, foot: true, chips: 9, bite: 0.5 }), ...PILE.map(([x, y, z, r, t, tip, to, gone]) => plate(q, [x, y, z], r, t, tip, to, gone))), { swell: 0.25, wide: 6, chip: 0.32, size: 2.6 });
      return { f, box: [-31, 0, -27, 29, 45, 27], paint: stone(q, { base: [0.37, 0.355, 0.29], fresh: [0.5, 0.46, 0.37], top: GRASS, bed: 2.2, look: LOOK.bedded, much: 0.5 }) };
    },
  },

  weeping_wall: {
    look: 'bedded', colour: ROCK.lime, size: [180, 40, 60], cell: 0.95, tris: 7800, crease: 56, free: true, place: { x: -675, y: -1320, yaw_deg: 232 },   // Valley Water runs along its foot: turned or moved much, it stands in the river
    make(q, { ground: land }) {
      // At its lower end the wall stops short and its top beds go on without it, with water falling free off them. Written with that end at +x, then turned over: the land falls towards -x
      //           x   notch depth, half its width, half the water's width: every fall has cut its own notch into the edge
      const ground = (x, z) => land(-x, z), o = q.spot(), FALLS = [[-84, 2.5, 3, 0.7], [-70, 6, 4.6, 1.3], [-60, 2, 2.4, 0.6], [-43, 4, 3.4, 0.9], [-27, 10, 6, 1.9], [-18, 2.5, 2.4, 0.7], [1, 6, 4.4, 1.1], [16, 3, 3, 0.75], [31, 8.5, 5.4, 1.6]], FREE = [[59, 1.2], [66, 0.75], [70, 0.7], [81, 1.4], [89, 0.8]];
      const steps = [[-99, 21], [-79, 29.5], [-52, 38.5], [-14, 35], [8, 41.5]], B = range(24, () => q.span(-0.8, 0.8)), rim = byStep((x) => { let t = steps[0][1]; const u = x + 1.4 * n3(x / 5, 1, o[1]); for (const [a, h] of steps) t = mix(t, h, st(a - 1, a + 1, u)); return t + 1.1 * n3(x / 11 + o[0], 3, 0); });
      const top = byStep((x) => { let d = 0; for (const [a, k, w] of FALLS) d = Math.max(d, k * Math.pow(clamp(1 - Math.abs(x - a) / w, 0, 1), 0.8)); return rim(x) - d; });
      // where its face stands: hollowed out under two thick beds that hang over, each bed a little out or back, a plinth at the foot
      const face = (x, y, t) => 1.4 * n3(x / 34 + o[1], 0, 0) + B[Math.floor(y / 3.1 + 0.3 * n3(x / 25, 5, o[0]) + 8) % 24] + 2.2 * st(2, 12, y) * n3(x / 10 + o[2], y / 40, 0) - 4 * st(8, -2, y) - 6 * st(t - 11.5, t - 10.5, y) - 6 * st(t - 6, t - 5.2, y);
      const wall = (x, y, z) => { const e = rim(x), t = top(x), zf = face(x, y, e); return Math.max(zf - z, y - mix(t, e, 0.6 * st(2, 30, z)), (y + 0.86 * (z - 9) - e - 3 * n3(x / 15, y / 15, o[0])) * 0.74, -93 + 0.5 * y - x + 2.5 * n3(z / 9, y / 9, o[1]), x - 46 - 0.22 * y + 2 * n3(z / 8, y / 8, o[2])) * 0.8; };
      const lip = chunk(q, { at: [66, 37.2, -3.5], half: [29, 3.7, 8], roll: 2, yaw: -3, chips: 12, bite: 0.7, worn: 0.5, skew: 0.05 }), under = chunk(q, { at: [49, 31.4, 1], half: [14, 3.8, 7.5], yaw: 5, chips: 10, bite: 0.7, worn: 0.5, skew: 0.08 });
      // a thread of water: wider and looser on its way down, with spray at its foot
      const fall = (x, w, t, z) => { const g = ground(x, z), s = q.span(0, 90), foam = limb([x - w, g - 0.3, z - 0.4], [x + w, g - 0.3, z - 0.4], 1.9, 1.5); return (a, b, c) => { const e = Math.max(Math.abs(a - x) - w, Math.abs(c - z)) - 2.8; if (e > 3) return e; const u = (t - b) / (t - g), k = clamp(u, 0, 1); return Math.min(Math.max(Math.abs(a - x - 0.35 * n3(b / 9, s, 0)) - w * (0.72 + 0.6 * k) - 0.3 * k * n3(b / 2.6, s, 5), Math.abs(c - z + 0.8 * k * k) - 0.62 - 0.35 * k, b - t - 0.4, g - 3 - b), foam(a, b, c)); }; };
      const water = union(...FALLS.map(([x, , , w]) => fall(x, w, top(x) + 0.5, face(x, 99, rim(x)) - 0.35)), ...FREE.map(([x, w]) => fall(x, w, 37, q.span(-8.5, -3.5)))), rock = rough(q, union(wall, lip, under), { swell: 0.7, wide: 8, chip: 0.55, size: 3.8 }), look = stone(q, { base: [0.22, 0.225, 0.165], fresh: [0.4, 0.38, 0.3], top: [0.075, 0.115, 0.03], bed: 3.3, look: LOOK.bedded, much: 0.95 });
      const body = union(rock, water), colour = (x, y, z, nx, ny, nz) => { const w = water(x, y, z); if (w < 0.25 || w < 1.2 && w < rock(x, y, z) - 0.2) { const g = 0.93 + 0.13 * n3(x * 1.7, y / 6, 2); return [FALL[0] * g, FALL[1] * g, FALL[2] * g, LOOK.plain, 0]; } const wet = st(-0.15, 0.45, n3(x / 5 + o[2], y / 16, 1) + 0.25 * n3(x / 2, y / 6, 7)); return [...mix3(look(x, y, z, nx, ny, nz), [0.055, 0.095, 0.025], 0.62 * wet * st(-0.5, 0.1, ny)), LOOK.bedded, 0]; };
      return { f: (x, y, z) => body(-x, y, z), box: [-99, 0, -22, 101, 46, 64], paint: (x, y, z, nx, ny, nz) => colour(-x, y, z, -nx, ny, nz) };
    },
  },

  flowerpot: {
    look: 'bedded', colour: ROCK.lime, size: [40, 44, 38], cell: 0.6, tris: 7600, crease: 56, free: true, place: { yaw_deg: 300 },
    make(q) {
      // The beck ran here once and gnawed the soft beds at its foot; the hard ones above stand out further and further, most on one side. Nothing grazes up there, so trees grow
      const o = q.spot(), lobes = (t, y) => (0.04 + 0.05 * st(8, 24, y)) * (6 + y * 0.45) * (Math.sin(3 * t + 1 + y * 0.05) + 0.7 * Math.sin(5 * t + 4)), pot = turnedOn([0, 0], [[-30, 13], [0, 7.6], [2.5, 6], [7, 4.1], [12, 4.3], [14.6, 5.8], [15.2, 8.2], [18, 9.2], [18.8, 11.6], [23.2, 13.8], [23.8, 16.2], [25.8, 16.8], [26.3, 18.4], [29.4, 18.8], [30, 16]], lobes), hang = (y) => 0.0052 * Math.max(0, y) ** 2;
      const rock = rough(q, (x, y, z) => pot(x - hang(y), y < 28 ? y + 1.5 * n3(x / 9 + o[1], z / 9, y / 20) * st(28, 25, y) - 0.06 * x * st(8, 16, y) * st(28, 25, y) : y, z), { swell: 0.6, wide: 7, chip: 0.5, size: 3.4 }), soil = (x, z) => 30 + 1.3 * n3(x / 9 + o[0], 0, z / 9), at = hang(30), trees = union(...WOOD.map(([x, z, h, r, lean]) => conifer(q, [x + at, soil(x, z) - 0.6, z], h, r, lean))), look = stone(q, { base: [0.32, 0.31, 0.25], fresh: [0.47, 0.43, 0.34], top: GRASS, bed: 3.7, look: LOOK.bedded, much: 1 });
      return { f: union(rock, trees), box: [-22, 0, -23, 31, 48, 23], paint: (x, y, z, nx, ny, nz) => { if (y > 28 && (trees(x, y, z) < 0.25 || y > soil(x - at, z) + 1.3)) { const g = 0.8 + 0.5 * n3(x / 3, y / 3, z / 3); return [LEAF[0] * g, LEAF[1] * g, LEAF[2] * g, LOOK.leaf, 0]; } return look(x, y, z, nx, ny, nz); } };
    },
  },

  bridge: {
    look: 'bedded', colour: ROCK.lime, size: [90, 38, 60], cell: 0.75, tris: 6800, crease: 46, free: true, place: { x: -20, y: -1060, yaw_deg: 200 },
    make(q, { ground }) {
      // Two spurs of the terrace above run out along the slope, a dry gorge between them. Across its mouth a thin bow of rock is all that's left of its roof.
      // You walk out on one spur, over the bow past the horn, and back on the other; or up the gorge, under it
      const o = q.spot(), bow = (x) => 25.8 + 3.6 * (1 - Math.min(1, ((x - 3) / 27) ** 2)), rise = (x, z) => { const t = clamp((z - 5) / 39, 0, 1); return mix(bow(x) + 0.5 * n3(x / 14 + o[0], 5, 0), ground(x, Math.max(44, z)) - 0.3, mix(t, st(0, 1, t), 0.3)) + 0.25 * n3(x / 4 + o[0], 0, z / 4) * (1 - t); };
      const rock = (x, y, z, a, b, c, yaw, roll = 0, bite = 0.6, more = []) => chunk(q, { at: [x, y, z], half: [a, b, c], yaw, roll, foot: true, chips: 14, bite, worn: 0.6, skew: 0.1, more });
      const spurs = union(rock(-29, 6, 18, 8.5, 40, 34, -13, 0, 0.25), rock(-37, -14, -3, 9.5, 34, 8, -14, 5), rock(-26, -24, 2, 7.5, 30, 9, 22), rock(37, 6, 18, 8, 40, 32, -9, 0, 0.25), rock(38, -10, 0, 8, 28, 8, 16, -6), rock(29, -20, 6, 5.5, 26, 10, -26));
      // its underside: it springs low from the left spur and high from the right one
      const under = (x) => bow(x) - 4 - 13 * Math.pow(clamp((4 - x) / 29, 0, 1), 1.7) - 7 * Math.pow(clamp((x - 10) / 19, 0, 1), 2) + 0.7 * n3(x / 8 + o[1], 1, 0), roof = (x, y, z) => Math.max(y - bow(x) - 1.5, under(x) - y - 0.05 * Math.abs(z), Math.abs(z - 1 + 1.5 * n3(x / 12, 2, o[2])) - 4.5 - 3 * st(12, 32, Math.abs(x - 6)), Math.abs(x) - 36) * 0.82;
      const worn = rough(q, union(spurs, roof), { swell: 0.9, wide: 10, chip: 0.6, size: 3.8 }), horns = rough(q, union(rock(-37, 14, -7.5, 9, 28, 5.6, 12, 7, 0.8, [[1.3, 1, 0, 25], [-3, 1, 0, 38]]), rock(-28.5, 9, -9, 5, 21, 3.6, -20, -5, 0.8, [[1.2, 1, 0, 19]]), rock(38.5, 15, -6, 6, 19.5, 4.6, -20, -7, 0.8, [[-1.1, 1, 0, 18]])), { swell: 0.6, wide: 8, chip: 0.5, size: 3 });
      return { f: union((x, y, z) => Math.max(worn(x, y, z), y - rise(x, z)), horns), box: [-58, 0, -24, 57, 46, 52], paint: stone(q, { base: [0.4, 0.375, 0.3], fresh: [0.54, 0.5, 0.41], top: [0.17, 0.19, 0.09], bed: 2.6, look: LOOK.bedded, much: 0.6 }) };
    },
  },

  stone_wood: {
    look: 'bedded', colour: ROCK.lime, size: [160, 32, 60], cell: 0.8, tris: 8400, crease: 46, free: true, place: { yaw_deg: 250 },
    make(q, { ground }) {
      // Beds stood on end and all tipped the same way, and the rain has cut them apart. A blade: thin, thinner upwards; its tip a point off the middle, or a slant where it broke
      const B = [], blade = ([x0, z0, h, l, t, lean = 8 + q.span(-3, 3)], i) => {
        const x = x0 + q.span(-1, 1), z = z0 + q.span(-1, 1), g = ground(x, z), top = g + h, low = g - 7, H = (top - low) / 2, s = i % 4 === 3 ? 1 : -1, thin = q.span(0.3, 0.5), c = (t - thin) / h, tip = s * q.span(0.15, 0.75) * l, broken = i % 7 === 3, a = broken ? q.span(0.5, 0.9) : q.span(1.9, 3.8), b = q.span(5, 11), k = Math.tan(lean * Math.PI / 180);
        B.push(chunk(q, { at: [x + k * (H - 7), (top + low) / 2, z], half: [l, H / Math.cos(lean * Math.PI / 180), t * 1.3], yaw: 12 + q.span(-15, 15), roll: lean, pitch: q.span(-3, 3), skew: 0.05, chips: 6, bite: 0.5, more: [[-s * a, 1, 0, H - s * a * tip], [s * b, 1, 0, H + s * b * tip], [0, c, 1, thin + c * H], [0, c, -1, thin + c * H]] }));
      };
      //  x    z   height, half its length, half its thickness at the foot, lean: three thickets, two lanes between them, stragglers at the ends
      [[-76, 2, 8, 2.2, 1.1], [-68, -7, 14, 2.8, 1.3], [-64, 7, 21, 3.4, 1.6], [-58, -3, 11, 2.6, 1.2], [-53, 12, 16, 3, 1.4], [-49, 1, 27, 4.2, 1.9], [-45, -13, 12, 2.6, 1.2], [-41, 9, 19, 3.2, 1.5], [-37, -4, 9, 2.4, 1.2],
        [-22, 6, 13, 2.8, 1.3], [-18, -8, 20, 3.4, 1.6], [-13, 3, 29, 4.2, 2], [-7, -13, 15, 3, 1.4], [-6, 13, 22, 3.4, 1.7], [-1, -2, 36, 5, 2.4], [5, 9, 18, 3, 1.5], [6, -17, 24, 3.6, 1.7, 27], [10, 0, 31, 4.4, 2.1], [16, 15, 12, 2.6, 1.3], [18, -8, 26, 3.8, 1.8], [23, 4, 17, 3, 1.5], [26, -16, 9, 2.4, 1.2], [29, 11, 21, 3.4, 1.6],
        [46, -4, 15, 3, 1.4], [51, 9, 24, 3.8, 1.7], [56, -11, 11, 2.6, 1.2], [60, 2, 18, 3.2, 1.5], [66, 13, 9, 2.4, 1.2], [70, -5, 13, 2.8, 1.3], [78, 4, 7, 2.2, 1.1]].forEach(blade);
      const f = rough(q, union(...B), { swell: 0.3, wide: 6, chip: 0.3, size: 2.2 });
      return { f, box: [-86, 0, -28, 90, 42, 28], paint: stone(q, { base: [0.33, 0.325, 0.3], fresh: [0.45, 0.43, 0.38], top: [0.2, 0.2, 0.16], bed: 4, look: LOOK.bedded, much: 0.6 }) };
    },
  },

  crane: {
    look: 'granite', colour: ROCK.granite, size: [45, 36, 16], cell: 0.55, tris: 5400, crease: 46, place: { yaw_deg: 170 },
    make(q) {
      // A mast that leans back a little and goes on well above its arm, so that nobody takes it for The Anvil
      const foot = chunk(q, { at: [13.2, 4, 0.8], half: [5.6, 11, 8], foot: true, roll: 3, chips: 14, bite: 0.8, worn: 0.5, skew: 0.14 }), mast = chunk(q, { at: [14, 15.5, -0.3], half: [4.8, 21, 5.4], yaw: 12, roll: -4, chips: 16, bite: 0.6, worn: 0.4, skew: 0.05, more: [[1, 0.09, 0, 4.2], [-1, 0.09, 0, 4.2], [0, 0.11, 1, 5], [0, 0.11, -1, 5], [0.95, 1, 0.2, 21.4], [-0.45, 1, -0.3, 20.8]] });
      // the arm: what is left of an arch whose other leg has gone. Straight for most of its length, and at its end the first metres of that leg still hang
      const o = q.spot(), arm = (x, y, z) => { const u = (17 - x) / 43.5, m = 23.6 + 3.4 * u - 4.6 * st(0.87, 1, u) + 0.7 * n3(x / 8, o[0], 0), k = mix(3.6, 1.3, Math.pow(clamp(u, 0, 1), 0.7)) + 1.6 * st(0.42, 0.18, u) + 0.35 * n3(x / 4, o[1], 0), w = mix(3.7, 1.4, clamp(u, 0, 1)), c = y - m + 0.8 * st(0.42, 0.18, u); return Math.max(Math.abs(c) - k * (1 + 0.4 * st(0.88, 0.97, u)), Math.abs(z - 1.6 * u + 0.8 * n3(x / 9, o[2], 0)) - w, -26.6 - x - 0.25 * (y - 24), x - 16, (Math.abs(c) + Math.abs(z - 1.6 * u)) * 0.72 - (k + w) * 0.6) * 0.75; };
      const f = rough(q, union(foot, mast, arm), { swell: 0.45, wide: 6, chip: 0.36, size: 2.6 });
      return { f, box: [-31, 0, -13, 26, 40, 13], paint: stone(q, { base: [0.29, 0.27, 0.255], fresh: [0.42, 0.375, 0.33], top: [0.2, 0.2, 0.18], bed: 9, spread: 0.06, look: LOOK.granite, much: 0.7 }) };
    },
  },

  window: {
    look: 'bedded', colour: ROCK.sand, size: [120, 62, 78], cell: 0.92, tris: 7000, crease: 56, climb: false, free: true, place: { x: 1945, y: -424, yaw_deg: 0 },
    make(q) {
      // The last of the caprock on the rim: broad, level on top, sheer at both ends, the hole in its middle, so that nobody takes it for The Eyelet, which is high at one end and runs out at the other. From its
      // ends it's no post either: its thickest bed hangs far out over the drop, and the block that fell out of the hole lies behind it on the level land, tipped. Its beds sink a little one way, its joints lean the other
      const o = q.spot(), lean = (x, y) => x - 0.1 * y, bedding = (x, y) => y + 0.035 * x + 1.7 * n3(x / 30, 3, o[0]), steps = (S, wide) => byStep((x) => S.reduce((t, [a, v]) => mix(t, v, st(a - wide, a + wide, x)), S[0][1]));
      // from joint to joint: how far the thickest bed hangs out, since blocks have come off its lip, and how far each part of the wall stands out
      const brow = steps([[-70, 0], [-36, 7], [-12, 13], [8, 19], [32, 15], [44, 11]], 3), jut = steps([[-70, 1], [-39, -0.6], [-26, 0.6], [20, 0.8], [33, -1]], 1.3);
      // front, back: how far out its faces stand. far: a bed well over or under a point needn't be asked. out: it's the one that hangs over, thinner towards its lip. a, b: how a bed's ends slant
      const bed = (y0, y1, x0, x1, front, back, { out = false, a = 0, b = 0 } = {}) => { const k = y0 / 7; return (x, v, z) => { const far = Math.max(y0 - 1.8 - v, v - y1) - 4.9; if (far > 3.5) return far * 0.9; const y = bedding(x, v), u = lean(x, v), w = z - 1.7 * n3(x / 21 + o[0], v / 34, 0), c = 0.9 * n3(x / 13 + k, 4, o[1]) + 0.05 * (y1 - y), f = -w - front - c - jut(u); return Math.max(y0 - 1.8 - y, y - y1 + 0.9 * n3(x / 9 + k, 0, z / 9), out ? (f - brow(u) - 1.4 * n3(x / 7, y / 9, o[2])) * 0.8 : f, w - back - c, out ? (y0 - y + 0.4 * f) * 0.9 : -99, x0 + a * (y - y0) + 2 * n3(z / 6 + o[1], v / 6, k) - u, u - x1 - b * (y - y0) - 2 * n3(z / 6 + o[2], v / 6, k)) * 0.9; }; };
      const beds = union(bed(-90, 6.6, -62, 50, 8.8, 9), bed(6.6, 9.8, -59.5, 46, 7.6, 7.6), bed(9.8, 24, -61.5, 48.5, 8, 8.2), bed(24, 26.6, -60, 45, 7, 7), bed(26.6, 47.5, -63, 47, 7.8, 7.8), bed(47.5, 58, -64, 50, 7.8, 9.2, { out: true, a: 0.2 }), bed(58, 61.6, -27, 34, 6.6, 7.4, { a: 0.5, b: -0.3 }));
      const wall = (x, y, z) => z > 17 ? z - 16 : z < -18 && y < 40 ? Math.min(-17 - z, 41.5 - y) : beds(x, y, z);      // behind it, and under what hangs over, the beds needn't be asked
      // its end has come loose: a split, wider upwards, and beyond it a tower that will go next
      const split = (x, y, z) => Math.max(21 - y, Math.abs(x + 37 + 1.4 * n3(y / 11, z / 11, o[1])) - 0.9 - 0.075 * (y - 21));
      // the hole climbs towards the back, so that you see the sky in it from far below the rim
      const hole = chunk(q, { at: [-1, 26.2, 0], half: [15, 16.4, 40], pitch: 20, skew: 0.05, chips: 0 }), piece = chunk(q, { at: [36.5, 16.5, 32], half: [8, 14, 14], yaw: 8, pitch: 24, chips: 8, bite: 0.6, worn: 0.3, skew: 0.05 }), ledge = chunk(q, { at: [35, -2, 26], half: [12, 8.4, 20], yaw: -5, pitch: 3, chips: 8, bite: 0.8, skew: 0.1 });
      const f = rough(q, union(cut(wall, split, (x, y, z) => hole(lean(x, y - 26), bedding(x, y), z)), piece, ledge), { swell: 0.9, wide: 10, chip: 0.65, size: 4.8 });
      return { f, box: [-67, 0, -34, 68, 68, 54], paint: stone(q, { base: [0.4, 0.265, 0.16], fresh: [0.5, 0.33, 0.2], top: [0.33, 0.25, 0.18], bed: 5, dip: 0.035, spread: 0.16, look: LOOK.bedded, bands: 0.5, much: 0.5 }) };
    },
  },
};

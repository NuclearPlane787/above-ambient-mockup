// Seven of the formations: the southern tableland, its walls, and the shore below. Axes and rules: CONTRACT.md and kit.js.
// Each has one idea that its outline says by itself, and a story from its own country: wind and rare rain on the tableland,
// frost and falls on its walls, lava and surf on the shore.
import { chunk, rough, union, cut, prism, shift, spin, n3, smax, clamp, mix, mix3, st, LOOK, RAD } from './kit.js';

// The country's rocks, linear: the tableland's sandstone and what sun and wind make of it, and the shore's basalt
const PAN = [0.39, 0.26, 0.16], PALE = [0.56, 0.42, 0.27], RED = [0.31, 0.15, 0.085], VARNISH = [0.15, 0.11, 0.085], EMBER = [0.62, 0.36, 0.17];
const BASALT = [0.085, 0.078, 0.074], INKY = [0.04, 0.038, 0.04], ASH = [0.17, 0.158, 0.145], LICHEN = [0.25, 0.225, 0.15];

// Layers of uneven thickness: a number for every height, -1..1, with a short step from one layer to the next
const layers = (q, y0, y1, thin, thick) => {
  const n = Math.ceil((y1 - y0) * 5) + 2, A = new Float32Array(n); let y = y0, i = 0, v = q.span(-1, 1);
  while (i < n) { y += q.span(thin, thick); for (; i < n && y0 + i / 5 < y; i++) A[i] = v; const w = q.span(-1, 1); v = Math.abs(w - v) < 0.5 ? -v : w; }
  return (h) => { const t = clamp((h - y0) * 5, 0, n - 1.001), k = t | 0; return mix(A[k], A[k + 1], t - k); };
};
// Weathered no further out than `out` and no deeper than `deep` metres: a thin edge grows no horns and wears no holes
const held = (f, g, out, deep) => (x, y, z) => { const d = f(x, y, z); return clamp(g(x, y, z), d - out, d + deep); };
// Blocks that fell off it: [x, z, size]
const fallen = (q, ground, spots, more = {}) => spots.map(([x, z, s]) => chunk(q, { at: [x, ground(x, z) + s * 0.25, z], half: [s * q.span(0.9, 1.4), s * q.span(0.55, 0.8), s * q.span(0.7, 1)], yaw: q.span(0, 180), pitch: q.span(-14, 14), roll: q.span(-14, 14), chips: 8, bite: 0.5, worn: 0.1, ...more }));
// A flat stone, uneven all round: a chunk with n more sides, each cut in by its own amount
const plate = (q, o, n = 6, bite = 0.24) => { const [a, , c] = o.half, t0 = q.span(0, 6.28), sides = Array.from({ length: n }, (_, i) => { const t = t0 + (i + q.span(-0.28, 0.28)) * 2 * Math.PI / n, u = Math.cos(t), w = Math.sin(t); return [u, q.span(-0.35, 0.3), w, Math.hypot(u * a, w * c) * (1.04 - q.span(0, bite))]; }); return chunk(q, { ...o, more: [...(o.more ?? []), ...sides] }); };
// Sandstone: bands by layer, dark desert varnish where it lies open to the sky, pale where it broke lately
const sandy = (q, bed, { low = PAN, high = PALE, red = 0.5 } = {}) => { const o = q.spot(); return (x, y, z, nx, ny, nz) => { const b = bed(y + 0.4 * n3(x * 0.1, 3.3, z * 0.1)), s = n3(x * 0.11 + o[0], y * 0.07 + o[1], z * 0.11 + o[2]); let c = mix3(low, b > 0 ? high : RED, Math.abs(b) * (b > 0 ? 0.6 : red)); c = mix3(c, VARNISH, 0.55 * st(0.35, 0.9, ny) + 0.35 * st(0.1, 0.5, s) * st(0.5, -0.1, ny)); return [...mix3(c, high, 0.4 * st(-0.2, -0.55, s)), LOOK.bedded, 0.6]; }; };

export const SHAPES = {
  // Eight hoodoos under flat hats in a half circle, leaning in towards the ninth, half as tall again, that stands by itself
  council: {
    look: 'bedded', colour: PAN, size: [76, 30, 78], cell: 0.72, tris: 7800, crease: 44, place: { yaw_deg: 127 },
    make(q, { H }) {
      const bed = layers(q, -8, H + 4, 0.7, 2.6), turn = (x, z) => [(z - x) * 0.707 + 7.5, -(x + z) * 0.707], S = turn(16, -44), stems = [], hats = [];
      const hoodoo = (x0, z0, h, R, hat, thick, lx, lz, tip) => {
        const o = q.spot(), top = h - thick * 0.6;
        stems.push((x, y, z) => { const X = x - x0 - lx * y, Z = z - z0 - lz * y, r = Math.sqrt(X * X + Z * Z), far = r - R * 3; if (far > 1.6) return far; const t = clamp(y / top, -0.2, 1), g = 1 / (r + 0.01), w = R * (0.8 + 1.3 * (1 - t) ** 2.6 + 0.25 * st(0.86, 1, t) + 0.22 * bed(y) + 0.34 * n3(X * g * 1.2 + o[0], y * 0.11, Z * g * 1.2 + o[1]) + 0.22 * n3(X * g * 3.1 + o[1], y * 0.05, Z * g * 3.1 + o[2]) * (1.15 - t)); return smax((r - w) * 0.75, y - top, 0.2); });
        hats.push(plate(q, { at: [x0 + lx * h, h - thick / 2, z0 + lz * h], half: [hat * 1.08, thick / 2, hat * q.span(0.86, 1)], yaw: q.span(0, 180), pitch: tip * lz, roll: -tip * lx, skew: 0.1, chips: 10, bite: 0.7, worn: 0.2 }, 6));
      };
      hoodoo(S[0], S[1], H, 2.9, 7.6, 3.6, -0.02, 0.03, 60);
      [[-96, 14.5, 1.9, 4.8], [-71, 19, 2.1, 5.2], [-50, 12.5, 1.7, 4.4], [-29, 20.5, 2.3, 5.8], [-5, 15, 1.9, 4.9], [26, 18.5, 2.1, 5.3], [49, 12.5, 1.8, 4.6], [73, 17, 2.1, 5.4]].forEach(([a, h, R, hat]) => { const r = 35 * q.span(0.96, 1.05), [x, z] = turn(r * Math.sin(a * RAD), r * Math.cos(a * RAD) * 0.95 - 10), l = Math.hypot(S[0] - x, S[1] - z), k = q.span(0.06, 0.1); hoodoo(x, z, h, R, hat, q.span(1.7, 2.3), (S[0] - x) / l * k, (S[1] - z) / l * k, q.span(60, 130)); });
      const heads = rough(q, union(...hats), { swell: 0.12, wide: 4, chip: 0.16, size: 2.2 }), legs = union(...stems), stone = sandy(q, bed, { red: 0.8 });
      return { f: union(heads, legs), box: [-46, 0, -42, 47, H + 1.5, 42], paint: (x, y, z, nx, ny, nz) => (heads(x, y, z) < legs(x, y, z) ? [...mix3(VARNISH, RED, 0.35 + 0.3 * n3(x * 0.2, y * 0.6, z * 0.2) - 0.25 * ny), LOOK.bedded, 0.3] : stone(x, y, z, nx, ny, nz)) };
    },
  },

  // Cut off from the rim by a joint, its blocks slid sideways one by one: from below it stands there like a stroke of lightning
  bolt: {
    look: 'bedded', colour: PALE, size: [30, 70, 26], cell: 0.66, tris: 7000, crease: 34, free: true,
    place: { x: 2728, y: -1925, yaw_deg: 180, height_m: 70, what: 'A crooked pillar of split blocks, standing 5 m off the rim like a stroke of lightning' },
    make(q, { H }) {
      const bed = layers(q, -60, H + 4, 0.9, 3.4);
      // a block between two heights, sheared: its middle goes from (x0, z0) at the bottom to (x1, z1) at the top
      const slab = (y0, y1, [x0, z0], [x1, z1], w, d, more = []) => { const m = (y0 + y1) / 2, k = (x1 - x0) / (y1 - y0), l = (z1 - z0) / (y1 - y0), F = chunk(q, { at: [0, m, 0], half: [w, (y1 - y0) / 2, d], skew: 0.05, yaw: q.span(-9, 9), chips: 11, bite: 0.36, worn: 0.35, more }); return (x, y, z) => F(x - (x0 + x1) / 2 - k * (y - m), y, z - (z0 + z1) / 2 - l * (y - m)) * 0.88; };
      const f = union(
        slab(-34, 28, [-9, -1.4], [1.6, 0], 5.6, 5.8),
        slab(26.3, 48.5, [-4.6, 2.4], [5.8, -2.4], 6.1, 5.4, [[0.12, 1, 0.1, 10.6]]),
        slab(47.1, H - 4, [-3.4, -2], [6.4, 10.4], 7.6, 6.8, [[0.2, 1, 0, 9]]),
        slab(H - 6.2, H, [6.5, 13.6], [9, 14.6], 6, 7.6, [[-0.35, 1, 0.1, 3]]));
      const beds = (x, y, z) => { const d = f(x, y, z); return Math.abs(d) < 1.5 ? d + 0.32 * bed(y + 0.12 * x) : d; };
      return { f: rough(q, beds, { swell: 0.35, wide: 8, chip: 0.4, size: 3.4 }), box: [-28, 0, -24, 20, H + 3, 28], paint: sandy(q, bed, { low: [0.47, 0.34, 0.22], high: [0.64, 0.5, 0.34], red: 0.35 }) };
    },
  },

  // One bed of the wall slid down whole and came to rest across two blocks: the path goes under it
  table: {
    look: 'bedded', colour: PAN, size: [106, 40, 42], cell: 1, tris: 6600, crease: 34,
    place: { x: 2017, y: -2066, yaw_deg: 198, what: 'A flat rock lying across two others at the foot of the south wall. The path through The Cut goes under it' },
    make(q, { ground, H }) {
      const bed = layers(q, -30, H + 6, 0.8, 2.8), at = (x, z) => ground(x, z), roll = 3.6, k = Math.tan(roll * RAD), under = (x) => 27.5 + k * x;
      const top = chunk(q, { at: [-2, 32.2, 0], half: [53, 4.4, 20], roll, pitch: 1.5, skew: 0.03, chips: 9, bite: 0.5, worn: 0.3, more: [[-1, 0, 0.5, 50], [-0.6, 0, -1, 40], [1, 0, 0.85, 54], [0.3, 0, -1, 26], [0.08, 0, 1, 19.4], [-1, -0.8, 0, 50.5]] }), upper = plate(q, { at: [9, 36.4, 1], half: [38, 2.1, 17], roll: roll + 0.4, pitch: 1.5, yaw: -5, skew: 0.05, chips: 8, bite: 0.8, worn: 0.2 }, 7, 0.3);
      const leg = (x, z, w, d, lean, yaw, y0 = at(x, z) - 6, y1 = under(x) + 1.2) => chunk(q, { at: [x, (y0 + y1) / 2, z], half: [w, (y1 - y0) / 2, d], roll: lean, yaw, skew: 0.09, chips: 13, bite: 0.5, worn: 0.4 });
      const stout = leg(-23, 9, 8.6, 8.4, -4, 8), slim = union(leg(30, -10, 6, 6.4, 5, -12, at(30, -10) - 6, 15), leg(28.4, -8.8, 4.8, 5.4, -4, 14, 13.8));
      const f = union(top, upper, stout, slim, ...fallen(q, ground, [[-37, 1, 3.6], [42, -14, 3]])), beds = (x, y, z) => { const d = f(x, y, z); return Math.abs(d) < 1.5 ? d + 0.32 * bed(y - k * x) : d; };
      const stone = sandy(q, bed);
      return { f: rough(q, beds, { swell: 0.35, wide: 9, chip: 0.4, size: 3.8 }), box: [-62, 0, -28, 60, H + 3, 28], paint: (x, y, z, nx, ny, nz) => stone(x, y - k * x, z, nx, ny, nz) };
    },
  },

  // Three dykes of basalt: the soft rock on both sides of them is long gone, and what the surf has left is bellied like sails before one wind
  sails: {
    look: 'dark', colour: BASALT, size: [90, 40, 40], cell: 0.62, tris: 6800, crease: 32, place: { yaw_deg: 280 },       // broadside to the beach: that is the way people walk past them
    make(q, { ground }) {
      // a blade: h its top, w its width, belly: how far its middle is blown out of line (towards +z), and all of it leans to +x.
      // across(): how far along it a point lies, 0 at the edge that stands to the wind, 1 at the other
      const blades = [[2, -2, 40, 28, 4, 8], [-35, 13, 25, 19, -5, 5.5], [38, -16, 33, 23, 8, 7]].map(([x0, z0, h, w, yaw, belly]) => {
        const s = Math.sin(yaw * RAD), c = Math.cos(yaw * RAD), o = q.spot(), y0 = ground(x0, z0) - 4, rise = (y) => clamp((y - y0) / (h - y0), 0, 1), luff = (t) => w * (-0.44 + 0.68 * t ** 0.72), leech = (t) => w * (0.05 + 0.62 * Math.sin(Math.PI * (0.1 + 0.66 * t)) - 0.21 * t ** 4);
        const across = (x, y, z) => { const t = rise(y), a = luff(t); return clamp(((x - x0) * c - (z - z0) * s - a) / Math.max(1, leech(t) - a), 0, 1); };
        const f = (x, y, z) => {
          const dx = x - x0, dz = z - z0, u = dx * c - dz * s, v = dx * s + dz * c, far = Math.max(Math.abs(u) - w, Math.abs(v) - belly - 5); if (far > 4) return far;
          const t = rise(y), a = luff(t), b = leech(t), k = clamp((u - a) / Math.max(1, b - a), 0, 1), out = belly * (0.35 + 2.6 * k * (1 - k)) * Math.sin(Math.PI * (0.06 + 0.86 * t)), th = 1.05 + 1.1 * (1 - t) + 0.35 * n3(u * 0.35 + o[0], y * 0.05, o[1]);
          return smax(Math.max(a - u, u - b, y - h) * 0.85, (Math.abs(v - out) - th) * 0.72, 0.4);
        };
        return { f, across, seams: Array.from({ length: 7 }, () => q.span(0.7, 1.4)), x0, reach: w * 0.8 };
      });
      const f = union(...blades.map((b) => b.f)), o = q.spot();
      // the joints in it follow its edges, so it's lighter and darker in long strips, like cloth sewn together
      const strip = (x, y, z) => { let b = blades[0]; for (const c of blades) if (Math.abs(x - c.x0) / c.reach < Math.abs(x - b.x0) / b.reach) b = c; return b.seams[Math.min(6, Math.floor(6.6 * (b.across(x, y, z) + 0.05 * n3(x * 0.1, y * 0.12, z * 0.1))))] ?? 1; };
      return { f: held(f, rough(q, f, { swell: 0.18, wide: 6, chip: 0.42, size: 3.8 }), 0.12, 0.6), box: [-50, 0, -28, 58, 42, 30], paint: (x, y, z, nx, ny) => [...mix3(mix3(BASALT.map((v) => v * strip(x, y, z)), INKY, st(6, 1, y)), ASH, 0.45 * st(0.1, 0.5, n3(x * 0.09 + o[0], y * 0.05, z * 0.09)) + 0.4 * st(0.5, 0.9, ny)), LOOK.dark, 0] };
    },
  },

  // A sea stack that the sea has left behind: it kneels on dry land, its back bent and its head bowed
  kneeler: {
    look: 'dark', colour: BASALT, size: [40, 30, 17], cell: 0.6, tris: 5600, crease: 34, place: { yaw_deg: 55, what: 'A lone stack on dry land, bent over at the middle, like somebody on their knees' },
    make(q, { H }) {
      const part = (at, half, roll, more = {}) => chunk(q, { at, half, roll, skew: 0.07, chips: 11, bite: 0.42, worn: 0.6, ...more });
      const f = union(
        part([-6, 1.6, 0.4], [12, 4.4, 5.8], -3, { more: [[-0.45, 1, 0, 6.6]] }), part([2.4, 9, 4.2], [4, 9.4, 3.1], 21, { pitch: -5 }), part([2, 9, -4.4], [3.7, 9.2, 2.6], 23, { pitch: 7 }),     // the calves flat on the ground, two thighs with a gap between them
        part([-2.4, 16.8, 0], [4.9, 3.8, 6.4], 4), part([1, 21.4, 0], [4.4, 6.4, 6.2], -38), part([5.4, 25.2, 0], [4.6, 5.4, 8], -58), part([10.4, 24.4, 0.3], [3.2, 2.9, 3], -40), part([13.6, 21.4, 0.5], [4.2, 4.7, 4.1], -24, { yaw: 14, chips: 22, bite: 0.62, worn: 0.9 }));
      const bed = layers(q, -20, 60, 0.8, 2.4), o = q.spot(), beds = (x, y, z) => { const d = f(x, y, z); return Math.abs(d) < 1.2 ? d + 0.22 * bed(y + 0.3 * x + 20) : d; };
      return { f: rough(q, beds, { swell: 0.3, wide: 6, chip: 0.35, size: 2.6 }), box: [-25, 0, -11, 21, H + 5, 11], paint: (x, y, z, nx, ny) => { const b = bed(y + 0.3 * x + 20); return [...mix3(mix3(BASALT, b > 0 ? ASH : INKY, Math.abs(b) * 0.55), LICHEN, 0.6 * st(0.45, 0.95, ny) + 0.3 * st(0.2, 0.5, n3(x * 0.15 + o[0], y * 0.12, z * 0.15))), LOOK.dark, 0]; } };
    },
  },

  // A lava flow that cooled in the sea and split into prisms: one long flight of stairs from the beach down into the water
  causeway: {
    look: 'dark', colour: BASALT, size: [120, 28, 54], cell: 0.75, tris: 6400, crease: 26,
    place: { x: 1662, y: -3286, yaw_deg: 90, what: 'Twelve six-sided black columns that walk out into the sea, each a little lower than the last' },
    make(q, { H }) {
      // the line it takes, seen from above: off the beach (x < 0) into the sea, bending all the way, so that no side sees the columns in one heap.
      // [radius, height, room to the one before it, how slanted it broke off]: they stand in ones and twos, further and further apart, and lean more the longer the surf has worked at them
      const STEPS = [[6.1, H - 0.4, 0, 0.07], [4.6, 23.4, -0.8, 0.3], [5.7, 21.4, -0.8, 0.1], [4.8, 18.4, 4.4, 0.1], [5.6, 14.4, -0.7, 0.32], [4.1, 13, 7, 0.08], [4.9, 10.2, 1.9, 0.3], [3.5, 8.8, 8, 0.1], [4.4, 6.2, -0.6, 0.3], [3.2, 5, 6.2, 0.12], [3.9, 3.7, 8.4, 0.26], [2.9, 2.2, 3.4, 0.1]];
      const C = [], col = (x, z, r, h, turn, slant = 0.15, lean = 0.03) => { const t = (turn + q.span(-12, 12)) * RAD, a = q.span(0, 6.28), b = q.span(0, 6.28); C.push({ x, z, r, h, n: Array.from({ length: 6 }, (_, i) => [Math.cos(t + i * Math.PI / 3), Math.sin(t + i * Math.PI / 3), r * 0.866 * q.span(0.9, 1.05)]), off: [0, 1].map(() => { const c = q.span(0, 6.28); return [Math.cos(c) * 0.6, Math.sin(c) * 0.6, r * q.span(0.18, 0.5)]; }), lx: lean * Math.cos(b), lz: lean * Math.sin(b), kx: slant * Math.cos(a), kz: slant * Math.sin(a), tone: q.rnd(), band: q.rnd() }); };
      let x = -29, z = -9, was = 0, log = null;
      STEPS.forEach(([r, h, room, slant], i) => {
        const k = i / (STEPS.length - 1), way = (-14 + 56 * k) * RAD, go = i ? (was + r) * 0.866 + room : 0, ax = Math.cos(way), az = Math.sin(way), turn = way / RAD, beside = (e, d, along) => [x - e * az * d + ax * along, z + e * ax * d + az * along];
        if (room > 7.5) { const d = (was * 0.866 + room / 2); col(x + ax * d + az * q.span(-2, 2), z + az * d - ax * q.span(-2, 2), q.span(1.5, 1.9), q.span(0.8, 2.6), turn, 0.4); }      // a stump, where the sea took one
        x += ax * go; z += az * go; was = r; col(x, z, r, h, turn, slant, 0.02 + 0.09 * k);
        if (i < 7 && i !== 3) { const e = i % 2 ? 1 : -1, r2 = q.span(2.6, 4.2); col(...beside(e, (r + r2) * 0.84, q.span(-2.5, 2.5)), r2, h * q.span(0.3, 0.74), turn, 0.25); }                  // the lower ones at its side
        if (i === 6) { const [a, b] = beside(1, 10.5, 5); log = shift(spin(prism([0, 0], 2.7, -8.5, 8.5), 24, 0, 84), a, 1.2, b); }                                                             // and one that fell over, whole
      });
      const one = (c, x, y, z) => { const dx = x - c.x - c.lx * y, dz = z - c.z - c.lz * y, r = dx * dx + dz * dz; if (r > (c.r + 6) ** 2) return Math.sqrt(r) - c.r; let d = y - c.h + c.kx * dx + c.kz * dz; for (const [u, v, w] of c.n) { const e = dx * u + dz * v - w; if (e > d) d = e; } for (const [u, v, w] of c.off) { const e = dx * u + dz * v + (y - c.h) * 0.8 - w; if (e > d) d = e; } return d; };
      const f = (x, y, z) => { let d = Infinity; for (const c of C) { const e = one(c, x, y, z); if (e < d) d = e; } return Math.min(d, log(x, y, z)); }, whose = (x, y, z) => { let b = C[0], d = Infinity; for (const c of C) { const e = one(c, x, y, z); if (e < d) { d = e; b = c; } } return b; };
      return { f: rough(q, f, { swell: 0.12, wide: 6, chip: 0.2, size: 2.6 }), box: [Math.min(...C.map((c) => c.x - c.r)) - 2, 0, Math.min(...C.map((c) => c.z - c.r)) - 2, Math.max(...C.map((c) => c.x + c.r)) + 2, H + 2, Math.max(...C.map((c) => c.z + c.r)) + 9], paint: (x, y, z, nx, ny, nz) => { const c = whose(x - nx * 0.3, y - ny * 0.3, z - nz * 0.3), g = 0.7 + 0.65 * c.tone; return [...mix3(mix3(BASALT.map((v) => v * g), ASH, 0.6 * st(0.5, 0.9, ny)), INKY, 0.8 * st(3.2, 1, y)), LOOK.dark, 0.1 + 0.9 * c.band]; } };
    },
  },

  // The wind has eaten the soft middle out of a pillar on the brink: a foot, a frame, a roof, and the sky burning inside like a flame.
  // Its windows look to the Cleanroom on one side and the path in The Cut on the other; the sun comes up in line with them, but it sets too far south to shine through
  lantern: {
    look: 'bedded', colour: PAN, size: [30, 38, 24], cell: 0.6, tris: 6800, crease: 36,
    place: { x: 2079, y: -1366, yaw_deg: 294, what: 'A hollow pillar on the edge of The Cut with two windows in a line. Seen from the Cleanroom, the rising sun burns in it like a flame' },
    make(q, { H }) {
      const bed = layers(q, -30, H + 4, 0.8, 2.6), o = q.spot();
      const foot = plate(q, { at: [0, 0, 0], half: [12.4, 8.5, 9.2], skew: 0.05, chips: 10, bite: 0.4, worn: 0.6, foot: true }, 5, 0.16), body = plate(q, { at: [0.4, 18, 0], half: [13.6, 11.5, 8.4], skew: 0.05, yaw: 5, chips: 12, bite: 0.4, worn: 0.9 }, 7, 0.13), roof = plate(q, { at: [-2.2, 31, 2.2], half: [17.4, 2.7, 13], roll: 5, yaw: -7, pitch: 3, skew: 0.08, chips: 10, bite: 0.8, worn: 0.3, more: [[0.3, 1, 0, 4.4], [-0.3, 1, 0.1, 5]] }, 7, 0.26), ledge = plate(q, { at: [0.6, 28, 0.6], half: [14.4, 1.5, 9.6], roll: 2, yaw: 9, skew: 0.08, chips: 9, bite: 0.8, worn: 0.3 }, 7, 0.24),
        knob = plate(q, { at: [2.4, 34.9, 0.4], half: [5, 3.3, 4.6], yaw: 25, roll: -6, chips: 11, bite: 0.7, worn: 0.4, more: [[-0.3, 1, 0, 3.4]] }, 5, 0.22);
      // the hole: a flame, broad below, drawn out to a crooked tip
      const flame = (x, y, z) => { const t = clamp((y - 7) / 19, 0, 1), m = 0.4 + 1.6 * Math.sin(t * 3) * (0.4 + t), w = 5.6 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * (1 - (1 - t) ** 1.55))) ** 0.8 * (1 - 0.25 * t) + 0.12 * Math.abs(z); return Math.max(Math.abs(x - m) - w, 7 - y, y - 26) * 0.8; };
      const room = (x, y, z) => { const u = (x - 0.6) / 7.8, v = (y - 15.6) / 8.8, w = z / 5; return (Math.sqrt(u * u + v * v + w * w) - 1) * 6; };
      const f = union(cut(union(foot, body, ledge), flame, room), roof, knob), soft = (y) => 2 * st(2.1, 0.2, Math.abs(y - 7.4)) + 1.5 * st(1.7, 0.2, Math.abs(y - 25.2)), beds = (x, y, z) => { const d = f(x, y, z); return Math.abs(d) < 3 ? d + 0.3 * bed(y + 0.05 * x) + soft(y + 0.05 * x + 0.03 * z) * st(6.5, 9, Math.hypot(x * 0.8, z)) : d; }, stone = sandy(q, bed);
      return { f: rough(q, beds, { swell: 0.3, wide: 6, chip: 0.3, size: 2.8 }), box: [-24, 0, -17, 21, H + 3, 22], paint: (x, y, z, nx, ny, nz) => { const c = stone(x, y, z, nx, ny, nz), k = 0.75 * st(1.6, 0, Math.min(room(x, y, z), flame(x, y, z))) * st(29, 26, y); return [...mix3(c, EMBER, k), LOOK.bedded, 0.6]; } };
    },
  },
};

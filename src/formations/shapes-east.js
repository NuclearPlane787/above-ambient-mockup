// Seven formations of the east: the Larches, the ice's last tongue and the coast below the desert. Shapes only: CONTRACT.md says
// what a shape is, kit.js turns it into triangles. x to the right, y up, z back; the front looks along -z.
import { chunk, rough, union, turned, limb, strand, egg as ovoid, cut, turnedOn, LOOK, ROCK, RAD, n3, smax, clamp, mix, mix3, st } from './kit.js';

const TAU = Math.PI * 2, tint = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
// Far from a part only how far its ball is matters: that keeps a row of parts quick
const near = (at, r, f) => (x, y, z) => { const d = Math.hypot(x - at[0], y - at[1], z - at[2]) - r; return d > 3 ? d : f(x, y, z); };
const plane = (nx, ny, nz, d) => { const l = Math.hypot(nx, ny, nz); return (x, y, z) => (x * nx + y * ny + z * nz) / l - d; };      // solid behind it
const nearest = (F, x, y, z) => { let m = Infinity, k = 0; F.forEach((f, i) => { const d = f(x, y, z); if (d < m) { m = d; k = i; } }); return k; };
// Broken pieces lying about: [x, z, half its size]
const rubble = (q, ground, list) => list.map(([x, z, s]) => near([x, ground(x, z), z], s * 2.4, chunk(q, { at: [x, ground(x, z) + s * 0.35, z], half: [s * q.span(1, 1.4), s * q.span(0.7, 0.9), s * q.span(0.8, 1.1)], yaw: q.span(0, 180), pitch: q.span(-18, 18), roll: q.span(-18, 18), chips: 6, bite: 0.3, worn: 0.15 })));

// A piece of a column that lies about, its axis along its own x: flat joints all round, so never quite a circle, its ends broken askew
function drum(q, { at, r, half, yaw, roll }) {
  const more = []; let t = q.rnd() * TAU; const n = 10;
  for (let i = 0; i < n; i++) { t += TAU / n * q.span(0.7, 1.3); more.push([q.span(-0.05, 0.05), Math.cos(t), Math.sin(t), r * q.span(0.93, 1.01)]); }
  for (let i = 0; i < 7; i++) { const a = q.rnd() * TAU, s = i % 2 ? 1 : -1, u = q.span(0.5, 0.9), l = Math.hypot(u, 1); more.push([s * u / l, Math.cos(a) / l, Math.sin(a) / l, (half * u + r) / l - r * q.span(0.1, 0.24)]); }
  return chunk(q, { at, half: [half, r * 1.4, r * 1.4], yaw, roll, skew: 0.09, chips: 0, worn: 0.3, more });
}

export const SHAPES = {
  seven_drums: {
    look: 'dark', colour: [0.105, 0.103, 0.118], size: [150, 22, 40], cell: 0.85, tris: 8200, free: true, place: { x: 3470, y: 1225, yaw_deg: 45 },
    make(q, { ground }) {
      // from the column's foot to its top: how far along and aside, how thick, half its length, turned, tipped up. The line bends
      // towards its top, so that from its end too there is more to see than the first drum
      const D = [[-65, 5, 8.5, 9.6, 5, 0], [-42.5, 2.5, 8.4, 6.6, -12, 0], [-20, 4.5, 8.1, 8.8, 4, 0], [-0.5, 3, 8, 5.2, -20, 0], [20.5, -2, 8.8, 9.2, -2, 56], [45.5, -9.5, 7.6, 8.2, 2, 0], [67, -19, 7, 4.8, 62, 0]];
      const P = D.map(([x, z, r, half, yaw, tip]) => { const c = Math.cos(yaw * RAD) * half * 0.8, s = Math.sin(yaw * RAD) * half * 0.8, a = ground(x - c, z - s), b = ground(x + c, z + s), roll = tip || Math.atan2(b - a, 1.6 * half) / RAD, t = roll * RAD; return { at: [x, (tip ? ground(x + 3, z) : (a + b) / 2) + half * Math.abs(tip ? Math.sin(t) : 0) + r * Math.cos(t) - 1.1, z], r, half, yaw, roll }; });
      const F = P.map((p) => near(p.at, Math.hypot(p.r, p.half) * 1.12, drum(q, p))), axis = P.map((p) => turned(p.yaw, 0, p.roll)([1, 0, 0])), beds = q.span(0, 400);
      const f = rough(q, union(...F), { swell: 0.35, wide: 7, chip: 0.3, size: 3 });
      return { f, box: [-80, -10, -32, 80, 28, 22], paint: (x, y, z, nx, ny, nz) => {
        const i = nearest(F, x, y, z), p = P[i], a = axis[i], u = (x - p.at[0]) * a[0] + (y - p.at[1]) * a[1] + (z - p.at[2]) * a[2], end = Math.abs(nx * a[0] + ny * a[1] + nz * a[2]), k = D[i][0] + u, bed = n3(k * 0.28 + beds, 2.5, 7.5);
        return [...(end > 0.75 ? tint([0.21, 0.205, 0.215], 0.9 + 0.2 * n3(y * 0.4, z * 0.4, i)) : mix3([0.085, 0.084, 0.098], [0.15, 0.143, 0.15], st(-0.1, 0.4, bed))), LOOK.dark, 0];
      } };
    },
  },

  egg: {
    look: 'granite', colour: [0.27, 0.245, 0.22], size: [60, 36, 50], cell: 0.7, tris: 6800, foot: -4, place: { x: 1080, y: 270, yaw_deg: 100 },
    make(q) {
      // a low bare dome that sheds its skin in sheets, flat enough to walk up: the upper sheet is broken off along a crooked line
      const o = q.spot(), dome = ovoid([3, -60, 0], [74, 65.6, 68]), sheet = cut(ovoid([4, -60, 1], [68, 67.1, 64.5]), (x, y, z) => x * 0.86 + z * 0.5 - 13 + 5 * n3(z * 0.07 + o[0], 1.5, x * 0.07) + 1.6 * Math.sign(n3(z * 0.17, 2.5, o[1])));
      const neck = turnedOn([0, 0], [[2, 7.4], [5.8, 4.4], [8.4, 2.6], [10.6, 2.1], [12.4, 2.5], [15, 4.6]], (a, y) => 0.5 * n3(Math.cos(a) * 1.4 + 3, y * 0.18, Math.sin(a) * 1.4)), lean = (y) => 0.1 * (y - 9);
      // the egg lies aslant on it, its thin end up to the right, a flake gone from its side and one from its brow
      const c = [1.6, 23.7, 0], U = turned(-14, 0, 43)([1, 0, 0]), L = 15.6, body = ovoid([0, 0, 0], [10.4, L, 10.4]), E = (x, y, z) => { const dx = x - c[0], dy = y - c[1], dz = z - c[2], u = dx * U[0] + dy * U[1] + dz * U[2], k = 1 - 0.29 * clamp(u / L, -1, 1); return body(Math.hypot(dx - U[0] * u, dy - U[1] * u, dz - U[2] * u) / k, u, 0) * 0.82; };
      const scars = [plane(0.35, -0.1, -0.93, 8.6), plane(-0.45, 0.35, 0.82, 9.6)].map((p) => (x, y, z) => p(x - c[0], y - c[1], z - c[2])), stone = (x, y, z) => { let d = E(x, y, z); for (const s of scars) d = smax(d, s(x, y, z), 0.5); return d; };
      const f = rough(q, union(dome, sheet, (x, y, z) => neck(x - lean(y), y, z), stone), { swell: 0.35, wide: 8, chip: 0.24, size: 3.2 });
      return { f, box: [-40, 0, -34, 44, 41, 34], paint: (x, y, z, nx, ny) => {
        if (stone(x, y, z) < 0.5 && y > 9.5) { if (Math.max(...scars.map((s) => s(x, y, z))) > -0.35) return [0.42, 0.36, 0.3, LOOK.granite, 0]; return [...mix3([0.32, 0.29, 0.255], [0.17, 0.16, 0.145], st(0.2, 0.9, ny + 0.5 * n3(x * 0.25, y * 0.25, z * 0.25))), LOOK.granite, 0]; }
        return [...(y > 6.6 && Math.hypot(x, z) < 6 ? [0.4, 0.345, 0.29] : mix3([0.22, 0.2, 0.18], [0.3, 0.265, 0.23], st(-0.1, 0.5, n3(x * 0.12, y * 0.4, z * 0.12)))), LOOK.granite, 0];
      } };
    },
  },

  hood: {
    look: 'granite', colour: [0.22, 0.205, 0.175], size: [60, 34, 46], cell: 0.75, tris: 6800, place: { x: 3110, y: 684, yaw_deg: 75 },
    make(q) {
      // a slab that goes up from the ground at the back, over, and down again in front, as part of a ring seen from its side. Its left
      // half stands in the ground, the right half is a free wing that droops, and a spike on its crown points back, like the tip of a
      // hood. a: how far round the ring, in degrees: 0 back, 90 top, 180 front
      const o = q.spot(), slab = (x, y, z) => {
        const r = Math.max(0, x + 6) / 36, l = Math.max(0, -10 - x) / 20, yc = 8.6 - 5.8 * r * r - 1.2 * l * l, zc = -1 - 4 * r + 3 * l, ry = 16.4, rz = 18.5 - 4 * l, v = (y - yc) / ry, w = (z - zc) / rz, k = Math.sqrt(v * v + w * w) + 1e-6, d = (k - 1) * k / Math.hypot(v / ry, w / rz); let a = Math.atan2(v, w) / RAD; if (a < -100) a += 360;
        const jag = 8 * n3(x * 0.14 + o[0], 2.2, o[1]) + 3.5 * Math.sign(n3(x * 0.23 + o[1], 7.1, 3.3)), from = mix(-60, 62, st(-14, 10, x)), to = mix(168, 156, r) - 70 * l * l + jag, peel = st(-0.03, 0.03, n3(x * 0.06 + o[2], a * 0.016, 4.5)), out = mix(4.4, 1.5, st(-45, 180, a)) + 1.1 * peel, inn = mix(4.4, 1.7, st(-45, 180, a));
        const spike = d > 0 ? 11.5 * Math.max(0, 1 - Math.hypot((a - 56) / 25, (x + 9) / 14)) ** 1.35 : 0, side = 2.4 * n3(y * 0.15 + o[2], z * 0.11, 5.5);
        return Math.max(d - out - spike, -d - inn, (from - a) * 0.3, (a - to) * 0.3, x - 30 + side, -30 - x + 0.22 * Math.max(0, y - 4) + side) * 0.68;
      }, f = rough(q, slab, { swell: 0.5, wide: 11, chip: 0.24, size: 4.4 });
      return { f, box: [-34, 0, -30, 34, 40, 34], paint: (x, y, z, nx, ny, nz) => {
        const under = ny < -0.25 || (nz < -0.3 && z > 0 && y < 21); return [...(under ? mix3([0.36, 0.315, 0.25], [0.21, 0.19, 0.155], st(0.1, 0.5, n3(x * 0.12, y * 0.4, z * 0.12))) : mix3([0.24, 0.225, 0.19], [0.14, 0.135, 0.115], st(0, 0.6, ny * 0.6 + 0.5 * n3(x * 0.1, y * 0.1, z * 0.1)))), LOOK.granite, 0];
      } };
    },
  },

  whistle: {
    look: 'granite', colour: [0.4, 0.285, 0.18], size: [30, 30, 30], cell: 0.55, tris: 6600, foot: -5, place: { yaw_deg: 325 },
    make(q) {
      // a cone of rock round a shaft, breached in front. Its rim is broken low, but for a tall horn beside the breach, which leans away
      // from it, and a short one across from that
      const out = [[-6, 17.4], [0, 15], [3, 13.7], [8, 11.8], [14, 9.9], [22, 8], [31, 6.2]], inn = [[0, 8.8], [5, 8], [12, 6.7], [20, 5.6], [31, 4.9]], at = (p, y) => { if (y <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (y < p[i][0]) return mix(p[i - 1][1], p[i][1], (y - p[i - 1][0]) / (p[i][0] - p[i - 1][0])); return p[p.length - 1][1]; };
      const o = q.spot(), beds = (x, y, z) => y + 0.24 * x - 0.12 * z, off = (g, to) => { const d = Math.abs(g - to); return d > Math.PI ? TAU - d : d; }, horn = (g, to, wide) => Math.exp(-((off(g, to) / wide) ** 1.5)), rim = (g, y) => 10.6 + 20 * horn(g, -0.7 + 0.066 * Math.max(0, y - 11), 0.66) + 8.6 * horn(g, 2.5, 0.6) + 1.8 * n3(Math.cos(g) * 2.1 + o[0], Math.sin(g) * 2.1, 2.5) + 1.1 * n3(Math.cos(g) * 6 + o[1], Math.sin(g) * 6, 2.5);
      const wall = (x, y, z) => {
        const X = x + 0.06 * y, Z = z - 0.02 * y, r = Math.hypot(X, Z), c = X / (r + 0.1), s = Z / (r + 0.1), g = Math.atan2(Z, X), wave = 1.1 * n3(c * 1.7 + o[1], y * 0.07, s * 1.7) + 0.5 * n3(1.5, beds(x, y, z) * 0.5 + o[2], 4.5); let a = g + TAU / 4 + 0.12; if (a > TAU / 2) a -= TAU;
        const half = (22 + 0.8 * y) * RAD + 0.1 * n3(y * 0.3, a > 0 ? 3.5 : 8.5, o[0]);
        return Math.max(r - at(out, y) - wave, at(inn, y) + 0.4 * wave - r, (y - rim(g, y)) * 0.5, (half - Math.abs(a)) * Math.max(3, r)) * 0.84;
      };
      const door = (x, y, z) => { const v = y + 1, u = x + 1.4 - 0.42 * v; return z < 3 ? 5 : Math.max(Math.abs(u) * 0.95 + 0.38 * v - 4.1, v - 7.4 + 0.5 * u, -6 - y) * 0.8; };        // where the sea came in
      const f = rough(q, cut(wall, door), { swell: 0.35, wide: 5, chip: 0.45, size: 2.6 });
      return { f, box: [-22, 0, -20, 22, 36, 20], paint: (x, y, z) => {
        const inside = Math.hypot(x + 0.06 * y, z - 0.02 * y) < at(inn, y) + 1; return [...(inside ? mix3([0.17, 0.115, 0.075], [0.34, 0.225, 0.135], st(4, 15, y)) : mix3([0.42, 0.295, 0.18], [0.29, 0.18, 0.105], st(-0.05, 0.4, n3(1.5, beds(x, y, z) * 0.4, 8.5)))), LOOK.granite, 0];
      } };
    },
  },

  amber_fall: {
    look: 'bedded', colour: [0.47, 0.24, 0.1], size: [70, 40, 50], cell: 0.72, tris: 8200, crease: 44, foot: -6, place: { x: 3503, y: 288, yaw_deg: 20, what: 'A horseshoe of orange rock above Amber Race. A spring falls free from its lip, and you can walk behind the water' },
    make(q, { ground }) {
      // the horseshoe stands upright on its two ends, which close in towards the foot, and the spring hangs in the middle of it like the
      // clapper in a bell. It stands aslant to its front, so that from the side too there is sky on both sides of the water.
      // s: along the horseshoe, t: through it, towards the back
      const o = q.spot(), C = Math.cos(36 * RAD), S = Math.sin(36 * RAD), along = (x, z) => x * C + (z - 1) * S, through = (x, z) => (z - 1) * C - x * S, spot = (s, t, y) => [s * C - t * S, y, s * S + t * C + 1];
      const oval = (s, y, a, yc, up, low) => { const v = y - yc, b = v > 0 ? up : low, k = Math.hypot(s / a, v / b) + 1e-6; return (k - 1) * k / (Math.hypot(s / a / a, v / b / b) + 1e-9); };      // its lower half is drawn out: it narrows towards the foot and never shuts
      const beds = (x, y, z) => y + 0.09 * x - 0.06 * z + 0.8 * n3(x * 0.06 + o[2], 3.5, z * 0.06), hard = (b) => n3(1.5, b * 0.27 + o[0], 4.5);      // hard beds stand out, soft ones lie back
      const ring = (x, y, z) => {
        const s = along(x, z), t = through(x, z), Y = Math.max(y, -1), h = 2 * st(-0.1, 0.1, hard(beds(x, Y, z))) - 1.1, lean = mix(-1.4, 2.4, st(4, 34, Y));
        const out = oval(s - 1.2, Y, 35.4, 17.5, 21, 24.6) - h - 1.5 * n3(s * 0.085 + o[1], Y * 0.08, 7.5) - 1.6 * st(16, 28, Y) * (st(-0.12, 0.12, n3(s * 0.19 + o[1], 2.5, 8.5)) - 0.5), inn = oval(s + 1, Y, 22.8, 14, 14.8, 21.4) + 1.2 * n3(s * 0.1 + o[2], Y * 0.1, 3.5) - 0.7 * h;
        return Math.max(out, -inn, Math.abs(t - lean) - mix(6, 5, st(0, 26, Y)) - 0.7 * h) * 0.78;
      };
      const cap = chunk(q, { at: spot(10.5, 2.2, 35.4), half: [8.6, 5, 5.4], yaw: 36, roll: -7, skew: 0.2, chips: 13, bite: 0.6, worn: 0.4 });      // what is left of the next bed, on one shoulder
      // the spring comes out of a hole in the crown and has worn a flute into it, down to the lip
      const flute = strand([[...spot(0.4, -4.2, 18), 5], [...spot(0, -2.9, 29), 4.4], [...spot(-0.4, 0.3, 32), 2.9]]), rock = rough(q, cut(union(ring, cap), flute), { swell: 0.8, wide: 9, chip: 0.45, size: 4 });
      const fall = (x, y, z) => { const u = clamp((33.2 - y) / 33.6, 0, 1), s = along(x, z), t = through(x, z) - 1.3 + 4 * Math.sqrt(u); return Math.max(oval(s, t, mix(3, 3.9, u) + 0.5 * n3(3, y * 0.13, 1), 0, 2.4, 2.4) - 0.7 * n3(s * 0.8, y * 0.06, t * 0.6) - 0.3 * n3(s * 2, y * 0.12, 3), y - 33.4) * 0.7; };
      const at = spot(0, -3.8, -0.2), spray = rough(q, ovoid(at, [6.6, 3, 4.4]), { swell: 0.9, wide: 2.6 }), foam = near(at, 9, (x, y, z) => spray(x, y - ground(x, z), z)), water = union(fall, foam), f = union(rock, water);
      return { f, box: [-42, 0, -36, 42, 45, 40], paint: (x, y, z, nx, ny) => {
        const w = water(x, y, z); if (w < rock(x, y, z)) return [...mix3([0.48, 0.67, 0.8], [0.86, 0.92, 0.95], st(-0.35, 0.3, n3(x * 0.8, y * 0.05, z * 0.3) + st(4, 0, y))), LOOK.ice, 0];
        const b = beds(x, y, z), streak = Math.abs(ny) < 0.6 ? st(0.15, 0.5, n3(along(x, z) * 0.28, y * 0.03, through(x, z) * 0.28 + 6)) : 0;      // dark where rain runs down it, and where the spray keeps it wet
        return [...tint(mix3(mix3([0.56, 0.27, 0.09], [0.36, 0.14, 0.055], st(0.3, -0.3, hard(b))), [0.64, 0.44, 0.22], st(0.3, 0.55, n3(b * 0.42, 1.5, 4.5))), (1 - 0.3 * streak) * mix(0.62, 1, st(0.6, 4.5, w))), LOOK.bedded, 0.5];
      } };
    },
  },

  oldest: {
    look: 'leaf', colour: ROCK.larch, size: [30, 48, 28], cell: 0.55, tris: 7800, crease: 72, foot: -2, place: { yaw_deg: 190 },
    make(q) {
      // three trunks from one root: [x, y, z, radius] from the foot up. The tall one leans one way, the second bows out and stands up
      // again, the third goes off low like an elbow and lost its top long ago
      const T = [[[0, -2, 0, 3], [-1, 6, 0.5, 2.3], [-2.6, 20, 1.2, 1.7], [-1.6, 34, 0.6, 1.1], [0.4, 47.4, 0, 0.4]], [[1, -2, 0.5, 2.4], [4.8, 6, 2.6, 1.8], [8.8, 15, 4.4, 1.35], [9.9, 24, 4.8, 1], [9.4, 36, 4, 0.4]], [[-1, -2, -0.6, 2.2], [-6, 4.2, -3.2, 1.7], [-10.2, 8.4, -5.6, 1.35], [-11.7, 14, -6, 1.1], [-11.3, 25, -5.6, 0.75]]];
      const on = (P, y) => { let i = 1; while (i < P.length - 1 && P[i][1] < y) i++; const t = clamp((y - P[i - 1][1]) / (P[i][1] - P[i - 1][1]), 0, 1); return P[i].map((v, k) => mix(P[i - 1][k], v, t)); };
      const roots = Array.from({ length: 7 }, (_, i) => { const a = (i + q.span(-0.32, 0.32)) / 7 * TAU, r = q.span(5.6, 9), c = Math.cos(a), s = Math.sin(a), k = q.span(-0.25, 0.25); return strand([[c * 1.4, 4.2, s * 1.4, 1.5], [c * 3.6, 0.9, s * 3.6, 1.15], [(c - k * s) * r, -1.2, (s + k * c) * r, 0.7]]); });      // they grip the ground before they go into it
      const spurs = [[-11.5, 20.5, -5.7, -14.7, 22.4, -6.8], [-11.4, 23, -5.6, -9.1, 25.4, -4.2], [-1.9, 13, 1, -6, 14.6, 2.4]].map(([a, b, c, d, e, g]) => limb([a, b, c], [d, e, g], 0.6, 0.34)), wood = union(...T.map(strand), ...roots, ...spurs), F = [];
      // a whorl of boughs: flat fans of needles that go out from the trunk, each its own length, and hang at the ends
      const tier = (x0, y0, z0, r, tall, droop) => { const n = 4 + Math.floor(q.rnd() * 2), ph = q.rnd() * TAU, B = Array.from({ length: n }, (_, i) => { const a = ph + (i + q.span(-0.25, 0.25)) / n * TAU, l = r * q.span(0.72, 1.12); return [Math.cos(a), Math.sin(a), l, l * q.span(0.3, 0.42), q.span(-0.5, 0.5)]; }); F.push(near([x0, y0, z0], r * 1.3 + 1, (x, y, z) => {
        const dx = x - x0, dy = y - y0, dz = z - z0; let m = Infinity; for (const [c, s, l, w, up] of B) { const u = dx * c + dz * s, v = dz * c - dx * s, t = clamp(u / l, 0, 1), k = w * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.15 + 0.12) * 2.6)), hang = up * t + droop * (t * t - 0.25 * t) + 0.35 * v * v / w, d = Math.max(Math.hypot(Math.max(0, Math.abs(v) - k * 0.5), Math.max(0, -u, u - l * 0.9)) - k * 0.5, Math.abs(dy + hang) - tall * (1 - 0.4 * t) * 0.5) * 0.7; if (d < m) m = d; } return m; })); };
      // the boughs lie in flat plates with sky between them: [height, reach, to which side]
      const crown = (P, list) => list.forEach(([y, r, side]) => { const [x, , z] = on(P, y), a = side * RAD; tier(x + Math.cos(a) * r * 0.2, y, z + Math.sin(a) * r * 0.2, r, r * 0.2 + 1.2, r * 0.32); });
      crown(T[0], [[21, 6.4, 170], [26, 8, 20], [31.4, 6.2, 200], [35.2, 6, -40], [39.8, 4.4, 130], [43.4, 3, 0], [46.4, 1.7, 90]]); crown(T[1], [[17, 4.6, 60], [21.6, 5.4, 100], [27.4, 4.4, -20], [31.4, 3.6, 160], [35, 2, 0]]); crown(T[2], [[12.4, 4.4, 230], [17, 3.8, 60]]);
      const leaves = rough(q, union(...F), { swell: 0.45, wide: 1.9, chip: 0.28, size: 1.6 }), f = union(wood, leaves);
      return { f, box: [-20, 0, -16, 20, 51, 16], paint: (x, y, z, nx, ny) => (leaves(x, y, z) < wood(x, y, z) ? [...mix3([0.36, 0.19, 0.028], [0.62, 0.4, 0.07], clamp(0.45 + 0.35 * ny + 0.5 * n3(x * 0.4, y * 0.4, z * 0.4), 0, 1)), LOOK.leaf, 0] : [...tint(ROCK.bark, 1.15 + 0.4 * n3(x, y * 0.2, z)), LOOK.wood, 0]) };
    },
  },

  marbles: {
    look: 'granite', colour: [0.4, 0.27, 0.17], size: [110, 26, 42], cell: 0.75, tris: 7600, free: true, place: { x: 3500, y: -1560, yaw_deg: 285 },
    make(q, { ground }) {
      // from the big one to the small one: [along, aside, radius]; the smaller, the further it rolled, and the more aside. The beds of the rock they came from show as stripes, turned another way in each
      const S = [[-42, -4, 13.4], [-8, -7, 9.2], [16, -2, 6.6], [34, 8, 4.6], [50.5, 21, 3]].map(([x, z, r]) => { const R = [r * q.span(0.97, 1.04), r * q.span(0.94, 0.99), r * q.span(0.96, 1.04)]; return { at: [x, ground(x, z) + R[1] - 0.09 * r, z], r, R, bed: turned(q.span(0, 360), q.span(20, 70), 0)([0, 1, 0]), o: q.span(0, 300) }; });
      const F = S.map((s, k) => { const b = ovoid(s.at, s.R), cuts = [0, 1, 2, 3, 4].map(() => { const a = q.rnd() * TAU, e = q.span(-0.3, 1); return plane(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), s.r * q.span(0.86, 0.95)); }), w = s.r * 0.05, crack = k === 1 ? plane(0.93, 0.25, 0.28, 2.4) : null; return near(s.at, s.r * 1.08, (x, y, z) => { const X = x - s.at[0], Y = y - s.at[1], Z = z - s.at[2]; let d = b(x, y, z); for (const c of cuts) d = smax(d, c(X, Y, Z), w); if (crack) d = Math.max(d, 0.55 - Math.abs(crack(X, Y, Z) + 0.5 * n3(Y * 0.3, Z * 0.3, 4))); return d; }); });
      const f = rough(q, union(...F), { swell: 0.4, wide: 6, chip: 0.4, size: 3.4 });
      return { f, box: [-60, -8, -22, 60, 32, 28], paint: (x, y, z, nx, ny) => { const s = S[nearest(F, x, y, z)], u = (x - s.at[0]) * s.bed[0] + (y - s.at[1]) * s.bed[1] + (z - s.at[2]) * s.bed[2], b = n3(u * 0.3 + s.o, 1.5, 6.5) + 0.25 * n3(x * 0.3, y * 0.3, z * 0.3); return [...tint(mix3(mix3([0.4, 0.265, 0.165], [0.49, 0.36, 0.24], st(0, 0.4, b)), [0.31, 0.175, 0.105], st(0.1, 0.5, -b)), 1 - 0.2 * st(0.3, 0.9, ny)), LOOK.granite, 0]; } };
    },
  },
};

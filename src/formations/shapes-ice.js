// Seven formations of the ice country and the cold coast: The Frozen Fall, The Fringe, The Blue Door, The Horns, The Fold, The Crown, The Prow.
// Axes as in kit.js: x to the right seen from behind, y up, the front looks along -z. `ground` is the land in the same axes, so what hangs on a wall finds its wall.
import { ball, chunk, rough, union, smin, smax, n3, LOOK, ROCK, clamp, mix, mix3, st, RAD, cut, block } from './kit.js';

const { abs, min, max, sqrt, sin, cos, floor, round, atan2, hypot, PI } = Math;
const DARK = [0.09, 0.092, 0.1], PALE = [0.5, 0.62, 0.69], DEEP = [0.085, 0.27, 0.5], SNOWY = [0.74, 0.79, 0.83];

// Many small things in a row: each point only asks those near it. items: { f, x0, x1 }: how far each reaches in x; pad: what "nothing near" says, in m
function crowd(items, pad = 9, w = 4) {
  const lo = min(...items.map((i) => i.x0)) - pad, n = Math.ceil((max(...items.map((i) => i.x1)) + pad - lo) / w), B = Array.from({ length: n }, (_, k) => items.filter((i) => i.x1 + pad > lo + k * w && i.x0 - pad < lo + (k + 1) * w).map((i) => i.f));
  return (x, y, z) => { const L = B[floor((x - lo) / w)]; let d = pad; if (L) for (let i = 0; i < L.length; i++) { const e = L[i](x, y, z); if (e < d) d = e; } return d; };
}
// One icicle: r thick at the root (y1), thin at the tip (y0), a little bent and lumpy, as drip after drip made it
function icicle(q, x, z, y1, y0, r) {
  const a = q.span(-0.03, 0.03), b = q.span(-0.03, 0.03), s = q.span(0, 90), L = y1 - y0, tip = min(0.32, r * 0.3);
  return { x0: x - r * 1.4 - 1, x1: x + r * 1.4 + 1, f: (px, y, pz) => { const t = clamp((y - y0) / L, 0, 1), dx = px - x - a * (y1 - y), dz = pz - z - b * (y1 - y), h = min(1, max(0, y1 - y) / (r * 1.5)), R = (tip + (r - tip) * t ** 0.72) * (1 + 0.16 * n3(s, y * 0.42, s)) * sqrt(h * (2 - h)); return max((sqrt(dx * dx + dz * dz) - R) * 0.9, y0 - y, y - y1); } };
}
// Where the land reaches height y on the line x, going back from the front
const wallAt = (ground, x, y, from, to) => { for (let z = from; z < to; z += 1) if (ground(x, z) >= y) return z; return to; };

export const SHAPES = {
  // A spring under the rim, frozen as it ran: three curtains of ice pipes one under the other, each wider and further out than the last, and a ribbed cone of ice where they end
  frozen_fall: {
    look: 'ice', colour: PALE, size: [50, 110, 100], cell: 1.05, tris: 7986, climb: false, crease: 52, place: { x: -1180, y: 1850, yaw_deg: 270, height_m: 111 },
    make(q, { ground, H }) {
      const steps = [{ c: 8, top: H - 4, end: 70, w0: 9, w1: 13 }, { c: -7, top: 77, end: 45, w0: 7, w1: 17 }, { c: 7, top: 54, end: 22, w0: 6.5, w1: 17 }], pipes = [], F = [];
      for (const s of steps) {
        const v = s.v = wallAt(ground, s.c, s.end + 4, 0, 150) - 4, n = round(s.w1 * 2 / 2.9), fall = s.top - s.end;
        for (let i = 0; i < n; i++) {
          const u = clamp((i + 0.5 + q.span(-0.34, 0.34)) / n * 2 - 1, -1, 1), out = max(0, (abs(u) * s.w1 - s.w0) / (s.w1 - s.w0)), y1 = s.top - out ** 0.8 * fall * 0.52 - q.span(0, 3), r = q.span(1.5, 3.1) * (1 - 0.3 * abs(u)), y0 = s.end + (q.rnd() < 0.34 ? q.span(-9, -4) : q.span(-1, 11)) + abs(u) * 3;
          pipes.push(icicle(q, s.c + u * s.w1, v + u * u * 5 + q.span(-1, 1), y1, y0, r));
        }
        F.push((x, y, z) => { const w = mix(s.w0, s.w1, clamp((s.top - y) / fall / 0.52, 0, 1) ** 1.25) - 1.4, X = x - s.c; return smax(smax(abs(X) - w, v + 1.5 + 5 * (X / s.w1) ** 2 - z, 2.5), smax(y - s.top + 1 - (z - v) * 0.3 + X * X * 0.04, s.end + 8 - y, 2), 2); });
      }
      const all = crowd(pipes, 8), low = steps[2], bx = low.c - 5, bz = low.v - 5, by = ground(bx, bz) - 1, side = [[-9, 30], [-2, 26.5], [2, 20.5], [6.5, 14], [12, 8.5], [17.5, 3.8], [21, 0]], cone = (x, y, z) => {
        const Y = y - by, dx = x - bx, dz = (z - bz) * (z < bz ? 0.76 : 1), r = sqrt(dx * dx + dz * dz), a = atan2(dz, dx); let i = 0; while (i < 5 && side[i + 1][0] < Y) i++; const R = max(0, mix(side[i][1], side[i + 1][1], clamp((Y - side[i][0]) / (side[i + 1][0] - side[i][0]), 0, 1)));
        return max((r - R * (1 + 0.055 * sin(a * 15 + 3 * n3(a * 2, Y * 0.05, 3)) + 0.13 * n3(a * 1.6, Y * 0.1, 9))) * 0.62, Y - 21);
      };
      const film = (x, y, z) => { const c = y > 77 ? mix(-1, 8, st(74, 96, y)) : mix(2, -3, st(30, 66, y)), w = 5 + 1.6 * n3(y * 0.09, 4, 1); return z < low.v - 2 || y > H + 1 ? 9 : max((y - ground(x, z) - 4.5 * (1 - ((x - c) / w) ** 2)) * 0.4, (abs(x - c) - w) * 0.7); };
      const body = union(...F), f = rough(q, (x, y, z) => smin(smin(min(body(x, y, z), film(x, y, z)), all(x, y, z), 1.6), cone(x, y, z), 2), { swell: 0.35, wide: 6, chip: 0.3, size: 3.4 });
      return { f: cut(f, ball([-16.2, 48.1, 64.5], 0.9)), box: [-32, 0, -4, 32, H + 6, steps[0].v + 24], paint: (x, y, z, nx, ny, nz) => {      // the cut: the tip of an icicle too thin for the grid, which left a crumb in the air
        const streak = clamp(0.5 + 0.7 * n3(x * 0.42, y * 0.045, z * 0.3), 0, 1), back = cone(x, y, z) > 1 ? clamp(all(x, y, z) * 0.3, 0, 1) : 0, c = mix3(mix3([0.3, 0.48, 0.6], [0.6, 0.72, 0.78], streak), DEEP, back * 0.7 * (1 - max(0, ny))); return [...mix3(c, SNOWY, st(0.55, 0.9, ny)), LOOK.ice, 0];
      } };
    },
  },
  // A shelf of dark rock high in the wall. The pond on it runs over at one place and freezes: a long broken curtain of icicles, longest under the spill
  fringe: {
    look: 'dark', colour: DARK, size: [120, 45, 60], cell: 1.05, tris: 7800, climb: false, crease: 58, place: { x: -2210, y: 2764, yaw_deg: 153, height_m: 48, what: 'A shelf in the north wall with a frozen pond, and a curtain of icicles up to 36 m long under it' },
    make(q, { ground, H }) {
      const lip = (x) => 5 * n3(x * 0.045, 3, 8) + 1.5 * n3(x * 0.15, 5, 2), slabs = [[-51, 10, 42.6, 2.6, 9], [-47, 14, 38.4, 2.8, 3], [-25, 14, 40, 4.2, -2], [0, 14, 39.6, 4.6, -4], [21, 10, 38.8, 3.8, 0], [47, 13, 39, 3.2, 5], [48, 9, 44, 2.6, 7]].map(([x, w, y, t, z]) => chunk(q, { at: [x, y, 32 + z], half: [w, t, 33], yaw: q.span(-5, 5), roll: y > 43 ? -11 : q.span(-2.5, 2.5), chips: 12, bite: 0.6, worn: 0.4, skew: 0.09 }));
      const root = (x, y, z) => max(abs(x + 2) - 52 + 0.6 * (H - y), y - 38, 35 - 0.11 * (z - 9) + 1.8 * n3(x * 0.07, 1, z * 0.07) - y, 10 - z + 3 * n3(x * 0.09, y * 0.1, 4)), rock = rough(q, union(...slabs, root), { swell: 0.7, wide: 9, chip: 0.8, size: 5 });
      const ice = [], at = [[-57, 12, 1.2], [-53, 22, 1.8], [-49, 16, 1.4], [-45, 9, 1.1], [-31, 13, 1.3], [-27, 27, 2.2], [-22.5, 35, 3], [-18, 24, 1.9], [-14, 38, 3.3], [-9, 31, 2.6], [-5, 20, 1.7], [-1.5, 28, 2.2], [2.5, 14, 1.4], [11, 11, 1.2], [15, 25, 1.9], [19, 17, 1.5], [28, 36, 2.8], [32, 23, 1.8], [36, 12, 1.2], [46, 17, 1.4], [50, 29, 2.1], [54, 13, 1.2]];
      for (const [x, L, r] of at) { const X = x + q.span(-0.6, 0.6), z = lip(X) + (x > -47 && x < -40 ? 5 : 1.5) + q.span(-0.8, 0.8); ice.push(icicle(q, X, z, 38.5, max(1, 37 - L * q.span(0.97, 1.03)), r * 1.15)); if (L > 23) for (const e of [-1, 1]) if (q.rnd() < 0.7) ice.push(icicle(q, X + e * r * 1.2, z + q.span(0.4, 1.4), 38.5, 37 - L * q.span(0.4, 0.66), r * 0.66)); }
      const hang = crowd(ice, 8), spill = (x, y, z) => { const u = (x + 13) / 17, k = lip(x) - 0.7 + 0.8 * n3(x * 0.5, y * 0.05, 4); return max((abs(u) - 1) * 14, z > k + 1 ? abs(y - 44.4 - 0.05 * (z - k)) - 1.2 : max(k - 1.8 * (1 - u * u) - z, y - 45.4), z - 14, 33 + 6 * u * u - y); };
      const pond = (x, y, z) => max(hypot((x + 10) / 1.8, z - 25) - 17 - 3 * n3(x * 0.08, 2, z * 0.08), abs(y - 45) - 1), cold = rough(q, union(hang, spill, pond), { swell: 0.25, wide: 4 });
      return { f: union(rock, cold), box: [-68, 0, -14, 66, H + 6, 72], paint: (x, y, z, nx, ny) => {
        if (cold(x, y, z) < rock(x, y, z)) return [...mix3(mix3([0.33, 0.5, 0.61], [0.62, 0.73, 0.79], clamp(0.5 + 0.7 * n3(x * 0.6, y * 0.07, z), 0, 1)), SNOWY, st(0.5, 0.9, ny)), LOOK.ice, 0];
        return [...mix3(DARK, [0.15, 0.145, 0.14], clamp(0.5 + 0.8 * n3(x * 0.03, y * 0.32, z * 0.03), 0, 1)), LOOK.dark, 0];
      } };
    },
  },
  // The snout of the glacier. Where The Step comes down for the last time the ice has split into blocks, and every one has tipped the same way: a saw
  // of ice, each tooth steep on one side and sloping on the other, from wherever you look. The front row has come loose, a crevasse open to the sky
  // behind it, and the meltwater has eaten a narrow pointed door through it all, blue inside
  blue_door: {
    look: 'ice', colour: PALE, size: [60, 34, 66], cell: 0.95, tris: 8000, crease: 36, place: { x: 552, y: 1535, yaw_deg: 196, height_m: 38, what: 'The mouth of an ice cave where The Step ends, blue inside, with a river coming out. You can walk 50 m in' },
    make(q, { H }) {
      // One tooth: from xa (its steep side) to xb, d: half as deep as it is, peak: how high at xa; down: how fast its top falls towards xb, back: and towards the glacier
      const tooth = (xa, xb, z, d, peak, down, back = 0, pitch = 0) => { const w = (xb - xa) / 2, b = peak / 2 + 2; return chunk(q, { at: [(xa + xb) / 2, b - 4, z], half: [w + 0.5, b, d], yaw: q.span(-4, 4), pitch, roll: q.span(13, 16), chips: 6, bite: 0.16, worn: 0.2, foot: true, skew: 0.03, more: [[down, 1, back, b - down * w - back * d]] }); };
      const X = [-26, -16, -5.5, 9.5, 19, 27.5], row = (z, d, tops, down, back, pitch) => tops.map((h, i) => tooth(X[i], X[i + 1] + 0.8, z + q.span(-0.8, 0.8), d, h, down[i], i === 2 ? back * 0.62 : back, pitch));
      const gate = union(...row(8, 6, [35, 32, 43.9, 28, 38], [1.5, 1.1, 1.3, 1.5, 1.4], 0.45, -9));
      const body = union(...row(27, 7.8, [27, 21, 30, 20, 25], [1.3, 0.8, 0.52, 1.2, 1.2], 0.56), ...row(42, 8.4, [25, 20, 29, 21, 23], [1.2, 0.7, 0.5, 1.1, 1.1], 0.54), ...row(57.5, 9, [27, 25, 29, 25, 26], [0.8, 0.6, 0.45, 0.8, 0.8], 0.2)), a = q.spot(), outer = rough(q, union(gate, body), { swell: 0.5, wide: 11, chip: 0.6, size: 5.5 });
      const door = (x, y, z) => {                                     // a leaf set on its stalk, leaning a little; lower the further in
        const k = clamp(z / 62, 0, 1), tall = mix(28, 17.5, min(1, k * 1.8)), t = clamp(y / tall, 0, 1.1), c = 2 - 0.13 * y + 1.6 * sin(k * 4) * k, w = mix(6.2, 6.8, min(1, k * 2)) * (0.93 + 0.33 * t - 1.26 * t ** 1.7) + 0.5 * n3(y * 0.24 + a[0], z * 0.2, a[1]) + 0.3 * n3(y * 0.6, z * 0.5, a[2]); return max((abs(x - c) - w) * 0.72, (y - tall) * 0.8);
      };
      const rift = (x, y, z) => max(abs(z - 16.6 - 0.06 * x - 1.2 * n3(x * 0.1, y * 0.1, 3)) - 3 * clamp((y - 10) / 14, 0, 1.3), 10 - y);
      return { f: cut(outer, door, rift), box: [-40, 0, -7, 40, H + 8, 72], paint: (x, y, z, nx, ny, nz) => {
        const k = clamp(z / 45, 0, 1); if (door(x, y, z) < 1 && !(nz < -0.75 && z < 6)) return [...mix3([0.2, 0.5, 0.74], [0.03, 0.17, 0.42], clamp(k * 1.1 + 0.2 * n3(x * 0.3, y * 0.4, z * 0.2), 0, 1)), LOOK.ice, 0];
        const c = mix3(PALE, [0.3, 0.42, 0.5], clamp(0.5 + 0.9 * n3(x * 0.04, y * 0.3, z * 0.04), 0, 1)); return [...mix3(mix3(c, [0.15, 0.4, 0.62], rift(x, y, z) < 0.8 ? 0.7 : 0), SNOWY, st(0.45, 0.8, ny)), LOOK.ice, 0];
      } };
    },
  },
  // Two horns of black rock, all that is left of a ring the ice went through: the tall one bends far over, the short one looks up at it
  horns: {
    look: 'dark', colour: [0.06, 0.06, 0.068], size: [80, 48, 22], cell: 0.85, tris: 6500, crease: 34, foot: 6, place: { x: 2486, y: 1618, yaw_deg: 122, height_m: 51, width_m: 86 },
    make(q, { ground, H }) {
      // One horn along an arc: middle [cx, cy], radius R, from angle a0 to a1 (degrees, 0 = to the right, 90 = up), w and t: half its width and its thickness at the root
      const horn = (cx, cy, R, a0, a1, w, t, z0, lean) => { const A0 = a0 * RAD, A1 = a1 * RAD, dir = Math.sign(A1 - A0), half = (A0 + A1) / 2; return (x, y, z) => {
        const X = x - cx, Y = y - cy, r = sqrt(X * X + Y * Y); let a = atan2(Y, X) - half; a = half + a - 2 * PI * round(a / (2 * PI)); const s = clamp((a - A0) / (A1 - A0), -0.6, 1), k = max(0, 1 - max(0, s)), hw = w * (0.05 + 0.95 * k ** 0.85) * (s < 0 ? 1 - s * 0.3 : 1), ht = t * (0.08 + 0.92 * k ** 0.7) * (s < 0 ? 1 - s * 0.8 : 1), u = abs(r - R) / hw, v = abs(z - z0 - lean * max(0, y)) / ht;
        return max((max(u, v, (u + v) * 0.68) - 1) * min(hw, ht) * 0.9, (a - A1) * dir * r - 0.4, (A0 - a) * dir * r - 9);
      }; };
      const tall = horn(-2, 17, 30, 198, 56, 10.5, 9.5, 13, 0.05), low = horn(16, 11, 19.5, -20, 120, 8.5, 7.5, 12, -0.06), whole = union(tall, low), broken = rough(q, whole, { swell: 0.9, wide: 10, chip: 1.15, size: 6 });
      const f = (x, y, z) => { const k = st(5, 21, min(hypot(x - 15, y - 42), hypot(x - 6, y - 28))); return k >= 1 ? broken(x, y, z) : mix(whole(x, y, z), broken(x, y, z), k); };
      return { f, box: [-48, 0, -5, 48, H + 5, 32], paint: (x, y, z, nx, ny) => { const b = clamp(0.5 + 0.9 * n3(x * 0.12, y * 0.12, z * 0.12), 0, 1); return [...mix3(mix3([0.045, 0.045, 0.052], [0.1, 0.098, 0.1], b), [0.2, 0.19, 0.18], st(0.55, 0.8, n3(x * 0.2 + 9, y * 0.2, z * 0.2)) * 0.7), LOOK.dark, 0]; } };
    },
  },
  // Beds laid flat, then pushed until they lay down on themselves: white hard ones that stand out, black soft ones that have worn back
  fold: {
    look: 'granite', colour: [0.05, 0.048, 0.055], size: [220, 90, 34], cell: 1.6, tris: 7800, crease: 48, place: { x: 2872, y: 1926, yaw_deg: 125, height_m: 93 },
    make(q, { H }) {
      // The line the beds follow, as the viewer in front sees it: an S. His right is -x
      const P = [[-122, 8], [-70, 10], [-20, 9], [30, 10], [62, 12], [80, 18], [86, 27], [78, 37], [58, 41], [20, 45], [-20, 50], [-56, 55], [-77, 58], [-86, 67], [-78, 76], [-54, 80], [-10, 79], [40, 77], [80, 78], [124, 83]], L = [];
      for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 4; k++) { const p = P[max(0, i - 1)], a = P[i], b = P[i + 1], c = P[min(P.length - 1, i + 2)], t = k / 4, h = (m) => 0.5 * (2 * a[m] + (b[m] - p[m]) * t + (2 * p[m] - 5 * a[m] + 4 * b[m] - c[m]) * t * t + (3 * a[m] - p[m] - 3 * b[m] + c[m]) * t ** 3); L.push([h(0), h(1)]); } L.push(P[P.length - 1]);
      const sum = (x, y) => { let best = 1e9, s = 0; for (let i = 0; i < L.length - 1; i++) { const [ax, ay] = L[i], bx = L[i + 1][0] - ax, by = L[i + 1][1] - ay, t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by), 0, 1), dx = x - ax - bx * t, dy = y - ay - by * t, d = dx * dx + dy * dy; if (d < best) { best = d; s = bx * dy - by * dx < 0 ? -1 : 1; } } return s * sqrt(best); };
      const nx = 176, ny = 80, G = new Float32Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) G[j * nx + i] = sum(i * 1.5 - 132, j * 1.5 - 14);      // worked out once, then looked up
      const side = (x, y) => { const a = clamp((x + 132) / 1.5, 0, nx - 1.01), b = clamp((y + 14) / 1.5, 0, ny - 1.01), i = a | 0, j = b | 0, k = j * nx + i, u = a - i; return mix(mix(G[k], G[k + 1], u), mix(G[k + nx], G[k + nx + 1], u), b - j); };
      const o = q.spot(), T = 10.4, slip = (v, y) => (v + 0.3 * (y - 45) < -26 ? -3.8 : v + 0.22 * (y - 45) > 47 ? 3 : 0), bed = (x, y, z) => side(-x + 0.15 * (z - 17) + 2 * n3(x * 0.04, y * 0.05, o[0]), y + slip(-x, y) + 1.8 * n3(x * 0.035 + o[1], y * 0.05, z * 0.03)), hard = (n) => abs(n) < 3.8 || (n > 6.4 && n < 9.3) || (n < -6.6 && n > -9.1), rise = (n) => 1.8 * max(st(4.2, 3.4, abs(n)), st(6, 6.8, n) * st(9.7, 8.9, n), st(-6.2, -7, n) * st(-9.5, -8.7, n));
      const f0 = (x, y, z) => {
        const n = bed(x, y, z), v = -x, joint = 2.4 * n3(floor((x + 0.3 * y + 300) / 21) * 3.7 + 0.5, z < 17 ? 2.5 : 8.5, o[2]), depth = 14.5 + joint - 0.04 * y, zz = abs(z - 17 + 5 * st(52, 74, y) - 4 * st(14, 38, y) * (1 - st(52, 74, y))), end = v > 0 && y > 58 ? v - 110 - 2.3 * min(0, n) + (hard(n) ? -2.5 : 3) : -v - 110 + 2 * max(0, n) + (hard(n) ? -2.5 : 3);
        const core = max(zz - depth + 5.5, y - 78, y > 44 ? v - 8 + 7 * n3(y * 0.12, z * 0.1, o[1]) - 0.6 * abs(y - 60) : -9, y < 50 ? -v - 4 + 7 * n3(y * 0.12, z * 0.1, o[0]) - 0.6 * abs(y - 32) : -9, abs(v) - 86);
        const crest = y - 86 - 9 * n3(v * 0.045 + 3, z * 0.03, o[1]) - 3 * n3(v * 0.13, z * 0.1, o[2]); return max(min(max(abs(n) - T, zz - depth - rise(n), end), core), crest) * 0.8;
      };
      const f = rough(q, f0, { swell: 0.5, wide: 12, chip: 0.4, size: 6 });
      return { f, box: [-120, 0, -7, 120, H + 8, 41], paint: (x, y, z, nx, ny, nz) => { const n = bed(x - nx * 0.7, y - ny * 0.7, z - nz * 0.7); return abs(n) < T + 1 && hard(n) ? [...mix3([0.8, 0.78, 0.74], [0.62, 0.6, 0.55], clamp(0.5 + n3(x * 0.08, y * 0.08, z * 0.08), 0, 1)), LOOK.granite, 0] : [...mix3([0.035, 0.034, 0.04], [0.07, 0.066, 0.07], clamp(0.5 + n3(x * 0.06, y * 0.2, z * 0.06), 0, 1)), LOOK.dark, 0]; } };
    },
  },
  // Where a block of ice lay on the hill and melted: a ring of rubble it pushed up, and in it eleven slabs it prised out of the hill, broad at the foot
  // and split to a point, all tipped outwards. Their feet run together, so it's a bowl with a toothed rim. One wide way in, on the trail's side.
  crown: {
    look: 'granite', colour: ROCK.granite, size: [70, 30, 70], cell: 0.75, tris: 8000, crease: 50, foot: -4, place: { x: -260, y: 2107, yaw_deg: 283, width_m: 65 },
    make(q, { ground, H }) {
      const way = 249 * RAD, R0 = 20.5;
      // Where on the ring (degrees), how high its point, half its width at the foot, how far its point is off its middle
      const slabs = [[-68, 27, 7, 1.5], [-41, 19, 7.4, -2], [-13, 30, 8, 1], [14, 21, 7.2, 2.4], [41, 28, 7.8, -1.6], [69, 18, 7, 1], [96, 31, 8, -1.2], [124, 22, 7.4, 2.2], [152, 29, 7.8, 0.6], [180, 20, 7.2, -2.2], [206, 26, 7, -1]].map(([a, h, w, e]) => {
        const A = (a + q.span(-2, 2)) * RAD, r = R0 + q.span(-0.5, 0.5), x = cos(A) * r, z = sin(A) * r, g = min(ground(x, z), ground(x + 3, z), ground(x - 3, z), ground(x, z - 3), ground(x, z + 3)), lean = q.span(21, 25), sunk = 5, c = cos(lean * RAD), L = (min(h, H + 1 - g) + sunk) / c, m = L / 2 - sunk / c;
        const W2 = w * 1.42, side = (n, tip) => [n, (W2 - tip) / L, 0, (W2 + tip) / 2], t = q.span(2.5, 3.1);            // straight up at first, then both sides run together in a point
        return chunk(q, { at: [x + cos(A) * sin(lean * RAD) * m, g + c * m, z + sin(A) * sin(lean * RAD) * m], half: [w * 0.94, L / 2, t], yaw: a - 90 + q.span(-7, 7), pitch: lean, roll: q.span(-3, 3), chips: 6, bite: 0.35, worn: 0.2, skew: 0.04, more: [side(1, 0.5 + e), side(-1, 0.5 - e), [0, (t - 0.9) / L, 1, (t + 0.9) / 2], [0, (t - 0.9) / L, -1, (t + 0.9) / 2]] });
      });
      const bank = (x, y, z) => {                                                                          // the ring of rubble: a low wall, broken where the way goes in
        const r = hypot(x, z), a = atan2(z, x), off = abs(atan2(sin(a - way), cos(a - way))), u = (r - R0 - 1.5 - 1.5 * n3(x * 0.06, 2, z * 0.06)) / 5.5, tall = (4.6 + 2.2 * n3(x * 0.13, 7, z * 0.13)) * st(0.34, 0.7, off); return max((y - ground(x, z) - tall * (1 - u * u) + 0.4) * 0.62, (abs(u) - 1) * 5, (0.46 - off) * 18);
      };
      const stand = union(...slabs), rubble = rough(q, bank, { chip: 0.8, size: 3.4 }), f = rough(q, (x, y, z) => smin(stand(x, y, z), rubble(x, y, z), 3), { swell: 0.35, wide: 6, chip: 0.4, size: 2.8 });      // smin: the rubble fills the cracks between the slabs' feet
      return {
        f, box: [-42, 0, -42, 42, H + 8, 42],
        paint: (x, y, z, nx, ny) => { const t = clamp(0.5 + 0.9 * n3(x * 0.15, y * 0.15, z * 0.15), 0, 1), low = bank(x, y, z) < 0.9; return [...mix3(mix3(ROCK.granite, ROCK.fresh, t * 0.8), low ? [0.15, 0.145, 0.14] : [0.12, 0.13, 0.09], low ? 0.6 : st(0.4, 0.9, ny) * 0.6 + 0.3 * st(3, 0, y - ground(x, z))), LOOK.granite, 0]; },
      };
    },
  },
  // The end of the plateau, undercut by the sea of older days: its beds dip inland, so it rears up out of the ground like a bow out of a wave. Two flat sides that meet in an edge and lean out
  prow: {
    look: 'bedded', colour: [0.25, 0.23, 0.19], size: [90, 60, 60], cell: 1.1, tris: 6600, crease: 42, place: { x: -292, y: 2890, yaw_deg: 102, height_m: 55 },
    make(q, { ground, H }) {
      // a: along the ship, the tip at -40; b: across, from its middle line; the front looks at its side
      const deck = (a) => 43.5 - 0.17 * a + 0.0052 * max(0, -8 - a) ** 2, top = (x, z) => { const k = st(24, 56, x); return k > 0 ? mix(deck(x), min(deck(x), ground(x, z) - 1.5), k) : deck(x); }, beds = [-99, -43, -38, -30, -25, -15, -10.5, -5, 99], jut = [-0.9, 0.7, -0.6, 1.1, -0.8, 0.7, -0.7, 1.3], which = (y, a) => { let i = 0; const Y = y - deck(a); while (i < 7 && Y > beds[i + 1]) i++; return i; }, sticks = (y, a) => { const Y = y - deck(a); let o = jut[0]; for (let i = 1; i < 8; i++) o += (jut[i] - jut[i - 1]) * st(beds[i] - 0.8, beds[i] + 0.8, Y); return o; };
      const hull = rough(q, (x, y, z) => {
        const a = x, b = -z, out = sticks(y, a) * (1 - 0.65 * st(38, 52, y)), t = clamp(y / 58, 0, 1.1), stem = 1.2 * sin(t * 5) - 39 * t ** 1.08 - out, d = a - stem, open = mix(0.28, 0.52, t ** 0.8), B = b - 0.0025 * max(0, 40 - a) ** 2 + 4;      // the bow bends a little to one side
        return max(max(B - d * open * 1.12 - out * 0.5, -B - d * open * 0.88 - out * 0.5) * 0.8, (abs(b) - mix(22, 38, t) - out) * 0.8, y - deck(a) - 4, a - 60);
      }, { swell: 1.1, wide: 14, chip: 0.9, size: 7.5 }), f = (x, y, z) => max(hull(x, y, z), (y - top(x, z) - 0.7 * n3(x * 0.1, 3, z * 0.1)) * 0.8);
      return { f, box: [-50, 0, -46, 64, H + 8, 46], paint: (x, y, z, nx, ny) => { const c = [[0.17, 0.155, 0.13], [0.3, 0.275, 0.22], [0.2, 0.18, 0.15], [0.34, 0.31, 0.25], [0.18, 0.165, 0.14], [0.29, 0.265, 0.215], [0.19, 0.175, 0.15], [0.38, 0.35, 0.29]][which(y - ny * 0.4, x)]; return [...mix3(c, [0.13, 0.14, 0.085], st(0.6, 0.95, ny) * 0.8), LOOK.bedded, 0.6]; } };
    },
  },
};

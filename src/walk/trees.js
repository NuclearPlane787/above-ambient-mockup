// The shapes of trees, ground plants and stones, built in code from loose triangles. No three.js here, so Node can count and
// check them. A tree is 1 high and stands at 0, 0, 0; its width follows TREES in colour.js.
// Every corner is 12 numbers: x y z open | normal snow | r g b part. open: how much light gets there, 0..1, plus twice a code for
// how the shader cuts the triangle, plus 32 times a number 0..63 of its own (which twig, how long the branch is, which way a stone's face looks). The codes: 0 not
// at all, 1 and 2 the root and the tips of a fringe of twigs, 3 a spray of leaves or twigs, 4 a closed skin of leaves, 5 a fan of blades from
// one root, 6 to 8 the same fan in three triangles so that it can bend, 9 a fan of needles, 10 a petal or another small shape, 11 to 13
// the same, bent. snow: how much it catches; for ground plants the place of its root as well (packFoot), so that on a slope a plant's roots follow the ground and the rest of it still grows upwards.
// part: 0 leaf, LACY a larch's spray of twigs (a low conifer's too), NEEDLED a spruce's, FINE fine needles, ROUND twigs all round a trunk, 1 bark,
// 2 birch bark; for ground plants instead 0 at the root colour, 1 at the tip colour.
import { hash } from '../gen/noise.js';
import { TREES } from '../colour.js';
import { TREE_KINDS, VARIANTS, STEM, PLANT_SHAPES, STONE_SHAPES } from './scatter.js';

const LACY = 0.08, NEEDLED = 0.12, FINE = 0.2, ROUND = 0.37;
export const SPRUCE = 4;                                              // for a ground plant: the number of its own that makes a spray one of a spruce
export const CORNER = 12, PLANT_TRIS = 30, STONE_TRIS = 80, PI2 = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.sqrt(dot(a, a)) || 1e-9, unit = (a) => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], blend = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], UP = [0, 1, 0];

// A plant's snow, 0..1 in 15 steps, and where the thing it belongs to is rooted, x and z in sixty-fourths from -8 to 8, in one whole number a float still holds
export const packFoot = (x, z, snow) => { const at = (v) => Math.min(1023, Math.max(0, Math.round((v + 8) * 64))); return Math.round(15 * Math.min(1, Math.max(0, snow))) + 16 * (at(x) + 1024 * at(z)); };
// A pen that collects triangles, with its own repeatable dice. plant: it draws a ground plant
function pen(seed, plant = false) {
  const v = []; let i = 0; const rnd = () => hash(i++, seed, 4711), span = (a, b) => a + (b - a) * rnd();
  // n: one normal, three, or null for the flat one. face: the front looks this way. c, open, snow, part: one value, or { t: [a, b, c] }
  const three = (x, k) => x && x.t ? x.t[k] : x;
  // foot: where it is rooted (x, z); none: it lies on the ground, all of it. lie: how far the rest follows the slope, too, 0 .. 1
  function tri(a, b, c, { n = null, face = null, col = [1, 1, 1], open = 1, snow = 0, part = 0, cut = 0, own = 0, foot = null, lie = 0.25 } = {}) {
    let g = cross(sub(b, a), sub(c, a)); const P = [a, b, c], K = [0, 1, 2]; if (face && dot(g, face) < 0) { K[1] = 2; K[2] = 1; g = mul(g, -1); } g = unit(g);
    for (const k of K) { const p = P[k], m = n ? three(n, k) : g, q = three(col, k); v.push(p[0], p[1], p[2], three(open, k) + 2 * three(cut, k) + 32 * (three(own, k) & 63), m[0], m[1], m[2], plant ? packFoot(...(foot ? [foot[0] + (p[0] - foot[0]) * lie, foot[1] + (p[2] - foot[1]) * lie] : [p[0], p[2]]), three(snow, k)) : three(snow, k), q[0], q[1], q[2], three(part, k)); }
  }
  // a bent tube through points with radii r; light ones for twigs have 3 sides
  function tube(P, r, sides, col, { part = 1, open = 0.8, turn = 0, snow = 0, roots = 0 } = {}) {   // roots: how much further its foot reaches at every other corner
    const ring = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], d = unit(sub(b, a)), s = unit(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : UP, d)), t = cross(d, s), out = []; for (let k = 0; k < sides; k++) { const g = turn + k / sides * PI2, q = add(mul(s, Math.cos(g)), t, Math.sin(g)); out.push({ p: add(P[i], q, r[i] * (i ? 1 : 1 + roots * (k % 2 ? 0.25 : 1))), n: q }); } return out; };
    for (let i = 0; i + 1 < P.length; i++) { const A = ring(i), B = ring(i + 1); for (let k = 0; k < sides; k++) { const a = A[k], b = A[(k + 1) % sides], c = B[(k + 1) % sides], d = B[k], l0 = Math.round(63 * k / sides), l1 = Math.round(63 * (k + 1) / sides), o = { face: add(a.n, b.n), col, part, snow }, oa = Array.isArray(open) ? open[i] : open, ob = Array.isArray(open) ? open[i + 1] : open; tri(a.p, b.p, c.p, { ...o, own: { t: [l0, l1, l1] }, n: { t: [a.n, b.n, c.n] }, open: { t: [oa, oa, ob] } }); if (r[i + 1] > 1e-4) tri(a.p, c.p, d.p, { ...o, own: { t: [l0, l1, l0] }, n: { t: [a.n, c.n, d.n] }, open: { t: [oa, ob, ob] } }); } }
  }
  // Blades or needles that spring from one root: len long towards dir, half as wide at the tips as `half` says (a share of len)
  // across `wide`. bend: how far the upper part leans over towards `over`. tile: a petal or another small shape instead of blades (see PETAL in plants.js)
  function fan(root, dir, wide, len, half, { code = 9, tile = -1, bend = 0, over = null, col = [1, 1, 1], part = 0, open = 1, snow = 0, n = UP, foot = [root[0], root[2]], lie = 0.25 } = {}) {
    const luck = (i++, hash(i, seed, 4712)), small = tile < 0 ? 0 : 5, own = small ? tile + 8 * (8 * luck | 0) : 64 * luck | 0, at = (t, w) => add(add(add(root, dir, len * t), wide, len * half * t * w), over ?? UP, over ? bend * len * t * t : 0), g = (x, t) => Array.isArray(x) ? x[0] + (x[1] - x[0]) * t : x, mixed = (x, t) => Array.isArray(x[0]) ? blend(x[0], x[1], t) : x;
    const put = (cut, P) => tri(...P.map(([t, w]) => at(t, w)), { n, cut, own, foot, lie, col: { t: P.map(([t]) => mixed(col, t)) }, open: { t: P.map(([t]) => g(open, t)) }, snow: { t: P.map(([t]) => g(snow, t)) }, part: { t: P.map(([t]) => g(part, t)) } });
    if (!bend) return put(small ? 10 : code, [[0, 0], [1, -1], [1, 1]]); const M = 0.55; put(6 + small, [[0, 0], [M, -1], [M, 1]]); put(7 + small, [[M, -1], [M, 1], [1, -1]]); put(8 + small, [[M, 1], [1, 1], [1, -1]]);
  }
  return { v, rnd, span, tri, tube, fan };
}
const PHI = (1 + Math.sqrt(5)) / 2, ICO = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]].map(unit), ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
const OCTA = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]], OCTA_F = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4]];

export const LUMP_DIRS = [...ICO, ...OCTA];                           // a corner of a lump says which of these it is, so the shader knows where its outline runs
// A lumpy ball of leaves at c, with radii r; mid is the whole crown's centre, so light runs over the crown as one
function blob(q, c, r, mid, col, { fine = true, rough = 0.2, dark = 0.55, snow = 0.6, low = 0.45, skin = true, part = 0 } = {}) {
  const V = (fine ? ICO : OCTA).map((d) => { const k = 1 + (q.rnd() - 0.5) * 2 * rough; return { d, p: [c[0] + d[0] * r[0] * k, c[1] + d[1] * r[1] * k, c[2] + d[2] * r[2] * k] }; });
  for (const f of fine ? ICO_F : OCTA_F) { const own = { t: f.map((i) => i + (fine ? 1 : 13)) }, T = f.map((i) => V[i]), n = T.map((a) => unit(add(add(mul(a.d, 0.6), unit(sub(a.p, mid)), 0.55), UP, 0.12))), h = T.map((a) => 0.5 + 0.5 * a.d[1]); q.tri(...T.map((a) => a.p), { n: { t: n }, face: add(add(T[0].d, T[1].d), T[2].d), col: { t: h.map((k) => mul(col, dark + (1.25 - dark) * k)) }, open: { t: h.map((k) => low + (1 - low) * k) }, snow: { t: h.map((k) => snow * k) }, cut: skin ? 4 : 0, own, part }); }
}
// Which way a triangle faces, as a number from 1 to 62: spots spread evenly over half a ball. The shader fades a spray that is seen from its edge
export const facing = (k) => { const y = (k - 0.5) / 62, r = Math.sqrt(1 - y * y), a = (k - 1) * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
const FACES = Array.from({ length: 62 }, (_, i) => facing(i + 1)), faceOf = (n) => { let best = 0, k = 1; FACES.forEach((f, i) => { const v = Math.abs(dot(f, n)); if (v > best) { best = v; k = i + 1; } }); return k; };
// Sprays of leaves around a ball: they make its outline
function leaves(q, c, r, mid, col, count, size, { hang = 0, snow = 0.4, inner = 0.7 } = {}) {
  for (let i = 0; i < count; i++) {
    const y = 1 - 1.86 * (i + q.rnd()) / count, a = i * 2.39996 + q.span(-0.5, 0.5), s = Math.sqrt(Math.max(0, 1 - y * y)), d = [Math.cos(a) * s, y, Math.sin(a) * s], k = q.span(inner, 0.88) * (hang && y < -0.3 ? 0.78 : 1), p = [c[0] + d[0] * r[0] * k, c[1] + d[1] * r[1] * k - hang * r[1] * q.rnd(), c[2] + d[2] * r[2] * k];
    const u = unit(add([q.span(-1, 1), q.span(-1, 1), q.span(-1, 1)], d, 1.35)), w = unit(cross(u, [q.span(-1, 1), q.span(-1, 1), q.span(-1, 1)])), z = size * q.span(0.75, 1.3), n = unit(add(add(mul(d, 0.7), unit(sub(p, mid)), 0.6), UP, 0.2)), light = q.span(0.88, 1.12), deep = 0.5 + 0.5 * d[1];
    q.tri(add(p, u, z), add(add(p, u, -z * 0.55), w, z * 0.75), add(add(p, u, -z * 0.55), w, -z * 0.75), { n, face: d, col: mul(col, light * (0.72 + 0.4 * deep)), open: { t: [0.45 + 0.55 * deep, 0.3 + 0.5 * deep, 0.3 + 0.5 * deep] }, snow: snow * Math.max(0, d[1]), cut: 3, own: faceOf(unit(cross(u, w))) });
  }
}

// Conifers: whorls of boughs round the trunk, for a spruce a dark core of twigs as well. A bough is a bent branch with small flat sprays of twigs on both sides of it (o.spray long, in tree heights;
// one for each o.every of the bough), each turned about its own axis: from close by there is air between them and no sheet anywhere, from further off they close to tiers
function conifer(seed, o) {
  const q = pen(seed), { R, from, whorls, c } = o, bark = o.bark, bend = [q.span(-0.02, 0.02), q.span(-0.02, 0.02)], axis = (y) => [bend[0] * Math.sin(y * 3), y, bend[1] * Math.sin(y * 2.4)];
  const reach = (t) => R * (o.full ? Math.min(1, 0.72 + 2.2 * t) : 1) * (1 - t) ** o.taper + (o.tip ?? 0.012); let turn = q.rnd() * PI2;
  q.tube([axis(-0.03), axis(0.028), axis(0.1), axis(0.4), axis(0.72), axis(0.985)], [o.stem * 1.7, o.stem * 1.12, o.stem, o.stem * 0.74, o.stem * 0.4, 0.0015], 6, bark, { open: [0.3, 0.45, 0.5, 0.5, 0.6, 0.9], roots: 1.1 });
  for (let i = 0; i < o.core; i++) {                                  // the core: cones of twigs one above the other
    const t = i / o.core, y = from + (1 - from) * t, r = reach(t) * 0.5, tall = (1 - from) / o.core * 1.9, top = axis(Math.min(1, y + tall)), k = 6, shift = q.rnd() * PI2, u0 = 1 + Math.floor(14 * q.rnd()), P = (j) => { const a = shift + j / k * PI2; return add(axis(y - r * 0.35), [Math.cos(a) * r, 0, Math.sin(a) * r]); };
    for (let j = 0; j < k; j++) { const a = shift + (j + 0.5) / k * PI2, d = [Math.cos(a), 0.6, Math.sin(a)]; q.tri(top, P(j), P(j + 1), { n: unit(d), face: d, own: { t: [u0 + j * 8 + 4, u0 + j * 8, u0 + j * 8 + 8] }, col: { t: [mul(c, 0.42), mul(c, 0.55), mul(c, 0.55)] }, open: { t: [0.35, 0.5, 0.5] }, snow: 0.2, part: ROUND, cut: { t: [1, 2, 2] } }); }
  }
  for (let i = 0; i < whorls; i++) {
    const t = Math.min(0.97, ((i + (i ? q.span(-0.3, 0.3) : 0)) / (whorls - 0.35)) ** (o.crowd ?? 0.9)), y = from + (1 - from) * t, r = reach(t), k = Math.max(3, Math.round(o.branches * (0.65 + 0.35 * (1 - t)) + q.span(-0.4, 0.4))); turn += 2.4;
    for (let j = 0; j < k; j++) {
      const a = turn + j / k * PI2 + q.span(-0.3, 0.3), e = [Math.cos(a), 0, Math.sin(a)], f = [-e[2], 0, e[0]], l = r * q.span(0.8, 1.15), y0 = y + q.span(-0.016, 0.016), low = 1 - (o.high ?? 0) * Math.max(0, 1 - t / 0.3), dr = o.droop * q.span(0.75, 1.25) * low, root = axis(y0), high = 0.62 + 0.38 * t;
      const P = (s) => add(add(root, e, l * s), UP, -dr * l * s ** 1.25 + o.lift * l * Math.max(0, s - 0.45) ** 2), tone = q.span(0.86, 1.14), shade = (s) => (0.34 + 0.6 * Math.min(1, s)) * high, long = Math.min(o.spray, 0.7 * l + 0.012), n = Math.max(3, Math.round(l / o.every));
      for (let m = 0; m < n; m++) {                                   // the first is the bough's own end; the others stand left and right, outwards and hanging, the longest near its middle
        const v = m ? (m - 0.5 + q.span(-0.35, 0.35)) / (n - 1) : 1, s = m ? 0.13 + 0.78 * v : Math.max(0.4, 1.02 - long / l), side = m % 2 ? 1 : -1, at = P(s), z = long * (m ? (1.18 - 0.5 * v) * q.span(o.lacy ? 0.82 : 0.62, o.lacy ? 1.12 : 1.22) : 1.1), slope = (P(s + 0.1)[1] - at[1]) / (0.1 * l), hang = q.span(...o.hang) * low;
        const d = m ? unit(add(add(mul(e, 0.4 + 0.45 * v), f, side * q.span(0.6, 0.95)), UP, 0.5 * slope - hang)) : unit(add(add(e, f, q.span(-0.2, 0.2)), UP, slope)), flat = unit(cross(d, UP)), g = q.span(-1, 1) * o.roll, w = add(mul(flat, Math.cos(g)), cross(flat, d), Math.sin(g)), half = z * 0.275, way = unit(cross(d, w)), up = way[1] < 0 ? -1 : 1, luck = tone * q.span(0.88, 1.12);
        q.tri(add(at, d, z), add(at, w, half), add(at, w, -half), { own: faceOf(way), cut: 3, part: o.lacy ? LACY : NEEDLED, face: mul(way, up), n: unit(add(add(add(mul(e, 0.42), UP, 0.72), f, m ? side * 0.35 : 0), way, 0.3 * up)), col: { t: [mul(c, o.lit * luck), mul(c, o.dim * luck), mul(c, o.dim * luck)] }, open: { t: [shade(s + 0.35), shade(s), shade(s)] }, snow: { t: [0.8, 1, 1] } });
      }
      if (l > 0.03) { const h = o.lacy ? 0.0008 + l * 0.0055 : 0.0005 + l * 0.0042, M = P(0.45), b = P(0.94), o1 = { n: unit(add(UP, f, 0.6)), col: mul(blend(bark, c, 0.12), 1.35), open: 0.75 * high, part: 1 }; if (!o.lacy) { o1.col = blend(bark, c, 0.6); o1.open = 0.5 * high; } if (t > 0.4) q.tri(add(root, UP, h), add(root, UP, -h), P(0.86), o1); else { q.tri(add(root, UP, h), add(root, UP, -h), add(M, UP, -h * 0.6), o1); q.tri(add(root, UP, h), add(M, UP, -h * 0.6), add(M, UP, h * 0.6), o1); q.tri(add(M, UP, h * 0.6), add(M, UP, -h * 0.6), b, o1); } }   // only the lower boughs are ever seen from close by: those are bent
    }
  }
  { const y = 1.012, b = 0.955; for (let j = 0; j < 4; j++) { const a = j / 4 * PI2, d = [Math.cos(a), 0.4, Math.sin(a)], w = R * 0.035; q.tri(axis(y), add(axis(b), [Math.cos(a - 0.9) * w, 0, Math.sin(a - 0.9) * w]), add(axis(b), [Math.cos(a + 0.9) * w, 0, Math.sin(a + 0.9) * w]), { n: unit(d), face: d, col: mul(c, 1.1), snow: 0.4 }); } }
  return q.v;
}
// Round crowns on a trunk: birch and broadleaf. A limb runs into every clump, a dark lump fills its middle, sprays of small leaves make its outside
function round(seed, o) {
  const q = pen(seed), { R, c, bark } = o, mid = [0, o.mid, 0], bend = [q.span(-1, 1) * o.bend, q.span(-1, 1) * o.bend], axis = (y) => [bend[0] * Math.sin(y * 2.6), y, bend[1] * Math.sin(y * 2.2)], stems = o.twin && q.rnd() < 0.5 ? 2 : 1, n = o.clumps, own = pen(seed + 5000);
  for (let s = 0; s < stems; s++) { const off = s ? [q.span(0.05, 0.09), 0, q.span(-0.05, 0.05)] : [0, 0, 0], A = (y) => add(axis(y), off, 0.25 + y), k = s ? 0.8 : 1; q.tube([-0.035, 0.03, 0.2, 0.42, 0.66, o.top].map(A), [1.7, 1.08, 0.92, 0.72, 0.42, 0.1].map((v) => v * o.stem * k), 6, bark, { part: o.part, open: [0.35, 0.55, 0.65, 0.45, 0.3, 0.3], roots: 0.9 }); }
  for (let i = 0; i < n; i++) {                                       // clumps spread evenly over an egg, the lowest ones furthest out
    const u = (i + 0.5) / n, v = 1 - 1.86 * u, s = Math.sqrt(Math.max(0, 1 - v * v)), a = i * 2.39996 + own.span(-0.35, 0.35), k = own.span(0.58, 0.8) * (o.airy ? own.span(0.85, 1.12) : 1), p = [Math.cos(a) * s * R * k + bend[0] * 0.6, o.mid + v * o.tall * 0.74 * k, Math.sin(a) * s * R * k + bend[1] * 0.6];
    const z = o.size * own.span(0.86, 1.2), r = [z, z * o.flat, z], tone = mul(c, own.span(0.86, 1.14)), y = Math.min(o.top, Math.max(o.low, p[1] - q.span(0.1, 0.22))), root = axis(y), way = add(blend(root, p, 0.55), UP, 0.015);
    q.tube([root, way, p], [o.stem * 0.36, o.stem * 0.2, 0], 3, o.twig ?? bark, { part: 1, open: 0.42 });
    blob(q, p, mul(r, o.airy ? 0.6 : 0.8), mid, mul(tone, 0.62), { fine: !o.airy, rough: 0.16, dark: 0.55, low: 0.2, snow: 0.3 }); leaves(q, p, r, mid, tone, o.leaves, o.leaf, { hang: o.hang, inner: o.airy ? 0.4 : 0.72 });
  }
  if (!o.airy) blob(q, [bend[0] * 0.6, o.mid - 0.02, bend[1] * 0.6], [R * 0.52, o.tall * 0.42, R * 0.52], mid, mul(c, 0.5), { fine: false, rough: 0.1, dark: 0.5, low: 0.15, snow: 0 });   // no keyhole of sky in the middle
  return q.v;
}
// One feathery spray of twigs with its tip outwards, as on a larch, but green: for the low conifers, whose needles stand in tufts too. A blade that widens outwards looks like an agave's there
const feather = (q, p, d, across, z, { col, open, snow, n }) => { const way = unit(cross(d, across)), t = (a) => ({ t: [a[1], a[0], a[0]] }); q.tri(add(p, d, z), add(p, across, z * 0.29), add(p, across, z * -0.29), { own: faceOf(way), cut: 3, part: LACY, face: mul(way, way[1] < 0 ? -1 : 1), n, col: t(col), open: t(open), snow: t(snow) }); };
// Dwarf pine: a wide low mound grown together from a few lobes, brown stems at its foot, tufts of needles all over, tips up
function dwarf(seed, o) {
  const q = pen(seed), { R, c, bark } = o, spin = q.rnd() * PI2, lobes = [[0, 0, 0.7, 0.92]], count = 4;
  for (let i = 0; i < count; i++) { const a = spin + i / count * PI2 + q.span(-0.35, 0.35), k = q.span(0.46, 0.58); lobes.push([Math.cos(a) * R * k, Math.sin(a) * R * k, q.span(0.4, 0.54), q.span(0.46, 0.78)]); }   // x, z, half its width in R, height
  for (const [x, z, w, h] of lobes) blob(q, [x, h * 0.3, z], [R * w * 0.73, h * 0.53, R * w * 0.73], [x, 0, z], mul(c, 0.46), { fine: true, rough: 0.2, snow: 0.12, part: FINE, low: 0.4 });
  for (let i = 0; i < 9; i++) { const a = spin + i * 0.698 + q.span(-0.2, 0.2), e = [Math.cos(a), 0, Math.sin(a)], w = R * q.span(0.55, 0.8), t = q.span(0.08, 0.2); q.tube([[e[0] * R * 0.1, -0.05, e[2] * R * 0.1], [e[0] * w * 0.7, 0.05 + t * 0.2, e[2] * w * 0.7], [e[0] * w, t, e[2] * w]], [0.024, 0.017, 0.007], 3, mul(bark, 0.7), { open: 0.5 }); }
  const skirt = 150; for (let i = 0; i < skirt; i++) { const a = i * 2.39996 + spin, l = lobes[i % lobes.length], e = [Math.cos(a), 0, Math.sin(a)], far = q.span(0.55, 0.85), p = [l[0] + e[0] * R * l[2] * far, l[3] * q.span(0.02, 0.36) * (1.4 - far), l[1] + e[2] * R * l[2] * far], d = unit([e[0], q.span(0.1, 0.9), e[2]]), w = unit(cross(d, [q.span(-0.4, 0.4), 1, q.span(-0.4, 0.4)])), tone = mul(c, q.span(0.6, 0.95)); feather(q, p, d, w, 0.17 * q.span(0.7, 1.45), { col: [mul(tone, 0.6), mul(tone, 1.4)], open: [0.4, 0.75], snow: [0.1, 0.25], n: unit(add(e, UP, 0.8)) }); }
  const n = 820, area = lobes.map((l) => l[2] * (l[2] + l[3] * 0.8)), all = area.reduce((a, b) => a + b, 0);
  lobes.forEach(([x, z, w, h], b) => { const m = Math.round(n * area[b] / all); for (let i = 0; i < m; i++) {
    const u = (i + 0.5) / m, y = 0.98 - 0.94 * u, k = Math.sqrt(1 - y * y * 0.98), a = i * 2.39996 + b, e = [Math.cos(a), 0, Math.sin(a)], p = [x + e[0] * k * R * w * 0.74, h * (0.02 + 0.78 * y) * q.span(0.86, 1.08), z + e[2] * k * R * w * 0.74], flat = i % 5 < 3, d = flat ? unit([e[0] * k * 0.4 + q.span(-0.55, 0.55), 0.85, e[2] * k * 0.4 + q.span(-0.55, 0.55)]) : unit([e[0] * k * 0.95 + q.span(-0.35, 0.35), 0.95 - 0.45 * k + q.span(-0.1, 0.2), e[2] * k * 0.95 + q.span(-0.35, 0.35)]);   // flat: three of five lie against the body and cover it; the others stand off
    const across = unit(cross(d, flat ? [e[0] + q.span(-0.35, 0.35), 0.25, e[2] + q.span(-0.35, 0.35)] : [q.span(-1, 1), 0.3, q.span(-1, 1)])), z0 = 0.115 * q.span(0.7, 1.35), tone = mul(c, q.span(0.74, 1.24)), nn = unit(add(add([p[0] / R, 0, p[2] / R], UP, 0.75), add(mul(e, 0.55 * k), across, q.span(-0.35, 0.35))));
    feather(q, p, d, across, z0 * 1.5, { col: [mul(tone, 0.75), mul(tone, 1.4)], open: [0.4 + 0.25 * y, 0.7 + 0.3 * y], snow: [0.15, 0.3 + 0.35 * y], n: nn });
  } });
  return q.v;
}
// Juniper: an uneven grey-green flame on several leaders (variants 0 and 1), or a mat that creeps along the ground (2)
function juniper(seed, o, variant) {
  const q = pen(seed), { R, c, bark } = o, mat = variant === 2, spin = q.rnd() * PI2, leaders = [], mid = [0, 0.2, 0];
  const m = mat ? 7 : 6; for (let i = 0; i < m; i++) { const a = spin + i * 2.4, k = Math.sqrt(i / m), far = R * (mat ? 1.75 : 0.5) * k; leaders.push({ x: Math.cos(a) * far, z: Math.sin(a) * far, h: mat ? q.span(0.2, 0.34) * (1 - 0.35 * k) : (i ? q.span(0.52, 0.9) * (1 - 0.3 * k) : 1), w: R * (mat ? q.span(0.7, 0.95) : q.span(0.36, 0.5)), ax: Math.cos(a) * far * 0.35, az: Math.sin(a) * far * 0.35 }); }
  for (const l of leaders) blob(q, [l.x + l.ax * 0.3, l.h * (mat ? 0.1 : 0.42), l.z + l.az * 0.3], [l.w * (mat ? 0.72 : 0.6), l.h * (mat ? 0.62 : 0.44), l.w * (mat ? 0.72 : 0.6)], mid, mul(c, mat ? 1.15 : 0.9), { fine: true, rough: 0.2, snow: 0.1, part: FINE, low: 0.5 });
  for (let i = 0; i < 5; i++) { const l = leaders[i], a = q.rnd() * PI2; q.tube([[l.x * 0.3, -0.05, l.z * 0.3], [l.x + Math.cos(a) * l.w * 0.4, l.h * 0.12, l.z + Math.sin(a) * l.w * 0.4], [l.x + Math.cos(a) * l.w * 0.95, l.h * 0.3, l.z + Math.sin(a) * l.w * 0.95]], [0.022, 0.015, 0.006], 3, bark, { open: 0.6 }); }
  const n = 600, area = leaders.map((l) => l.w * (l.h + l.w * 0.6)), all = area.reduce((a, b) => a + b, 0);
  leaders.forEach((l, b) => { const k = Math.round(n * area[b] / all); for (let i = 0; i < k; i++) {
    const t = (i + 0.5) / k, y = mat ? Math.sqrt(1 - t) : 1 - t ** 0.8, a = i * 2.39996 + b, r = l.w * (mat ? Math.sqrt(Math.max(0, 1 - y * y)) : 0.28 + 0.72 * Math.sin(Math.PI * Math.min(1, 0.14 + 0.92 * (1 - y))) ** 0.8 * (1 - 0.72 * y ** 3)) * q.span(0.72, 1.02), e = [Math.cos(a), 0, Math.sin(a)], p = [l.x + l.ax * y + e[0] * r * 0.82, y * l.h * 0.88, l.z + l.az * y + e[2] * r * 0.82];
    const out = mat ? 1.35 - 0.9 * y : 1.05 - 0.75 * y, d = unit([e[0] * out + q.span(-0.25, 0.25), mat ? 0.35 + 0.5 * y : 0.35 + 0.95 * y, e[2] * out + q.span(-0.25, 0.25)]), across = unit(cross(d, [q.span(-1, 1), 0.2, q.span(-1, 1)])), z0 = 0.13 * q.span(0.7, 1.3) * (mat ? 0.9 : 1), tone = mul(c, q.span(0.72, 1.22)), shows = 0.4 + 0.6 * y;
    feather(q, p, d, across, z0 * 1.5, { col: [mul(tone, 0.75), mul(tone, 1.7)], open: [0.3 + 0.4 * shows, 0.45 + 0.55 * shows], snow: [0.3, 0.4 + 0.4 * y], n: unit(add(add(mul(e, 0.9), UP, 0.55 + 0.4 * y), across, q.span(-0.3, 0.3))) });
  } });
  return q.v;
}
export const BARKS = { pine: [0.075, 0.05, 0.036], larch: [0.13, 0.092, 0.066], birch: [0.7, 0.68, 0.62], leaf: [0.095, 0.07, 0.05], dwarf: [0.17, 0.105, 0.07], juniper: [0.15, 0.1, 0.075] };
const FORMS = {
  pine: (T, s, v) => conifer(s, { R: 0.235 * T.w * [1, 0.86, 1.1][v], from: [0.17, 0.2, 0.15][v], whorls: [14, 15, 13][v], core: 7, branches: 7, high: 0.55, taper: [0.88, 0.8, 1][v], tip: 0.03, full: true, droop: [0.5, 0.62, 0.4][v], lift: 0.4, spray: 0.08, every: 0.0146, hang: [0.15, 0.95], roll: 1, dim: 0.86, lit: 1.46, c: T.c, stem: 0.0155, bark: BARKS.pine }),
  larch: (T, s, v) => conifer(s, { R: 0.22 * T.w * [1, 0.85, 1.12][v], from: [0.17, 0.24, 0.13][v], whorls: [14, 14, 13][v], core: 0, lacy: true, branches: 6, taper: 0.8, full: true, droop: [0.16, 0.28, 0.08][v], lift: 0.55, spray: 0.073, every: 0.0129, hang: [0.35, 1.15], roll: 1.4, dim: 1, lit: 1.42, c: T.c, stem: 0.0135, bark: BARKS.larch }),
  birch: (T, s, v) => round(s, { R: [0.27, 0.23, 0.3][v] * T.w, mid: [0.61, 0.63, 0.6][v], tall: 0.44, low: 0.28, top: 0.88, bend: 0.045, stem: 0.0115, part: 2, bark: BARKS.birch, twig: [0.1, 0.07, 0.055], clumps: 26, size: 0.088, flat: 1.15, leaves: 27, leaf: 0.039, hang: 0.25, airy: true, twin: true, c: [T.c[0] * 0.78, T.c[1] * 0.9, T.c[2] * 1.4] }),
  leaf: (T, s, v) => round(s, { R: [0.29, 0.26, 0.31][v] * T.w, mid: [0.585, 0.6, 0.555][v], tall: [0.44, 0.49, 0.4][v], low: 0.22, top: 0.62, bend: 0.03, stem: 0.029, part: 1, thick: true, bark: BARKS.leaf, clumps: 18, size: 0.142, flat: 0.8, leaves: 38, leaf: 0.053, hang: 0, c: [T.c[0] * 1.02, T.c[1] * 0.78, T.c[2] * 0.74] }),
  dwarf: (T, s) => dwarf(s, { R: 0.95, c: [T.c[0] * 1.4, T.c[1] * 1.12, T.c[2] * 0.8], bark: BARKS.dwarf }),
  juniper: (T, s, v) => juniper(s, { R: [0.36, 0.3, 0.4][v], c: [T.c[0] * 1.15, T.c[1] * 1.02, T.c[2] * 1.25], bark: BARKS.juniper }, v),
};
// how much colour and snow a shape shows on average, by area
export function average(v) {
  let A = 0, S = 0; const c = [0, 0, 0]; for (let i = 0; i < v.length; i += CORNER * 3) { if (v[i + 11] >= 0.99) continue; const P = [0, 1, 2].map((k) => [v[i + k * CORNER], v[i + k * CORNER + 1], v[i + k * CORNER + 2]]), a = len(cross(sub(P[1], P[0]), sub(P[2], P[0]))) / 2; if (a < 1e-9) continue; A += a; for (let k = 0; k < 3; k++) { const j = i + k * CORNER; S += a / 3 * v[j + 7]; for (let q = 0; q < 3; q++) c[q] += a / 3 * v[j + 8 + q] * (0.4 + 0.6 * (v[j + 3] % 2)); } }
  return { area: A, c: c.map((q) => q / (A || 1)), snow: S / (A || 1) };
}
// -> { near, box, tone, bark, rows }, one of each for a row: row = kind x VARIANTS + variant. From some way off a tree is a picture of its near shape
// (plants.js takes it). box: half its width, its lowest and highest point, and 0 for a pointed crown, 1 for a round one, 2 for a low mound. tone: its average colour and snow
export function treeShapes() {
  const near = [], box = [], tone = [], bark = [], rows = TREE_KINDS.length * VARIANTS;
  TREE_KINDS.forEach((id, k) => { const T = TREES[id], form = FORMS[id] ?? (T.round ? FORMS.leaf : FORMS.pine); for (let v = 0; v < VARIANTS; v++) { const a = new Float32Array(form(T, 100 + k * 10 + v, v)), m = average(a); let w = 0, y0 = 0, y1 = 0; for (let i = 0; i < a.length; i += CORNER) { w = Math.max(w, Math.hypot(a[i], a[i + 2])); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); } near.push(a); box.push([w, Math.max(y0, -0.06), y1, BARKS[id] && !STEM[id] ? 2 : T.round ? 1 : 0]); tone.push([...m.c, m.snow]); bark.push(BARKS[id] ?? BARKS[T.round ? 'leaf' : 'pine']); } });
  return { near, box, tone, bark, rows };
}

// GROUND PLANTS, 1 high. col is a tint on the colours each plant brings along; part runs from its root colour to its tip colour.
const blade = (q, x, z, a, h, lean, w, { t = [0, 0.55, 1], col = [1, 1, 1], bent = 0.36, open = [0.42, 0.8, 1] } = {}) => {
  const e = [Math.cos(a), 0, Math.sin(a)], f = [-e[2], 0, e[0]], p0 = [x, -0.04, z], p1 = add(add(p0, e, lean * bent), UP, h * 0.6), p2 = add(add(p0, e, lean), UP, h * (1 - 0.22 * lean)), n = unit(add(add(mul(e, 0.3), UP, 0.9), f, q.span(-0.4, 0.4))), o = { n, col, snow: 0.25, foot: [x, z], lie: 0.15 };
  q.tri(add(p0, f, w), add(p0, f, -w), add(p1, f, w * 0.72), { ...o, part: { t: [t[0], t[0], t[1]] }, open: { t: [open[0], open[0], open[1]] } }); q.tri(add(p0, f, -w), add(p1, f, -w * 0.72), add(p1, f, w * 0.72), { ...o, part: { t: [t[0], t[1], t[1]] }, open: { t: [open[0], open[1], open[1]] } }); q.tri(add(p1, f, w * 0.72), add(p1, f, -w * 0.72), p2, { ...o, part: { t: [t[1], t[1], t[2]] }, open: { t: [open[1], open[1], open[2]] } });
};
const stalk = (q, x, z, a, h, lean, w, part = 0.2) => { const e = [Math.cos(a), 0, Math.sin(a)], f = [-e[2], 0, e[0]], top = [x + e[0] * lean, h, z + e[2] * lean]; q.tri(add([x, -0.03, z], f, w), add([x, -0.03, z], f, -w), top, { n: unit([e[0] * 0.3, 1, e[2] * 0.3]), part: { t: [0, 0, part] }, open: { t: [0.45, 0.45, 0.95] }, foot: [x, z], lie: 0.15 }); return top; };
const SWITCH = 2, LEAFY = 3, COTTON = 4, SPRIG = 5, EAR = 6, FALLEN = 7;   // the small shapes after the two petals, 0 and 1. SWITCH (of broom), LEAFY, COTTON, SPRIG and EAR are whole stems, drawn from the root to the tip in one piece (petal() in plants.js), so nothing can come off them
// one stem of that kind from x, z, leaning by `lean` towards a; it carries on to its tip. -> the tip
const stem = (q, x, z, a, h, lean, tile, half, { part = [0, 1], col = [1, 1, 1], twist = null, open = [0.4, 1], low = 0.04, bend = 0 } = {}) => { const d = unit([Math.cos(a) * lean, h, Math.sin(a) * lean]), l = Math.hypot(lean, h) + low, b = twist ?? q.rnd() * PI2, w = unit(cross(d, [Math.cos(b), 0, Math.sin(b)])), root = [x - d[0] * low, -d[1] * low, z - d[2] * low]; q.fan(root, d, w, l, half, { tile, part, open, bend, over: [Math.cos(a), -0.45, Math.sin(a)], snow: [0.1, 0.35], col, foot: [x, z], lie: 0.15, n: unit([d[0] * 0.5, 1, d[2] * 0.5]) }); return add(root, d, l); };
// a flower: k petals round a point, lifted by `cup` (0 flat, 1 half upright), so there is something to see from the side too
const bloom = (q, p, k, long, half, tile, cup, foot) => { const a0 = q.rnd() * PI2, n = unit([q.span(-0.45, 0.45), 1, q.span(-0.45, 0.45)]), u = unit(cross(n, [0.3, 0.1, 1])), w = cross(n, u); for (let i = 0; i < k; i++) { const g = a0 + i / k * PI2, e = add(mul(u, Math.cos(g)), w, Math.sin(g)), f = add(mul(u, -Math.sin(g)), w, Math.cos(g)); q.fan(p, unit(add(e, n, cup)), f, long * q.span(0.9, 1.12), half, { tile, part: [0.72, 1], open: [0.6, 1], snow: 0.3, foot, lie: 0.15, col: mul([1, 1, 1], q.span(0.84, 1.06)), n: unit(add(add(n, e, 0.35), UP, 0.6)) }); } };
// thin grass between other things: n fans of blades from the middle
const wisps = (q, n, { spread = 0.2, h = [0.45, 0.8], half = 0.24, part = [-0.1, 0.35], lean = 0.4, col = [1, 1, 1] } = {}) => { for (let i = 0; i < n; i++) { const a = i * 2.4 + q.span(-0.6, 0.6), r = spread * Math.sqrt(q.rnd()), g = q.rnd() * PI2, e = [Math.cos(g), 0, Math.sin(g)], l = q.span(0, lean); q.fan([Math.cos(a) * r - e[0] * l * 0.3, -0.3, Math.sin(a) * r - e[2] * l * 0.3], unit([e[0] * l, 1, e[2] * l]), [-e[2], 0, e[0]], q.span(...h) + 0.3, half, { code: 5, part, open: [0.35, 1], snow: 0.25, col, n: unit([e[0] * 0.3, 1, e[2] * 0.3]) }); } };
// A bush: bare stems from one foot (as many as `wood` says), each with a leafy end, more leafy branches between them, and shorter ones that fork off half way up
const bush = (q, n, forks, r, { wide = 0.3, tall = 1, up = 0.25, low = 0.3, wood = 5 } = {}) => {
  const main = []; const put = (p, d, l, k) => { const w = unit(cross(d, [q.span(-1, 1), q.span(-0.5, 0.5), q.span(-1, 1)])), h = Math.max(0, p[1] + d[1] * l), out = unit([d[0], 0.55 + 0.6 * h, d[2]]), tone = q.span(0.84, 1.14); q.tri(add(p, d, l), add(p, w, l * wide * k), add(p, w, -l * wide * k), { n: out, cut: 3, part: { t: [q.span(0.7, 1), low, low] }, col: mul([1, 1, 1], tone), open: { t: [0.55 + 0.45 * h, 0.32, 0.32] }, snow: 0.2 + 0.4 * h, foot: [0, 0], lie: 0.5 }); };
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + q.span(-0.3, 0.3), k = Math.sqrt((i + 0.4) / n), e = [Math.cos(a), 0, Math.sin(a)], y = up + (1 - up) * Math.sqrt(1 - k * k * 0.96), d = [e[0] * r * k, y * tall, e[2] * r * k], l = len(d) * q.span(0.85, 1.1), u = unit(d); main.push([u, l]);
    if (i % 2 === 0 && i / 2 < wood) { const f = unit(cross(u, [Math.sin(a * 3), 0.2, Math.cos(a * 3)])); q.tri(add([0, -0.08, 0], f, 0.02), add([0, -0.08, 0], f, -0.02), mul(u, l * 0.8), { n: unit([u[0], 0.8, u[2]]), part: 0, col: [0.75, 0.66, 0.6], open: 0.6, foot: [0, 0], lie: 0.5 }); put(mul(u, l * 0.32), u, l * 0.72, 1.15); }
    else put([e[0] * 0.06, -0.06, e[2] * 0.06], u, l + 0.05, 1);
  }
  for (let i = 0; i < forks; i++) { const [u, l] = main[(i * 5 + 2) % n], b = q.rnd() * PI2, s = q.span(0.38, 0.62), d = unit([u[0] + 0.62 * Math.cos(b), u[1] + 0.25, u[2] + 0.62 * Math.sin(b)]); put(add([0, -0.04, 0], u, l * s), d, l * q.span(0.45, 0.62), 1.1); }
};
// An angular stone: a ball cut by flat planes. fine: 80 faces, else 20
function rock(q, fine, { cuts = 9, flat = 0.75, wide = 1 } = {}) {
  const V = ICO.map((p) => p.slice()); let F = ICO_F; if (fine) { const mid = new Map(), out = [], half = (a, b) => { const k = a < b ? a * 99 + b : b * 99 + a; if (!mid.has(k)) { mid.set(k, V.length); V.push(unit(add(V[a], V[b]))); } return mid.get(k); }; for (const [a, b, c] of F) { const x = half(a, b), y = half(b, c), z = half(c, a); out.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); } F = out; }
  const C = Array.from({ length: cuts }, () => [unit([q.span(-1, 1), q.span(-0.7, 1), q.span(-1, 1)]), q.span(0.52, 0.86)]), P = V.map((d) => { let r = 1; for (const [n, w] of C) { const k = dot(d, n); if (k > 0.05) r = Math.min(r, w / k); } r *= 0.97 + 0.06 * q.rnd(); return [d[0] * r * wide, 0.42 + d[1] * r * flat, d[2] * r]; });
  F = F.slice().sort((a, b) => b.reduce((t, i) => t + P[i][1], 0) - a.reduce((t, i) => t + P[i][1], 0));   // the faces that lie in the ground come last
  const N = P.map(() => [0, 0, 0]), flatOf = (f) => { const T = f.map((i) => P[i]), g = cross(sub(T[1], T[0]), sub(T[2], T[0])), m = add(add(T[0], T[1]), T[2]); return dot(g, [m[0], m[1] - 1.26, m[2]]) < 0 ? mul(g, -1) : g; }; for (const f of F) { const g = flatOf(f); for (const i of f) N[i] = add(N[i], g); }   // light runs over the edges, so it is a worn stone
  for (const f of F) { const T = f.map((i) => P[i]), m = add(add(T[0], T[1]), T[2]), g = unit(flatOf(f)), a = g.map(Math.abs); q.tri(...T, { own: a[1] > Math.max(a[0], a[2]) ? 2 : a[0] > a[2] ? 1 : 3, n: { t: f.map((i) => unit(add(unit(N[i]), g, 0.45))) }, face: [m[0], m[1] - 1.26, m[2]], col: mul([1, 1, 1], q.span(0.9, 1.08)), open: { t: T.map((p) => 0.12 + 0.88 * Math.min(1, Math.max(0, (p[1] - 0.12) * 1.5))) }, part: { t: T.map((p) => Math.min(1, Math.max(0, p[1]))) }, snow: { t: T.map((p) => Math.min(1, Math.max(0, p[1] * 1.6))) } }); }   // dark where it meets the ground
}
// Grass: fans of blades with their roots spread over a patch, so that neighbours grow into each other. The flat ones come first: from
// some way off only the first LITE triangles of a shape are drawn.
export const LITE = 16;
const sward = (q, flat, bent, { spread = 0.72, half = 0.34, h = [0.6, 1], lean = [0.1, 0.55], bend = 0.5, to = 1 } = {}) => {
  for (let i = 0; i < flat + bent; i++) {
    const a = i * 2.4 + q.span(-0.5, 0.5), r = spread * Math.sqrt((i % flat + 0.6) / flat), g = q.rnd() * PI2, e = [Math.cos(g), 0, Math.sin(g)], f = [-e[2], 0, e[0]], l = q.span(...lean), d = unit([e[0] * l, 1, e[2] * l]), deep = 0.42, z = q.span(...h) + deep, over = i >= flat;
    q.fan([Math.cos(a) * r - d[0] * deep, -deep, Math.sin(a) * r - d[2] * deep], d, f, z * (over ? 1.12 : 1), half * q.span(0.8, 1.2), { code: 5, bend: over ? bend * q.span(0.6, 1.3) : 0, over: [e[0], -0.35, e[2]], part: [-0.3, to], open: [0.3, 1], snow: [0.1, 0.35], col: mul([1, 1, 1], q.span(0.88, 1.12)), n: unit([e[0] * 0.25, 1, e[2] * 0.25]) });
  }
};
const MAKE = {
  grass: (q, v) => sward(q, 12, 6, { half: [0.34, 0.4, 0.3][v], lean: [0.05, [0.38, 0.5, 0.3][v]], bend: [0.36, 0.5, 0.28][v] }),
  tall: (q) => {                                                       // three of its ears come first: they give it its height from further off
    const ears = (n) => { for (let i = 0; i < n; i++) stem(q, q.span(-0.3, 0.3), q.span(-0.3, 0.3), q.rnd() * PI2, q.span(0.98, 1.2), q.span(0.05, 0.25), EAR, 0.09, { part: [0.1, 1], col: [0.86, 0.8, 0.7] }); }; ears(3); sward(q, 10, 4, { spread: 0.46, half: 0.2, h: [0.55, 0.95], lean: [0.05, 0.36], bend: 0.36, to: 0.85 }); ears(2);
  },
  plume: (q) => {                                                      // feather grass: a thick tuft of blades of every height, and above it some pale feathers that all bow one way
    const feathers = (from, to) => { for (let i = from; i < to; i++) { const a = i * 2.4 + q.span(-0.5, 0.5), r = 0.28 * Math.sqrt((i + 0.5) / 17); stem(q, Math.cos(a) * r, Math.sin(a) * r, q.span(-0.8, 0.8), i < 3 ? q.span(0.9, 1.1) : q.span(0.55, 1.05), q.span(0.12, 0.5), EAR, 0.13, { part: [0.2, 0.95], col: mul([1, 0.98, 0.9], q.span(0.86, 1.04)) }); } };
    feathers(0, 3); sward(q, 10, 1, { spread: 0.3, half: 0.27, h: [0.3, 0.8], lean: [0.06, 0.5], bend: 0.5, to: 0.5 }); feathers(3, 17);
  },
  dune: (q) => sward(q, 9, 7, { spread: 0.3, half: 0.24, h: [0.7, 1.05], lean: [0.1, 0.5], bend: 0.6 }),
  stubble: (q, v) => {                                                 // dry grass: a few long stalks, each its own length, that bow over each its own way, above a little old grass; from some way off half of it
    const put = (i) => { const a = i * 2.4 + q.span(-0.6, 0.6), r = [0.26, 0.42, 0.16][v] * Math.sqrt((i + 0.4) / 7); stem(q, Math.cos(a) * r, Math.sin(a) * r, a + q.span(-1.2, 1.2), i ? q.span(0.38, 1) : 1.08, q.span(0.04, 0.3), EAR, 0.12, { part: [0, 0.9], bend: q.span(0.12, 0.5), col: mul([0.84, 0.82, 0.76], q.span(0.76, 1.1)) }); }, old = { spread: [0.3, 0.46, 0.2][v], h: [0.12, 0.5], half: 0.3, part: [-0.1, 0.75], lean: 1.1 };
    for (let i = 0; i < 3; i++) put(i); wisps(q, 7, old); for (let i = 3; i < 7; i++) put(i); wisps(q, 2, old);
  },
  heather: (q, v) => {                                                 // a low cushion of many thin sprigs side by side, small bells along each; dark green between them. 0 round, 1 wide and flat, 2 tall and loose, 3 hardly in bloom
    const wide = [0.62, 0.95, 0.42, 0.7][v], down = [0.45, 0.35, 0.3, 0.5][v], out = [0.5, 0.6, 0.35, 0.6][v]; for (let i = 0; i < 30; i++) { const green = i % 5 === 4 || (v === 3 && i % 5 > 0), a = i * 2.39996 + q.span(-0.3, 0.3), k = Math.sqrt((i % 15 + 0.4) / 15), x = Math.cos(a) * k * wide, z = Math.sin(a) * k * wide, h = (1 - down * k * k) * q.span(0.72, 1.12) * [1, 0.8, 1.1, 0.8][v], g = a + q.span(-0.9, 0.9), l = h * (out * k + q.span(0, 0.22)); if (green) q.fan([x, -0.1, z], unit([Math.cos(g) * l, h, Math.sin(g) * l]), unit([-Math.sin(g), 0, Math.cos(g)]), h * 0.92, 0.34, { code: 9, part: [-0.2, 0.25], open: [0.2, 0.85], snow: [0.1, 0.4], col: [0.8, 1.05, 0.7], n: unit([x, 1, z]) }); else stem(q, x, z, g, h, l, SPRIG, 0.4, { part: [-0.5, 1], open: [0.15, 1], low: 0.1, col: mul([1, 1, 1], q.span(0.8, 1.14)) }); }
  },
  shrub: (q, v) => v === 0 ? bush(q, 14, 11, 0.8, { wide: 0.36, up: 0.2 }) : v === 1 ? bush(q, 15, 10, 1.25, { wide: 0.28, tall: 0.62, up: 0.16 }) : v === 2 ? bush(q, 10, 15, 0.55, { wide: 0.27, tall: 1.12, up: 0.5 }) : bush(q, 17, 9, 0.95, { wide: 0.42, tall: 0.7, up: 0.3, wood: 4 }),   // round; a mat; thin and upright; a cushion
  fern: (q, v) => {                                                    // a shuttlecock of seven arching fronds from one foot, each its own length: narrow at the stalk, widest below the middle, pointed
    const n = 7; for (let i = 0; i < n; i++) { const a = i / n * PI2 + q.span(-0.32, 0.32) + v, e = [Math.cos(a), 0, Math.sin(a)], f = [-e[2], 0, e[0]], l = q.span(0.62, 1.12), up = q.span(1.35, 2.2), P = (s) => add([e[0] * l * s, 0, e[2] * l * s], UP, l * (up * s - (up - 0.5) * s * s) - 0.03), tone = q.span(0.8, 1.14), A = P(0.02), B = P(0.5), T = P(1); for (const side of [1, -1]) { const O = add(add(P(0.44), f, side * 0.15 * l), UP, -0.04 * l), z = { n: unit(add(add(mul(e, 0.3), UP, 1), f, side * 0.4)), face: UP, col: [tone * 0.86, tone * 0.84, tone * 0.78], snow: 0.6, foot: [0, 0], lie: 0.55 }; q.tri(A, B, O, { ...z, part: { t: [0, 0.6, 0.75] }, open: { t: [0.35, 0.85, 0.9] }, cut: { t: [1, 1, 2] } }); q.tri(B, T, O, { ...z, part: { t: [0.6, 1, 0.75] }, open: { t: [0.85, 1, 0.9] }, cut: { t: [1, 1, 2] } }); } }
  },
  reed: (q) => { for (let i = 0; i < 7; i++) blade(q, q.span(-0.16, 0.16), q.span(-0.16, 0.16), q.rnd() * PI2, q.span(0.7, 1), q.span(0.05, 0.28), 0.011, { bent: 0.2 }); for (let i = 0; i < 3; i++) { const x = q.span(-0.12, 0.12), z = q.span(-0.12, 0.12), h = q.span(0.74, 0.98), a = q.rnd() * PI2, p = stalk(q, x, z, a, h, 0.06, 0.006, 0.4), P = (g, y) => [p[0] + Math.cos(g) * 0.011, p[1] + y, p[2] + Math.sin(g) * 0.011]; for (let j = 0; j < 2; j++) { const g = a + j * 1.57; q.tri(P(g, -0.11), P(g + 3.14, -0.11), P(g, 0.01), { n: UP, col: [0.32, 0.2, 0.12], part: 1 }); } } },
  cushion: (q) => { for (let i = 0; i < 30; i++) { const a = i * 2.4, k = Math.sqrt((i + 0.4) / 30), e = [Math.cos(a), 0, Math.sin(a)], d = unit([e[0] * k * 1.1 + q.span(-0.3, 0.3), 0.8, e[2] * k * 1.1 + q.span(-0.3, 0.3)]), w = unit(cross(d, [q.span(-1, 1), 0.2, q.span(-1, 1)])); q.fan([e[0] * k * 1.7, -0.2, e[2] * k * 1.7], d, w, q.span(0.85, 1.2) * (1 - 0.35 * k * k), 0.75, { lie: 0.6, part: [0.05, 1], open: [0.55, 1], snow: [0.2, 0.7], n: unit([e[0] * k * 0.6, 1, e[2] * k * 0.6]) }); } },
  sage: (q) => bush(q, 14, 11, 0.62, { wide: 0.32, up: 0.35 }),
  flower: (q, v) => {                                                  // each head on a leafy stem of its own, out of a tuft of leaves: 0 open flowers, 1 spikes of small bells, 2 cups, 3 flat heads of tiny ones
    if (v === 1) { for (let i = 0; i < 6; i++) { const a = i * 2.4 + q.rnd(), r = 0.24 * Math.sqrt((i + 0.4) / 6), l = q.span(0.02, 0.16), h = q.span(0.6, 1.02), t = q.rnd() * PI2, col = mul([1, 1, 1], q.span(0.82, 1.08)); for (const b of [t, t + 1.57]) stem(q, Math.cos(a) * r, Math.sin(a) * r, a, h, l, EAR, 0.7, { twist: b, part: [-0.7, 1.05], col }); } wisps(q, 9, { spread: 0.26, h: [0.25, 0.5], half: 0.34, part: [0, 0], lean: 0.8, col: [1.1, 1.1, 1] }); return; }
    const n = v === 3 ? 6 : 5; for (let i = 0; i < n; i++) { const a = i * 2.4 + q.rnd(), r = 0.3 * Math.sqrt((i + 0.4) / n), x = Math.cos(a) * r, z = Math.sin(a) * r, h = q.span(0.6, 1), p = stem(q, x, z, a, h, q.span(0.04, 0.2), LEAFY, 0.3, { part: [0, 0.12], col: [1.3, 1.3, 1.1] }), foot = [x, z], s = q.span(0.8, 1.15);
      if (v === 3) { const g = q.rnd() * PI2, t = unit([q.span(-0.25, 0.25), 1, q.span(-0.25, 0.25)]), u = unit(cross(t, [Math.cos(g), 0, Math.sin(g)])), w = cross(t, u); for (const k of [1, -1]) q.tri(add(p, u, 0.085 * s * k), add(add(p, u, -0.045 * s * k), w, 0.075 * s), add(add(p, u, -0.045 * s * k), w, -0.075 * s), { n: t, cut: 3, own: 3, part: 1, open: 1, foot, lie: 0.15, snow: 0.3, col: mul([1, 1, 1], q.span(0.86, 1.05)) }); }
      else if (v) bloom(q, p, 3, 0.085 * s, 0.7, 1, 1.5, foot); else bloom(q, p, i % 2 ? 4 : 3, 0.066 * s, i % 2 ? 0.8 : 1.1, 0, 0.4, foot); }
    wisps(q, v ? 9 : 5, { spread: 0.28, h: [0.25, 0.5], half: 0.34, part: [0, 0], lean: 0.8, col: [1.25, 1.25, 1.1] });
  },
  cotton: (q, v) => { const n = [8, 4, 11][v], put = (i) => { const a = i * 2.4 + q.rnd(), r = [0.24, 0.12, 0.42][v] * Math.sqrt((i + 0.4) / n), b = q.rnd() * PI2, h = i ? q.span(0.45, 1) : 1, l = q.span(0.05, 0.34); for (const g of [b, b + 1.57]) stem(q, Math.cos(a) * r, Math.sin(a) * r, a, h, l, COTTON, 0.22, { twist: g, part: [-0.6, 1.1], col: mul([1, 1, 1], q.span(0.86, 1.04)) }); }; for (let i = 0; i < Math.min(5, n); i++) put(i); wisps(q, 6, { spread: 0.24, h: [0.3, 0.65], half: 0.24, part: [0, 0.15] }); for (let i = 5; i < n; i++) put(i); wisps(q, 2, { spread: 0.24, h: [0.3, 0.65], half: 0.24, part: [0, 0.15] }); },
  lichen: (q) => { for (let i = 0; i < 30; i++) { const a = i * 2.39996, k = Math.sqrt((i % 15 + 0.5) / 15), e = [Math.cos(a), 0, Math.sin(a)], d = unit([e[0] * k + q.span(-0.7, 0.7), 0.75, e[2] * k + q.span(-0.7, 0.7)]), w = unit(cross(d, [q.span(-1, 1), 0.2, q.span(-1, 1)])); q.fan([e[0] * k * 1.7, -0.15, e[2] * k * 1.7], d, w, q.span(0.85, 1.35) * (1 - 0.3 * k * k), 0.95, { lie: 0.6, part: [0, 1], open: [0.5, 1], snow: [0.3, 0.8], col: mul([1, 1, 1], q.span(0.86, 1.08)), n: unit([e[0] * k * 0.4, 1, e[2] * k * 0.4]) }); } },
  litter: (q) => { for (let i = 0; i < 30; i++) { const a = q.rnd() * PI2, r = 7 * Math.sqrt(q.rnd()), b = q.rnd() * PI2, z = q.span(0.5, 0.85), d = unit([Math.cos(b), q.span(-0.12, 0.3), Math.sin(b)]), w = unit([-Math.sin(b), q.span(-0.35, 0.35), Math.cos(b)]); q.fan([Math.cos(a) * r, q.span(0.3, 0.6), Math.sin(a) * r], d, w, z, 0.6, { tile: FALLEN, lie: 1, part: q.rnd(), snow: 0.9, col: mul([1, 1, 1], q.span(0.7, 1.1)), n: unit([q.span(-0.3, 0.3), 1, q.span(-0.3, 0.3)]) }); } },
  stone: (q, v) => rock(q, false, { cuts: 6, flat: [0.72, 0.5, 0.85][v], wide: [1.1, 1.3, 0.9][v] }),
  shard: (q) => {                                                      // broken ice: three tilted blocks, the largest first, each with four sides and a flat top
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + q.span(-0.4, 0.4), r = i ? 0.95 : 0, big = [1, 0.62, 0.4][i], x = Math.cos(a) * r, z = Math.sin(a) * r, h = big * q.span(0.75, 1.05), lx = q.span(-0.3, 0.3) * big, lz = q.span(-0.3, 0.3) * big, C = (y, s) => [0, 1, 2, 3].map((k) => { const g = k * 1.571 + a, w = big * s * (k % 2 ? 0.5 : 0.8); return [x + Math.cos(g) * w + lx * y, y ? h * (0.72 + 0.28 * Math.cos(g - a)) : -0.35, z + Math.sin(g) * w + lz * y]; }), B = C(0, 1.1), T = C(1, 0.8), o = (k) => ({ face: [B[k][0] + B[(k + 1) % 4][0] - 2 * x, 0.4, B[k][2] + B[(k + 1) % 4][2] - 2 * z], foot: [x, z], lie: 0.4, col: mul([1, 1, 1], q.span(0.86, 1.06)) }); for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; q.tri(B[k], B[n], T[n], { ...o(k), part: { t: [0, 0, 0.7] }, open: { t: [0.35, 0.35, 0.9] } }); q.tri(B[k], T[n], T[k], { ...o(k), part: { t: [0, 0.7, 0.7] }, open: { t: [0.35, 0.9, 0.9] } }); } for (const f of [[0, 1, 2], [0, 2, 3]]) q.tri(...f.map((k) => T[k]), { face: UP, part: 1, open: 1, foot: [x, z], lie: 0.4, snow: 0.8 }); }
  },
  log: (q) => { const l = q.span(4.5, 7), P = [[-l, 0.3, q.span(-0.8, 0.8)], [-l * 0.3, 0.42, q.span(-0.3, 0.3)], [l * 0.35, 0.36, q.span(-0.5, 0.5)], [l, 0.24, q.span(-1, 1)]]; q.tube(P, [0.62, 0.55, 0.42, 0.2], 5, [1, 1, 1], { part: 0.7, open: 0.85, snow: 0.8 }); },
  twig: (q) => { for (let i = 0; i < 6; i++) { const a = i * 2.4 + q.rnd(), l = q.span(0.3, 0.8), p = stalk(q, 0, 0, a, q.span(0.6, 1), l, 0.03, 1); for (let j = 0; j < 3; j++) { const s = q.span(0.4, 0.85), b = a + q.span(-1.4, 1.4), m = [p[0] * s, p[1] * s, p[2] * s]; q.tri(m, add(m, UP, 0.045), add(m, [Math.cos(b) * 0.3, q.span(0.1, 0.3), Math.sin(b) * 0.3]), { n: UP, part: 0.9, open: 0.85 }); } } },
  broom: (q, v) => {                                                    // a bush of thin green twigs that part from a few stems on one foot, with small yellow flowers near their ends; the ends make a dome: 0 full and round, 1 low and wide, 2 blown over to one side, 3 thin
    const n = [25, 25, 24, 15][v], R = [0.56, 0.86, 0.5, 0.34][v], top = [1.08, 0.72, 0.95, 1.12][v], blown = [0, 0.05, 0.36, 0.1][v];
    const end = (i) => { const a = i * 2.39996 + q.span(-0.35, 0.35), k = Math.sqrt((i * 5 % 13 + 0.4) / 13); return [Math.cos(a) * k * R + blown, top * (1 - 0.5 * k * k) * q.span(0.82, 1.08), Math.sin(a) * k * R]; };
    const twig = (i) => { const e = end(i), s = q.span(0.1, 0.42), p = [e[0] * s * 1.15, e[1] * s * 0.85, e[2] * s * 1.15], d = add(e, p, -1), w = unit(cross(d, [q.span(-1, 1), q.span(-0.3, 0.3), q.span(-1, 1)])); q.fan(p, unit(d), w, Math.hypot(...d), 0.36, { tile: SWITCH, part: i % 3 === 2 ? [0, 0.4] : [0.2, 0.9], open: [0.35, 1], snow: [0.1, 0.35], col: mul([1, 1, 1], q.span(0.78, 1.1)), foot: [0, 0], lie: 0.3, n: unit([e[0], 0.9, e[2]]) }); };
    const wood = (i) => { const e = mul(end(i * 3 + 1), 0.5), f = unit(cross(e, [Math.sin(i * 2), 0.3, Math.cos(i * 2)])); q.tri(add([0, -0.08, 0], f, 0.02), add([0, -0.08, 0], f, -0.02), e, { n: unit([e[0], 0.8, e[2]]), part: 0, col: [0.75, 0.72, 0.62], open: { t: [0.35, 0.35, 0.8] }, foot: [0, 0], lie: 0.3 }); };
    for (let i = 0; i < 2; i++) wood(i); for (let i = 0; i < Math.min(14, n); i++) twig(i); for (let i = 2; i < 5; i++) wood(i); for (let i = 14; i < n; i++) twig(i);
  },
  straw: (q) => {                                                      // a tussock of bleached grass: dark at its heart, half of it still up, the rest pressed over by the storms, all one way
    for (let i = 0; i < 20; i++) { const a = i * 2.4 + q.span(-0.4, 0.4), heart = i < 5, up = i < 13, over = i >= 15, r = heart ? 0.25 : 0.62 * Math.sqrt((i % 10 + 0.5) / 10), g = up ? q.rnd() * PI2 : q.span(-0.75, 0.75), e = [Math.cos(g), 0, Math.sin(g)], f = [-e[2], 0, e[0]], l = up ? q.span(0.05, 0.5) : q.span(0.6, 1.5), d = unit([e[0] * l, 1, e[2] * l]), b = up ? 0 : q.span(-1.4, 1.4), f1 = unit(add(mul(f, Math.cos(b)), cross(d, f), Math.sin(b))); q.fan([Math.cos(a) * r - e[0] * l * 0.2, -0.22, Math.sin(a) * r - e[2] * l * 0.2], d, f1, heart ? q.span(0.7, 0.95) : up ? q.span(0.95, 1.3) : q.span(1.2, 1.7), 0.3 * q.span(0.8, 1.2), { code: 5, bend: over ? q.span(0.3, 0.55) : 0, over: [e[0], -0.5, e[2]], part: heart ? [-0.2, 0.2] : [-0.1, 1], open: heart ? [0.12, 0.55] : [0.25, 1], snow: [0.1, 0.4], col: mul([1, 1, 1], heart ? 0.62 : q.span(0.9, 1.16)), n: unit([e[0] * 0.2, 1, e[2] * 0.2]), lie: up ? 0.25 : 0.7 }); }   // what is pressed over lies along the slope
  },
  sapling: (q, v) => {                                                 // a young spruce: a stem to be seen at its foot, and round it single flat sprays, the lowest hanging, the highest reaching up, each its own length; two upright ones are its top
    const [wide, from] = [[0.36, 0.1], [0.29, 0.16], [0.42, 0.06]][v], bark = [3.2, 1.25, 1.1], n = 26, bend = q.span(-0.04, 0.04), at = (y) => [bend * y * y, y, 0]; for (const b of [0.4, 1.97]) { const e = [Math.cos(b) * 0.022, 0, Math.sin(b) * 0.022]; q.tri([e[0], -0.14, e[2]], [-e[0], -0.14, -e[2]], at(0.8), { n: unit([-e[2], 0.02, e[0]]), col: bark, part: 0, open: 0.55 }); }
    const spray = (p, d, w, l, half, t) => q.tri(add(p, d, l), add(p, w, half), add(p, w, -half), { n: unit(add(add([d[0], 0, d[2]], UP, 0.8), cross(d, w), 0.2)), face: UP, cut: 3, own: SPRUCE, part: { t: [1, 0.35, 0.35] }, col: mul([1, 1, 1], (0.9 + 0.2 * t) * q.span(0.86, 1.14)), open: { t: [0.95, 0.35 + 0.3 * t, 0.35 + 0.3 * t] }, snow: { t: [0.2, 0.36, 0.36] } });
    for (const b of [0.9, 2.5]) spray(at(0.78), unit([q.span(-0.04, 0.04) + bend, 1, q.span(-0.04, 0.04)]), [Math.cos(b), 0, Math.sin(b)], 0.27, 0.06, 1);
    for (let i = 0; i < n; i++) { const k = i < 13 ? 2 * i : 2 * (i - 13) + 1, t = (k + 0.5) / n, a = k * 2.39996 + q.span(-0.35, 0.35), y = from + (0.86 - from) * t ** 0.92, l = (1.1 * wide * (1 - t) ** 0.8 + 0.08) * q.span(0.82, 1.14) * (i < 13 ? 1.08 : 0.92), d = unit([Math.cos(a), q.span(-0.42, -0.1) + 1.15 * t * t, Math.sin(a)]), flat = unit(cross(d, UP)), g = (i % 4 < 2 ? 1 : -1) * q.span(0.45, 1.1); spray(at(y), d, add(mul(flat, Math.cos(g)), cross(flat, d), Math.sin(g)), l, l * 0.45 + 0.02, t); }
  },
};
const rowsOf = (list, tris) => { const out = new Float32Array(list.length * tris * 3 * CORNER); list.forEach((v, r) => { if (v.length > tris * 3 * CORNER) throw new Error(`shape ${r} has ${v.length / 3 / CORNER} triangles, room for ${tris}`); out.set(v, r * tris * 3 * CORNER); }); return out; };
export function plantShapes() { const list = []; let s = 500; for (const [id, n] of Object.entries(PLANT_SHAPES)) for (let v = 0; v < n; v++) { const q = pen(s++, true); MAKE[id](q, v); list.push(q.v); } return { data: rowsOf(list, PLANT_TRIS), rows: list.length, list }; }
export function stoneShapes() { const list = []; for (let v = 0; v < STONE_SHAPES; v++) { const q = pen(900 + v); rock(q, true, { cuts: 8 + v, flat: [0.72, 0.6, 0.85, 0.52, 0.78][v], wide: [1.1, 1.3, 0.95, 1.2, 1][v] }); list.push(q.v); } return { data: rowsOf(list, STONE_TRIS), rows: list.length, list }; }

// Things to steer by that aren't rock: what the survey party left, old and dead trees, bones, driftwood, ice, salt and steam.
// SHAPES[kind](size_m, seed, ground) -> { near, far, boxes, leaves, extra }. Pure sums, no three.js and no DOM, so Node can count
// and check them. x east, y up, z south, the foot at 0, 0, 0, the front to the north (-z); colours linear. boxes: x east, y north.
// ground(x, y), optional: how far the land lies above the foot at x east, y north. Long things then follow the land they lie on.
// leaves: what moves in the wind or needs a cut-out edge; extra() draws it, and the cloth, the wires and the steam.
// more: four numbers a corner for marks.js: look (what its shader draws up close), how much sky the corner sees, 0, metres above the foot.
import { hash } from '../gen/noise.js';

export const LOOK = { granite: 0, bedded: 1, dark: 2, ice: 3, quartz: 4, wood: 5, plain: 6, leaf: 7, snow: 8 };   // the numbers of marks-rock.js

const TAU = Math.PI * 2, UP = [0, 1, 0], GOLDEN = 2.39996, SNOW = [0.76, 0.81, 0.88], LOW = Math.tan(20 * Math.PI / 180);   // LOW: how fast the ground may fall away from the foot
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.sqrt(dot(a, a)), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, level = () => 0;
const out = (a, r = 1, y = 0) => [Math.cos(a) * r, y, -Math.sin(a) * r];   // a turns anticlockwise seen from above
const dice = (seed, salt) => { let i = 0; const rnd = () => hash(i++, salt, seed); return { rnd, span: (a, b) => a + (b - a) * rnd() }; };
// -1..1, one bump per unit, in space
function bump(x, y, z, s) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, U = u * u * (3 - 2 * u), V = v * v * (3 - 2 * v), Q = w * w * (3 - 2 * w), h = (a, b, c) => hash(i + a + (k + c) * 57, j + b, s) * 2 - 1, m = (a, b, t) => a + (b - a) * t;
  return m(m(m(h(0, 0, 0), h(1, 0, 0), U), m(h(0, 1, 0), h(1, 1, 0), U), V), m(m(h(0, 0, 1), h(1, 0, 1), U), m(h(0, 1, 1), h(1, 1, 1), U), V), Q);
}
// Where a thing stands and which way its own x and y point: puts a local point in its place
const frame = (o, x, y = UP) => { const X = unit(x), Z = unit(cross(X, y)), Y = cross(Z, X); return (p) => [o[0] + X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2], o[1] + X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2], o[2] + X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]]; };
const ALL = { near: true, far: true, leaves: true };
const same = (p) => p, PHI = (1 + Math.sqrt(5)) / 2, ICO = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]].map(unit), ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
const OCTA = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]], OCTA_F = [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]];
const BALL = (() => { const V = ICO.map((p) => p.slice()), mid = new Map(), F = [], half = (a, b) => { const k = a < b ? a * 99 + b : b * 99 + a; if (!mid.has(k)) { mid.set(k, V.length); V.push(unit(add(V[a], V[b]))); } return mid.get(k); }; for (const [a, b, c] of ICO_F) { const x = half(a, b), y = half(b, c), z = half(c, a); F.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); } return { V, F }; })();

// Collects corners and triangles. A colour is [r, g, b] or a function (p, n, i, k) of place, normal, ring and corner.
const nothing = () => [], IDLE = { P: [], N: [], C: [], F: [], look: 0, corner: nothing, flat: nothing, skin: nothing, tube: nothing, block: nothing, box: nothing, lump: nothing, leaf: nothing, done: () => null, tris: 0 };
function pen(look = 6, wanted = true) {
  if (!wanted) return { ...IDLE };
  const P = [], N = [], C = [], F = [], O = [], U = [], paint = (c, ...a) => typeof c === 'function' ? c(...a) : c, me = { look };
  const corner = (p, n, c) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); C.push(c[0], c[1], c[2]); O.push(me.look, (c[3] ?? 1) * (0.78 + 0.22 * smooth(-0.9, 0.1, n[1]))); return P.length / 3 - 1; };
  const flat = (a, b, c, col, i = 0, k = 0) => { const g = cross(sub(b, a), sub(c, a)); if (dot(g, g) < 1e-14) return; const n = unit(g); F.push(corner(a, n, paint(col, a, n, i, k)), corner(b, n, paint(col, b, n, i, k)), corner(c, n, paint(col, c, n, i, k))); };
  // Rings of points joined to a skin. Each ring runs anticlockwise round the way the rings go. hard: every face flat; ends: closed at the first and last ring
  function skin(R, col, { hard = false, ends = [false, false] } = {}) {
    const m = R[0].length, last = R.length - 1, at = (i, k) => R[i][(k + m) % m];
    if (hard) for (let i = 0; i < last; i++) for (let k = 0; k < m; k++) { flat(at(i, k), at(i, k + 1), at(i + 1, k + 1), col, i, k); flat(at(i, k), at(i + 1, k + 1), at(i + 1, k), col, i, k); }
    else {
      const id = R.map((ring, i) => { const c = mul(ring.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / m); return ring.map((p, k) => { const g = cross(sub(at(i, k + 1), at(i, k - 1)), sub(at(Math.min(last, i + 1), k), at(Math.max(0, i - 1), k))), n = dot(g, g) > 1e-16 ? unit(g) : unit(sub(p, c)); return corner(p, n, paint(col, p, n, i, k)); }); });
      for (let i = 0; i < last; i++) for (let k = 0; k < m; k++) { const l = (k + 1) % m; F.push(id[i][k], id[i][l], id[i + 1][l], id[i][k], id[i + 1][l], id[i + 1][k]); }
    }
    if (ends[0]) for (let k = 1; k + 1 < m; k++) flat(at(0, 0), at(0, k + 1), at(0, k), col, 0, k); if (ends[1]) for (let k = 1; k + 1 < m; k++) flat(at(last, 0), at(last, k), at(last, k + 1), col, last, k);
  }
  // A bent tube through points with radii r. wide: how much wider it is across `side` than along it
  function tube(L, r, sides, col, { turn = 0, side = null, wide = 1, ends } = {}) {
    let s = side; const R = L.map((p, i) => { const d = unit(sub(L[Math.min(L.length - 1, i + 1)], L[Math.max(0, i - 1)])); if (!s) s = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : UP; s = unit(add(s, d, -dot(s, d))); const t = cross(d, s); return Array.from({ length: sides }, (_, k) => { const a = turn + k / sides * TAU; return add(add(p, s, Math.cos(a) * r[i] * wide), t, Math.sin(a) * r[i]); }); });
    skin(R, col, { ends }); return R;
  }
  // A block with straight sides: shape [[x, z], ...] anticlockwise from above, levels [[height, width], ...]
  const block = (shape, levels, col, to = same, ends = [false, true]) => skin(levels.map(([y, k]) => shape.map((p) => to([p[0] * k, y, p[1] * k]))), col, { hard: true, ends });
  const box = (c, h, col, to = same) => block([[1, 1], [1, -1], [-1, -1], [-1, 1]].map((p) => [c[0] + p[0] * h[0], c[2] + p[1] * h[2]]), [[c[1] - h[1], 1], [c[1] + h[1], 1]], col, to, [true, true]);
  // A lumpy ball. step: 0 has 8 faces, 1 has 20, 2 has 80
  function lump(c, r, col, { step = 2, rough = 0.2, seed = 1, scale = 1.6, hard = false, low = -9 } = {}) {
    const S = step ? step > 1 ? BALL : { V: ICO, F: ICO_F } : { V: OCTA, F: OCTA_F }, V = S.V.map((d) => { const k = 1 + rough * bump(d[0] * scale + c[0] * 1.7, d[1] * scale + c[1] * 1.7, d[2] * scale + c[2] * 1.7, seed) * 1.6; return [c[0] + d[0] * r[0] * k, Math.max(low, c[1] + d[1] * r[1] * k), c[2] + d[2] * r[2] * k]; });
    if (hard) { for (const [a, b, d] of S.F) flat(V[a], V[b], V[d], col); return; }
    const id = V.map((p, i) => { const n = unit([S.V[i][0] / r[0], S.V[i][1] / r[1], S.V[i][2] / r[2]]); return corner(p, n, paint(col, p, n, 0, i)); }); for (const [a, b, d] of S.F) F.push(id[a], id[b], id[d]);
  }
  // one loose triangle, seen from both sides, with its own normals (for leaves)
  const leaf = (a, b, c, n, col, cut = [1, 0, 0, 1, 0, 0]) => { F.push(corner(a, n[0], col[0]), corner(b, n[1] ?? n[0], col[1] ?? col[0]), corner(c, n[2] ?? n[0], col[2] ?? col[0])); U.push(...cut); };   // cut: where each corner lies on the spray, for the shader
  const done = () => { const n = P.length / 3, more = new Float32Array(n * 4); for (let i = 0; i < n; i++) { more[i * 4] = O[i * 2]; more[i * 4 + 1] = O[i * 2 + 1]; more[i * 4 + 3] = P[i * 3 + 1]; } return { position: new Float32Array(P), normal: new Float32Array(N), color: new Float32Array(C), ...(U.length ? { cut: new Float32Array(U) } : { more }), index: n > 65535 ? new Uint32Array(F) : new Uint16Array(F) }; };
  return Object.assign(me, { P, N, C, F, corner, flat, skin, tube, block, box, lump, leaf, done });
}
// Stretch what is above the ground so that the highest point is exactly size over the land below it
function fit(size, q, ground = level) { const P = q.P; let top = 0; for (let i = 0; i < P.length; i += 3) top = Math.max(top, P[i + 1] - ground(P[i], -P[i + 2])); if (!top) return; for (let i = 0; i < P.length; i += 3) { const g = ground(P[i], -P[i + 2]), h = P[i + 1] - g; if (h > 0) P[i + 1] = g + h * size / top; } }
// A tree's foot goes with the land round it: all of the slope at the ground, none of it at y = 1.8 m
const rooted = (p, y, ground) => ground === level ? p : add(p, UP, ground(p[0], -p[2]) * (1 - smooth(0.2, 1.8, y)));
function stretch(k, ...pens) { for (const q of pens) for (let i = 1; i < q.P.length; i += 3) if (q.P[i] > 0) q.P[i] *= k; }
const oval = (d, n, a, b, rough = 0.12, square = 2.6) => Array.from({ length: n }, (_, i) => { const g = (i + d.span(-0.28, 0.28)) / n * TAU, x = Math.cos(g), z = -Math.sin(g), m = (Math.abs(x) ** square + Math.abs(z) ** square) ** (-1 / square) * d.span(1 - rough, 1 + rough * 0.5); return [x * m * a, z * m * b]; });
const tint = (d, c, k = 0.12) => { const v = d.span(1 - k, 1 + k); return [c[0] * v * d.span(0.96, 1.04), c[1] * v, c[2] * v * d.span(0.96, 1.04)]; };

// ---- CAIRN: a pile of flat stones, a wooden pole in it, a strip of faded cloth on the pole
const STONES = [[0.23, 0.215, 0.2], [0.17, 0.165, 0.16], [0.27, 0.245, 0.215], [0.2, 0.18, 0.15], [0.14, 0.14, 0.145]];
function cairn(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 11), k = size / 2, H = size * d.span(0.56, 0.63), B = H * d.span(0.66, 0.76), t = 0.098 * k, q = pen(0, want.near), f = pen(0, want.far), off = [d.span(-0.06, 0.06) * k, 0, d.span(-0.06, 0.06) * k];
  const R = (y) => B * (1 - 0.72 * clamp(y / H) ** 1.2) + Math.max(0, -y) * 0.45, mid = (y) => mul(off, clamp(y / H)), y0 = -0.34 * k, n = Math.ceil((H - y0) / t), round = d.rnd() * TAU;
  const stone = (at, x, up, a, b, h, tone, m = 7) => { const s = oval(d, m, a, b), to = frame(at, x, up); q.block(s, [[-h / 2, 0.86], [-h * 0.22, 1], [h * 0.25, 1], [h / 2, 0.84]], (p, nn, i) => mul(tone, i === 0 ? 0.62 : nn[1] > 0.7 ? 1.12 : 0.92), to); };
  q.skin([-0.85, 0, H * 0.5, H * 0.92].map((y) => Array.from({ length: 9 }, (_, i) => add(add([0, y, 0], mid(y)), out(i / 9 * TAU, Math.max(0.04, R(y) - 0.2 * k))))), [0.03, 0.029, 0.027], { ends: [false, true] });
  for (let i = 0; i < n; i++) {
    const y = y0 + (i + 0.5) * t, r = R(y), g = d.rnd() * TAU, m = Math.max(4, Math.round(TAU * (r - 0.08 * k) / (0.39 * k)));
    for (let j = 0; j < m; j++) { const a = g + (j + d.span(-0.16, 0.16)) / m * TAU, e = out(a), w = Math.PI * r / m, bulge = r * (0.07 * Math.sin(2 * a + round) + 0.045 * Math.sin(3 * a - round + y * 2)) * smooth(0, 0.3 * k, r); stone(add(add(add([0, y, 0], mid(y)), e, r + bulge - k * (d.rnd() < 0.12 ? 0.06 : d.span(0.1, 0.2))), UP, d.span(-0.22, 0.22) * t), [-e[2] + e[0] * d.span(-0.2, 0.2), d.span(-0.07, 0.07), e[0] + e[2] * d.span(-0.2, 0.2)], add(UP, e, d.span(-0.08, 0.2)), w * d.span(0.94, 1.26), k * d.span(0.15, 0.23), t * d.span(0.85, 1.38), tint(d, STONES[d.rnd() * 5 | 0], 0.16)); }
  }
  for (let i = 0; i < 3; i++) stone(add(mid(H), [d.span(-0.05, 0.05) * k, H + (i - 0.7) * t * 0.8, d.span(-0.05, 0.05) * k]), out(d.rnd() * TAU), [d.span(-0.1, 0.1), 1, d.span(-0.1, 0.1)], k * (0.25 - 0.05 * i), k * (0.2 - 0.04 * i), t * 0.9, tint(d, STONES[i], 0.1), 8);
  for (let i = 0; i < 7; i++) { const a = d.rnd() * TAU, r = B + k * d.span(0, 0.2), h = k * d.span(0.09, 0.16); const g = ground(...plan(out(a, r))); f.lump(out(a, r, g + h * 0.1), [k * 0.17, h * 0.4, k * 0.17], mul(STONES[i % 5], 0.8), { step: 0, rough: 0.1, seed }); stone(out(a, r, g - h * 0.12), out(d.rnd() * TAU), [d.span(-0.35, 0.35), 1, d.span(-0.35, 0.35)], k * d.span(0.12, 0.2), k * d.span(0.1, 0.15), h, tint(d, STONES[d.rnd() * 5 | 0], 0.14)); }
  const la = d.rnd() * TAU, lean = d.span(0.03, 0.07), foot = add(mid(H), out(la, 0.05 * k)), stick = (y) => add(add([foot[0], 0, foot[2]], UP, y), out(la, lean * y)), wood = (p, nn, i, j) => mul([0.3, 0.235, 0.16], 0.72 + 0.4 * hash(j, i * 3, seed)), rp = 0.021 + 0.007 * k;
  q.look = LOOK.wood; q.tube([stick(H * 0.5), stick(H), stick(size * 0.82), stick(size)], [rp * 1.15, rp, rp * 0.94, rp * 0.82], 7, wood, { ends: [false, true] });
  const FR = [-0.85, -0.05, H * 0.28, H * 0.55, H * 0.82, H * 1.04], far = FR.map((y, i) => Array.from({ length: 9 }, (_, j) => add(add([0, y, 0], mid(y)), out((j + 0.5 * (i % 2)) / 9 * TAU, (i === 5 ? 0.15 * k : R(y) + 0.06 * k) * (0.94 + 0.12 * hash(i, j, seed))))));
  f.skin(far, (p, nn, i, j) => mul(STONES[(i * 5 + j * 3) % 5], 0.7 + 0.28 * hash(j, i + 40, seed)), { hard: true, ends: [false, true] }); f.look = LOOK.wood; f.tube([stick(H * 0.8), stick(size)], [rp * 1.3, rp * 1.2], 4, [0.3, 0.235, 0.16], { ends: [false, true] });
  fit(size, q); fit(size, f);
  const at = stick(size * 0.975), boxes = [{ x: 0, y: 0, hx: B * 0.86, hy: B * 0.86, yaw: 0, z0: -0.8, z1: H * 0.34 }, { x: 0, y: 0, hx: B * 0.62, hy: B * 0.62, yaw: 0, z0: H * 0.34, z1: H * 0.68 }, { x: mid(H)[0], y: -mid(H)[2], hx: B * 0.4, hy: B * 0.4, yaw: 0, z0: H * 0.68, z1: H * 1.04 }];
  return { near: q.done(), far: f.done(), boxes, cloth: { at, long: 0.36 * k + 0.24, wide: 0.05 * k + 0.09 } };
}

// ---- POLE: banded in orange and white, a sight board on top, held by wires and a collar of stones
const ORANGE = [0.72, 0.13, 0.018], WHITE = [0.7, 0.69, 0.65];
function pole(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 12), q = pen(5, want.near), f = pen(5, want.far), tall = 0.62, side = 0.52, r = (y) => 0.082 - 0.024 * y / size, bands = Math.round(size / 0.5), step = size / bands, worn = (c) => (p, n, i, k) => mul(c, 0.86 + 0.22 * hash(Math.floor(p[1] * 9), k, seed));
  q.tube([[0, -1.1, 0], [0, 0.02, 0]], [0.094, 0.09], 10, [0.09, 0.075, 0.06]);
  for (let i = 0; i < bands; i++) { const a = i * step, b = Math.min(size - 0.05, a + step); q.tube([[0, a, 0], [0, (a + b) / 2, 0], [0, b, 0]], [r(a), r((a + b) / 2), r(b)], 10, worn(i % 2 ? WHITE : ORANGE), { ends: [false, i === bands - 1] }); f.tube([[0, a - (i ? 0 : 1), 0], [0, b, 0]], [r(a) * 1.8, r(b) * 1.8], 4, i % 2 ? WHITE : ORANGE, { ends: [false, i === bands - 1] }); }
  // two crossed boards, each quartered, so there's a face to every side
  for (const [turn, w] of [[0, side], [1, side * 0.8]]) { const to = frame([0, size - tall / 2, 0], turn ? [0, 0, 1] : [1, 0, 0]), dark = [0.05, 0.045, 0.042]; for (const e of [-1, 1]) { q.box([0, e * (tall / 2 - 0.012), 0], [w / 2, 0.012, 0.019], dark, to); q.box([e * (w / 2 - 0.012), 0, 0], [0.012, tall / 2 - 0.024, 0.019], dark, to); } for (const a of [-1, 1]) for (const b of [-1, 1]) { const c = a * b * (turn ? -1 : 1) > 0 ? ORANGE : WHITE; q.box([a * w / 2, b * tall / 4, 0], [w / 2, tall / 4, 0.014], worn(c), to); f.box([a * w / 2, b * tall / 4, 0], [w / 2, tall / 4, 0.02], c, to); } }
  for (const y of [size * 0.7, size * 0.7 - 0.05]) q.tube([[0, y, 0], [0, y + 0.03, 0]], [0.092, 0.092], 10, [0.1, 0.1, 0.105], { ends: [true, true] });
  q.box([0, 1.42, -0.092], [0.08, 0.055, 0.006], [0.5, 0.5, 0.48]);
  q.look = f.look = LOOK.granite; for (let i = 0; i < 11; i++) { const a = (i + d.span(-0.3, 0.3)) / 8 * TAU, far = i > 7, R = far ? d.span(0.42, 0.6) : d.span(0.2, 0.27), s = d.span(0.11, 0.17), z = ground(...plan(out(a, R))); q.lump(add(out(a, R), UP, z + s * 0.25 - 0.02), [s, s * 0.75, s * d.span(0.7, 1)], (p, n) => mul(STONES[i % 5], 0.75 + 0.35 * n[1]), { step: 1, rough: 0.3, seed: seed + i, hard: true }); }
  f.lump([0, -0.02, 0], [0.42, 0.22, 0.42], STONES[1], { step: 0, rough: 0.1, seed });
  q.look = LOOK.wood; const turn = d.span(0.2, 0.8), wires = [0, 1, 2].map((i) => { const a = turn + i / 3 * TAU + d.span(-0.1, 0.1), R = size * d.span(0.4, 0.46), p = out(a, R), g = ground(...plan(p)), dir = unit(add(UP, out(a), 0.35)), top = add([p[0], g, p[2]], dir, 0.2); q.tube([add(top, dir, -1.3 - (ground === level ? R * LOW : 0)), add(top, dir, 0.06)], [0.017, 0.017], 6, [0.16, 0.07, 0.035], { ends: [false, true] }); f.tube([add(top, dir, -0.6), add(top, dir, 0.06)], [0.022, 0.022], 3, [0.16, 0.07, 0.035]); return [out(a, 0.07, size * 0.7 + 0.02), top]; });
  return { near: q.done(), far: f.done(), boxes: [{ x: 0, y: 0, hx: 0.1, hy: 0.1, yaw: 0, z0: -1, z1: size - tall }], wires };
}
const plan = (p) => [p[0], -p[2]];                                    // from three.js's axes to the map's

// ---- SNAG: a dead conifer, silver-grey, its top broken off
const DEAD = [0.2, 0.208, 0.217], CRACK = [0.05, 0.05, 0.052], ROT = [0.012, 0.01, 0.009];
function snag(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 13), q = pen(5, want.near), f = pen(5, want.far), r0 = 0.12 + 0.029 * size, la = d.rnd() * TAU, lean = d.span(0.09, 0.15), bend = d.span(0.012, 0.028) * size, ba = d.rnd() * TAU, SIDES = 20, top = size * d.span(0.86, 0.9);
  const axis = (y) => add(add([0, y, 0], out(la, lean * y)), out(ba, bend * Math.sin(clamp(y / size) * Math.PI))), rad = (y) => r0 * (1 - 0.68 * clamp(y / size)) * (1 + 0.8 * Math.exp(-Math.max(0, y + 0.1) / 0.45)), grain = Array.from({ length: SIDES }, () => d.span(-1, 1)), twist = d.span(-0.09, 0.09);
  const holes = Array.from({ length: d.rnd() < 0.55 ? 2 : 1 }, (_, i) => ({ y: size * (i ? d.span(0.52, 0.64) : d.span(0.27, 0.4)), a: Math.PI / 2 + d.span(-1.1, 1.1) + i * 1.9, r: d.span(0.1, 0.15), tall: d.span(1.3, 1.8) }));
  const Y = [-1.1, -0.3, 0, 0.2, 0.5, 1]; for (let y = 1.7; y < top - 0.7; y += size * 0.055) Y.push(y); for (const h of holes) for (let j = -4; j <= 4; j++) Y.push(h.y + j * h.r * h.tall * 0.3); Y.push(top - 0.6, top - 0.25); Y.sort((a, b) => a - b);
  const spike = Array.from({ length: SIDES }, () => d.rnd() ** 1.8), hollow = (y, a) => { let k = 0, rim = 0; for (const h of holes) { const u = Math.atan2(Math.sin(a - h.a), Math.cos(a - h.a)) * rad(y) / h.r, v = (y - h.y) / h.r / h.tall, e = Math.sqrt(u * u + v * v); k = Math.max(k, smooth(1.05, 0.62, e)); rim = Math.max(rim, smooth(1.9, 1.15, e) * smooth(0.7, 1.1, e)); } return [k, rim]; };
  const R = Y.map((y) => Array.from({ length: SIDES }, (_, k) => { const a = k / SIDES * TAU + twist * y, [h, rim] = hollow(y, a), flare = 1 + 0.32 * Math.exp(-Math.max(0, y) / 0.5) * Math.cos(5 * a + la); return rooted(add(axis(y), out(a, rad(y) * (flare + 0.055 * grain[k] + 0.09 * rim) - h * 0.17 + Math.max(0, -y) * 0.3)), y, ground); }));
  R.push(Array.from({ length: SIDES }, (_, k) => add(axis(top + (size - top) * 1.0 * (spike[k] - 0.35)), out(k / SIDES * TAU + twist * top, rad(top) * d.span(0.82, 1.02)))), Array.from({ length: SIDES }, (_, k) => add(axis(top - 0.5 + 0.3 * spike[k]), out(k / SIDES * TAU + twist * top, rad(top) * 0.35))));
  const yAt = [...Y, top, top - 0.5]; q.skin(R, (p, n, i, k) => { if (i === R.length - 1) return ROT; const y = yAt[i], a = k / SIDES * TAU + twist * y, [h, rim] = hollow(y, a), old = 0.5 + 0.5 * bump(k * 0.9, y * 0.35, 3, seed); let c = mix(mul(DEAD, 0.86 + 0.3 * old), CRACK, grain[k] < -0.35 ? 0.62 * (0.4 + 0.6 * old) : 0); c = mix(c, [0.27, 0.255, 0.23], rim * 0.7); c = mix(c, ROT, h); return mul(c, i === R.length - 2 ? 1.15 : 0.62 + 0.38 * smooth(-0.1, 1.1, y)); }, { ends: [false, true] });
  f.skin([[-1.1, 1.05], [0.05, 1.55], [1, 1.05], [size * 0.5, 1], [top - 0.3, 1], [top, 0.9]].map(([y, k], i) => Array.from({ length: 5 }, (_, j) => add(axis(y + (i === 5 ? (j === 2 ? size - top : j * -0.08) : 0)), out(j / 5 * TAU + 0.3, r0 * (1 - 0.68 * clamp(y / size)) * k)))), (p, n) => mul(DEAD, 0.8 + 0.15 * n[1]), { ends: [false, true] });
  const count = 38 + (d.rnd() * 10 | 0); let turn = d.rnd() * TAU;
  for (let i = 0; i < count; i++) {
    const t = (i + d.span(0, 0.8)) / count, y = size * (0.17 + 0.74 * t), a = (turn += GOLDEN + d.span(-0.5, 0.5)), whole = d.rnd() < 0.46, L = size * (0.27 - 0.16 * t) * (whole ? d.span(0.7, 1.15) : d.span(0.1, 0.5)), rb = r0 * (0.24 - 0.12 * t) * d.span(0.8, 1.15) * (whole ? 1 : 0.9), droop = d.span(0.15, 0.62) * (1 - 0.45 * t), e = out(a), side = out(a + Math.PI / 2, d.span(-0.12, 0.12)), P0 = add(axis(y), e, rad(y) * 0.6);
    const at = (s) => add(add(add(P0, e, L * s), UP, L * (-droop * s + 0.3 * s * s * s)), side, L * s * s), S = whole ? [0, 0.3, 0.65, 1] : [0, 0.5, 1]; if (at(1)[1] > size * 0.97) continue;
    const tone = (p, n) => mul(DEAD, 0.72 + 0.3 * n[1] + 0.16 * hash(i, 3, seed)); q.tube(S.map(at), S.map((s) => rb * (whole ? 1 - 0.8 * s : 1 - 0.35 * s) * (s ? 1 : 1.35)), 6, tone, { ends: [false, true] }); let far = at(1); if (whole) for (let j = 0; j < 4; j++) { const s = d.span(0.35, 0.95), g = a + (j % 2 ? 1 : -1) * d.span(0.5, 1.1), l = L * d.span(0.12, 0.34), p = at(s), m = add(add(p, out(g), l * 0.6), UP, -l * 0.1), tip = add(add(m, out(g + d.span(-0.4, 0.4)), l * 0.45), UP, l * d.span(-0.05, 0.25)); q.tube([p, m, tip], [rb * 0.42, rb * 0.3, rb * 0.08], 3, tone); if (dot(sub(tip, P0), e) > dot(sub(far, P0), e)) far = tip; }
    if (whole || L > 0.7) f.tube([at(0), add(far, out(a), 0.02 * L)], [rb * 1.3, rb * 0.55], 3, tone);
  }
  fit(size, q); fit(size, f); const boxes = []; for (let y = 0; y < size - 0.01; y += size / 5) { const c = axis(y + size / 10), h = rad(y + size / 10) + lean * size / 10 + 0.02; boxes.push({ x: c[0], y: -c[2], hx: h, hy: h, yaw: 0, z0: y ? y : -1, z1: Math.min(top, y + size / 5) }); }
  return { near: q.done(), far: f.done(), boxes };
}

// ---- LEAVES: loose sprays round a clump, for extra() to cut into leaves. Far shapes and Node do without them
const spray = (q, d, c, r, mid, col, count, size, inner = 0.82) => {
  for (let i = 0; i < count; i++) {
    const y = d.span(-0.7, 1), a = d.rnd() * TAU, s = Math.sqrt(1 - y * y), e = [Math.cos(a) * s, y, Math.sin(a) * s], k = 1.1 - (1.1 - inner) * d.rnd() ** 1.6, p = [c[0] + e[0] * r[0] * k, c[1] + e[1] * r[1] * k, c[2] + e[2] * r[2] * k];
    const u = unit(add([d.span(-1, 1), d.span(-1, 1), d.span(-1, 1)], e, 0.6)), w = unit(cross(u, [d.span(-1, 1), d.span(-1, 1), d.span(-1, 1)])), z = size * d.span(0.7, 1.35), n = unit(add(add(mul(e, 0.7), unit(sub(p, mid)), 0.6), UP, 0.25)), t = mul(col, d.span(0.72, 1.35) * (0.62 + 0.38 * smooth(-0.8, 0.6, y)) * (0.5 + 0.5 * smooth(0.3, 0.95, k)));
    q.leaf(add(p, u, z), add(add(p, u, -z * 0.55), w, z * 0.8), add(add(p, u, -z * 0.55), w, -z * 0.8), [n], [t]);
  }
};
const curve = (a, b, c, t) => add(add(mul(a, (1 - t) * (1 - t)), b, 2 * t * (1 - t)), c, t * t);
const BARK = [0.085, 0.066, 0.05], FURROW = [0.03, 0.023, 0.018];

// ---- GREAT TREE: a broadleaf far larger than its kind: a trunk 2 m thick, great limbs, a wide low crown with holes in it
function greatTree(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 14), q = pen(5, want.near), f = pen(5, want.far), L = pen(7, want.leaves), H = size, R = H * d.span(0.6, 0.67), rt = 0.42 + 0.029 * H, fork = H * d.span(0.15, 0.18), la = d.rnd() * TAU, axis = (y) => out(la, 0.03 * y + 0.012 * H * Math.sin(y / fork * 1.5), y), GREEN = [0.056, 0.094, 0.027];
  // clumps of leaves: a wide dome, a lower rim round it, and two places left open
  const gaps = [d.rnd() * TAU, 0]; gaps[1] = gaps[0] + d.span(2, 4); const clumps = [], mid = [0, H * 0.45, 0], put = (a, u, y, r, flat) => { for (const g of gaps) if (Math.cos(a - g) > 0.955 && u > 0.42 && u < 0.86) return; const c = add(out(a, u * R), axis(fork)); clumps.push({ a, u, c: [c[0], y, c[2]], r: [r, r * flat, r] }); };
  for (let i = 0; i < 28; i++) { const u = Math.sqrt((i + 0.4) / 28) * 0.84; put(i * GOLDEN + la + d.span(-0.2, 0.2), u, H * (0.86 - 0.34 * u ** 2.4) * d.span(0.95, 1.03), H * d.span(0.115, 0.155), 0.7); }
  for (let i = 0; i < 16; i++) put((i + d.span(-0.35, 0.35)) / 16 * TAU, d.span(0.7, 0.94), H * d.span(0.3, 0.46), H * d.span(0.095, 0.135), 0.72);
  for (let i = 0; i < 9; i++) put((i + d.span(-0.35, 0.35)) / 9 * TAU + 0.3, d.span(0.34, 0.66), H * d.span(0.46, 0.6), H * d.span(0.1, 0.13), 0.66);
  const LIMBS = 7, limbs = Array.from({ length: LIMBS }, (_, i) => ({ a: la + (i + d.span(-0.22, 0.22)) / LIMBS * TAU, y: fork * d.span(0.8, 1.12), own: [] })); limbs.push({ a: la, y: fork * 1.05, own: [], up: true });
  for (const c of clumps) { let best = limbs[LIMBS], e = 9; if (c.u > 0.26) for (const l of limbs) if (!l.up) { const g = Math.abs(Math.atan2(Math.sin(c.a - l.a), Math.cos(c.a - l.a))); if (g < e) { e = g; best = l; } } best.own.push(c); }
  // trunk: buttresses at the foot, deep furrows in the bark
  const SIDES = 30, ridge = Array.from({ length: SIDES }, (_, k) => (k % 2 ? 1 : -1) * d.span(0.5, 1)), Y = [-1.3, -0.35, 0, 0.13, 0.32, 0.6, 1.05, 1.7, fork * 0.62, fork * 0.82, fork, fork * 1.13, fork * 1.22], rad = (y) => rt * (1 - 0.1 * clamp(y / fork) + 0.18 * smooth(fork * 0.6, fork * 1.05, y)) * (y > fork ? Math.max(0.12, 1 - ((y - fork) / (fork * 0.24)) ** 2) : 1);
  q.skin(Y.map((y) => Array.from({ length: SIDES }, (_, k) => { const a = k / SIDES * TAU, b = Math.exp(-Math.max(0, y) / 0.75), g = bump(Math.cos(a) * 1.6, y * 0.7, Math.sin(a) * 1.6, seed); const root = clamp(Math.cos(6 * a + la)) ** 2; return rooted(add(axis(y), out(a, rad(y) * (1 + b * (0.4 + 0.42 * Math.cos(6 * a + la)) + 0.75 * Math.exp(-Math.max(0, y) / 0.17) * root + 0.07 * g + 0.035 * ridge[k]) + Math.max(0, -y) * (0.25 + 0.9 * root))), y, ground); })), (p, n, i, k) => mul(mix(BARK, FURROW, ridge[k] < 0 ? 0.75 : 0.1), (0.62 + 0.38 * smooth(0, 1.4, p[1])) * (0.85 + 0.3 * hash(k, i, seed))), { ends: [false, true] });
  f.skin([[-1.3, 1.3], [0.05, 1.42], [1.4, 1], [fork * 1.05, 1.05]].map(([y, k]) => Array.from({ length: 6 }, (_, j) => rooted(add(axis(y), out(j / 6 * TAU, rt * k)), y, ground))), mul(BARK, 0.8), { ends: [false, true] });
  const woody = (p, n) => mul(BARK, 0.78 + 0.34 * n[1] + 0.2 * bump(p[0] * 2, p[1] * 0.7, p[2] * 2, seed));
  for (const l of limbs) {
    if (!l.own.length) continue; const m = mul(l.own.reduce((s, c) => add(s, c.c), [0, 0, 0]), 1 / l.own.length), P0 = add(axis(l.y * 0.92), out(l.a, l.up ? 0 : rt * 0.35)), E = mix([axis(fork)[0], m[1] - H * 0.09, axis(fork)[2]], [m[0], m[1] - H * 0.05, m[2]], l.up ? 0.6 : 1.02), B = l.up ? mix(P0, E, 0.5) : add(add(P0, out(l.a), H * 0.2), UP, H * 0.1), r0 = rt * (l.up ? 0.5 : d.span(0.4, 0.5));
    const wob = (s, k) => H * 0.02 * Math.sin(Math.PI * s) * bump(s * 5 + k * 9, l.a, 1, seed), at = (s) => add(curve(P0, B, E, s), [wob(s, 1), wob(s, 2), wob(s, 3)]), S = [0, 0.12, 0.28, 0.46, 0.64, 0.82, 1], rl = (s) => r0 * (1.25 - 0.98 * s ** 0.75); q.tube(S.map(at), S.map(rl), 8, woody); f.tube([at(0), at(0.9)], [r0 * 1.15, r0 * 0.45], 3, mul(BARK, 0.8));
    for (const c of l.own) { let s = 0.3, e = 1e9; for (let k = 0.25; k <= 1; k += 0.05) { const g = len(sub(at(k), c.c)) + k * H * 0.05; if (g < e) { e = g; s = k; } } s = Math.max(0.2, s - 0.14); const a = at(s), b = add(c.c, UP, -c.r[1] * 0.2), m1 = add(mix(a, b, 0.45), [d.span(-1, 1) * H * 0.012, H * d.span(-0.015, 0.02), d.span(-1, 1) * H * 0.012]), r1 = Math.max(0.05, rl(s) * 0.48); q.tube([a, m1, b], [r1, r1 * 0.68, 0.03], 5, woody); }
  }
  for (const [i, c] of clumps.entries()) {
    const t = tint(d, GREEN, 0.14), v = (k, lo) => (p, n) => { const h = clamp(0.5 + 0.5 * (p[1] - c.c[1]) / c.r[1]); return mul(t, k * (lo + (1.2 - lo) * h)); };
    f.look = LOOK.leaf; f.lump(c.c, [c.r[0] * 1.16, c.r[1] * 1.28, c.r[2] * 1.16], v(0.92, 0.5), { step: 0, rough: 0.16, seed: seed + i, scale: 1.1 }); spray(L, d, c.c, mul(c.r, 1.02), mid, t, 124, 0.55 + 0.023 * H, 0.12);
  }
  let top = 0; for (const c of clumps) top = Math.max(top, c.c[1] + c.r[1] * 1.1 + 0.3 + 0.016 * H); stretch(H / top, q, f, L); const boxes = [], n = 4; for (let i = 0; i < n; i++) { const y0 = i * fork / n, y1 = (i + 1) * fork / n, c = axis((y0 + y1) / 2), h = rt * (i ? 0.9 : 1.12); boxes.push({ x: c[0], y: -c[2], hx: h, hy: h * 0.72, yaw: 0, z0: i ? y0 : -1.2, z1: y1 }, { x: c[0], y: -c[2], hx: h * 0.72, hy: h, yaw: 0, z0: i ? y0 : -1.2, z1: y1 }); }
  return { near: q.done(), far: f.done(), leaves: L.done(), boxes };
}

// ---- GREAT LARCH: one giant old larch in gold: a thick trunk, heavy limbs that turn up at the ends, gaps, a broken top beside a new one
const GOLD = [0.45, 0.22, 0.032];
function greatLarch(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 15), q = pen(5, want.near), f = pen(5, want.far), L = pen(7, want.leaves), H = size, rt = 0.2 + 0.017 * H, la = d.rnd() * TAU, lean = d.span(0.01, 0.03), axis = (y) => add([0, y, 0], out(la, lean * y + 0.008 * H * Math.sin(y / H * 5))), rad = (y) => rt * (1 - 0.93 * clamp(y / H) ** 0.85), SIDES = 18, ridge = Array.from({ length: SIDES }, (_, k) => (k % 2 ? 1 : -1) * d.span(0.4, 1)), bark = (c) => (p, n, i, k) => mul(mix([0.14, 0.092, 0.064], [0.045, 0.03, 0.022], ridge[k % SIDES] < 0 ? 0.7 : 0), c * (0.8 + 0.35 * hash(k, i, seed)));
  const Y = [-1.2, -0.2, 0.1, 0.5, 1.1, 2, H * 0.12, H * 0.2, H * 0.3, H * 0.42, H * 0.55, H * 0.68, H * 0.8, H * 0.9, H * 0.97]; q.skin(Y.map((y) => Array.from({ length: SIDES }, (_, k) => { const a = k / SIDES * TAU, b = Math.exp(-Math.max(0, y) / 0.55); return rooted(add(axis(y), out(a, rad(y) * (1 + b * (0.4 + 0.25 * Math.cos(5 * a)) + 0.05 * ridge[k]) + Math.max(0, -y) * 0.3)), y, ground); })), bark(1), { ends: [false, true] });
  f.tube([-1.2, H * 0.3, H * 0.7, H * 0.97].map(axis), [rt * 1.15, rad(H * 0.3), rad(H * 0.7), 0.06], 4, [0.1, 0.066, 0.046]);
  // needles hang from a limb in curtains, one to each side and a short one above; the shader cuts them into twigs. at(0..1): the limb, l: its length
  const curtain = (at, l, from, parts, tone, deep, layers = [[1, 1], [-1, 1], [0, 0.55]]) => {
    const T = Array.from({ length: parts + 1 }, (_, i) => from + (1.03 - from) * i / parts), P = T.map((t) => at(Math.min(1, t))), W = T.map((t) => { const e = unit(sub(at(Math.min(1, t + 0.05)), at(Math.max(0, t - 0.05)))); return [e, unit(cross(e, UP))]; });
    for (const [side, k] of layers) { const G = T.map((t, i) => mul(unit(side ? add(add(mul(W[i][0], d.span(0.15, 0.45)), W[i][1], side * d.span(0.45, 0.8)), UP, -d.span(0.55, 1)) : add(add(mul(W[i][0], 0.6), W[i][1], d.span(-0.5, 0.5)), UP, d.span(0.15, 0.5))), deep * k * d.span(0.8, 1.2) * (1 - 0.42 * t))); for (let i = 0; i < parts; i++) { const x0 = T[i] * l, x1 = T[i + 1] * l, nn = unit(add(add(mul(W[i][1], side * 0.6), UP, 0.8), W[i][0], 0.2)), c = mul(tone, d.span(0.85, 1.2)), hi = mul(c, 1.2), lo = mul(c, 0.72), A = add(P[i], G[i]), B = add(P[i + 1], G[i + 1]); L.leaf(P[i], P[i + 1], B, [nn], [lo, lo, hi], [x0, 0, x1, 0, x1, 1]); L.leaf(P[i], B, A, [nn], [lo, hi, hi], [x0, 0, x1, 1, x0, 1]); } }
  };
  const n = 66, gap = [d.rnd() * TAU, d.span(0.42, 0.6)]; let turn = d.rnd() * TAU;
  for (let i = 0; i < n; i++) {
    const t = ((i + d.span(0, 0.9)) / n) ** 0.92, y = H * (0.16 + 0.8 * t), a = (turn += GOLDEN + d.span(-0.35, 0.35)), big = 0.72 + 0.42 * hash(i, 5, seed) + (hash(i, 6, seed) < 0.14 ? 0.35 : 0), lost = Math.cos(a - gap[0]) > 0.35 && Math.abs(t - gap[1]) < 0.1, reach = H * (0.045 + 0.2 * Math.min(1, 0.55 + 2.6 * t) * (1 - t) ** 0.72) * big * (lost ? 0.3 : 1), e = out(a), sd = out(a + Math.PI / 2, d.span(-0.16, 0.16)), P0 = axis(y), droop = d.span(0.1, 0.34) * (1 - 0.6 * t), rise = d.span(0.05, 0.24), rb = Math.max(0.025, rad(y) * d.span(0.24, 0.34));
    const at = (s) => add(add(add(P0, e, reach * (s - 0.08 * s * s)), UP, reach * (-droop * Math.sin(s * 2.6) + rise * s * s * s)), sd, reach * s * s), S = [0, 0.25, 0.55, 1]; q.tube(S.map(at), S.map((s) => rb * (1.2 - 1.05 * s)), 5, mul([0.1, 0.066, 0.046], 1));
    const tone = mul(tint(d, GOLD, 0.16), 0.78 + 0.3 * t), deep = 0.5 + 0.014 * H + reach * 0.06; curtain(at, reach, lost ? 0.7 : 0.14, 4, tone, deep * (lost ? 0.6 : 1));
    for (let j = 0; j < 4 && !lost && reach > 1.1; j++) { const s = 0.26 + 0.17 * j + d.span(-0.05, 0.05), sg = j % 2 ? 1 : -1, l = reach * (0.42 - 0.27 * s) * d.span(0.75, 1.25), p = at(s), g = out(a + sg * d.span(0.7, 1.15)), v = (u) => add(add(p, g, l * u), UP, l * (-0.32 * u + 0.18 * u * u)); q.tube([p, v(1)], [rb * 0.4 * (1.2 - s), 0.012], 3, [0.1, 0.066, 0.046]); curtain(v, l, 0.12, 2, tone, deep * 0.72, [[1, 1], [-1, 1]]); }
    // far off: one drooping leaf-shaped roof a limb, closed below
    f.look = LOOK.leaf; const w = reach * 0.2 + 0.28, A = at(0.1), M = at(0.6), E = at(1.06), sw = out(a + Math.PI / 2, w), low = add(M, UP, -w * 1.15 - 0.15), l = add(add(M, sw), UP, -w * 0.5), r = add(add(M, sw, -1), UP, -w * 0.5), c = (k) => mul(tone, k); if (lost) continue; f.flat(A, E, l, c(0.95)); f.flat(A, r, E, c(0.95)); f.flat(A, l, low, c(0.6)); f.flat(A, low, r, c(0.6)); f.flat(E, low, l, c(0.7)); f.flat(E, r, low, c(0.7));
  }
  // the new leader beside the broken one
  const T0 = axis(H * 0.8), ta = la + d.span(1, 3), lead = (s) => add(add(T0, out(ta), H * 0.05 * Math.sin(s * 1.9)), UP, H * 0.2 * s); q.tube([0, 0.3, 0.65, 1].map(lead), [0.1, 0.085, 0.05, 0.015], 5, [0.1, 0.066, 0.046]); f.tube([lead(0), lead(1)], [0.22, 0.05], 3, mul(GOLD, 0.8));
  for (let i = 0; i < 9; i++) { const s = 0.3 + 0.7 * i / 9, a = i * GOLDEN, r = H * 0.055 * (1.12 - s), p = lead(s), at = (v) => add(add(p, out(a), r * v), UP, r * 0.2 * v * v); curtain(at, r, 0.05, 2, GOLD, 0.6 + 0.01 * H); }
  const boxes = []; for (let y = 0; y < 6; y += 2) { const c = axis(y + 1), h = rad(y + 0.5) * (y ? 0.95 : 1.15); boxes.push({ x: c[0], y: -c[2], hx: h, hy: h, yaw: 0, z0: y || -1.1, z1: y + 2 }); }
  return { near: q.done(), far: f.done(), leaves: L.done(), boxes };
}

// ---- WHALE RIBS: skull to the north, two rows of ribs standing out of the sand, the backbone between them half sunk
const BONE = [0.6, 0.555, 0.46], STAIN = [0.25, 0.215, 0.15], HOLLOW = [0.05, 0.042, 0.034];
function whaleRibs(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 16), q = pen(6, want.near), f = pen(6, want.far), Ln = clamp(16 + (size - 3) * 4 + d.span(-1.2, 1.2), 16, 24), boxes = [], dig = (z) => ground === level ? Math.abs(z) * LOW : 0.3, lie = (x, z) => ground(x, -z), z0 = -Ln / 2, sk = Ln * 0.27, z1 = z0 + sk;
  const bone = (p, n) => mul(mix(STAIN, BONE, smooth(-0.1, 0.75, p[1] - lie(p[0], p[2]) + 0.25 * bump(p[0] * 2, p[1] * 2, p[2] * 2, seed))), (0.8 + 0.2 * n[1]) * (0.9 + 0.2 * bump(p[0] * 9, p[1] * 1.4, p[2] * 9, seed + 3)));
  // skull: a long arched upper jaw, a broad braincase with a wing over each eye
  const T = [0, 0.06, 0.16, 0.28, 0.4, 0.5, 0.58, 0.66, 0.72, 0.78, 0.84, 0.91, 0.97, 1], half = (t) => Ln * (t < 0.66 ? 0.007 + 0.036 * (t / 0.66) ** 0.75 : t < 0.8 ? 0.043 + 0.026 * smooth(0.66, 0.74, t) : 0.069 - 0.045 * smooth(0.8, 1, t)), high = (t) => size * (t < 0.74 ? 0.035 + 0.4 * Math.sin(t / 0.74 * Math.PI / 2) ** 1.15 : 0.435 - 0.2 * smooth(0.8, 1, t));
  const skull = (S, m) => S.map((t) => Array.from({ length: m }, (_, k) => { const a = (k + 0.5) / m * TAU, z = z0 + t * sk, g = lie(0, z), c = Math.cos(a), s = Math.sin(a), nose = smooth(0.09, 0.03, Math.abs(t - 0.6)) * (Math.abs(c) < 0.42 && s > 0 ? 1 : 0), eye = smooth(0.07, 0.02, Math.abs(t - 0.83)) * (Math.abs(s) < 0.62 && s > -0.3 ? 1 : 0), w = half(t) * (1 - 0.3 * eye) * (s < 0 ? 0.86 : 1); return [Math.sign(c) * Math.abs(c) ** 0.8 * w, g + (s > 0 ? high(t) * s ** (t < 0.7 ? 0.62 : 0.8) * (1 - 0.3 * nose) + 0.02 : s * (0.5 + dig(z))), z]; }));
  q.skin(skull(T, 16), (p, n, i, k) => { const t = T[i], a = (k + 0.5) / 16 * TAU, c = Math.cos(a), s = Math.sin(a), dark = Math.max(Math.abs(c) < 0.42 && s > 0 ? smooth(0.09, 0.04, Math.abs(t - 0.6)) : 0, Math.abs(s) < 0.62 && s > -0.3 ? smooth(0.06, 0.025, Math.abs(t - 0.83)) : 0); return mix(bone(p, n), HOLLOW, dark * 0.9); }, { ends: [true, true] });
  f.skin(skull([0, 0.2, 0.5, 0.74, 0.86, 1], 6), (p, n) => mul(BONE, 0.72 + 0.2 * n[1]), { ends: [false, true] });
  for (const s of [-1, 1]) { const jaw = [[0.03, 0.02], [0.2, 0.052], [0.42, 0.082], [0.62, 0.092], [0.8, 0.083], [0.94, 0.062]].map(([t, x], i) => { const z = z0 + t * sk, X = s * Ln * x; return [X, lie(X, z) + size * [0.0, 0.03, 0.05, 0.08, 0.13, 0.16][i], z]; }); q.tube(jaw, [0.5, 0.75, 0.9, 1, 1.1, 0.8].map((v) => v * 0.017 * Ln), 9, bone, { ends: [true, true] }); f.tube([jaw[0], jaw[3], jaw[5]], [0.009, 0.018, 0.016].map((v) => v * Ln), 3, mul(BONE, 0.8)); }
  // ribs: up out of the sand, out and round, their tips leaning in and a little back. Room to walk between them
  const n = Math.max(6, Math.min(10, Math.floor(Ln * 0.44 / 1.14) + 1)), gap = Ln * 0.44 / (n - 1), zA = z1 + Ln * 0.035, CURVE = [[0.27, -0.16], [0.335, 0.04], [0.395, 0.22], [0.43, 0.42], [0.418, 0.62], [0.36, 0.8], [0.26, 0.935], [0.14, 1]], broken = new Set([d.rnd() * n | 0, n + (d.rnd() * n | 0)]), best = Math.round(n * 0.38);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const lost = broken.has(s < 0 ? i : i + n) && i !== best, h = size * (i <= best ? 0.74 + 0.26 * Math.sin(i / best * Math.PI / 2) : 1 - 0.42 * ((i - best) / (n - 1 - best)) ** 1.6) * (i === best ? 1 : d.span(0.93, 1)), z = zA + i * gap + d.span(-0.05, 0.05), g = lie(s * 0.33 * size, z), back = d.span(0.03, 0.11) + 0.05 * i / n, tip = d.span(-0.02, 0.05), at = ([x, y]) => [s * (x + tip * y * y) * (0.6 * size + 0.4 * h), g + y * h, z + back * h * y * y];
    const C = CURVE.slice(0, lost ? 4 + (d.rnd() * 2 | 0) : 8), pts = [[s * 0.22 * size, g - 0.75 - dig(z), z], ...C.map(at)], r = 0.021 * size + 0.012, thick = [0.9, 1, 1, 1.02, 1, 0.94, 0.84, 0.68, 0.42]; q.tube(pts, pts.map((_, j) => r * thick[j]), 9, (p, nn, j) => lost && j === pts.length - 1 ? mix(BONE, HOLLOW, 0.5) : bone(p, nn), { side: [0, 0, 1], wide: 1.75, ends: [false, true] });
    f.tube(lost ? [pts[0], pts[3], pts[pts.length - 1]] : [pts[0], pts[3], pts[5], pts[8]], lost ? [r, r, r] : [r * 1.1, r * 1.25, r * 1.2, r * 0.6], 3, (p, nn) => mul(BONE, 0.74 + 0.18 * nn[1]), { side: [0, 0, 1], wide: 1.6 });
    for (let k = 0; k < 3; k++) { const a = k * 0.75, b = a + 0.75, X = []; for (let u = 0; u < pts.length - 1; u++) for (let v = 0; v <= 1; v += 0.1) { const p = mix(pts[u], pts[u + 1], v); if (p[1] - g >= a - 0.05 && p[1] - g <= b + 0.05) X.push(p); } if (!X.length) continue; const xs = X.map((p) => p[0]), zs = X.map((p) => p[2]), lo = Math.min(...xs), hi = Math.max(...xs), l2 = Math.min(...zs), h2 = Math.max(...zs); boxes.push({ x: (lo + hi) / 2, y: -(l2 + h2) / 2, hx: (hi - lo) / 2 + r * 0.8, hy: (h2 - l2) / 2 + r * 1.5, yaw: 0, z0: g + (k ? a : -0.8), z1: Math.min(g + b, Math.max(...X.map((p) => p[1])) + r) }); }
  }
  // backbone: drums with a wing to each side and a blade on top, smaller and deeper to the tail
  const m = Math.round(Ln * 0.7 / (Ln * 0.03)), back = []; for (let i = 0; i < m; i++) {
    const t = i / (m - 1), z = z1 + Ln * (0.012 + 0.715 * t), k = 1 - 0.72 * smooth(0.45, 1, t), r = Ln * 0.0135 * k, x = Ln * 0.012 * Math.sin(t * 5 + seed % 7) + d.span(-0.05, 0.05), g = lie(x, z), y = g + r * (0.42 - 0.35 * t), to = frame([x, y, z], [1, d.span(-0.16, 0.16), d.span(-0.12, 0.12)], [d.span(-0.1, 0.1), 1, 0]), h = Ln * 0.0115 * k, ring = (rr, zz) => Array.from({ length: 9 }, (_, j) => { const a = j / 9 * TAU; return to([Math.cos(a) * rr, Math.sin(a) * rr, zz]); }); back.push([x, y + r * 0.1, z, r]);
    q.skin([ring(r, -h), ring(r * 0.84, 0), ring(r, h)], bone, { hard: false, ends: [true, true] }); const along = sub(to([0, 0, 1]), to([0, 0, 0])), wing = r * 2.3 * (1 - 0.5 * t), blade = r * (2.1 + 0.6 * Math.sin(t * Math.PI)) * d.span(0.8, 1.1); q.tube([to([0, r * 0.5, 0]), to([0, blade * 0.62, h * 0.3]), to([0, blade, h * 0.95])], [r * 0.3, r * 0.17, r * 0.15], 6, bone, { side: along, wide: 2.3, ends: [false, true] }); for (const s of [-1, 1]) q.tube([to([s * r * 0.6, 0, 0]), to([s * wing * 0.7, r * 0.05, h * 0.1]), to([s * wing, -r * 0.1, h * 0.3])], [r * 0.25, r * 0.15, r * 0.13], 5, bone, { side: along, wide: 2.2, ends: [false, true] }); if (dig(z) > 0.31) q.tube([[x, g - 0.6 - dig(z), z], [x, y, z]], [r * 0.5, r * 0.6], 4, STAIN);
  }
  for (let i = 0; i + 1 < back.length; i += 4) { const a = back[i], b = back[Math.min(back.length - 1, i + 4)]; f.tube([a, b], [a[3] * 1.15, b[3] * 1.15], 3, mul(BONE, 0.66)); }
  { const z = zA + gap * d.span(1, 4), s = d.rnd() < 0.5 ? -1 : 1, r = 0.02 * size + 0.01, P = CURVE.map(([x, y]) => { const X = s * size * (0.72 + (x - 0.3) * 1.2), Z = z + y * size * 0.62; return [X, lie(X, Z) + r * 0.45, Z]; }); q.tube(P, P.map((_, i) => r * (1 - 0.06 * i)), 8, bone, { wide: 1.6, side: [0, 1, 0], ends: [true, true] }); f.tube([P[0], P[3], P[7]].map((p) => add(p, UP, -0.16)), [r * 1.6, r * 1.8, r * 1.6], 3, mul(BONE, 0.7)); }   // one that has fallen
  fit(size, q, ground); fit(size, f, ground); boxes.push({ x: 0, y: -(z0 + sk * 0.8), hx: Ln * 0.05, hy: sk * 0.18, yaw: 0, z0: -1, z1: lie(0, z0 + sk * 0.8) + size * 0.4 }, { x: 0, y: -(z0 + sk * 0.5), hx: Ln * 0.034, hy: sk * 0.14, yaw: 0, z0: -1, z1: lie(0, z0 + sk * 0.5) + size * 0.33 }, { x: 0, y: -(z0 + sk * 0.22), hx: Ln * 0.02, hy: sk * 0.15, yaw: 0, z0: -1, z1: lie(0, z0 + sk * 0.22) + size * 0.16 });
  return { near: q.done(), far: f.done(), boxes };
}

// ---- ROOT PLATE: a giant trunk the sea brought, bleached, its roots standing up at the north end
const DRIFT = [0.36, 0.325, 0.275], WET = [0.13, 0.11, 0.09];
function rootPlate(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 17), q = pen(5, want.near), f = pen(5, want.far), Ln = clamp(12 + (size - 3) * 3 + d.span(-0.8, 0.8), 12, 18), r0 = 0.185 * size + 0.06, zp = -Ln * 0.44, ze = Ln * 0.56, SIDES = 18, bend = d.span(-0.5, 0.5), g0 = ground(0, -zp), g1 = ground(bend, -ze), dig = ground === level ? LOW * Ln * 0.5 : 0.4;
  const axis = (t) => [bend * t * t, g0 + (g1 - g0) * t + r0 * (1.0 - 0.62 * t) * 0.66 + 0.05 * Math.sin(t * 7), zp + (ze - zp) * t], rad = (t) => r0 * (1 - 0.46 * t) * (1 + 1.1 * Math.exp(-t * Ln / 0.55)), ridge = Array.from({ length: SIDES }, () => d.span(-1, 1));
  const wood = (k = 1) => (p, n, i = 0, j = 0) => mul(mix(mix(DRIFT, CRACK, ridge[j % SIDES] < -0.45 ? 0.6 : 0.04), WET, smooth(0.35, -0.15, p[1] - ground(p[0], -p[2])) * 0.75), k * (0.86 + 0.2 * n[1]) * (0.9 + 0.22 * bump(p[0] * 3, p[1] * 3, p[2] * 0.5, seed)));
  const S = [0, 0.015, 0.035, 0.06, 0.1, 0.16, 0.24, 0.32, 0.41, 0.5, 0.6, 0.7, 0.8, 0.9, 0.97, 1], tube = (T, m, k) => T.map((t, i) => { const c = axis(t); return Array.from({ length: m }, (_, j) => { const a = j / m * TAU, w = rad(t) * k * (1 + 0.05 * (m === SIDES ? ridge[j] : 0) + 0.06 * bump(Math.cos(a) * 1.5, Math.sin(a) * 1.5, t * 9, seed)); return [c[0] + Math.cos(a) * w, c[1] + Math.sin(a) * w, c[2] + (t === 1 && m === SIDES ? 0.5 * hash(j, 3, seed) - 0.3 : 0)]; }); });
  const R = tube(S, SIDES, 1); { const c = axis(0.985); R.push(R[R.length - 1].map((p) => mix([c[0], c[1], c[2] - 0.15], p, 0.55))); } q.skin(R, (p, n, i, j) => i >= S.length ? CRACK : wood()(p, n, i, j), { ends: [false, true] }); f.skin(tube([0, 0.05, 0.4, 1], 5, 1.03), mul(DRIFT, 0.85), { ends: [false, true] });
  for (let i = 0; i < 9; i++) {                                       // its limbs: bent, forked, broken off to a splinter
    const t = d.span(0.2, 0.95), a = d.span(-0.1, Math.PI + 0.1), c = axis(t), e = [Math.cos(a), Math.sin(a), d.span(0.1, 0.7)], l = r0 * d.span(0.9, 3) * (1 - 0.35 * t), w = r0 * d.span(0.08, 0.17), s = [-e[1], e[0], d.span(-0.6, 0.6)], b = d.span(-0.3, 0.3), P = [0, 0.02, 0.34, 0.66, 0.9, 1].map((v, j) => add(add(add(c, e, rad(t) * (j ? 0.96 : 0.6) + l * v), s, l * b * v * v), UP, l * 0.1 * v * v)), h = unit(add(add(e, s, i % 2 ? 0.9 : -0.9), [0, 0, 1], d.span(0, 0.7))), f1 = P[2 + i % 2], k = l * d.span(0.25, 0.5);
    q.tube(P, [w * 1.7, w * 1.15, w * 0.86, w * 0.7, w * 0.5, w * 0.06], 7, wood(1.05)); q.tube([f1, add(f1, h, k * 0.6), add(add(f1, h, k), UP, k * 0.12)], [w * 0.6, w * 0.4, w * 0.05], 5, wood(1));
  }
  // the plate: a knotty disc, roots out of it to every side, each forking once or twice
  const c = axis(0), Rp = size - c[1] + g0, disc = Array.from({ length: 14 }, (_, k) => 0.56 * Rp * d.span(0.66, 1.2)), ring = (z, k, m = 14) => Array.from({ length: m }, (_, j) => { const a = j / m * TAU, r = disc[Math.floor(j * 14 / m)] * k; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2] + z + 0.09 * bump(j * 1.3, k * 4, z * 3, seed)]; });
  q.skin([ring(-0.22, 0.12), ring(-0.36, 0.45), ring(-0.27, 0.86), ring(-0.06, 1), ring(0.12, 0.8), ring(0.3, 0.42)], (p, n, i, j) => mul(mix(DRIFT, [0.12, 0.085, 0.06], i < 3 ? 0.62 : 0.35), 0.75 + 0.5 * hash(i, j, seed)), { ends: [true, true] }); f.skin([ring(-0.34, 0.5, 7), ring(-0.05, 1, 7), ring(0.25, 0.5, 7)], mul(mix(DRIFT, [0.12, 0.085, 0.06], 0.4), 0.9), { ends: [true, true] });
  const nr = 32; for (let i = 0; i < nr; i++) {
    const a = Math.PI / 2 + (i + (i ? d.span(-0.45, 0.45) : 0)) / nr * TAU, e = [Math.cos(a), Math.sin(a), 0], side = [-e[1], e[0], 0], long = Rp * (i ? d.span(0.62, 1.04) : 1.06), w = r0 * d.span(0.12, 0.25) * (0.55 + 0.6 * long / Rp), K = 8, P = [add(add(c, e, long * 0.14), [0, 0, 1], -0.14)];
    // a root goes from joint to joint, a little aside each time, and ends blunt, where the sea broke it off
    let g = unit([e[0], e[1], d.span(-0.5, 0.15)]); for (let j = 1; j < K; j++) { g = unit(add(add(add(g, side, d.span(-0.55, 0.55)), [0, 0, 1], d.span(-0.42, 0.34)), e, 0.32)); P.push(add(P[j - 1], g, long * 0.9 / (K - 1) * d.span(0.8, 1.15))); }
    q.tube(P, [2, 1.3, 1.02, 0.88, 0.76, 0.62, 0.5, 0.36].map((v) => v * w * d.span(0.9, 1.12)), 7, wood(0.95), { ends: [false, true] }); let end = P[K - 1];
    for (let k = 0; k < 5; k++) { const j = 2 + (d.rnd() * 5 | 0), thin = k > 2, l = long * (thin ? d.span(0.1, 0.24) : d.span(0.14, 0.36)), h = unit(add(add(add(e, side, (k % 2 ? 1 : -1) * d.span(0.5, 1.5)), [0, 0, 1], d.span(-0.9, 0.4)), UP, thin ? -0.5 : 0)), m = add(P[j], h, l * 0.55), t = add(add(m, h, l * 0.45), side, d.span(-0.3, 0.3) * l); if (t[1] - g0 > size) continue; q.tube([P[j], m, t], (thin ? [0.24, 0.17, 0.1] : [0.6, 0.42, 0.24]).map((v) => v * w), thin ? 3 : 5, wood(0.9), { ends: [false, !thin] }); if (dot(sub(t, c), e) > dot(sub(end, c), e)) end = t; }
    f.tube([P[1], P[4], end], [w * 1.5, w * 0.95, w * 0.45], 3, mul(DRIFT, 0.8));
  }
  fit(size, q, ground); fit(size, f, ground); const boxes = [{ x: c[0], y: -c[2], hx: Rp * 0.62, hy: 0.34, yaw: 0, z0: g0 - 1, z1: g0 + size * 0.86 }]; for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6, a = axis(t), w = rad(t) * 0.93; boxes.push({ x: a[0], y: -a[2], hx: w, hy: (ze - zp) / 12, yaw: 0, z0: a[1] - 2, z1: a[1] + w * 0.9 }); }
  if (dig > 0.41) { const b = axis(0.72); q.lump([b[0], b[1] - rad(0.72) * 0.6 - dig * 0.4, b[2]], [rad(0.72) * 0.6, dig * 0.5, rad(0.72)], WET, { step: 1, rough: 0.2, seed }); }
  return { near: q.done(), far: f.done(), boxes };
}

// ---- ICE. Cut a convex outline by a line: what lies on the side the normal (nx, nz) points away from
function cut(P, nx, nz, w) { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], u = a[0] * nx + a[1] * nz - w, v = b[0] * nx + b[1] * nz - w; if (u <= 0) o.push(a); if (u < 0 !== v < 0 && u !== v) { const t = u / (u - v); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return o; }
const middle = (P) => { let x = 0, z = 0, A = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], k = a[0] * b[1] - b[0] * a[1]; A += k; x += (a[0] + b[0]) * k; z += (a[1] + b[1]) * k; } return [x / 3 / A, z / 3 / A, Math.abs(A) / 2]; };
const plainer = (P, n) => { const S = P.slice(); while (S.length > n) { let k = 0, e = 1e9; for (let i = 0; i < S.length; i++) { const a = S[(i + S.length - 1) % S.length], b = S[i], c = S[(i + 1) % S.length], w = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); if (w < e) { e = w; k = i; } } S.splice(k, 1); } return S; };   // without the corners that say least
const DEEP = [0.12, 0.26, 0.36], CLEAR = [0.33, 0.47, 0.55], MILK = [0.58, 0.69, 0.75], PALE = [0.7, 0.78, 0.84];

// ---- SERAC: a tower of glacier ice, split from top to bottom and leaning, clear blue at the foot, snow on top
function serac(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 18), q = pen(3, want.near), f = pen(3, want.far), a = size * d.span(0.27, 0.32), b = size * d.span(0.21, 0.26), la = d.rnd() * TAU, lean = d.span(0.09, 0.17), base = oval(d, 10, a, b, 0.14, 2.8), boxes = [];
  let parts = [base]; for (let i = 0; i < 3; i++) { parts.sort((x, y) => middle(y)[2] - middle(x)[2]); const P = parts.shift(), g = (i ? la + i * 1.35 : la + 0.5) + d.span(-0.3, 0.3), n = [Math.cos(g), -Math.sin(g)], m = middle(P), w = m[0] * n[0] + m[1] * n[1] + d.span(-0.05, 0.05) * size; parts.push(cut(P, n[0], n[1], w), cut(P, -n[0], -n[1], -w)); }
  parts = parts.filter((P) => P.length > 2 && middle(P)[2] > 0.004 * size * size).sort((x, y) => middle(y)[2] - middle(x)[2]); const layers = Array.from({ length: 9 }, () => [d.rnd(), d.span(0.4, 1)]);
  parts.forEach((P, pi) => {
    q.look = f.look = LOOK.ice;
    const m = middle(P), out2 = Math.hypot(m[0], m[1]) || 1, h = size * (pi === 0 ? 0.95 : [0, 0.8, 0.62, 0.44][pi] * d.span(0.9, 1.12)), own = pi ? d.span(0.02, 0.075) : 0, tilt = [Math.cos(la) * lean + m[0] / out2 * own, -Math.sin(la) * lean + m[1] / out2 * own], shrink = 1 - 0.035 * size / Math.sqrt(m[2]) * 0.5;
    const rim = []; for (let i = 0; i < P.length; i++) { const u = P[i], v = P[(i + 1) % P.length], n = Math.max(1, Math.round(Math.hypot(u[0] - v[0], u[1] - v[1]) / (size * 0.085))); for (let k = 0; k < n; k++) rim.push([u[0] + (v[0] - u[0]) * k / n, u[1] + (v[1] - u[1]) * k / n]); }
    const inside = rim.map((p) => { let e = 1e9; for (let i = 0; i < base.length; i++) { const u = base[i], v = base[(i + 1) % base.length], dx = v[0] - u[0], dz = v[1] - u[1], t = clamp(((p[0] - u[0]) * dx + (p[1] - u[1]) * dz) / (dx * dx + dz * dz)); e = Math.min(e, Math.hypot(p[0] - u[0] - dx * t, p[1] - u[1] - dz * t)); } return smooth(0.02 * size, 0.07 * size, e); });   // 1 in a crack, 0 on the outside
    const top = (p) => h * (1 + 0.1 * ((p[0] - m[0]) * Math.cos(la + pi) + (p[1] - m[1]) * Math.sin(la + pi)) / a), n = 12, put = (p, t, k = 1, more = 0) => { const y = t < 0 ? t * (2.4 + 0.9 * a) : top(p) * t, w = shrink * k * (1 + 0.1 * (1 - t) ** 2 * (t < 0 ? 1 : 1)), s2 = 6 / size, e = 0.085 * bump(p[0] * 1.5 * s2, y * 0.75 * s2, p[1] * 1.5 * s2, seed + pi) + 0.045 * bump(p[0] * 4.2 * s2, y * 2.6 * s2, p[1] * 4.2 * s2, seed + pi + 9); return [m[0] + (p[0] - m[0]) * (w + e) + tilt[0] * Math.max(0, y) * (0.6 + 0.4 * t), y + more, m[1] + (p[1] - m[1]) * (w + e) + tilt[1] * Math.max(0, y) * (0.6 + 0.4 * t)]; };
    const band = (t) => { let s = 0; for (const [at, w] of layers) s = Math.max(s, w * smooth(0.028, 0, Math.abs(t - at))); return s; }, T = Array.from({ length: n + 1 }, (_, i) => i ? (i - 0.5 + 0.4 * hash(i, pi, seed)) / (n - 0.1) : -0.5); T[n] = 1; T.splice(1, 0, 0);
    q.skin(T.map((t, i) => rim.map((p, k) => put(p, i > 1 && i < T.length - 1 ? clamp(t + (hash(k, i * 7 + pi, seed) - 0.5) * 0.085 + 0.03 * Math.sin(k * 1.3 + pi), 0.02, 0.97) : t, 1 - 0.03 * band(t)))), (p, nn, i, k) => { const t = clamp(p[1] / h), inner = Math.max(inside[k % rim.length], inside[(k + 1) % rim.length]), c = mix(mix(CLEAR, MILK, smooth(0.02, 0.5, t + 0.12 * bump(p[0], p[1], p[2], seed))), PALE, smooth(0.5, 1, t)); return mul(mix(mix(c, DEEP, inner * 0.8 * (1 - 0.35 * t)), DEEP, 0.3 * band(t)), 0.95 + 0.1 * hash(i * 40 + k, pi, seed)); }, { hard: true, ends: [false, true] });
    const cap = [[0.99, 1.0, 0], [1, 1.055, 0.02], [1, 1.05, 0.05], [1, 0.86, 0.085], [1, 0.45, 0.105]], K = Math.min(0.3 + 0.07 * size, 0.9); q.look = f.look = LOOK.plain; q.skin(cap.map(([t, w, y], i) => rim.map((p, k) => put(p, t, w, (y * 10 - (i > 0 && i < 3 ? 0.35 * hash(k, i, seed) : 0)) * K * 0.95))), (p, nn) => mul(SNOW, 0.96 + 0.05 * nn[1]), { ends: [false, true] });
    f.skin([[-0.5, 1], [0.02, 1], [0.5, 1], [1, 1.02]].map(([t, w]) => P.map((p) => put(p, t, w))), (p, nn) => { const t = clamp(p[1] / h); return mul(mix(mix(CLEAR, MILK, smooth(0.02, 0.5, t)), PALE, smooth(0.5, 1, t)), 0.93); }, { hard: true }); f.skin([[1, 1.04, 0], [1, 0.9, 0.08], [1, 0.45, 0.105]].map(([t, w, y]) => P.map((p) => put(p, t, w, y * 9.5 * K))), SNOW, { ends: [false, true] });
    const lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (const p of rim) for (const t of [0, 0.5]) { const v = put(p, t); lo[0] = Math.min(lo[0], v[0]); lo[1] = Math.min(lo[1], v[2]); hi[0] = Math.max(hi[0], v[0]); hi[1] = Math.max(hi[1], v[2]); } boxes.push({ x: (lo[0] + hi[0]) / 2, y: -(lo[1] + hi[1]) / 2, hx: (hi[0] - lo[0]) / 2 * 0.86, hy: (hi[1] - lo[1]) / 2 * 0.86, yaw: 0, z0: -1.2, z1: h });
  });
  q.look = LOOK.ice; for (let i = 0; i < 14; i++) { const g = d.rnd() * TAU, r = d.span(1.02, 1.5), s = size * d.span(0.022, 0.07), p = out(g, 1); const at = [p[0] * a * r, ground(p[0] * a * r, -p[2] * b * r) + s * 0.3, p[2] * b * r]; f.lump(at, [s * 1.1, s * 0.9, s * 0.95], MILK, { step: 0, rough: 0, hard: true }); q.block(oval(d, 5, s, s * 0.8), [[-1.1, 1], [s * 0.3, 1], [s * 0.7, 0.82]], (pp, nn) => mul(nn[1] > 0.7 ? SNOW : MILK, 0.85 + 0.1 * hash(i, 1, seed)), frame(at, [1, d.span(-0.3, 0.3), d.span(-1, 1)], [d.span(-0.3, 0.3), 1, d.span(-0.3, 0.3)])); }
  fit(size, q); fit(size, f); return { near: q.done(), far: f.done(), boxes };
}

// ---- FLOE: slabs of sea ice that the sea has pushed up on each other
function floe(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 19), q = pen(3, want.near), f = pen(3, want.far), boxes = [], wide = size * d.span(1.25, 1.5), n = 17, list = [];
  // crushed ice under it all, then slabs pushed up over it from both sides, steeper to the middle
  const heap = (p, nn) => mul(nn[1] > 0.55 ? mix(SNOW, PALE, 0.3) : mix([0.27, 0.46, 0.56], MILK, clamp(p[1] / size)), 0.9); for (const [pp, step] of [[q, 2], [f, 1]]) pp.lump([0, 0, 0], [wide * 0.86, size * 0.5, size * 0.6], heap, { step, rough: 0.2, seed, scale: 2.4, hard: true }); for (const pp of [q, f]) for (let i = 1; i < pp.P.length; i += 3) if (pp.P[i] < 0) pp.P[i] = pp.P[i] * 1.2 - (ground === level ? LOW * Math.hypot(pp.P[i - 1], pp.P[i + 1]) : 0.6);
  for (let i = 0; i < n; i++) {
    const u = i ? clamp((i + d.span(-0.4, 0.4)) / (n - 1) * 2 - 1, -1, 1) * (i % 3 ? 1 : 0.55) : 0.05, sd = i % 2 ? 1 : -1, x = u * wide * 0.92, h = i ? size * (1 - 0.66 * u * u) * d.span(0.5, 0.93) : size, steep = i ? d.span(0.42, 0.95) * (1 - 0.35 * Math.abs(u)) : 0.98, t = size * d.span(0.085, 0.14) + 0.09, g = Math.PI / 2 * sd + d.span(-0.62, 0.62), a = clamp((h + 0.7) / (2 * Math.sin(steep)), size * 0.35, size * 0.86), e = out(g), z = -e[2] * (a * Math.cos(steep) * 0.8 + size * d.span(-0.05, 0.12)), lie = ground(x, -z), up = [e[0] * Math.cos(steep), Math.sin(steep), e[2] * Math.cos(steep)];
    list.push({ at: [x - e[0] * a * 0.3, lie + h - a * Math.sin(steep) - t * 0.3, z], X: up, Y: cross(cross(up, UP), up), a, b: size * d.span(0.3, 0.52) * (i ? 1 : 1.1), t, h, g, steep });
  }
  for (const [i, s] of list.entries()) {
    const S = oval(d, 7 + (i % 3), s.a, s.b, 0.2, 3.4), to = frame(s.at, s.X, s.Y), dirt = d.rnd() < 0.2 ? 0.72 : 1, tone = d.span(0.9, 1.06), T = s.t, side = [[0.1, 0.28, 0.39], [0.2, 0.41, 0.51], [0.4, 0.58, 0.67], [0.63, 0.75, 0.82]];
    const col = (p, nn, j) => { const v = nn[0] * 0; return v + 1 && mul(j >= 4 ? mix(SNOW, PALE, 0.25 + 0.3 * hash(i, 9, seed)) : side[Math.min(3, j)], tone * dirt); };
    q.block(S, [[-T / 2, 0.93], [-T * 0.3, 1], [T * 0.05, 0.985], [T * 0.32, 1], [T / 2, 0.955]], (p, nn, j) => j === 4 && Math.abs(dot(nn, to([0, 1, 0]).map((v, k) => v - s.at[k]))) > 0.9 ? col(p, nn, 4) : col(p, nn, Math.min(3, j)), to, [true, true]);
    { const top = (p, nn) => dot(nn, sub(to([0, 1, 0]), s.at)) > 0.8 ? mul(mix(SNOW, PALE, 0.35), tone * dirt) : mul(side[2], tone * dirt * 0.85); f.block(plainer(S, 6), [[-T / 2, 1.03], [T / 2, 1.03]], top, to, [false, true]); }
    if (s.h > 0.75) for (let k = 0; k < 3; k++) { const v = (k + 0.5) / 3, y1 = s.at[1] - s.a * Math.sin(s.steep) + 2 * s.a * Math.sin(s.steep) * (k + 1) / 3, m = s.a * Math.cos(s.steep) * (2 * v - 1), c = [s.at[0] + Math.cos(s.g) * m, s.at[2] - Math.sin(s.g) * m]; if (y1 > 0.3) boxes.push({ x: c[0], y: -c[1], hx: s.b * 0.62 * Math.abs(Math.sin(s.g)) + 0.2 * s.a * Math.abs(Math.cos(s.g)) + 0.1, hy: s.b * 0.62 * Math.abs(Math.cos(s.g)) + 0.2 * s.a * Math.abs(Math.sin(s.g)) + 0.1, yaw: 0, z0: k ? y1 - 2 * s.a * Math.sin(s.steep) / 3 : -1, z1: y1 }); }
  }
  for (let i = 0; i < 34; i++) { const x = d.span(-1.08, 1.08) * wide, z = d.span(-0.68, 0.68) * size, s = size * d.span(0.02, 0.075) + 0.05, g = ground(x, -z); if (Math.abs(x) > 0.84 * wide || Math.abs(z) > 0.5 * size) f.lump([x, g + s * 0.3, z], [s * 1.2, s, s * 1.2], side3(i), { step: 0, rough: 0, hard: true }); q.block(oval(d, 5, s * 1.3, s, 0.2), [[-s * 0.5 - 0.5 - (ground === level ? Math.hypot(x, z) * LOW : 0), 0.96], [s * 0.2, 1], [s * 0.5, 0.86]], (p, nn) => mul(nn[1] > 0.6 ? SNOW : side3(i), 0.92), frame([x, g + s * 0.2, z], [1, d.span(-0.35, 0.35), d.span(-1, 1)], [d.span(-0.3, 0.3), 1, d.span(-0.3, 0.3)])); }
  fit(size, q, ground); fit(size, f, ground); return { near: q.done(), far: f.done(), boxes };
}
const side3 = (i) => [[0.2, 0.41, 0.51], [0.4, 0.58, 0.67], [0.55, 0.69, 0.76]][i % 3];

// ---- SALT CONE: chimneys of white salt that a spring has built, one or three, with crusted pools at the foot
const SALT = [0.76, 0.735, 0.7], OCHRE = [0.5, 0.33, 0.17], ROSE = [0.62, 0.42, 0.37], BRINE = [0.1, 0.36, 0.35];
function saltCone(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 20), q = pen(6, want.near), f = pen(6, want.far), boxes = [], three = d.rnd() < 0.5, turn = d.span(-0.5, 0.5), dig = (r) => ground === level ? r * LOW : 0.2;
  const cones = three ? [[0, 0, 1, 1], [turn + 2.5, 0.66, 0.68, 0.86], [turn + 0.35, 0.72, 0.45, 0.8]] : [[0, 0, 1, 1.12]];
  for (const [ci, [a, off, tall, fat]] of cones.entries()) {
    const c = out(a, off * size * 0.62), g = ground(c[0], -c[2]), h = size * tall, rb = (0.2 * size + 0.12) * fat * (0.6 + 0.4 * tall), la = d.rnd() * TAU, lean = d.span(0.02, 0.07), M = 22, N = 27, steps = Math.round(d.span(4.6, 6.4) * (0.6 + 0.4 * tall)), mouth = d.span(0.26, 0.36), shift = Array.from({ length: N + 2 }, () => d.span(-1, 1));
    const rad = (t) => rb * (0.95 * (1 - t) ** 0.95 + mouth * (0.75 + 0.35 * smooth(0.75, 1, t)) + 0.5 * Math.exp(-t * 9)), stepOf = (t, w) => { const v = clamp(t) * steps + 0.75 * bump(Math.cos(w) * 1.1 + ci * 4, t * 2, Math.sin(w) * 1.1, seed + 7); return v - Math.floor(v); }, at = (t, k, m = M) => { const w = k / m * TAU, y = t * h, r = rad(Math.max(0, t)) * (1 + 0.04 * shift[Math.round(clamp(t) * N)] + 0.17 * bump(Math.cos(w) * 1.7 + ci * 9, y * 1.9 / size * 3, Math.sin(w) * 1.7, seed) + 0.05 * Math.cos(w * 7 + ci) + (m === M && t > 0 && t < 0.97 ? 0.3 * smooth(0.35, 1, stepOf(t, w)) - 0.1 : 0)); return add(add([c[0], g + y, c[2]], out(la, lean * Math.max(0, y))), out(w, r)); };
    const T = [-0.75 / h - dig(off * size) / h, ...Array.from({ length: N + 1 }, (_, i) => i / N)], R = T.map((t) => Array.from({ length: M }, (_, k) => { const p = at(t, k); if (t > 0.97) p[1] += h * 0.035 * bump(k * 0.8, 3, ci, seed); return p; })), lip = R[R.length - 1], cc = mul(lip.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / M); R.push(lip.map((p) => add(mix(cc, p, 0.72), UP, 0.01)), lip.map((p) => add(mix(cc, p, 0.5), UP, -rb * 0.55)));
    q.skin(R, (p, n, i, k) => { if (i >= R.length - 1) return [0.05, 0.045, 0.04]; const t = clamp((p[1] - g) / h), run = smooth(0.15, 0.6, bump(k * 0.75, t * 1.3, ci * 5, seed + 2)), o = mix(SALT, OCHRE, run * 0.55 * (1 - 0.5 * t)); return mul(mix(o, ROSE, 0.4 * smooth(0.22, 0, t)), (0.72 + 0.28 * smooth(0.0, 0.45, stepOf(t, k / M * TAU))) * (0.82 + 0.18 * n[1]) * (0.93 + 0.14 * bump(p[0] * 5, p[1] * 5, p[2] * 5, seed)) * (i === R.length - 2 ? 0.6 : 1)); }, { ends: [false, true] });
    f.skin([-0.75 / h - dig(off * size) / h, 0, 0.07, 0.2, 0.45, 0.75, 1].map((t) => Array.from({ length: 7 }, (_, k) => at(t, k, 7))), (p, n) => mul(SALT, 0.76 + 0.16 * n[1]), { ends: [false, true] });
    for (let k = 0; k < 3; k++) { const m = k / 3, p = out(la, lean * h * (m + 0.16)), r = rad(m + 0.08) * 0.9; boxes.push({ x: c[0] + p[0], y: -c[2] - p[2], hx: r, hy: r, yaw: 0, z0: g + (k ? m * h : -0.8), z1: g + (m + 1 / 3) * h }); }
  }
  // pools in steps, the highest against the cone, each with a raised crust round it
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 2 + turn * 0.4 + [0, 0.62, -0.55, 0.12][i], r = size * [0.36, 0.52, 0.56, 0.78][i], w = size * [0.24, 0.17, 0.15, 0.2][i] + 0.08, c = out(a, r), M = 18, S = oval(d, M, w * 1.15, w, 0.12, 2.1); let g = -1e9; for (const p of S) g = Math.max(g, ground(c[0] + p[0], -c[2] - p[1])); const y = g + 0.06 + [0.1, 0.06, 0.05, 0.02][i] * size * 0.5;
    const ring = (k, h, j = 0) => S.map((p, n) => [c[0] + p[0] * k, y + h + (j ? j * bump(n * 0.9, i * 3, 1, seed) : 0), c[2] + p[1] * k]); q.skin([ring(1.34, -y + g - 0.6 - dig(r + w)), ring(1.26, -0.13, 0.02), ring(1.13, -0.02, 0.03), ring(1.04, 0.035, 0.03), ring(0.95, 0.012, 0.02), ring(0.9, -0.03)], (p, n, j, k) => mul(mix(SALT, j < 2 ? OCHRE : ROSE, j < 2 ? 0.34 : j > 3 ? 0.55 : 0.1), 0.86 + 0.16 * hash(k, i * 7 + j, seed)));
    q.skin([ring(0.92, -0.028), ring(0.55, -0.028), ring(0.12, -0.028)], (p, n, j) => mix(mix(SALT, BRINE, 0.62), BRINE, j / 2), { ends: [false, true] }); f.skin([ring(1.32, -y + g - 0.6 - dig(r + w)).filter((_, k) => k % 3 === 0), ring(1.05, 0.02).filter((_, k) => k % 3 === 0)], (p) => mul(SALT, 0.82), { ends: [false, true] });
  }
  for (let i = 0; i < 16; i++) { const a = d.rnd() * TAU, r = size * d.span(0.34, 0.92), s = size * d.span(0.018, 0.05), p = out(a, r), g = ground(p[0], -p[2]); f.lump([p[0], g + s * 0.1, p[2]], [s * 1.3, s, s * 1.15], mul(SALT, 0.85), { step: 0, rough: 0, hard: true }); q.lump([p[0], g + s * 0.1, p[2]], [s * 1.4, s, s * 1.2], (pp, n) => mul(SALT, 0.8 + 0.18 * n[1]), { step: 1, rough: 0.25, seed: seed + i }); }
  fit(size, q, ground); fit(size, f, ground); return { near: q.done(), far: f.done(), boxes };
}

// ---- STEAM: a vent in dark rock with a rim of sulphur. The mesh is the vent; size is the height of the plume, which extra() draws
const LAVA = [0.05, 0.044, 0.043], SULPHUR = [0.6, 0.45, 0.05];
function steam(size, seed, ground = level, want = ALL) {
  const d = dice(seed, 21), q = pen(2, want.near), f = pen(2, want.far), M = 26, high = d.span(0.42, 0.62), P = [[2.7, -1.15], [2.35, -0.25], [1.95, 0.02], [1.6, 0.2], [1.3, 0.38], [1.08, 0.5], [0.94, 0.52], [0.8, 0.42], [0.66, 0.16], [0.5, -0.2], [0.3, -0.55]];
  const at = ([r, y], k, m = M, soft = 1) => { const a = k / m * TAU, n = bump(Math.cos(a) * 2.1, r * 1.6, Math.sin(a) * 2.1, seed), e = bump(Math.cos(a) * 5, r * 4, Math.sin(a) * 5, seed + 1); const q = r * (1 + soft * (0.13 * n + 0.05 * e)); return out(a, q, (y < 0 && r > 1 ? y : y * high * 2 * (1 + soft * 0.32 * n) + (r > 0.9 ? 0.05 * e * soft : 0)) + ground(...plan(out(a, q))) * smooth(0.9, 2, r)); };
  const colour = (p, n) => { const r = Math.hypot(p[0], p[2]), v = bump(p[0] * 2.2, p[1] * 2, p[2] * 2.2, seed + 5), y = smooth(0.5, 0.86, 1 - Math.max(0, Math.abs(r - 1.02) - 0.22) * 0.95 + 0.62 * v), pale = smooth(0.0, 0.6, bump(p[0] * 5, p[1] * 5, p[2] * 5, seed + 6)); return mul(r < 0.72 ? mix(LAVA, SULPHUR, 0.35 * smooth(0.4, 0.72, r)) : mix(mul(LAVA, 1 + 0.5 * v), mix(SULPHUR, [0.6, 0.57, 0.43], pale * 0.75), y), r < 0.72 ? 0.35 + 0.6 * smooth(0.3, 0.75, r) : 0.8 + 0.2 * n[1]); };
  q.skin(P.map((v) => Array.from({ length: M }, (_, k) => at(v, k))), colour, { ends: [false, true] }); f.skin([P[0], P[2], P[6], P[8]].map((v) => Array.from({ length: 9 }, (_, k) => { const p = at(v, k, 9); return p[1] > 0 ? [p[0], p[1] * 1.04, p[2]] : p; })), colour, { ends: [false, true] });
  for (let i = 0; i < 22; i++) { const a = d.rnd() * TAU, r = i < 9 ? d.span(1.0, 1.35) : d.span(1.4, 2.6), s = d.span(0.09, 0.27) * (i < 9 ? 0.75 : 1), y = i < 9 ? high * 0.72 : 0.03 + ground(...plan(out(a, r))); if (i > 8) f.lump(out(a, r, y), [s * 1.1, s * 0.9, s], mul(LAVA, 1.2), { step: 0, rough: 0, hard: true }); q.lump(out(a, r, y), [s, s * d.span(0.55, 0.9), s * d.span(0.7, 1)], (p, n) => mul(mix(LAVA, SULPHUR, (i < 9 ? 0.55 : 0.12) * smooth(-0.2, 0.6, n[1] + 0.4 * bump(p[0] * 6, p[1] * 6, p[2] * 6, seed))), 0.85 + 0.25 * n[1]), { step: 1, rough: 0.35, seed: seed + i, hard: true }); }
  return { near: q.done(), far: f.done(), boxes: [{ x: 0, y: 0, hx: 0.85, hy: 0.85, yaw: 0, z0: -1, z1: high }], plume: { tall: size } };
}

// ---- what a mesh can't do: extra(ctx, place), place = { x, y, z, yaw_deg } on the map. The shaders work in the world's axes, so the wind
// blows the same way for all of them.
const NOISE = `float ha(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ha(i), ha(i + vec2(1.0, 0.0)), f.x), mix(ha(i + vec2(0.0, 1.0)), ha(i + vec2(1.0, 1.0)), f.x), f.y); }`;
export const LEAVES_M = [620, 760];                                  // leaves are drawn this far, over the far shape too: they keep its outline ragged
const LEAF_V = `attribute vec3 color; attribute vec2 cut; uniform vec4 uWind; uniform float uTime; uniform sampler2D uLie; varying vec3 vWp, vN, vC, vL; varying vec2 vCut; flat varying float vSeed, vSky;
void main() {
  vSky = max(textureLod(uLie, (modelMatrix[3].xz + 4040.0) / 8080.0, 0.0).g, 0.46); vec4 p = modelMatrix * vec4(position, 1.0); vL = position; vC = color; vCut = cut; vN = mat3(modelMatrix) * normal; vSeed = float((gl_VertexID / 3) % 211);
  float w = min(uWind.z, 20.0) * 0.006, along = dot(p.xz, uWind.xy), ph = dot(p.xyz, vec3(1.7, 0.9, 2.1)); p.xz += uWind.xy * w * (1.0 + 0.9 * sin(uTime * 1.5 - along * 0.3) + 0.5 * sin(uTime * 4.3 + ph)); p.y += w * 0.6 * sin(uTime * 3.7 + ph * 1.3);   // they flutter where they hang: the limbs stand still
  vWp = p.xyz; gl_Position = projectionMatrix * viewMatrix * p;
}`;
const leafF = (glsl) => `varying vec3 vWp, vN, vC, vL; varying vec2 vCut; flat varying float vSeed, vSky; uniform float uSnow; uniform vec2 uReach; ${glsl} ${NOISE}
void main() {
  vec3 n = normalize(vN), a = vC; bool back = !gl_FrontFacing; float dist = distance(vWp, cameraPosition), tone = 1.0;
  if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < max(smoothstep(uReach.x, uReach.y, dist), 1.0 - smoothstep(0.35, 1.5, dist))) discard;
#ifdef LARCH
  // a curtain of needles: x metres along the limb, y from the limb to the tips
  float sharp = smoothstep(120.0, 50.0, dist), rag = 0.5 + 0.5 * vn(vec2(vCut.x * 2.3 + vSeed, vSeed)), y = vCut.y, u = vCut.x * 5.3 + vSeed * 0.37 + y * 0.7, u2 = vCut.x * 8.9 - vSeed * 0.21 - y * 0.9, h = rag * (0.35 + 0.65 * ha(vec2(floor(u), vSeed))) + 0.05, h2 = rag * (0.2 + 0.7 * ha(vec2(floor(u2), vSeed + 7.0))) + 0.05, w1 = abs(fract(u) - 0.5) * 2.0, w2 = abs(fract(u2) - 0.5) * 2.0, soft = (1.0 - sharp) * 0.9;
  bool one = y < h && w1 < 0.72 * sqrt(max(0.0, 1.0 - y / h)) + soft, two = y < h2 && w2 < 0.85 * sqrt(max(0.0, 1.0 - y / h2)) + soft; if (y > 0.07 && !one && !two) discard; float w = one ? w1 : w2;   // two rows of hanging twigs, each of its own length
  float near = smoothstep(9.0, 3.5, dist), k = abs(fract(vCut.y * 26.0 + w * 2.6) - 0.5) * 2.0; tone = mix(1.0, 1.25 - 0.55 * w * w, sharp) * mix(1.0, 1.2 - 0.4 * k, near) * (0.75 + 0.5 * vCut.y);
#else
  // a spray of whole leaves; from further off the cut closes and only the outline stays ragged
  const float K = 5.0; float sharp = smoothstep(95.0, 42.0, dist); vec2 g = vCut * K, id = floor(g); float h = ha(id + vSeed * 1.7), q = ha(id * 3.1 + vSeed); vec2 off = (vec2(h, q) - 0.5) * 0.36, m = (id + 0.5 + off) / K, p = fract(g) - 0.5 - off; float w = h * 6.28; p = mat2(cos(w), -sin(w), sin(w), cos(w)) * p; float l = length(p * vec2(1.0, 1.7));
  if (l > mix(1.3, 0.48, sharp) || min(m.x, min(m.y, 1.0 - m.x - m.y)) < -0.02 * sharp - (1.0 - sharp)) discard;
  if (sharp < 1.0) { float e = vn(vCut * 4.0 + vSeed * 2.3); if (min(vCut.x, min(vCut.y, 1.0 - vCut.x - vCut.y)) < (e - 0.35) * 0.3 * (1.0 - sharp)) discard; }
  tone = mix(1.0, 0.62 + 0.75 * q, sharp);
#endif
  a *= tone * (0.78 + 0.44 * vn(vL.xz * 0.9 + vL.y)); if (back) a *= 0.72;
  float snow = uSnow * smoothstep(0.2, 0.62, n.y) * smoothstep(0.42, 0.6, vn(vL.xz * 1.6 + vL.y * 1.1)) * (back ? 0.0 : 1.0); a = mix(a, vec3(0.76, 0.81, 0.88), snow);
  vec3 c = aaLit(a, n, vWp, 0.9 * vSky) + a * uSunCol * aaSun(vWp) * (1.0 - snow) * 0.4 * (0.3 + 0.7 * max(dot(-n, uSunDir), 0.0));   // light through the leaves
  gl_FragColor = aaOut(aaHaze(c, vWp));
}`;
// A strip of cloth, x from the pole to its end, y across
const CLOTH_V = `uniform vec4 uWind; uniform float uTime; uniform vec3 uAt; uniform vec2 uCloth; varying vec3 vWp; varying vec2 vUv;
void main() {
  float s = position.x, blow = uWind.z, lift = smoothstep(0.0, 9.0, blow), ph = s * 5.5 - uTime * (2.2 + 0.55 * blow); vec3 to = vec3(uWind.x, 0.0, uWind.y), side = vec3(-uWind.y, 0.0, uWind.x), run = normalize(to * (0.12 + lift) + vec3(0.0, -1.05 + 0.95 * lift + 0.12 * sin(ph * 0.7), 0.0)), wide = normalize(cross(side, run));
  vec3 p = (modelMatrix * vec4(uAt, 1.0)).xyz + run * s * uCloth.x + side * sin(ph) * s * uCloth.x * (0.05 + 0.13 * lift) + wide * position.y * uCloth.y * (1.0 - 0.3 * s + 0.12 * sin(ph * 1.7)); vWp = p; vUv = vec2(s, position.y + 0.5); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const clothF = (glsl) => `varying vec3 vWp; varying vec2 vUv; ${glsl} ${NOISE}
void main() {
  if (vUv.x > 0.84 + 0.16 * vn(vec2(vUv.y * 9.0, 3.0)) || vn(vUv * vec2(7.0, 5.0) + 4.0) > 0.93) discard; vec3 n = normalize(cross(dFdx(vWp), dFdy(vWp))); if (dot(n, cameraPosition - vWp) < 0.0) n = -n;
  vec3 a = mix(vec3(0.62, 0.17, 0.035), vec3(0.6, 0.36, 0.2), 0.55 * vn(vUv * vec2(3.0, 2.0)) + 0.25 * vUv.x) * (0.9 + 0.1 * vn(vUv * vec2(90.0, 30.0))); gl_FragColor = vec4(aaOut(aaHaze(aaLit(a, n, vWp, 1.0) + a * uSunCol * aaSun(vWp) * 0.35 * max(dot(-n, uSunDir), 0.0), vWp)).rgb, 1.0);
}`;
// Wires never get thinner than a pixel, only fainter, so they don't flicker
const WIRE_V = `attribute vec3 way; attribute vec2 edge; uniform float uTall; varying vec3 vWp; varying float vA;
void main() { vec4 p = modelMatrix * vec4(position, 1.0); vWp = p.xyz; vec4 v = viewMatrix * p; vec3 t = mat3(viewMatrix) * mat3(modelMatrix) * way, s = normalize(cross(t, v.xyz)); float m = max(-v.z, 0.05) * 1.2 / (projectionMatrix[1][1] * uTall), r = max(edge.y, m); vA = mix(0.25, 1.0, clamp(edge.y / m, 0.0, 1.0)) * (1.0 - smoothstep(140.0, 230.0, -v.z)); v.xyz += s * edge.x * r; gl_Position = projectionMatrix * v; }`;
const wireF = (glsl) => `varying vec3 vWp; varying float vA; ${glsl} void main() { gl_FragColor = vec4(aaOut(aaHaze(aaLit(vec3(0.06, 0.06, 0.064), vec3(0.0, 1.0, 0.0), vWp, 1.0), vWp)).rgb, vA); }`;
// Steam: soft puffs that rise, swell and lean with the wind. Close by each is a round of light and shade, eaten at its edge by drifting
// noise; from some hundred metres on they are thin veils that run into each other, and the plume is drawn the taller the further off
// it is (up to seven times), so that it stands as high in the view at two kilometres as at three hundred metres: something to steer by
export const PUFFS = 34;
const PUFF_V = `uniform vec4 uWind, uPlume; uniform float uTime, uTurn; varying vec3 vWp, vMid; varying vec2 vUv; varying float vA, vSeed, vAge, vSoft; // uPlume: height, thickness 0..1, puffs a second, gust
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  vec3 foot = (modelMatrix * vec4(0.0, 0.25, 0.0, 1.0)).xyz; float off = distance(foot, cameraPosition), away = smoothstep(150.0, 1300.0, off); vSoft = smoothstep(50.0, 420.0, off);
  float N = ${PUFFS.toFixed(1)}, slot = uTurn > 0.5 ? N - 1.0 - float(gl_InstanceID) : float(gl_InstanceID), born = uTime * uPlume.z, id = floor(born) - slot, s = h1(mod(id, 977.0) + 0.5), t = h1(mod(id, 977.0) + 71.3), run = slot + fract(born), loose = clamp(run / 8.0, 0.0, 1.0), age = clamp((run + 1.7 * (t - 0.5) * loose) / N, 0.0, 1.0), H = uPlume.x * (1.0 + 6.0 * away), blow = min(uWind.z, mix(24.0, 9.0, away));
  float up = 1.0 - pow(1.0 - age, 1.7), flat_ = 1.0 - 0.5 * smoothstep(7.0, 20.0, blow), lean = min(0.1 + 0.075 * blow, 1.25) * H * pow(age, 1.35), r = (0.45 + H * (0.032 + 0.14 * pow(age, 0.75))) * mix(1.12, 0.72 + 0.62 * s, loose) * (1.0 + 0.45 * vSoft);
  vec3 at = foot + vec3(uWind.x * lean, up * (H - r * 0.8) * flat_ + r * 0.2, uWind.y * lean); float wob = 0.12 + age * H * 0.062; at.xz += wob * vec2(sin(uTime * 0.45 + s * 40.0 + age * 5.0), cos(uTime * 0.37 + t * 40.0 + age * 4.0)); at.y += wob * 0.5 * sin(uTime * 0.6 + t * 20.0);
  vec4 v = viewMatrix * vec4(at, 1.0); float far = -v.z, close = projectionMatrix[3][2] / (projectionMatrix[2][2] + 1.0);   // close: this pass's far plane
  vA = uPlume.y * (1.0 + 0.5 * away) * smoothstep(0.0, 0.05, age) * smoothstep(0.0, 1.0, run) * smoothstep(N, N - 2.0, run) * pow(1.0 - age, 0.6 + 0.9 * vSoft) * mix(0.8, 0.56, vSoft) * smoothstep(0.8 + 0.5 * r, 2.5 + r, length(v.xyz)); if (vA < 0.003 || (close < 100.0 && far > 26.0)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vUv = position.xy * 2.0; vSeed = s * 61.0; vAge = age; vMid = at; v.xy += position.xy * 2.0 * r; vWp = at + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * 2.0 * r; gl_Position = projectionMatrix * v;
}`;
const puffF = (glsl) => `varying vec3 vWp, vMid; varying vec2 vUv; varying float vA, vSeed, vAge, vSoft; ${glsl} ${NOISE}
void main() {
  float r2 = dot(vUv, vUv); if (r2 > 1.0) discard; float t = uTime * 0.22; vec2 q = vUv * 1.7 + vSeed; float n = vn(q + vec2(0.0, -t)) * 0.6 + vn(q * 2.3 + vec2(t * 0.6, -t * 1.7)) * 0.4, body = mix(smoothstep(0.0, 0.62, 1.0 - sqrt(r2) + (n - 0.5) * 0.85) * (1.0 - smoothstep(0.45, 1.0, r2)), (exp(-3.2 * r2) - 0.041) * (0.65 + 0.7 * n), vSoft), al = min(0.93, vA * body * (0.6 + 0.4 * n)); if (al < 0.004) discard;
  vec3 e = normalize(vMid - cameraPosition), x = normalize(vec3(-e.z, 0.0, e.x)), y = cross(x, e), m = normalize(x * (vUv.x + (n - 0.5) * 0.9) + y * (vUv.y + (n - 0.5) * 0.7) - e * sqrt(max(0.05, 1.0 - r2)));
  float wrap = max(0.0, (dot(m, uSunDir) + 0.7) / 1.7), through = pow(max(dot(e, uSunDir), 0.0), 5.0); vec3 air = 0.55 * aaSky(normalize(vec3(m.x, 0.3 + 0.5 * abs(m.y), m.z))) + 0.45 * mix(uHorizon, uZenith, 0.35); air = mix(air, vec3(dot(air, vec3(0.2, 0.7, 0.1))), 0.4) * (1.08 + 0.14 * m.y);   // in a hill's shade the whole sky lights it: it never turns to smoke
  air *= 1.0 - 0.35 * uNight; vec3 c = 0.8 * (1.0 - 0.6 * uNight) * uSunCol * aaSun(vMid) * (0.4 * wrap + 0.27 + 0.75 * through * (1.0 - body * 0.5)) + max(mix(uGndCol, uSkyCol, 0.6 + 0.3 * m.y) * 0.84, air);
  gl_FragColor = vec4(aaOut(aaHaze(c, vWp)).rgb, al);
}`;
const shared = new WeakMap();                                        // materials that several marks can share, for each walk
function once(ctx, key, make) { if (!shared.has(ctx)) shared.set(ctx, {}); const box = shared.get(ctx); const e = box[key] ??= { n: 0, m: make() }; e.n++; return { m: e.m, drop() { if (!--e.n) { e.m.dispose(); delete box[key]; } } }; }
const wideOpen = (THREE) => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return { value: t }; };   // where no ground says how much sky a place sees: all of it
const farOff = (state, p) => Math.hypot(state.x - p.x, state.y - p.y);
function stand(object, place) { object.position.set(place.x, place.z ?? 0, -place.y); object.rotation.y = -(place.yaw_deg ?? 0) * Math.PI / 180; object.updateMatrixWorld(true); return object; }

// Leaves, cloth and wires are only made when you first come near, and only one mark's in a frame
const made = { t: -1 };
const late = (name, most, make) => (ctx, place) => {
  const object = stand(new ctx.THREE.Group(), place); object.name = name; let got = null;
  return { object, update(state) { const d = farOff(state, place); object.visible = d < most; if (!got && object.visible && made.t !== state.t) { made.t = state.t; got = make(ctx, place); object.add(got.mesh); } if (got && object.visible) got.update?.(state); }, dispose() { got?.dispose(); } };
};
const leavesExtra = (shape, larch) => late('leaves', LEAVES_M[1] + 40, ({ THREE, light, land, parts }, place) => {
  const L = shape().leaves, g = new THREE.BufferGeometry(); for (const [id, n] of [['position', 3], ['normal', 3], ['color', 3], ['cut', 2]]) g.setAttribute(id, new THREE.BufferAttribute(L[id], n)); g.setIndex(new THREE.BufferAttribute(L.index, 1)); g.computeBoundingSphere(); g.boundingSphere.radius += 0.5;
  const m = new THREE.ShaderMaterial({ vertexShader: LEAF_V, fragmentShader: leafF(light.glsl), side: THREE.DoubleSide, defines: larch ? { LARCH: 1 } : {}, uniforms: { ...light.U, uLie: parts?.ground?.material?.uniforms?.uLie ?? wideOpen(THREE), uSnow: { value: 0.8 * (land?.kind?.(place.x, place.y).snow ?? 0) }, uReach: { value: new THREE.Vector2(...LEAVES_M) } } });
  return { mesh: new THREE.Mesh(g, m), dispose() { g.dispose(); m.dispose(); } };
});
const clothExtra = (shape) => late('cloth', 420, ({ THREE, light }) => {
  const { cloth } = shape(), A = 14, B = 3, pos = [], idx = []; for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { pos.push(i / A, j / B - 0.5, 0); if (i < A && j < B) { const k = i * (B + 1) + j; idx.push(k, k + B + 1, k + 1, k + 1, k + B + 1, k + B + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...cloth.at), cloth.long * 1.4);
  const m = new THREE.ShaderMaterial({ vertexShader: CLOTH_V, fragmentShader: clothF(light.glsl), side: THREE.DoubleSide, uniforms: { ...light.U, uAt: { value: new THREE.Vector3(...cloth.at) }, uCloth: { value: new THREE.Vector2(cloth.long, cloth.wide) } } });
  return { mesh: new THREE.Mesh(g, m), dispose() { g.dispose(); m.dispose(); } };
});
const wiresExtra = (shape) => late('wires', 240, (ctx) => {
  const { THREE, light } = ctx, { wires } = shape(), P = [], W = [], E = [], I = [];
  for (const [a, b] of wires) { const v = unit(sub(b, a)), k = P.length / 3; for (let i = 0; i <= 6; i++) { const t = i / 6, p = add(mix(a, b, t), UP, -0.05 * Math.sin(Math.PI * t)); for (const s of [-1, 1]) { P.push(...p); W.push(...v); E.push(s, 0.004); } if (i < 6) { const j = k + i * 2; I.push(j, j + 1, j + 2, j + 2, j + 1, j + 3); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('way', new THREE.BufferAttribute(new Float32Array(W), 3)); g.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(E), 2)); g.setIndex(I); g.computeBoundingSphere();
  const mat = once(ctx, 'wire', () => new THREE.ShaderMaterial({ vertexShader: WIRE_V, fragmentShader: wireF(light.glsl), side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...light.U, uTall: { value: 900 } } }));
  return { mesh: new THREE.Mesh(g, mat.m), update() { mat.m.uniforms.uTall.value = ctx.renderer?.domElement.height ?? 900; }, dispose() { g.dispose(); mat.drop(); } };
});
// How thick the steam is: a wisp on a hot day, a white column in hard frost
export const steamThickness = (c) => clamp(0.97 - (c + 4) / 60, 0.5, 1);
function plumeExtra(size) {
  return (ctx, place) => {
    const { THREE, light, land, camera } = ctx, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = PUFFS; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, size * 3, 0), size * 11 + 4);
    const plume = new THREE.Vector4(size, 0.7, PUFFS / (7 + size * 0.55), 0), turn = { value: 0 }, m = new THREE.ShaderMaterial({ vertexShader: PUFF_V, fragmentShader: puffF(light.glsl), transparent: true, depthWrite: false, uniforms: { ...light.U, uPlume: { value: plume }, uTurn: turn } }), object = stand(new THREE.Mesh(g, m), place); object.name = 'steam'; let asked = -9;
    return { object, update(state) {
      if (Math.abs(state.t - asked) > 2) { asked = state.t; const c = (land?.temperature?.(place.x, place.y, state.hour) ?? 0) + ({ blizzard: -9, heat: 14, coldnight: -14 }[state.weather] ?? 0); plume.y = steamThickness(c); }
      const w = light.U.uWind.value; turn.value = (camera.position.x - place.x) * w.x + (camera.position.z + place.y) * w.y > 0 ? 1 : 0;   // the puffs further from the eye first
    }, dispose() { g.dispose(); m.dispose(); } };
  };
}

// Stretch the far shape a little along four bearings, until it is as wide as the near one from every side. Heights over the land stay
function widen(far, ground, ...near) {
  const F = far.position, high = new Float32Array(F.length / 3), wide = (list, c, s) => { let lo = 1e9, hi = -1e9; for (const P of list) for (let i = 0; i < P.length; i += 3) if (P[i + 1] >= (ground === level ? 0 : ground(P[i], -P[i + 2]))) { const u = P[i] * c + P[i + 2] * s; if (u < lo) lo = u; if (u > hi) hi = u; } return hi - lo; };
  const N = near.filter(Boolean).map((m) => m.position), A = [0, 1, 2, 3].map((i) => { const c = Math.cos(i * Math.PI / 4), s = Math.sin(i * Math.PI / 4); return [c, s, wide(N, c, s)]; }); for (let i = 0; i < high.length; i++) high[i] = F[i * 3 + 1] - ground(F[i * 3], -F[i * 3 + 2]);
  for (let round = 0; round < 3; round++) for (const [c, s, w] of A) { const k = (clamp(w / wide([F], c, s), 0.9, 1.12) - 1) * 0.7; for (let i = 0; i < F.length; i += 3) { const u = (F[i] * c + F[i + 2] * s) * k; F[i] += u * c; F[i + 2] += u * s; if (ground !== level) F[i + 1] = high[i / 3] + ground(F[i], -F[i + 2]); } }
  return far;
}
// near, far, boxes and leaves are only worked out when somebody asks for them
const kind = (make, extra) => (size_m, seed, ground = level) => {
  const s = Number.isInteger(seed) ? seed : Math.floor(seed * 2 ** 31), kept = {}, part = (want) => kept[want] ??= make(size_m, s, ground, { [want]: true }); let far = null;
  return { get near() { return part('near').near; }, get far() { return far ??= widen(part('far').far, ground, part('near').near, part('leaves').leaves); }, get leaves() { return part('leaves').leaves; }, get boxes() { return (kept.near ?? kept.far ?? part('none')).boxes; }, ...(extra && { extra: extra(() => part('leaves'), size_m) }) };
};
export const SHAPES = {
  cairn: kind(cairn, clothExtra), pole: kind(pole, wiresExtra), snag: kind(snag), great_tree: kind(greatTree, (s) => leavesExtra(s, false)), great_larch: kind(greatLarch, (s) => leavesExtra(s, true)),
  whale_ribs: kind(whaleRibs), root_plate: kind(rootPlate), serac: kind(serac), floe: kind(floe), steam: kind(steam, (s, size) => plumeExtra(size)), salt_cone: kind(saltCone),
};

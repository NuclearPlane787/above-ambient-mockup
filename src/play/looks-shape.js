// Shapes as plain numbers: a builder of boxes, posts and bars, and what the pieces and machines look like. No three.js and no DOM, so Node can test it.
// A frame F is a place and a heading: a metres to the right, b forward, c up (with heading 0: east, north, up). Every corner also carries its
// heat: two rows of the table of temperatures (looks.js) and how far between them it is, so when a room warms up nothing has to be built again.
import { hash } from '../gen/noise.js';
const D2R = Math.PI / 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// surfaces: what the shader draws on a face, in metres
export const S = { plain: 0, boards: 1, planks: 2, brick: 3, ribs: 4, panel: 5, iron: 6, clay: 7, stone: 8, coal: 9, steel: 10, felt: 11, fire: 12 };
export const F = { frost: 1, inside: 2, covered: 4, machine: 8 };     // flags of a face: frost grows on it · in a closed room · under a roof · warms and glows as a machine
export const M = { none: 0, ram: 1, wheel: 2, swing: 3, belt: 4, nod: 5 };       // how a moving part moves
export const frame = (x, y, z, heading = 0) => ({ x, y, z, s: Math.sin(heading * D2R), c: Math.cos(heading * D2R) });
const colours = new Map(), rgb = (h) => { let c = colours.get(h); if (!c) colours.set(h, c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))); return c; };
export const shade = (h, k) => `#${rgb(h).map((v) => Math.round(clamp(v * k, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

export function createShape(ox = 0, oy = 0, oz = 0, moving = false) {
  let cap = 4096, n = 0, icap = 8192, k = 0, P = new Float32Array(cap * 3), N = new Int8Array(cap * 4), C = new Uint8Array(cap * 4), H = new Uint16Array(cap * 4), U = new Float32Array(cap * 2), A = moving ? new Float32Array(cap * 4) : null, X = moving ? new Float32Array(cap * 4) : null, I = new Uint32Array(icap);
  const heat = [0, 0, 0, 0], pivot = [0, 0, 0, 0], axis = [0, 0, 0, 0], more = (T, a, l) => { const b = new T(l); b.set(a); return b; };
  const grow = () => { cap *= 2; P = more(Float32Array, P, cap * 3); N = more(Int8Array, N, cap * 4); C = more(Uint8Array, C, cap * 4); H = more(Uint16Array, H, cap * 4); U = more(Float32Array, U, cap * 2); if (moving) { A = more(Float32Array, A, cap * 4); X = more(Float32Array, X, cap * 4); } };
  const at = (F, [a, b, c]) => [F.x + a * F.c + b * F.s - ox, F.z + c - oz, -(F.y - a * F.s + b * F.c - oy)];
  // three or four corners in order, anticlockwise as seen from outside. dark: how much darker the first two are (the foot of a wall).
  // Each corner also says where it is on its surface, in metres (uv: when the face is part of something round), so boards and bricks have their true size
  function face(F, pts, colour, kind = 0, glow = 0, dark = 1, normals = null, uv = null) {
    if (n + 4 > cap) grow(); if (k + 6 > icap) { icap *= 2; I = more(Uint32Array, I, icap); }
    const q = pts.map((p) => at(F, p)), [p0, p1, p2] = q, ex = p1[0] - p0[0], ey = p1[1] - p0[1], ez = p1[2] - p0[2], gx = p2[0] - p0[0], gy = p2[1] - p0[1], gz = p2[2] - p0[2]; let nx = ey * gz - ez * gy, ny = ez * gx - ex * gz, nz = ex * gy - ey * gx; const l = Math.hypot(nx, ny, nz) || 1, c = rgb(colour), first = n; nx /= l; ny /= l; nz /= l;
    const [A0, A1, A2] = pts, e0 = A1[0] - A0[0], e1 = A1[1] - A0[1], e2 = A1[2] - A0[2], g0 = A2[0] - A0[0], g1 = A2[1] - A0[1], g2 = A2[2] - A0[2], na = e1 * g2 - e2 * g1, nb = e2 * g0 - e0 * g2, nc = e0 * g1 - e1 * g0, nf = Math.hypot(na, nb), flat = nf < Math.abs(nc) || nf < 1e-9;
    for (let i = 0; i < q.length; i++, n++) {
      if (uv) { U[n * 2] = uv[i][0]; U[n * 2 + 1] = uv[i][1]; } else if (flat) { U[n * 2] = pts[i][0]; U[n * 2 + 1] = pts[i][1]; } else { U[n * 2] = (pts[i][1] * na - pts[i][0] * nb) / nf; U[n * 2 + 1] = pts[i][2]; }
      P[n * 3] = q[i][0]; P[n * 3 + 1] = q[i][1]; P[n * 3 + 2] = q[i][2]; let x = nx, y = ny, z = nz; if (normals) { const [a, b, u] = normals[i]; x = a * F.c + b * F.s; y = u; z = a * F.s - b * F.c; }
      const d = i < 2 ? dark : 1, o = n * 4; N[o] = x * 127; N[o + 1] = y * 127; N[o + 2] = z * 127; N[o + 3] = kind; C[o] = c[0] * d; C[o + 1] = c[1] * d; C[o + 2] = c[2] * d; C[o + 3] = glow * 255; H[o] = heat[0]; H[o + 1] = heat[1]; H[o + 2] = heat[2]; H[o + 3] = heat[3];
      if (moving) { A.set(pivot, o); X.set(axis, o); }
    }
    I[k++] = first; I[k++] = first + 1; I[k++] = first + 2; if (q.length > 3) { I[k++] = first; I[k++] = first + 2; I[k++] = first + 3; }
  }
  // a box; skip: letters of faces left out (w, e: low and high a; s, n: low and high b; d: under, u: top)
  function box(F, a0, a1, b0, b1, c0, c1, colour, kind = 0, { glow = 0, skip = '', dark = 1, top = colour, topKind = kind } = {}) {
    const no = (id) => skip.includes(id);
    if (!no('w')) face(F, [[a0, b1, c0], [a0, b0, c0], [a0, b0, c1], [a0, b1, c1]], colour, kind, glow, dark); if (!no('e')) face(F, [[a1, b0, c0], [a1, b1, c0], [a1, b1, c1], [a1, b0, c1]], colour, kind, glow, dark);
    if (!no('s')) face(F, [[a0, b0, c0], [a1, b0, c0], [a1, b0, c1], [a0, b0, c1]], colour, kind, glow, dark); if (!no('n')) face(F, [[a1, b1, c0], [a0, b1, c0], [a0, b1, c1], [a1, b1, c1]], colour, kind, glow, dark);
    if (!no('u')) face(F, [[a0, b0, c1], [a1, b0, c1], [a1, b1, c1], [a0, b1, c1]], top, topKind, glow); if (!no('d')) face(F, [[a0, b1, c0], [a1, b1, c0], [a1, b0, c0], [a0, b0, c0]], shade(colour, 0.7), kind, glow);
  }
  // a round thing standing up: rings: [[c, radius], ...] from the foot to the top, smooth all round; cap: its lid
  function turned(F, a, b, rings, colour, kind = 0, sides = 12, { cap: lid = true, glow = 0, dark = 1, lidColour = colour, lidGlow = 0 } = {}) {
    const p = (i, r) => { const t = i / sides * 2 * Math.PI; return [Math.cos(t) * r, Math.sin(t) * r]; }, w = Math.max(1, Math.round(2 * Math.PI * Math.max(...rings.map((o) => o[1])) * 4)) / 4 / sides;   // a whole number of bricks round it
    for (let q = 0; q + 1 < rings.length; q++) {
      const [c0, r0] = rings[q], [c1, r1] = rings[q + 1], up = Math.atan2(r0 - r1, c1 - c0), nc = Math.sin(up), nr = Math.cos(up);
      for (let i = 0; i < sides; i++) { const [x0, y0] = p(i, r0), [x1, y1] = p(i + 1, r0), [x2, y2] = p(i + 1, r1), [x3, y3] = p(i, r1), [u0, v0] = p(i, nr), [u1, v1] = p(i + 1, nr); face(F, [[a + x0, b + y0, c0], [a + x1, b + y1, c0], [a + x2, b + y2, c1], [a + x3, b + y3, c1]], colour, kind, glow, q ? 1 : dark, [[u0, v0, nc], [u1, v1, nc], [u1, v1, nc], [u0, v0, nc]], [[i * w, c0], [(i + 1) * w, c0], [(i + 1) * w, c1], [i * w, c1]]); }
    }
    if (lid) { const [c, r] = rings[rings.length - 1]; for (let i = 1; i + 1 < sides; i++) face(F, [p(0, r), p(i, r), p(i + 1, r)].map(([x, y]) => [a + x, b + y, c]), lidColour, kind, lidGlow); }
  }
  const tube = (F, a, b, c0, c1, r, colour, kind = 0, sides = 10, o) => turned(F, a, b, [[c0, r], [c1, r]], colour, kind, sides, o);
  // a wheel or a roller lying along a (its axis), from a0 to a1; hole: the radius of what is missing in its middle
  function wheel(F, a0, a1, b, c, r, colour, kind = 0, sides = 16, hole = 0, glow = 0) {
    const p = (i, q) => { const t = i / sides * 2 * Math.PI; return [b + Math.cos(t) * q, c + Math.sin(t) * q]; };
    for (let i = 0; i < sides; i++) {
      const [b0, c0] = p(i, r), [b1, c1] = p(i + 1, r), [B0, C0] = p(i, hole), [B1, C1] = p(i + 1, hole); face(F, [[a0, b0, c0], [a0, b1, c1], [a1, b1, c1], [a1, b0, c0]], colour, kind, glow);
      for (const [x, s] of [[a0, 1], [a1, -1]]) { const q = hole ? [[x, B0, C0], [x, b0, c0], [x, b1, c1], [x, B1, C1]] : [[x, b, c], [x, b0, c0], [x, b1, c1]]; face(F, s > 0 ? q.reverse() : q, colour, kind, glow); }
      if (hole) face(F, [[a1, B0, C0], [a1, B1, C1], [a0, B1, C1], [a0, B0, C0]], colour, kind, glow);
    }
  }
  // a square bar from one point to another
  function bar(F, p, q, t, colour, kind = 0, glow = 0) {
    const d = [0, 1, 2].map((i) => q[i] - p[i]), l = Math.hypot(...d) || 1, e = d.map((v) => v / l), f = Math.hypot(e[0], e[1]), s = f < 0.2 ? [1, 0, 0] : [e[1] / f, -e[0] / f, 0], r = [e[1] * s[2] - e[2] * s[1], e[2] * s[0] - e[0] * s[2], e[0] * s[1] - e[1] * s[0]], h = t / 2, on = (o, i, j) => [0, 1, 2].map((m) => o[m] + (s[m] * i + r[m] * j) * h), R = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const m = R[i], o = R[(i + 1) % 4]; face(F, [on(p, ...o), on(p, ...m), on(q, ...m), on(q, ...o)], colour, kind, glow); }
    face(F, R.map((m) => on(p, ...m)), colour, kind, glow); face(F, R.map((m) => on(q, ...m)).reverse(), colour, kind, glow);
  }
  // a funnel or a bin with leaning sides: half sizes at the foot and at the top; no lid, no bottom
  function funnel(F, a, b, [p, q, c0], [P1, Q1, c1], colour, kind = 0) { const r = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let i = 0; i < 4; i++) { const m = r[i], o = r[(i + 1) % 4]; face(F, [[a + m[0] * p, b + m[1] * q, c0], [a + o[0] * p, b + o[1] * q, c0], [a + o[0] * P1, b + o[1] * Q1, c1], [a + m[0] * P1, b + m[1] * Q1, c1]], colour, kind); } }
  // something tipped out in a heap: a low cone with a wavering foot
  function heap(F, a, b, c, r, h, colour, kind = S.coal, seed = 1, sides = 11, sq = 0) {
    const ring = (q, u) => Array.from({ length: sides }, (_, i) => { const t = i / sides * 2 * Math.PI, w = 1 + 0.16 * (hash(i, seed, u) - 0.5) * 2, k = sq ? Math.min(1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))), 1.25) : 1; return [a + Math.cos(t) * r * q * w * k, b + Math.sin(t) * r * q * w * k]; }), low = ring(1, 3), mid = ring(0.52, 5);
    for (let i = 0; i < sides; i++) { const j = (i + 1) % sides, u = h * (0.56 + 0.1 * hash(i, seed, 9)), v = h * (0.56 + 0.1 * hash(j, seed, 9)); face(F, [[...low[i], c], [...low[j], c], [...mid[j], c + v], [...mid[i], c + u]], colour, kind, 0, 0.8); face(F, [[...mid[i], c + u], [...mid[j], c + v], [a, b, c + h]], colour, kind); }
  }
  return {
    face, box, turned, tube, wheel, bar, funnel, heap,
    heat(a = 0, b = a, w = 0, flags = 0) { heat[0] = a; heat[1] = b; heat[2] = Math.round(clamp(w, 0, 1) * 1000); heat[3] = flags; },
    move(F, kind = 0, p = [0, 0, 0], d = [0, 0, 0], far = 0) { const q = at(F, p); pivot[0] = q[0]; pivot[1] = q[1]; pivot[2] = q[2]; pivot[3] = kind; axis[0] = d[0] * F.c + d[1] * F.s; axis[1] = d[2]; axis[2] = d[0] * F.s - d[1] * F.c; axis[3] = far; },
    get corners() { return n; }, get triangles() { return k / 3; },
    done: () => ({ position: P.slice(0, n * 3), aN: N.slice(0, n * 4), aC: C.slice(0, n * 4), aH: H.slice(0, n * 4), aU: U.slice(0, n * 2), ...(moving && { aM: A.slice(0, n * 4), aX: X.slice(0, n * 4) }), index: n > 65535 ? I.slice(0, k) : Uint16Array.from(I.subarray(0, k)) }),
  };
}

// What is left of a wall of w x h cells once the holes are out, as few rectangles as will do. key(a, b): what a cell is; null: a hole. Cells with the same key join
export function rects(w, h, key) {
  const done = new Uint8Array(w * h), out = [];
  for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) {
    if (done[b * w + a]) continue; const q = key(a, b); if (q === null) continue; let W = 1, H = 1; while (a + W < w && !done[b * w + a + W] && key(a + W, b) === q) W++;
    grow: for (; b + H < h; H++) for (let i = 0; i < W; i++) if (done[(b + H) * w + a + i] || key(a + i, b + H) !== q) break grow;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) done[(b + y) * w + a + x] = 1; out.push([a, b, W, H, q]);
  }
  return out;
}

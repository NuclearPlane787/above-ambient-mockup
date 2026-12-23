// What a player builds, as shapes: walls with their holes, roofs, floors, foundations with a skirt down to the land, doors, vents, stairs. Pure numbers (looks-shape.js).
// v, the view of what stands: face(frame, dir, i, j, k), room(frame, i, j, k) → row in the table of temperatures (0: outdoors),
// covered(frame, i, j, k), z(frame), land(x, y), N.
import { S, F, frame, rects, shade } from './looks-shape.js';
const HALF = 0.1, TRIM = '#594733', IRON = '#3c4044', LEAF = '#77603f', OPENING = { door: 1, big_door: 1, roof_vent: 1, wall_vent: 1 }, STANDS = { wall: 1, door: 1, big_door: 1, wall_vent: 1 }, LIES = { roof: 1, floor: 1, foundation: 1, roof_vent: 1 };
export const LOOK = {                                                 // of each wall material: on the wall, on a roof, underfoot, at the corners
  timber: { wall: ['#8d7250', S.boards], roof: ['#675747', S.felt], floor: ['#877154', S.planks], post: ['#64503a', S.plain, 0.13] },
  brick: { wall: ['#835041', S.brick], roof: ['#714a40', S.brick], floor: ['#7a5548', S.brick], post: ['#79483a', S.brick, 0.17] },
  steel: { wall: ['#8d979e', S.ribs], roof: ['#7f8a92', S.ribs], floor: ['#747d84', S.steel], post: ['#59626a', S.steel, 0.11] },
  panel: { wall: ['#dfe3e2', S.panel], roof: ['#ccd2d3', S.panel], floor: ['#aeb5b6', S.steel], post: ['#7f8b92', S.steel, 0.12] },
};
const lookOf = (mat) => LOOK[mat] ?? LOOK.timber;

// The heat of one side of a wall: how far its surface is from the air on this side towards the air on the other
export function sideOf(s, v, mat, here, there, under = false) {
  const H = v.N.HEAT, W = v.N.WALLS[mat] ?? v.N.WALLS.timber, r = here ? H.r_in : H.r_out, R = r + W.d / W.k + (there ? H.r_in : H.r_out); s.heat(here, there, here === there ? 0 : r / R, here ? F.frost | F.inside : under ? F.covered : 0);
}
const cellOf = (p, a, b) => p.dir === 'x' ? [p.i, p.j + a, p.k + b] : p.dir === 'y' ? [p.i + a, p.j, p.k + b] : [p.i + a, p.j + b, p.k];
const behind = (dir, [i, j, k]) => dir === 'x' ? [i - 1, j, k] : dir === 'y' ? [i, j - 1, k] : [i, j, k - 1];
// for each cell of a piece: what lies on its two sides, or null where an opening takes its place
const sides = (p, v) => (a, b) => { const c = cellOf(p, a, b), f = v.face(p.frame, p.dir, ...c); if (f && f.id !== p.id && OPENING[f.type]) return null; const o = behind(p.dir, c), r = v.room(p.frame, ...c), q = v.room(p.frame, ...o); return `${r},${q},${r ? 0 : +v.covered(p.frame, ...c)},${q ? 0 : +v.covered(p.frame, ...o)}`; };
const solid = (p, v, a, b, kinds) => { const f = v.face(p.frame, p.dir, ...cellOf(p, a, b)); return !!f && kinds[f.type] === 1 && !OPENING[f.type]; };

function wall(s, p, v) {
  const z = v.z(p.frame), G = frame(0, 0, z), X = p.dir === 'x', [colour, kind] = lookOf(p.mat).wall;
  for (const [a, b, w, h, key] of rects(p.w, p.h, sides(p, v))) {
    const [plus, minus, cp, cm] = key.split(',').map(Number), c0 = p.k + b, c1 = c0 + h, dark = c0 === 0 ? 0.78 : 1, box = (skip) => X ? s.box(G, p.i - HALF, p.i + HALF, p.j + a, p.j + a + w, c0, c1, colour, kind, { skip, dark }) : s.box(G, p.i + a, p.i + a + w, p.j - HALF, p.j + HALF, c0, c1, colour, kind, { skip, dark });
    sideOf(s, v, p.mat, plus, minus, !!cp); box(X ? 'wsndu' : 'wesdu'); sideOf(s, v, p.mat, minus, plus, !!cm); box(X ? 'esndu' : 'wendu');
    // its edges, where nothing joins on
    let skip = X ? 'we' : 'sn'; const row = (n, f) => { for (let q = 0; q < n; q++) if (!f(q)) return false; return true; }, [lo, hi] = X ? 'sn' : 'we';
    if (row(h, (q) => solid(p, v, a - 1, b + q, STANDS))) skip += lo; if (row(h, (q) => solid(p, v, a + w, b + q, STANDS))) skip += hi; if (row(w, (q) => solid(p, v, a + q, b - 1, STANDS)) || c0 === 0) skip += 'd'; if (row(w, (q) => solid(p, v, a + q, b + h, STANDS))) skip += 'u'; if (skip.length < 6) box(skip);
  }
}
// Something that lies flat: from c0 to c1 above its level, with eaves where it ends in the open. What sticks out past the walls belongs to whatever is out there
function slab(s, p, v, [colour, kind], c0, c1, eaves, under = colour, underKind = kind) {
  const G = frame(0, 0, v.z(p.frame) + p.k), near = (i, j) => { const f = v.face(p.frame, 'z', i, j, p.k); return !!f && LIES[f.type] === 1; }, blocked = (dir, i, j) => !!v.face(p.frame, dir, i, j, p.k), out = (n, f) => { for (let q = 0; q < n; q++) if (f(q)) return false; return true; };
  for (const [a, b, w, h, key] of rects(p.w, p.h, sides(p, v))) {
    const [over, below, , cm] = key.split(',').map(Number), i = p.i + a, j = p.j + b, X1 = i + w, Y1 = j + h, W = out(h, (q) => near(i - 1, j + q)), E = out(h, (q) => near(X1, j + q)), B = out(w, (q) => near(i + q, j - 1)), T = out(w, (q) => near(i + q, Y1));
    const x0 = i - (!W ? 0 : out(h, (q) => blocked('x', i, j + q)) ? eaves : HALF), x1 = X1 + (!E ? 0 : out(h, (q) => blocked('x', X1, j + q)) ? eaves : HALF), y0 = j - (!B ? 0 : out(w, (q) => blocked('y', i + q, j)) ? eaves : HALF), y1 = Y1 + (!T ? 0 : out(w, (q) => blocked('y', i + q, Y1)) ? eaves : HALF);
    sideOf(s, v, p.mat, over, below); s.box(G, i, X1, j, Y1, c0, c1, colour, kind, { skip: 'dwesn' }); sideOf(s, v, p.mat, below, over, !!cm); s.box(G, i, X1, j, Y1, c0, c1, under, underKind, { skip: 'wesnu' });
    const lip = (a0, a1, b0, b1, x, y, skip) => { const r = v.room(p.frame, x, y, p.k); s.heat(r, r, 0, r ? F.frost | F.inside : 0); s.box(G, a0, a1, b0, b1, c0, c1, colour, kind, { skip }); };
    if (W) lip(x0, i, y0, y1, i - 1, j, `e${B ? '' : 's'}${T ? '' : 'n'}`); if (E) lip(X1, x1, y0, y1, X1, j, `w${B ? '' : 's'}${T ? '' : 'n'}`); if (B) lip(i, X1, y0, j, i, j - 1, 'nwe'); if (T) lip(i, X1, Y1, y1, i, Y1, 'swe');
  }
}
function roof(s, p, v) {
  const L = lookOf(p.mat); slab(s, p, v, L.roof, -0.02, 0.18, 0.3, p.mat === 'timber' ? '#836b4c' : L.roof[0], p.mat === 'timber' ? S.planks : L.roof[1]);
  if (p.mat !== 'timber' && p.mat !== 'steel') return;                // joists under it, across the shorter way, so a room has a ceiling to look at
  const G = frame(0, 0, v.z(p.frame) + p.k), c = p.mat === 'timber' ? '#66523b' : '#5c666d', t = 0.06;
  for (let a = 0; a < p.w; a++) for (const [, b, , n, key] of rects(1, p.h, (_, q) => sides(p, v)(a, q))) { const below = Number(key.split(',')[1]), over = Number(key.split(',')[0]); sideOf(s, v, p.mat, below, over, true); s.box(G, p.i + a + 0.5 - t, p.i + a + 0.5 + t, p.j + b, p.j + b + n, -0.17, -0.02, c, S.plain, { skip: 'sn' + 'u' }); }
}
function floor(s, p, v) { const L = lookOf(p.mat); slab(s, p, v, L.floor, -0.2, 0, 0.06, shade(L.floor[0], 0.85), L.floor[1]); }
function foundation(s, p, v) {
  slab(s, p, v, lookOf('timber').floor, -0.24, 0, 0.07);
  const z = v.z(p.frame) + p.k, G = frame(0, 0, z), has = (i, j) => { const f = v.face(p.frame, 'z', i, j, p.k); return f?.type === 'foundation'; }, foot = (x, y) => Math.min(-0.3, v.land(x, y) - z - 0.35), stone = '#77726a'; s.heat(0, 0, 0, 0);
  const side = (x0, y0, x1, y1) => s.face(G, [[x0, y0, foot(x0, y0)], [x1, y1, foot(x1, y1)], [x1, y1, -0.22], [x0, y0, -0.22]], stone, S.stone, 0, 0.75), t = 0.02;
  for (let a = 0; a < p.w; a++) { const x = p.i + a; if (!has(x, p.j - 1)) side(x, p.j + t, x + 1, p.j + t); if (!has(x, p.j + p.h)) side(x + 1, p.j + p.h - t, x, p.j + p.h - t); }
  for (let b = 0; b < p.h; b++) { const y = p.j + b; if (!has(p.i - 1, y)) side(p.i + t, y + 1, p.i + t, y); if (!has(p.i + p.w, y)) side(p.i + p.w - t, y, p.i + p.w - t, y + 1); }
}
// A post wherever walls end or turn, as high as they go. all: the pieces
export function posts(s, all, v) {
  const nodes = new Map(), put = (f, i, j, k, way, mat) => { const key = `${f}:${i},${j}`; let n = nodes.get(key); if (!n) nodes.set(key, n = { f, i, j, up: new Map() }); const o = n.up.get(k) ?? { ways: 0, mat }; o.ways |= way; n.up.set(k, o); };
  for (const p of all) if (p.type === 'wall') for (let b = 0; b < p.h; b++) for (let a = 0; a < p.w; a++) if (p.dir === 'x') { put(p.frame, p.i, p.j + a, p.k + b, 1, p.mat); put(p.frame, p.i, p.j + a + 1, p.k + b, 2, p.mat); } else { put(p.frame, p.i + a, p.j, p.k + b, 4, p.mat); put(p.frame, p.i + a + 1, p.j, p.k + b, 8, p.mat); }
  for (const { f, i, j, up } of nodes.values()) {
    const G = frame(i, j, v.z(f)), room = (x, y, k) => { const r = v.room(f, i + x, j + y, k); return r ? `${r}` : v.covered(f, i + x, j + y, k) ? 'c' : '0'; }; let run = null;
    const end = () => { if (!run) return; const [c, kind, h] = lookOf(run.mat).post, q = run.key.split('|')[1].split(','), air = q.map((r) => (r === 'c' ? 0 : Number(r))), side = (id, pts) => { sideOf(s, v, run.mat, air[id], air.find((r) => r !== air[id]) ?? air[id], q[id] === 'c'); s.face(G, pts, c, kind, 0, run.k0 === 0 ? 0.78 : 1); }, a = run.k0, b = run.k1;
      side(0, [[h, 0, a], [h, h, a], [h, h, b], [h, 0, b]]); side(1, [[h, -h, a], [h, 0, a], [h, 0, b], [h, -h, b]]); side(2, [[-h, h, a], [-h, 0, a], [-h, 0, b], [-h, h, b]]); side(3, [[-h, 0, a], [-h, -h, a], [-h, -h, b], [-h, 0, b]]); side(0, [[h, h, a], [0, h, a], [0, h, b], [h, h, b]]); side(2, [[0, h, a], [-h, h, a], [-h, h, b], [0, h, b]]); side(1, [[0, -h, a], [h, -h, a], [h, -h, b], [0, -h, b]]); side(3, [[-h, -h, a], [0, -h, a], [0, -h, b], [-h, -h, b]]); s.heat(0); s.face(G, [[-h, -h, b], [h, -h, b], [h, h, b], [-h, h, b]], c, kind); run = null; };
    for (const k of [...up.keys()].sort((a, b) => a - b)) { const o = up.get(k), straight = o.ways === 3 || o.ways === 12; if (straight) { end(); continue; } const key = `${o.mat}|${room(0, 0, k)},${room(0, -1, k)},${room(-1, 0, k)},${room(-1, -1, k)}`; if (run && run.key === key && run.k1 === k) run.k1 = k + 1; else { end(); run = { key, mat: o.mat, k0: k, k1: k + 1 }; } } end();
  }
}
// Boards on a frame with a brace across it; a runs from the hinge. near, far: the heat of its side towards b and of the other
function leaf(s, L, w, h, near, far) {
  const t = 0.035, u = 0.03; for (const [k, heat] of [[1, near], [-1, far]]) {
    heat(); const b0 = k > 0 ? t : -t - u, b1 = k > 0 ? t + u : -t, skip = k > 0 ? 's' : 'n'; s.box(L, 0.02, w - 0.02, Math.min(0, k * t), Math.max(0, k * t), 0.03, h - 0.03, LEAF, S.boards, { skip }); for (const c of [0.22, h - 0.32]) s.box(L, 0.05, w - 0.05, b0, b1, c, c + 0.12, TRIM, S.plain, { skip });
    s.bar(L, [0.1, k * (t + 0.02), 0.3], [w - 0.1, k * (t + 0.02), h - 0.34], 0.07, TRIM); s.box(L, w - 0.17, w - 0.12, k * (t + 0.06) - 0.02, k * (t + 0.06) + 0.02, 0.98, 1.14, '#b9b2a2', S.steel);
  }
}
function door(s, p, v) {
  const z = v.z(p.frame) + p.k, X = p.dir === 'x', along = X ? 270 : 0, x = p.i, y = p.j, W = p.w, H = p.h, c = [p.i, p.j, p.k], plus = v.room(p.frame, ...c), minus = v.room(p.frame, ...behind(p.dir, c)), out = plus && !minus ? -1 : 1, A = frame(x, y, z, along), t = 0.09, d = 0.14, face = (here, there) => () => sideOf(s, v, 'timber', here, there), swung = p.open ? face(0, 0) : null;
  // which way b points: with X it's towards the lower cell, with Y towards the higher
  const [up, down] = X ? [face(minus, plus), face(plus, minus)] : [face(plus, minus), face(minus, plus)];
  for (const [b0, b1, heat, skip] of [[0, d, up, 's'], [-d, 0, down, 'n']]) { heat(); for (const a of [0, W - t]) s.box(A, a, a + t, b0, b1, 0, H, TRIM, S.plain, { skip: `d${skip}` }); s.box(A, 0, W, b0, b1, H - t, H, TRIM, S.plain, { skip }); s.box(A, 0, W, b0, b1, 0, 0.025, IRON, S.steel, { skip: `d${skip}` }); }
  const two = W > 1.5, w = two ? W / 2 : W, swing = p.open ? 96 * (X ? out : -out) : 0, off = p.open ? 0.08 * out : 0, hinge = (a) => X ? [x + off, y + a] : [x + a, y + off];
  // the leaf's own two sides: shut, it has a room on one of them
  { const [hx, hy] = hinge(t); leaf(s, frame(hx, hy, z, along + swing), w - t, H - t, swung ?? up, swung ?? down); } if (two) { const [hx, hy] = hinge(W - t); leaf(s, frame(hx, hy, z, along + 180 - swing), w - t, H - t, swung ?? down, swung ?? up); }
}
function wallVent(s, p, v) {
  const z = v.z(p.frame) + p.k, X = p.dir === 'x', A = frame(p.i, p.j, z, X ? 270 : 0), W = p.w, H = p.h, t = 0.08, d = 0.14, c = [p.i, p.j, p.k], plus = v.room(p.frame, ...c), minus = v.room(p.frame, ...behind(p.dir, c)), [up, down] = X ? [minus, plus] : [plus, minus];
  for (const [b0, b1, here, there, skip] of [[0, d, up, down, 's'], [-d, 0, down, up, 'n']]) { sideOf(s, v, 'timber', here, there); for (const a of [0, W - t]) s.box(A, a, a + t, b0, b1, 0, H, TRIM, S.plain, { skip }); for (const u of [0, H - t]) s.box(A, 0, W, b0, b1, u, u + t, TRIM, S.plain, { skip }); }
  const n = Math.round(H * 5), g = (H - 2 * t) / n; for (let q = 0; q < n; q++) { const u = t + (q + 0.5) * g, [e, f] = p.open ? [0.085, 0.05] : [0.012, g * 0.56]; sideOf(s, v, 'timber', down, up); s.face(A, [[t, -e, u - f], [W - t, -e, u - f], [W - t, e, u + f], [t, e, u + f]], LEAF, S.plain); sideOf(s, v, 'timber', up, down); s.face(A, [[W - t, -e + 0.02, u - f], [t, -e + 0.02, u - f], [t, e + 0.02, u + f], [W - t, e + 0.02, u + f]], LEAF, S.plain); }
}
function roofVent(s, p, v) {
  const G = frame(p.i, p.j, v.z(p.frame) + p.k), W = p.w, H = p.h, t = 0.08, up = 0.34, r = v.room(p.frame, p.i, p.j, p.k - 1), o_ = v.room(p.frame, p.i, p.j, p.k), outer = () => sideOf(s, v, 'timber', o_, r), inner = () => sideOf(s, v, 'timber', r, o_); outer();
  s.box(G, -0.03, t, -0.03, H + 0.03, 0.01, up, TRIM, S.plain); s.box(G, W - t, W + 0.03, -0.03, H + 0.03, 0.01, up, TRIM, S.plain); s.box(G, 0, W, -0.03, t, 0.01, up, TRIM, S.plain); s.box(G, 0, W, H - t, H + 0.03, 0.01, up, TRIM, S.plain);
  // the curb seen from the room below: the same boards, a hair further in, with the room's air on them
  inner(); { const a = t + 0.006, b = W - a, e = H - a, c = -0.11, rim = (x0, y0, x1, y1, X0, Y0, X1, Y1) => { s.face(G, [[x0, y0, c], [x1, y1, c], [x1, y1, up], [x0, y0, up]], TRIM, S.plain); s.face(G, [[X0, Y0, c], [X1, Y1, c], [x1, y1, c], [x0, y0, c]], TRIM, S.plain); s.face(G, [[X1, Y1, c], [X0, Y0, c], [X0, Y0, 0.02], [X1, Y1, 0.02]], TRIM, S.plain); }; const o = -0.034, x = W + 0.034, y = H + 0.034; rim(b, a, a, a, x, o, o, o); rim(a, a, a, e, o, o, o, y); rim(a, e, b, e, o, y, x, y); rim(b, e, b, a, x, y, x, o); } outer();
  const lean = p.open ? 0.9 : 0, l = H + 0.14, o = [-0.07, up + 0.02], n = [Math.cos(lean), Math.sin(lean)], on = (a, q, k) => [a, H + 0.07 - q * n[0] - k * n[1], o[1] + q * n[1] + k * n[0]], q0 = 0, q1 = l, T = 0.07;   // hinged along its far edge
  const A = -0.08, B = W + 0.08; s.face(G, [on(A, q1, T), on(B, q1, T), on(B, q0, T), on(A, q0, T)], '#6d5a45', S.felt); inner(); s.face(G, [on(B, q1, 0), on(A, q1, 0), on(A, q0, 0), on(B, q0, 0)], LEAF, S.planks); outer(); s.face(G, [on(A, q1, 0), on(B, q1, 0), on(B, q1, T), on(A, q1, T)], TRIM); s.face(G, [on(A, q0, 0), on(A, q1, 0), on(A, q1, T), on(A, q0, T)], TRIM); s.face(G, [on(B, q1, 0), on(B, q0, 0), on(B, q0, T), on(B, q1, T)], TRIM);
  if (p.open) for (const a of [0.12, W - 0.12]) s.bar(G, [a, 0.02, up], on(a, l * 0.92, 0), 0.04, IRON, S.steel);
}
export const STAIRS = { n: (p) => [p.i, p.j, 0], s: (p) => [p.i + p.w, p.j + 1, 180], e: (p) => [p.i, p.j + p.w, 90], w: (p) => [p.i + 1, p.j, 270] };   // the corner at the foot, on the left as you go up, and the way up
function stairs(s, p, v) {
  const [x, y, h] = STAIRS[p.dir](p), G = frame(x, y, v.z(p.frame) + p.k, h), n = Math.round(p.h * 4), W = p.w, c = '#836b4c'; s.heat(0, 0, 0, 0);
  for (let q = 0; q < n; q++) { const b = q * 0.25, u = (q + 1) * 0.25; s.box(G, 0.05, W - 0.05, b, b + 0.3, u - 0.06, u, c, S.planks); s.face(G, [[0.08, b + 0.03, u - 0.25], [W - 0.08, b + 0.03, u - 0.25], [W - 0.08, b + 0.03, u - 0.05], [0.08, b + 0.03, u - 0.05]], shade(c, 0.7), S.plain); }
  for (const a of [0.04, W - 0.04]) { s.face(G, [[a, 0, 0], [a, p.h, p.h - 0.3], [a, p.h, p.h], [a, 0, 0.28]], TRIM, S.plain); s.face(G, [[a, 0.28, 0], [a, p.h, 0], [a, p.h, p.h - 0.3]], shade(TRIM, 0.8), S.plain); }
}
const DRAW = { wall, roof, floor, foundation, door, big_door: door, wall_vent: wallVent, roof_vent: roofVent, stairs };
export function piece(s, p, v) { DRAW[p.type]?.(s, p, v); s.heat(); }

// The box a piece takes up: [x0, y0, z0, x1, y1, z1], for outlines
export function boxOf(p, z) {
  const c = z + p.k; if (p.type === 'stairs') { const e = p.dir === 'e' || p.dir === 'w', x0 = p.dir === 'w' ? p.i + 1 - p.h : p.i, y0 = p.dir === 's' ? p.j + 1 - p.h : p.j; return [x0, y0, c, x0 + (e ? p.h : p.w), y0 + (e ? p.w : p.h), c + p.h]; }
  if (p.dir === 'x') return [p.i - HALF, p.j, c, p.i + HALF, p.j + p.w, c + p.h]; if (p.dir === 'y') return [p.i, p.j - HALF, c, p.i + p.w, p.j + HALF, c + p.h];
  return p.type === 'roof' ? [p.i, p.j, c, p.i + p.w, p.j + p.h, c + 0.2] : p.type === 'roof_vent' ? [p.i, p.j, c - 0.05, p.i + p.w, p.j + p.h, c + 0.45] : [p.i, p.j, c - 0.24, p.i + p.w, p.j + p.h, c];
}

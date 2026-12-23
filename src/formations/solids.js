// What stops a walker at a formation: its triangles cut into upright columns, and those into the boxes body.js knows,
// { x, y, z0, z1, hx, hy, heading }. What is under an arch or a roof stays open, so you can walk under it. Pure: no DOM, no three.js.
// And rockGap(): how far a place is from the nearest formation's rock, asked of the shape itself, so that trees, plants and stones keep clear.
import { hashText } from '../gen/noise.js';
import { dice, rooted } from './kit.js';
import { all, hasMesh, load, groundAt, footOf } from './list.js';

export const HEAD_M = 1.9, HOP_M = 1, WALL_M = 60, FENCE_M = 1.6, PER = 3;     // less room than HEAD_M over a floor: nobody stands there; a jump gets you up HOP_M; so much higher are the ones nobody may climb; a fence no jump gets over; fine squares to a column's side
export const NO_CLIMB = ['latch', 'eyelet', 'comb', 'beak', 'frozen_fall', 'fringe', 'window'];   // on the walls of the start and on the north rim: nobody leaves by them
const DEEP = 1e4, GENTLE = 0.75, clamp = (v, a, b) => v < a ? a : v > b ? b : v;                 // DEEP: it goes on down into the ground; GENTLE: a slope you can still walk up (37 degrees)
export const climbs = (id, def) => (def?.climb ?? true) !== false && !NO_CLIMB.includes(id);

// Is a point to the left of the line from p to q? Both triangles that share an edge get the same answer, so no ray slips between them
const left = (px, pz, qx, qz, x, z) => { const turn = px > qx || (px === qx && pz > qz), e = turn ? (px - qx) * (z - qz) - (pz - qz) * (x - qx) : (qx - px) * (z - pz) - (qz - pz) * (x - px); return (e >= 0) !== turn; };
// Nine fine squares, any of them full, as few rectangles: [i0, j0, i1, j1]
const RECTS = []; function rects(mask) {
  if (RECTS[mask]) return RECTS[mask]; const out = []; let open = [];
  for (let j = 0; j < PER; j++) { const runs = []; for (let i = 0; i < PER; i++) if (mask >> (j * PER + i) & 1) { const from = i; while (i + 1 < PER && mask >> (j * PER + i + 1) & 1) i++; runs.push([from, i + 1]); } const next = runs.map(([a, b]) => { const r = open.find((q) => q[0] === a && q[2] === b); if (r) { r[3] = j + 1; return r; } const n = [a, j, b, j + 1]; out.push(n); return n; }); open = next; }
  return RECTS[mask] = out;
}
// The free squares of a column that hang together, each lot as a mask; and whether two lots touch across the side that two columns share, (a, b): the way from the first to the second
const FULL = (1 << PER * PER) - 1, PARTS = []; function parts(mask) {
  if (PARTS[mask]) return PARTS[mask]; const out = []; let rest = mask;
  while (rest) { let lot = rest & -rest, was = 0; while (lot !== was) { was = lot; for (let k = 0; k < PER * PER; k++) if (rest >> k & 1 && !(lot >> k & 1) && ((k % PER && lot >> (k - 1) & 1) || (k % PER < PER - 1 && lot >> (k + 1) & 1) || (k >= PER && lot >> (k - PER) & 1) || lot >> (k + PER) & 1)) lot |= 1 << k; } out.push(lot); rest &= ~lot; }
  return PARTS[mask] = out;
}
const touch = (n, m, a, b) => { for (let i = 0; i < PER; i++) if (a ? n >> (i * PER + (a > 0 ? PER - 1 : 0)) & 1 && m >> (i * PER + (a > 0 ? 0 : PER - 1)) & 1 : b && n >> ((b > 0 ? PER - 1 : 0) * PER + i) & 1 && m >> ((b > 0 ? 0 : PER - 1) * PER + i) & 1) return true; return false; };

// The work, a little at a time: for (const _ of cutting(...)) lets others in between; the last value is the list of boxes in the
// shape's own axes, { u, v, hu, hv, z0, z1 }: u to its right, v behind it, z above its foot. ground(u, v): the land there against the foot.
export function* cutting({ position: P, index: I }, { ground = () => 0, climb = true } = {}) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity; for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y > top) top = y; } if (!(x1 > x0 && z1 > z0)) return [];
  const col = clamp(Math.sqrt((x1 - x0) * (z1 - z0)) / 90, 1.2, 1.5), F = col / PER, nx = Math.ceil((x1 - x0) / col) + 2, nz = Math.ceil((z1 - z0) / col) + 2, ox = (x0 + x1 - nx * col) / 2, oz = (z0 + z1 - nz * col) / 2, N = nx * PER, M = nz * PER;

  // where upright rays, one to each fine square, go in and out of the rock
  const head = new Int32Array(N * M).fill(-1), next = [], ys = [], out = [];
  for (let t = 0; t < I.length; t += 3) {
    if (t % 600 === 0) yield; const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2], D = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (!(D < 0 || D > 0)) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - ox) / F - 0.50001)), i1 = Math.min(N - 1, Math.floor((Math.max(ax, bx, cx) - ox) / F - 0.49999)), j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - oz) / F - 0.50001)), j1 = Math.min(M - 1, Math.floor((Math.max(az, bz, cz) - oz) / F - 0.49999)), way = D > 0, low = Math.min(ay, by, cy), high = Math.max(ay, by, cy);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = ox + (i + 0.5) * F, z = oz + (j + 0.5) * F; if (left(ax, az, bx, bz, x, z) !== way || left(bx, bz, cx, cz, x, z) !== way || left(cx, cz, ax, az, x, z) !== way) continue;
      ys.push(clamp(ay + (((x - ax) * (cz - az) - (cx - ax) * (z - az)) * (by - ay) + ((bx - ax) * (z - az) - (x - ax) * (bz - az)) * (cy - ay)) / D, low, high)); out.push(way); next.push(head[j * N + i]); head[j * N + i] = ys.length - 1;   // out: going up, the ray comes into the rock here; else it leaves it
    }
  }
  const G = new Float32Array(nx * nz); let low = Infinity; for (let j = 0; j < nz; j++) { if (j % 4 === 0) yield; for (let i = 0; i < nx; i++) { const g = ground(ox + (i + 0.5) * col, oz + (j + 0.5) * col); G[j * nx + i] = g; if (g < low) low = g; } }
  const under = low - 12, over = top + WALL_M, hits = [];
  const landAt = (i, j) => { const a = clamp((i + 0.5) / PER - 0.5, 0, nx - 1.001), b = clamp((j + 0.5) / PER - 0.5, 0, nz - 1.001), c = a | 0, r = b | 0, u = a - c, v = b - r, k = r * nx + c; return (G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + nx] * (1 - u) + G[k + nx + 1] * u) * v; };
  // the solid stretches over one fine square, from the top down, as [from, to]; gaps nobody fits into are filled
  function stretches(i, j) {
    let q = head[j * N + i]; if (q < 0) return null; hits.length = 0; for (; q >= 0; q = next[q]) hits.push(q); hits.sort((a, b) => ys[b] - ys[a]); const list = [], g = landAt(i, j); let depth = 0, to = 0;
    const put = (from) => { if (to < g - 0.2) return; if (from - g < HEAD_M) from = -DEEP; const l = list[list.length - 1]; if (l && l[0] - to < HEAD_M) l[0] = Math.min(l[0], from); else list.push([from, to]); };
    for (const k of hits) if (!out[k]) { if (depth++ === 0) to = ys[k]; } else if (--depth === 0) put(ys[k]); if (depth > 0) put(-DEEP); return list.length ? list : null;
  }

  // column by column: which of its fine squares are solid from where to where
  const boxes = [], nodes = new Array(nx * nz), emit = (c, r, mask, from, to, steep) => { for (const [i0, j0, i1, j1] of rects(mask)) boxes.push({ i0: c * PER + i0, j0: r * PER + j0, i1: c * PER + i1, j1: r * PER + j1, from, to, least: to, steep }); };
  for (let r = 0; r < nz; r++) {
    yield; for (let c = 0; c < nx; c++) {
      const items = [], g = G[r * nx + c]; let shut = 0, roof = Infinity; for (let j = 0; j < PER; j++) for (let i = 0; i < PER; i++) { const l = stretches(c * PER + i, r * PER + j), last = l?.[l.length - 1]; if (last?.[0] === -DEEP) shut |= 1 << (j * PER + i); else if (last) roof = Math.min(roof, last[0]); if (l) for (const [from, to] of l) items.push({ i, j, from, to }); }
      const here = nodes[r * nx + c] = parts(FULL & ~shut).map((land) => ({ land, floor: g, roof, seen: 0 })); if (!items.length) continue;
      if (!climb) {                                                    // one that nobody may stand on: shut from its lowest part up to far over its top
        let foot = 0, hung = 0, least = Infinity; for (let j = 0; j < PER; j++) for (let i = 0; i < PER; i++) { const own = items.filter((e) => e.i === i && e.j === j); if (!own.length) continue; const from = own[own.length - 1].from; if (from === -DEEP) foot |= 1 << (j * PER + i); else { hung |= 1 << (j * PER + i); least = Math.min(least, from); } }
        if (foot) emit(c, r, foot, -DEEP, over, true); if (hung) emit(c, r, hung, least, over, true); here.push({ floor: over, roof: Infinity, seen: 0 }); continue;
      }
      items.sort((a, b) => b.to - a.to); const piles = []; for (const e of items) { let p = piles.find((q) => q.from - e.to < HEAD_M); if (!p) piles.push(p = { from: Infinity, to: e.to, all: [] }); p.all.push(e); p.from = Math.min(p.from, e.from); }     // what lies over each other with room to walk between
      for (const [n, p] of piles.entries()) {
        here.push({ floor: p.to, roof: n ? piles[n - 1].from : Infinity, seen: 0, on: p.all.reduce((m, e) => m | 1 << (e.j * PER + e.i), 0) }); const T = new Array(PER * PER).fill(NaN), B = new Array(PER * PER).fill(0); for (const e of p.all) { const k = e.j * PER + e.i; if (!(T[k] >= e.to)) T[k] = e.to; B[k] = Math.min(B[k], e.from); }
        let steps = 0, least = Infinity; for (let j = 0; j < PER; j++) for (let i = 0; i < PER; i++) { const k = j * PER + i, t = T[k]; if (t < least) least = t; if (i && Math.abs(t - T[k - 1]) > steps) steps = Math.abs(t - T[k - 1]); if (j && Math.abs(t - T[k - PER]) > steps) steps = Math.abs(t - T[k - PER]); }
        const full = p.all.length === PER * PER, take = (f) => { let m = 0; for (let k = 0; k < PER * PER; k++) if (T[k] === T[k] && f(k)) m |= 1 << k; return m; }, put = (f, steep) => { const m = take(f); if (!m) return; let to = -Infinity, from = Infinity; for (let k = 0; k < PER * PER; k++) if (m >> k & 1) { to = Math.max(to, T[k]); from = Math.min(from, B[k] || p.from); } emit(c, r, m, from, to, steep); };
        if (p.to - least < 0.22) put(() => true, false);
        else if (steps <= GENTLE * F) {                                // a slope to walk on: narrow steps, along it if they're level that way
          let rows = 0, cols = 0; if (full) for (let j = 0; j < PER; j++) { rows = Math.max(rows, Math.abs(T[j * PER] - T[j * PER + PER - 1])); cols = Math.max(cols, Math.abs(T[j] - T[(PER - 1) * PER + j])); } else rows = cols = 9;
          for (let j = 0; j < PER; j++) if (Math.min(rows, cols) > 0.16) for (let i = 0; i < PER; i++) put((k) => k === j * PER + i, false); else put(rows < cols ? (k) => (k / PER | 0) === j : (k) => k % PER === j, false);
        } else { let to = p.to; while (to > -Infinity) { const t = to; put((k) => T[k] <= t && T[k] > t - 0.9, true); to = -Infinity; for (const v of T) if (v <= t - 0.9 && v > to) to = v; } }   // a wall: in steps of nearly a metre
      }
    }
  }

  // Holes that nobody could get out of: small ones are filled level with their rim, wide ones have a fence round them that no jump gets over
  const queue = [], near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]], joins = (n, m, a, b) => n !== m && Math.min(n.roof, m.roof) - Math.max(n.floor, m.floor) >= 1.8 && (!n.land || !m.land || touch(n.land, m.land, a, b)), around = (k, visit) => { const c = k % nx, r = (k - c) / nx; for (const [a, b] of near) { const i = c + a, j = r + b; if (i >= 0 && j >= 0 && i < nx && j < nz) for (const m of nodes[j * nx + i]) visit(j * nx + i, m, a, b); } };
  for (let k = 0; k < nx * nz; k++) { const c = k % nx, r = (k - c) / nx; if (!c || !r || c === nx - 1 || r === nz - 1) for (const m of nodes[k]) { m.seen = 1; queue.push(k, m); } }
  for (let q = 0; q < queue.length; q += 2) { if (q % 2048 === 0) yield; const n = queue[q + 1]; around(queue[q], (k, m, a, b) => { if (!m.seen && (n.floor <= m.floor + HOP_M || (n.land && m.land)) && joins(n, m, a, b)) { m.seen = 1; queue.push(k, m); } }); }
  for (let k = 0; k < nx * nz; k++) for (const first of nodes[k]) {
    if (first.seen) continue; const hole = [k, first]; let rim = Infinity; first.seen = 2;
    for (let q = 0; q < hole.length; q += 2) around(hole[q], (i, m, a, b) => { if (!joins(hole[q + 1], m, a, b)) return; if (m.seen === 1) rim = Math.min(rim, m.floor); else if (!m.seen) { m.seen = 2; hole.push(i, m); } });
    if (rim < Infinity) for (let q = 0; q < hole.length; q += 2) { const n = hole[q + 1], to = Math.min(n.roof, hole.length > 10 ? rim + FENCE_M : rim - 0.02), c = hole[q] % nx; if (to > n.floor) emit(c, (hole[q] - c) / nx, n.land || n.on || FULL, n.floor - 1, to, false); }
  }
  const S = yield* joined(yield* joined(boxes, 'i0', 'i1', 'j0', 'j1'), 'j0', 'j1', 'i0', 'i1');
  yield; return S.map((b) => ({ u: ox + (b.i0 + b.i1) / 2 * F, v: oz + (b.j0 + b.j1) / 2 * F, hu: (b.i1 - b.i0) / 2 * F, hv: (b.j1 - b.j0) / 2 * F, z0: b.from === -DEEP ? under : b.from, z1: b.to }));
}
// Boxes that touch along one side and are nearly as low and as high as each other become one: a and b its ends that way, c and d across
function* joined(list, a, b, c, d) {
  yield; list.sort((p, q) => p[c] - q[c] || p[d] - q[d] || p[a] - q[a] || p.to - q.to); const out = [], ends = new Map(); let n = 0;
  for (const e of list) {
    if (++n % 1500 === 0) yield;
    const key = (v) => (v * 4096 + e[c]) * 4096 + e[d], at = ends.get(key(e[a])), i = at?.findIndex((o) => o.steep === e.steep && Math.max(o.to, e.to) - Math.min(o.least, e.least) <= (e.steep ? 0.5 : 0.12) && (o.from === e.from || Math.abs(o.from - e.from) < 0.25)) ?? -1; let o = e;
    if (i >= 0) { o = at[i]; at.splice(i, 1); o[b] = e[b]; o.to = Math.max(o.to, e.to); o.least = Math.min(o.least, e.least); o.from = Math.min(o.from, e.from); } else out.push(o); const k = key(o[b]); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(o);
  }
  return out;
}
export function boxesOf(mesh, more) { const work = cutting(mesh, more); for (;;) { const r = work.next(); if (r.done) return r.value; } }

// The boxes put on their place, kept in squares of the land, handed out by reach. at: { x, y, yaw_deg }, z: its foot above the sea
const CELL_M = 16, keyOf = (i, j) => i * 65536 + j;
export function fieldOf(boxes, { x, y, yaw_deg = 0 }, z) {
  const a = yaw_deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), cells = new Map(); let tick = 0;
  const all = boxes.map((b) => ({ x: x + b.u * c - b.v * s, y: y - b.u * s - b.v * c, z0: z + b.z0, z1: z + b.z1, hx: b.hu, hy: b.hv, heading: (90 + yaw_deg) % 360, wide: b.hu * Math.abs(c) + b.hv * Math.abs(s), deep: b.hu * Math.abs(s) + b.hv * Math.abs(c), asked: 0 }));
  for (const b of all) for (let i = Math.floor((b.x - b.wide) / CELL_M); i <= Math.floor((b.x + b.wide) / CELL_M); i++) for (let j = Math.floor((b.y - b.deep) / CELL_M); j <= Math.floor((b.y + b.deep) / CELL_M); j++) { const k = keyOf(i, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b); }
  return { boxes: all, solids(px, py, reach, list = []) {
    tick++; for (let i = Math.floor((px - reach) / CELL_M); i <= Math.floor((px + reach) / CELL_M); i++) for (let j = Math.floor((py - reach) / CELL_M); j <= Math.floor((py + reach) / CELL_M); j++) for (const b of cells.get(keyOf(i, j)) ?? []) if (b.asked !== tick) { b.asked = tick; if (Math.abs(b.x - px) <= reach + b.wide && Math.abs(b.y - py) <= reach + b.deep) list.push(b); }
    return list;
  } };
}

// ---- how far a place is from the rock ----
const { SHAPES, LAND } = await load().catch((e) => { console.warn(`formations: ${e.message}`); return { SHAPES: {}, LAND: {} }; });
export { SHAPES };
const HEIGHTS = [0.5, 2, 4, 7, 11, 16, 22, 30, 40];
// Metres from a place to the nearest formation's rock, at any height over it (negative: inside it), or Infinity past `most`. low: only at the
// height of a plant, so grass grows under a roof. The solid itself is asked, not a circle round it: lanes and passages count as open.
export function rockGap(land, most = 14) {
  const S = 64, cells = new Map(), list = all(land.L).filter((f) => (hasMesh(f) ? SHAPES[f.id] : LAND[f.id]) && Number.isFinite(f.x) && Number.isFinite(f.y));
  for (const f of list) { const [w, , d] = (hasMesh(f) ? SHAPES : LAND)[f.id].size, r = Math.hypot(w, d) * 0.65 + most + 6; for (let i = Math.floor((f.x - r) / S); i <= Math.floor((f.x + r) / S); i++) for (let j = Math.floor((f.y - r) / S); j <= Math.floor((f.y + r) / S); j++) { const k = keyOf(i, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(f); } }
  const solids = new Map(), solidOf = (f) => {                         // made when somebody first comes near: a few milliseconds
    let s = solids.get(f.id); if (s) return s; const def = SHAPES[f.id], ground = groundAt(land.base, f), a = f.yaw_deg * Math.PI / 180; if (!hasMesh(f)) { const { size: [w, , d], over } = LAND[f.id]; solids.set(f.id, s = { over, box: [-w, 0, -d, w, 0, d], c: Math.cos(a), s: Math.sin(a) }); return s; }
    try { const m = def.make(dice(hashText(`formation ${f.id}`)), { ground, H: def.size[1], W: def.size[0], D: def.size[2] }); s = { f: def.free ? m.f : rooted(m.f, def.foot ?? 1), box: m.box, z: footOf(land.base, f), c: Math.cos(a), s: Math.sin(a) }; } catch (e) { console.warn(`formations: ${f.id}: ${e.message}`); s = { f: () => Infinity, box: [0, 0, 0, 0, 0, 0], z: 0, c: 1, s: 0 }; }
    solids.set(f.id, s); return s;
  };
  return (x, y, low = false) => {
    const near = cells.get(keyOf(Math.floor(x / S), Math.floor(y / S))); if (!near) return Infinity; let d = Infinity;
    for (const f of near) {
      const o = solidOf(f), dx = x - f.x, dy = y - f.y, u = dx * o.c - dy * o.s, v = -dx * o.s - dy * o.c, [x0, , z0, x1, y1, z1] = o.box; if (Math.max(x0 - u, u - x1, z0 - v, v - z1) > Math.min(most, d)) continue;
      if (o.over) { if (!low && o.over(u, v) > 2) d = Math.min(d, -1); continue; }                              // one that is land: grass and people may stand on it, but trees would blur its outline
      const g = land.base(x, y) - o.z; if (low) { d = Math.min(d, o.f(u, g + 0.4, v)); continue; } for (const h of HEIGHTS) { if (h > 0.5 && g + h > y1) break; d = Math.min(d, o.f(u, g + h, v)); }
    }
    return d > most ? Infinity : d;
  };
}

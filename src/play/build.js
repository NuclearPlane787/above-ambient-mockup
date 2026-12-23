// Building on the 1 m grid: what may stand where, the faces that rooms are found from, what it costs, undo, and what stops a
// body or a ray. Pure: no DOM, no three.js, no clock. Axes, units and the shape of a piece: CONTRACT.md. More than the contract
// asks for is marked (+). A Plan also carries (+): frame { id, z, fresh } (the frame it stands in, fresh: made when it is placed),
// size [x, y, up] in metres, tool, x, y, the place it is paid for, and swap, the ids of pieces of another material it takes the place of.

export const THICK_M = 0.2, REACH_M = 40, JOIN_M = 24, SKIRT_M = 8, MOST = 4;                    // a frame takes in what is built this near it; a foundation's skirt is at most so tall
const HALF = THICK_M / 2, RISE = 0.25, CLEAR_M = 0.02, OVER_M = 0.15, LEVEL_M = 0.5, HANG_M = 1.05, STEP_M = 0.4, LEDGE_M = 0.35, CLIMB_M = 1.42, EDGE = 0.05, TINY = 1e-9;
const DOORS = { door: 1, big_door: 1 }, OPENS = { door: 1, big_door: 1, roof_vent: 1, wall_vent: 1 }, LIES = { foundation: 1, floor: 1, roof: 1 }, WAYS = ['n', 'e', 's', 'w'];
export const isOpening = (type) => OPENS[type] === 1, faceKey = (f, dir, i, j, k) => `${f}:${dir}:${i},${j},${k}`;
export const vec = (p) => (Array.isArray(p) ? { x: p[0], y: p[1], z: p[2] ?? 0 } : p);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), sum = (into, more, times = 1) => { for (const k in more) into[k] = (into[k] ?? 0) + more[k] * times; return into; };
const an = (name) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

// Every face a piece covers, as visit(i, j, k). Stairs close nothing.
export function eachFace(p, visit) {
  if (p.type === 'stairs') return;
  for (let b = 0; b < p.h; b++) for (let a = 0; a < p.w; a++) if (p.dir === 'z') visit(p.i + a, p.j + b, p.k); else if (p.dir === 'x') visit(p.i, p.j + a, p.k + b); else visit(p.i + a, p.j, p.k + b);
}
// A piece's outline in cells: [i0, j0, k0, i1, j1, k1]. Stairs climb from the edge of their first cell i, j.
export function span({ type, dir, i, j, k, w, h }) {
  if (type === 'stairs') return dir === 'n' ? [i, j, k, i + w, j + h, k + h] : dir === 's' ? [i, j + 1 - h, k, i + w, j + 1, k + h] : dir === 'e' ? [i, j, k, i + h, j + w, k + h] : [i + 1 - h, j, k, i + 1, j + w, k + h];
  return dir === 'z' ? [i, j, k, i + w, j + h, k] : dir === 'x' ? [i, j, k, i, j + w, k + h] : [i, j, k, i + w, j, k + h];
}
// Cut the wanted squares of a W x H sheet into pieces of at most 4 x 4: want(u, v) → [{ u, v, w, h }]
export function cut(W, H, want, most = MOST) {
  const done = new Uint8Array(W * H), out = [], ok = (u, v) => !done[v * W + u] && want(u, v);
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    if (!ok(u, v)) continue; const uEnd = Math.min(W, u + most - (u % most)), vEnd = Math.min(H, v + most - (v % most)); let w = 1, h = 1;   // pieces keep to a pattern of 4 from the corner, so they line up
    while (u + w < uEnd && ok(u + w, v)) w++; while (v + h < vEnd) { let all = true; for (let a = 0; a < w && all; a++) all = ok(u + a, v + h); if (!all) break; h++; }
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) done[(v + b) * W + u + a] = 1; out.push({ u, v, w, h });
  }
  return out;
}
export const price = (cost, times = 1) => { const out = {}; for (const k in cost) { const n = Math.ceil(cost[k] * times - TINY); if (n > 0) out[k] = n; } return out; };

export function createBuild(G, N, land, { pay = null, give = null } = {}) {
  const { PIECES, WALLS, MACHINES, STORE, BELT, LIMIT, ITEMS } = N;
  const faces = new Map(), layers = new Map(), entries = new Map(), pieces = new Map(); let version = 1, links = {}, kept = new Map();
  G.undo ??= [];

  // ---- frames and faces ----
  const frame = (id) => G.frames.find((f) => f.id === id) ?? null, frameZ = (id) => frame(id)?.z ?? 0, topOf = (p) => frameZ(p.frame) + p.k;
  function show(key) { const l = layers.get(key); if (!l?.length) { layers.delete(key); faces.delete(key); } else faces.set(key, l.findLast((e) => OPENS[e.type]) ?? l[l.length - 1]); }
  function lay(p) {
    pieces.set(p.id, p); if (p.type === 'stairs') return; const e = { id: p.id, type: p.type, mat: p.mat, open: !!p.open }; entries.set(p.id, e);
    eachFace(p, (i, j, k) => { const key = faceKey(p.frame, p.dir, i, j, k), l = layers.get(key); if (l) l.push(e); else layers.set(key, [e]); show(key); });
  }
  function strip(p) {
    pieces.delete(p.id); entries.delete(p.id);
    eachFace(p, (i, j, k) => { const key = faceKey(p.frame, p.dir, i, j, k), l = layers.get(key), n = l ? l.findIndex((e) => e.id === p.id) : -1; if (n >= 0) l.splice(n, 1); show(key); });
  }
  const changed = () => { version++; kept = new Map(); }, keep = (key, make) => { let v = kept.get(key); if (v === undefined) kept.set(key, v = make()); return v; };   // worked out once for every state of the building
  const face = (f, dir, i, j, k) => faces.get(faceKey(f, dir, i, j, k)), wallAt = (f, dir, i, j, k) => { const e = face(f, dir, i, j, k); return e && !LIES[e.type] ? e : null; };
  for (const p of G.pieces) lay(p);

  // ---- the land under a rectangle: its lowest and highest point, and whether there is water on it ----
  function under4(x0, y0, x1, y1) {
    let lo = Infinity, hi = -Infinity, wet = false; const nx = Math.max(1, Math.ceil(x1 - x0)), ny = Math.max(1, Math.ceil(y1 - y0));
    for (let b = 0; b <= ny; b++) for (let a = 0; a <= nx; a++) {
      const x = x0 + (x1 - x0) * a / nx, y = y0 + (y1 - y0) * b / ny, h = land.height(x, y); if (h < lo) lo = h; if (h > hi) hi = h;
      if (!wet && !(a % 2) && !(b % 2)) { const w = land.water?.(x, y); if (w && !w.frozen && w.depth > 0.3) wet = true; }
    }
    return { lo, hi, wet, off: land.inside ? !(land.inside(x0, y0, 12) && land.inside(x1, y1, 12)) : false };
  }
  const rounded = (z) => Math.ceil(Math.round(z / 0.05 * 1e6) / 1e6) * 0.05, neat = (z) => Math.round(z * 1e4) / 1e4;

  // ---- what is in the way ----
  // The first thing inside a box of the map, in metres, or null. What only touches its sides isn't in it.
  function inBox(x0, y0, z0, x1, y1, z1, { but = null } = {}) {
    const e = EDGE, hit = (a0, b0, c0, a1, b1, c1) => a1 > x0 + e && a0 < x1 - e && b1 > y0 + e && b0 < y1 - e && c1 > z0 + e && c0 < z1 - e;
    for (const m of G.machines) if (hit(m.i, m.j, m.z, m.i + m.w, m.j + m.d, m.z + m.h)) return { kind: 'machine', id: m.id, name: (MACHINES[m.kind]?.name ?? 'machine').toLowerCase() };
    for (const s of G.stores) if (hit(s.i, s.j, s.z, s.i + s.w, s.j + s.d, s.z + s.h)) return { kind: 'store', id: s.id, name: STORE.name.toLowerCase() };
    for (const [q, name] of yard()) if (hit(q.i, q.j, q.z, q.i + q.w, q.j + q.d, q.z + q.h)) return { kind: name, id: 0, name };
    for (const p of G.pieces) {
      if (OPENS[p.type] || p.type === but) continue; const z = frameZ(p.frame), [i0, j0, k0, i1, j1, k1] = span(p);
      if (hit(i0, j0, p.type === 'foundation' ? -Infinity : z + k0, i1, j1, z + k1)) return { kind: 'piece', id: p.id, type: p.type, name: PIECES[p.type].name.toLowerCase() };
    }
    return null;
  }
  // The board and the crates at the station, while there are any
  const yard = () => { const out = []; if (G.board?.w) out.push([G.board, 'board']); if (G.yard?.w && Object.values(G.crates ?? {}).some((n) => n > 0)) out.push([G.yard, 'crates']); return out; };
  const inTheWay = (q) => (q ? `${q.type === 'stairs' ? 'stairs stand' : q.name === 'crates' ? 'the crates stand' : q.name === 'board' ? 'the board stands' : `${an(q.name)} stands`} in the way` : null);
  const free = (i, j, z, w, d, h) => !inBox(i, j, z, i + w, j + d, z + h);

  // What a thing at z + 1 would stand on
  function under(x, y, z) {
    let best = { z: land.height(x, y), on: 'land' };
    for (const p of G.pieces) if (p.type === 'foundation' || p.type === 'floor') { if (x < p.i || x >= p.i + p.w || y < p.j || y >= p.j + p.h) continue; const t = topOf(p); if (t <= z + 1 + 1e-6 && t >= best.z) best = { z: t, on: p.type, id: p.id, frame: p.frame, k: p.k }; }
    return best;
  }

  // ---- rays ----
  // How far down a foundation's sides go
  const footOf = (p) => keep(`foot${p.id}`, () => under4(p.i, p.j, p.i + p.w, p.j + p.h).lo - 1);
  function landRay(o, d, most) {                                       // steps no longer than the land can rise to meet it, then halving
    const flat = Math.hypot(d.x, d.y), close = Math.max(0, -d.z) + (d.z > 0 ? Math.max(0, 2 * flat - d.z) : 2 * flat); let t = 0, was = 0, g = o.z - land.height(o.x, o.y); if (g <= 0) return 0; if (close < 1e-6) return Infinity;
    while (t < most) {
      was = t; t = Math.min(most, t + clamp(g / close, 0.08, 4)); g = o.z + d.z * t - land.height(o.x + d.x * t, o.y + d.y * t);
      if (g <= 0) { for (let n = 0; n < 14; n++) { const m = (was + t) / 2; if (o.z + d.z * m > land.height(o.x + d.x * m, o.y + d.y * m)) was = m; else t = m; } return t; }
    }
    return Infinity;
  }
  // Is a wall or roof itself at this place, or an opening in it? Then the opening decides, also when the ray goes through it
  const mine = (p, x, y, k) => { if (OPENS[p.type]) return true; const [i0, j0, k0, i1, j1, k1] = span(p), e = face(p.frame, p.dir, clamp(Math.floor(x), i0, Math.max(i0, i1 - 1)), clamp(Math.floor(y), j0, Math.max(j0, j1 - 1)), clamp(Math.floor(k), k0, Math.max(k0, k1 - 1))); return !(e && OPENS[e.type]); };
  // (+) skip(piece): true for what the ray goes through, open doors for one
  function ray(from, dir, most = REACH_M, skip = null) {
    const o = vec(from), q = vec(dir), l = Math.hypot(q.x, q.y, q.z) || 1, d = { x: q.x / l, y: q.y / l, z: q.z / l }; let best = most, hit = null, n = null;
    const meet = (p, t, u, v, w) => { if (t > 1e-6 && (t < best || (t === best && OPENS[p.type]))) { best = t; hit = p; n = [u, v, w]; } };
    for (const p of G.pieces) {
      if (Math.abs(p.i - o.x) > best + 9 || Math.abs(p.j - o.y) > best + 9 || skip?.(p)) continue; const z = topOf(p);
      if (p.type === 'foundation') {                                   // a block down to the land
        const lo = [p.i, p.j, footOf(p)], hi = [p.i + p.w, p.j + p.h, z], a = [o.x, o.y, o.z], b = [d.x, d.y, d.z]; let t0 = -Infinity, t1 = Infinity, side = 0;
        for (let c = 0; c < 3; c++) { if (Math.abs(b[c]) < 1e-12) { if (a[c] < lo[c] || a[c] > hi[c]) t0 = Infinity; continue; } let s = (lo[c] - a[c]) / b[c], e = (hi[c] - a[c]) / b[c]; if (s > e) [s, e] = [e, s]; if (s > t0) { t0 = s; side = c; } if (e < t1) t1 = e; }
        if (t0 <= t1 && t0 > 0) meet(p, t0, side === 0 ? -Math.sign(b[0]) : 0, side === 1 ? -Math.sign(b[1]) : 0, side === 2 ? -Math.sign(b[2]) : 0);
      } else if (p.type === 'stairs') {                                // a slope of 45 degrees
        const c = p.dir === 'e' ? 1 : p.dir === 'w' ? -1 : 0, s = p.dir === 'n' ? 1 : p.dir === 's' ? -1 : 0, fx = p.dir === 'w' ? p.i + 1 : p.i, fy = p.dir === 's' ? p.j + 1 : p.j, along = d.x * c + d.y * s, drop = d.z - along; if (Math.abs(drop) < 1e-9) continue;
        const t = ((o.x - fx) * c + (o.y - fy) * s + z - o.z) / drop, x = o.x + d.x * t, y = o.y + d.y * t, [i0, j0, , i1, j1] = span(p); if (t > 0 && x >= i0 && x <= i1 && y >= j0 && y <= j1) meet(p, t, -c * Math.SQRT1_2, -s * Math.SQRT1_2, Math.SQRT1_2);
      } else if (p.dir === 'z') { if (!d.z) continue; const t = (z - o.z) / d.z, x = o.x + d.x * t, y = o.y + d.y * t; if (t > 0 && x >= p.i && x <= p.i + p.w && y >= p.j && y <= p.j + p.h && mine(p, x, y, p.k)) meet(p, t, 0, 0, d.z < 0 ? 1 : -1); }
      else if (p.dir === 'x') { if (!d.x) continue; const t = (p.i - o.x) / d.x, y = o.y + d.y * t, h = o.z + d.z * t; if (t > 0 && y >= p.j && y <= p.j + p.w && h >= z && h <= z + p.h && mine(p, p.i, y, p.k + h - z)) meet(p, t, d.x < 0 ? 1 : -1, 0, 0); }
      else { if (!d.y) continue; const t = (p.j - o.y) / d.y, x = o.x + d.x * t, h = o.z + d.z * t; if (t > 0 && x >= p.i && x <= p.i + p.w && h >= z && h <= z + p.h && mine(p, x, p.j, p.k + h - z)) meet(p, t, 0, d.y < 0 ? 1 : -1, 0); }
    }
    const t = landRay(o, d, best);
    if (t < best) { const x = o.x + d.x * t, y = o.y + d.y * t, e = 0.25, gx = (land.height(x + e, y) - land.height(x - e, y)) / (2 * e), gy = (land.height(x, y + e) - land.height(x, y - e)) / (2 * e), m = Math.hypot(gx, gy, 1); return { kind: 'land', id: null, x, y, z: o.z + d.z * t, dist: t, n: [-gx / m, -gy / m, 1 / m] }; }
    return hit ? { kind: 'piece', id: hit.id, type: hit.type, x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best, dist: best, n } : null;
  }

  // ---- boxes for the body: { x, y, z0, z1, hx, hy, heading } ----
  // A foundation joins its frame at whole metres, so its edge can be a metre above the land: up to there you climb it, on one or two
  // ledges along its open sides that nobody sees
  function ledges(p, z, out) {
    const lo = footOf(p), side = (u, v, i, j, x0, y0, x1, y1) => {
      if (face(p.frame, 'z', i, j, p.k)) return; const gap = z - under(i + 0.5 - u * 0.2, j + 0.5 - v * 0.2, z - 1.01).z; if (gap <= STEP_M - 0.02 || gap > CLIMB_M) return;
      for (let n = 1; z - gap < z - LEDGE_M * n - 0.02 && n < 4; n++) { const r = LEDGE_M * n * 0.85; out.push(box(x0 + Math.min(0, u) * r, y0 + Math.min(0, v) * r, lo, x1 + Math.max(0, u) * r, y1 + Math.max(0, v) * r, z - LEDGE_M * n)); }
    };
    for (let a = 0; a < p.w; a++) { side(0, -1, p.i + a, p.j - 1, p.i + a, p.j, p.i + a + 1, p.j); side(0, 1, p.i + a, p.j + p.h, p.i + a, p.j + p.h, p.i + a + 1, p.j + p.h); }
    for (let b = 0; b < p.h; b++) { side(-1, 0, p.i - 1, p.j + b, p.i, p.j + b, p.i, p.j + b + 1); side(1, 0, p.i + p.w, p.j + b, p.i + p.w, p.j + b, p.i + p.w, p.j + b + 1); }
  }
  const box = (x0, y0, z0, x1, y1, z1) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z0, z1, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2, heading: 90 });
  function boxesOf(p) {
    const z = topOf(p), out = [];
    if (p.type === 'foundation') { out.push(box(p.i, p.j, footOf(p), p.i + p.w, p.j + p.h, z)); ledges(p, z, out); }
    else if (p.type === 'floor') out.push(box(p.i, p.j, z - 0.18, p.i + p.w, p.j + p.h, z));      // a little thinner than it looks: 2 m under it is room enough to stand
    else if (p.type === 'roof') out.push(box(p.i, p.j, z, p.i + p.w, p.j + p.h, z + THICK_M));     // a roof lies on its walls
    else if (p.type === 'wall') for (const c of cut(p.w, p.h, (u, v) => { const e = p.dir === 'x' ? face(p.frame, 'x', p.i, p.j + u, p.k + v) : face(p.frame, 'y', p.i + u, p.j, p.k + v); return !(e && DOORS[e.type]); })) {
      const X = p.dir === 'x', turn = (u, v) => (X ? ends(p.frame, p.k + v, p.i, p.j + u) : ends(p.frame, p.k + v, p.i + u, p.j)), a = c.u - (c.u === 0 && turn(0, c.v) ? HALF : 0), b = c.u + c.w + (c.u + c.w === p.w && turn(p.w, c.v) ? HALF : 0);   // corners are filled
      out.push(X ? box(p.i - HALF, p.j + a, z + c.v, p.i + HALF, p.j + b, z + c.v + c.h) : box(p.i + a, p.j - HALF, z + c.v, p.i + b, p.j + HALF, z + c.v + c.h));
    }
    else if (DOORS[p.type] && !p.open) out.push(p.dir === 'x' ? box(p.i - HALF / 2, p.j, z, p.i + HALF / 2, p.j + p.w, z + p.h) : box(p.i, p.j - HALF / 2, z, p.i + p.w, p.j + HALF / 2, z + p.h));
    else if (p.type === 'stairs') for (let n = 0; n < p.h / RISE; n++) {
      const a = n * RISE, b = a + RISE, t = z + b, z0 = Math.max(z, t - 0.5);                        // planks, so that you can walk under the high end
      out.push(p.dir === 'n' ? box(p.i, p.j + a, z0, p.i + p.w, p.j + b, t) : p.dir === 's' ? box(p.i, p.j + 1 - b, z0, p.i + p.w, p.j + 1 - a, t) : p.dir === 'e' ? box(p.i + a, p.j, z0, p.i + b, p.j + p.w, t) : box(p.i + 1 - b, p.j, z0, p.i + 1 - a, p.j + p.w, t));
    }
    return out;                                                       // vents have a grille: the wall and the roof behind them stay whole
  }
  function solids(x, y, reach, list = []) {
    for (const p of G.pieces) {
      const [i0, j0, , i1, j1] = span(p); if (i0 > x + reach || i1 < x - reach || j0 > y + reach || j1 < y - reach) continue;
      for (const b of keep(`box${p.id}`, () => boxesOf(p))) if (Math.abs(b.x - x) <= reach + b.hx && Math.abs(b.y - y) <= reach + b.hy) list.push(b);
    }
    return list;
  }

  // ---- (+) corners to aim at: where floors, walls or wall tops end or turn. For the tool ----
  const has = (f, k) => (i, j) => !!face(f, 'z', i, j, k);
  const turns = (a, b, c, d) => { const n = a + b + c + d; return n === 1 || n === 3 || (n === 2 && a === d); };                // of the four squares round a point: a corner of the outline?
  const ends = (f, k, x, y) => { const n = +!!wallAt(f, 'y', x, y, k), s = +!!wallAt(f, 'y', x - 1, y, k), e = +!!wallAt(f, 'x', x, y, k), w = +!!wallAt(f, 'x', x, y - 1, k); return n + s + e + w > 0 && !(n && s && !e && !w) && !(e && w && !n && !s); };
  const wallEnds = (p) => (p.dir === 'x' ? [[p.i, p.j], [p.i, p.j + p.w]] : [[p.i, p.j], [p.i + p.w, p.j]]);
  function levels() {                                                  // every height with something to build on: [{ frame, k, z }]
    return keep('levels', () => { const seen = new Map(); for (const p of G.pieces) if (LIES[p.type]) seen.set(`${p.frame} ${p.k}`, { frame: p.frame, k: p.k, z: topOf(p) }); return [...seen.values()]; });
  }
  function tops() {                                                    // every height at which a wall ends
    return keep('tops', () => { const seen = new Map(); for (const p of G.pieces) if (p.type === 'wall') { const k = p.k + p.h, key = `${p.frame} ${k}`; if (!seen.has(key) && open(p, k)) seen.set(key, { frame: p.frame, k, z: frameZ(p.frame) + k }); } return [...seen.values()]; });
  }
  const open = (p, k) => { for (let a = 0; a < p.w; a++) if (!(p.dir === 'x' ? wallAt(p.frame, 'x', p.i, p.j + a, k) : wallAt(p.frame, 'y', p.i + a, p.j, k))) return true; return false; };
  function corners(f, k) {
    return keep(`corners${f} ${k}`, () => {
      const on = has(f, k), out = new Map(), put = (x, y) => out.set(`${x},${y}`, [x, y]);
      for (const p of G.pieces) { if (p.frame !== f) continue; if (LIES[p.type] && p.k === k) for (const [x, y] of [[p.i, p.j], [p.i + p.w, p.j], [p.i, p.j + p.h], [p.i + p.w, p.j + p.h]]) { if (turns(+on(x - 1, y - 1), +on(x, y - 1), +on(x - 1, y), +on(x, y))) put(x, y); } else if (p.type === 'wall' && p.k === k) for (const [x, y] of wallEnds(p)) if (ends(f, k, x, y)) put(x, y); }
      return [...out.values()];
    });
  }
  function topCorners(f, k) {                                          // of the walls that end at this height, and of the roof on them
    return keep(`tops${f} ${k}`, () => {
      const out = new Map(), put = (x, y) => out.set(`${x},${y}`, [x, y]), on = (i, j) => !!face(f, 'z', i, j, k);
      for (const p of G.pieces) { if (p.frame !== f) continue; if (p.type === 'wall' && p.k + p.h >= k && p.k < k) { for (const [x, y] of wallEnds(p)) if (ends(f, k - 1, x, y)) put(x, y); } else if ((p.type === 'roof' || p.type === 'floor') && p.k === k) for (const [x, y] of [[p.i, p.j], [p.i + p.w, p.j], [p.i, p.j + p.h], [p.i + p.w, p.j + p.h]]) if (turns(+on(x - 1, y - 1), +on(x, y - 1), +on(x - 1, y), +on(x, y))) put(x, y); }
      return [...out.values()];
    });
  }
  // The storey a wall's cell belongs to: down from it to the first floor on your side of the wall (n: the way it faces you); from
  // outside, where there is none, to the first floor behind it; else to the foot of the wall
  function footLevel(f, dir, i, j, k, n = null) {
    const front = !n || (dir === 'x' ? n[0] : n[1]) > 0, at = (near, q) => face(f, 'z', dir === 'x' && !near ? i - 1 : i, dir === 'y' && !near ? j - 1 : j, q), floor = (e) => e?.type === 'foundation' || e?.type === 'floor';
    let foot = k; while (wallAt(f, dir, i, j, foot - 1)) foot--;
    if (n) for (let q = k; q >= foot; q--) if (at(front, q)) return q;
    for (let q = k; q >= foot; q--) if (floor(at(!front, q)) || (!n && floor(at(front, q)))) return q;
    return foot;
  }
  const topLevel = (f, dir, i, j, k) => { while (wallAt(f, dir, i, j, k + 1)) k++; return k + 1; };
  // The nearest wall to a place, at most this far off it: { p, dir, i, j, k, d }, the cell of it
  function wallNear(a, most = 0.6) {
    let best = null, least = most;
    for (const p of G.pieces) {
      if (p.type !== 'wall') continue; const z = topOf(p), X = p.dir === 'x', off = Math.abs(X ? a.x - p.i : a.y - p.j), u = X ? a.y - p.j : a.x - p.i, v = a.z - z, over = Math.max(0, -u, u - p.w), up = Math.max(0, -v, v - p.h), d = Math.hypot(off, over, up);
      if (d < least - 1e-9) { least = d; const cu = clamp(Math.floor(u), 0, p.w - 1), cv = clamp(Math.floor(v), 0, p.h - 1); best = { p, frame: p.frame, dir: p.dir, i: X ? p.i : p.i + cu, j: X ? p.j + cu : p.j, k: p.k + cv, d }; }
    }
    return best;
  }
  // The squares that walls shut in at one height, from one square on; null when they are open to the outside
  function shutIn(f, k, i, j) {
    return keep(`shut${f} ${k} ${i} ${j}`, () => {
      const seen = new Set([`${i},${j}`]), list = [[i, j]];
      for (let n = 0; n < list.length; n++) { if (n > 2500) return null; const [a, b] = list[n]; for (const [c, d, dir, x, y] of [[a - 1, b, 'x', a, b], [a + 1, b, 'x', a + 1, b], [a, b - 1, 'y', a, b], [a, b + 1, 'y', a, b + 1]]) { const key = `${c},${d}`; if (!wallAt(f, dir, x, y, k) && !seen.has(key)) { seen.add(key); list.push([c, d]); } } }
      return { seen, list };
    });
  }

  // ---- plans ----
  const none = () => ({ frame: null, d: Infinity });
  function frameNear(x0, y0, x1, y1, most = JOIN_M) {
    let best = none(); for (const p of G.pieces) { const [i0, j0, , i1, j1] = span(p), d = Math.hypot(Math.max(0, i0 - x1, x0 - i1), Math.max(0, j0 - y1, y0 - j1)); if (d <= most && d < best.d) best = { frame: frame(p.frame), d }; }
    return best.frame;
  }
  const costOf = (p) => p.type === 'foundation' ? price(PIECES.foundation.cost, p.w * p.h / 16) : p.type === 'stairs' ? price(PIECES.stairs.cost, p.h) : OPENS[p.type] ? price(PIECES[p.type].cost) : price(WALLS[p.mat].cost, p.w * p.h);
  const make = (type, mat, f, dir, i, j, k, w, h) => { const p = { type, mat, frame: f.id, dir, i: i + 0, j: j + 0, k: k + 0, w, h, open: false }; p.paid = costOf(p); return p; };
  const stands = (me, x0, y0, x1, y1) => me && me.x > x0 - 0.3 && me.x < x1 + 0.3 && me.y > y0 - 0.3 && me.y < y1 + 0.3;
  const fresh = (z) => ({ id: G.next, z: neat(z), fresh: true });

  function planFoundation(P, a, b, o) {
    const ax = Math.round(a.x), ay = Math.round(a.y), bx = Math.round(b.x), by = Math.round(b.y), long = (d) => Math.max(1, Math.round(Math.abs(d) / 4)) * 4, w = long(bx - ax), h = long(by - ay);
    const i = (Math.sign(bx - ax) || o.side?.[0] || 1) > 0 ? ax : ax - w, j = (Math.sign(by - ay) || o.side?.[1] || 1) > 0 ? ay : ay - h, L = under4(i, j, i + w, j + h), near = frameNear(i, j, i + w, j + h), up = o.lift ?? 0; let f, k = 0;
    P.size = [w, h, 0]; P.x = i + w / 2; P.y = j + h / 2;
    if (near) {                                                        // beside a foundation it takes its height, else the lowest that clears the land
      f = near; let beside = null; for (const p of G.pieces) if (p.type === 'foundation' && p.frame === f.id && p.i <= i + w && p.i + p.w >= i && p.j <= j + h && p.j + p.h >= j && !((p.i === i + w || p.i + p.w === i) && (p.j === j + h || p.j + p.h === j))) beside = Math.max(beside ?? -Infinity, p.k);
      k = (beside ?? Math.ceil(neat(L.hi + CLEAR_M - f.z))) + up;
    } else f = fresh(rounded(L.hi + OVER_M) + up);
    P.frame = f; const z = f.z + k, mine = new Set(), held = new Set(); let clash = null;
    for (const p of G.pieces) if (p.type === 'foundation' && p.i < i + w && p.i + p.w > i && p.j < j + h && p.j + p.h > j) for (let b = 0; b < p.h; b++) for (let a = 0; a < p.w; a++) { const key = `${p.i + a},${p.j + b}`; if (p.frame === f.id && p.k === k) mine.add(key); else held.add(key); }
    P.pieces = cut(w, h, (u, v) => { const key = `${i + u},${j + v}`, e = face(f.id, 'z', i + u, j + v, k); if (held.has(key)) clash = 'a foundation stands in the way'; else if (e && e.type !== 'foundation') clash = `${an(e.type.replace('_', ' '))} is there already`; return !mine.has(key); }).map((c) => make('foundation', 'timber', f, 'z', i + c.u, j + c.v, k, c.w, c.h));
    if (L.off) return 'the map ends here'; if (L.wet) return 'there is water here'; if (!P.pieces.length) return 'a foundation is there already'; if (clash) return clash;
    if (z < L.hi - 1e-6) return 'the land is too high here'; if (L.hi - L.lo > SKIRT_M - 2) return 'too steep here'; if (z - L.lo > SKIRT_M) return 'too high above the land';
    for (const p of P.pieces) { const q = inBox(p.i, p.j, L.lo - 1, p.i + p.w, p.j + p.h, z, { but: 'foundation' }); if (q) return inTheWay(q); }
    if (stands(o.me, i, j, i + w, j + h) && z > o.me.z + STEP_M - 0.02 && L.lo < z - STEP_M) return 'you stand in the way';
    return null;
  }
  // Where a wall begins: on the foundation or floor that touches this corner of the grid, or null for the bare land
  function baseAt(x, y, z) {
    let best = null; for (const p of G.pieces) if (LIES[p.type] && x >= p.i && x <= p.i + p.w && y >= p.j && y <= p.j + p.h) { const t = topOf(p); if (t <= z + 0.6 && (!best || t > best.z)) best = { frame: p.frame, k: p.k, z: t }; }
    return best;
  }
  function planWall(P, a, b, o) {
    const ax = Math.round(a.x), ay = Math.round(a.y), H = Math.max(1, Math.round(o.height ?? 4)), mat = o.mat ?? 'timber'; let bx = Math.round(b.x), by = Math.round(b.y), dx = Math.abs(bx - ax), dy = Math.abs(by - ay);
    if (!dx && !dy) {                                                  // nothing drawn yet: the first metre of it, the way you look if there is a floor for it
      const [u, v] = o.side ?? [1, 1], on = o.on ?? baseAt(ax, ay, a.z ?? Infinity), ways = o.along === 'y' ? [[0, v], [u, 0], [0, -v], [-u, 0]] : [[u, 0], [0, v], [-u, 0], [0, -v]], floor = (x, y) => !!face(on.frame, 'z', x, y, on.k);
      const [p, q] = (on && ways.find(([p, q]) => { const x = Math.min(ax, ax + p), y = Math.min(ay, ay + q); return p ? floor(x, y) || floor(x, y - 1) : floor(x, y) || floor(x - 1, y); })) || ways[0]; bx = ax + p; by = ay + q;
    }
    else if (Math.min(dx, dy) <= 1 || Math.min(dx, dy) * 8 < Math.max(dx, dy)) { if (dx >= dy) by = ay; else bx = ax; }                                 // nearly straight is straight
    const i0 = Math.min(ax, bx), i1 = Math.max(ax, bx), j0 = Math.min(ay, by), j1 = Math.max(ay, by), w = i1 - i0, d = j1 - j0, runs = [];
    if (w) { runs.push(['y', i0, j0, w]); if (d) runs.push(['y', i0, j1, w]); } if (d) { runs.push(['x', i0, j0, d]); if (w) runs.push(['x', i1, j0, d]); }
    P.size = [w, d, H]; P.x = (i0 + i1) / 2; P.y = (j0 + j1) / 2; const base = o.on ?? baseAt(ax, ay, a.z ?? Infinity); let f, k;
    if (base) { f = frame(base.frame); k = base.k; if (!f) return 'nothing to stand on here'; } else {
      let lo = Infinity, hi = -Infinity, wet = false; for (const [dir, i, j, n] of runs) { const L = dir === 'y' ? under4(i, j, i + n, j) : under4(i, j, i, j + n); lo = Math.min(lo, L.lo); hi = Math.max(hi, L.hi); wet ||= L.wet || L.off; }
      const near = frameNear(i0, j0, i1, j1); f = near ?? fresh(rounded(hi + OVER_M)); k = near ? Math.ceil(neat(hi - 0.1 - near.z)) + 0 : 0; P.frame = f; if (wet) return 'there is water here'; if (hi - lo > LEVEL_M) return 'too steep here';
    }
    P.frame = f; const z = f.z + k; let stood = true;
    const held = (dir, i, j) => !!(face(f.id, 'z', i, j, k) || (dir === 'x' ? face(f.id, 'z', i - 1, j, k) : face(f.id, 'z', i, j - 1, k)) || wallAt(f.id, dir, i, j, k - 1)) || Math.abs(z - 0.45 - land.height(dir === 'x' ? i : i + 0.5, dir === 'x' ? j + 0.5 : j)) < HANG_M - 0.4;
    for (const [dir, i, j, n] of runs) {
      const at = (u, v) => { const e = dir === 'y' ? face(f.id, 'y', i + u, j, k + v) : face(f.id, 'x', i, j + u, k + v); return e && !(old.size && replaced(dir === 'y' ? [i + u, j, k + v] : [i, j + u, k + v], f, dir, old)); }, old = others('wall', mat, f, dir, i, j, k, dir === 'y' ? i + n : i, dir === 'y' ? j : j + n, k + H); for (const id of old) P.swap.push(id);
      for (let u = 0; u < n && stood; u++) if (!at(u, 0) && !(dir === 'y' ? held('y', i + u, j) : held('x', i, j + u))) stood = false;
      for (const c of cut(n, H, (u, v) => !at(u, v))) P.pieces.push(dir === 'y' ? make('wall', mat, f, 'y', i + c.u, j, k + c.v, c.w, c.h) : make('wall', mat, f, 'x', i, j + c.u, k + c.v, c.w, c.h));
    }
    if (!P.pieces.length) return 'a wall stands there already'; if (!stood) return 'nothing to stand on here';
    for (const p of P.pieces) { const [a0, b0, c0, a1, b1, c1] = span(p), t = 0.1, q = blocks(a0 - (p.dir === 'x' ? t : 0), b0 - (p.dir === 'y' ? t : 0), f.z + c0, a1 + (p.dir === 'x' ? t : 0), b1 + (p.dir === 'y' ? t : 0), f.z + c1, p); if (q) return q; }
    return null;
  }
  // Pieces of the same kind but another material that lie wholly inside what is drawn: they are taken out for the new ones
  function others(type, mat, f, dir, i0, j0, k0, i1, j1, k1) {
    const out = new Set(); for (const p of G.pieces) { if (p.type !== type || p.mat === mat || p.frame !== f.id || p.dir !== dir) continue; const [a0, b0, c0, a1, b1, c1] = span(p); if (a0 >= i0 && a1 <= i1 && b0 >= j0 && b1 <= j1 && c0 >= k0 && c1 <= k1) out.add(p.id); }
    return out;
  }
  const replaced = ([i, j, k], f, dir, old) => (layers.get(faceKey(f.id, dir, i, j, k)) ?? []).some((e) => old.has(e.id));
  // A thin new piece against machines, stores and stairs, against floors it would cut, and against other buildings
  function blocks(x0, y0, z0, x1, y1, z1, me) {
    const e = 0.12, hit = (a0, b0, c0, a1, b1, c1) => a1 > x0 + e && a0 < x1 - e && b1 > y0 + e && b0 < y1 - e && c1 > z0 + 0.05 && c0 < z1 - 0.05;
    for (const m of G.machines) if (hit(m.i, m.j, m.z, m.i + m.w, m.j + m.d, m.z + m.h)) return `${an((MACHINES[m.kind]?.name ?? 'machine').toLowerCase())} stands in the way`;
    for (const s of G.stores) if (hit(s.i, s.j, s.z, s.i + s.w, s.j + s.d, s.z + s.h)) return `a ${STORE.name.toLowerCase()} stands in the way`;
    for (const [q, name] of yard()) if (hit(q.i, q.j, q.z, q.i + q.w, q.j + q.d, q.z + q.h)) return inTheWay({ name });
    for (const p of G.pieces) {
      if (OPENS[p.type]) continue; const z = frameZ(p.frame), [i0, j0, k0, i1, j1, k1] = span(p);
      if (p.type === 'stairs' ? hit(i0, j0, z + k0, i1, j1, z + k1) : p.frame !== me.frame ? hit(i0 - 0.1, j0 - 0.1, p.type === 'foundation' ? -Infinity : z + k0 - 0.1, i1 + 0.1, j1 + 0.1, z + k1) : p.type === 'foundation' && hit(i0, j0, -Infinity, i1, j1, z + k1)) return p.type === 'stairs' ? 'stairs stand in the way' : `${an(PIECES[p.type].name.toLowerCase())} stands in the way`;
    }
    return null;
  }
  // A roof or a floor: on the walls at its corner, or at the height given
  function planLid(P, a, b, o) {
    const type = P.tool, mat = o.mat ?? 'timber', ax = Math.round(a.x), ay = Math.round(a.y), bx = Math.round(b.x), by = Math.round(b.y); let f, k;
    if (o.on) { f = frame(o.on.frame); k = o.on.k; } else {
      const w = wallNear(a, 1.2); if (w) { f = frame(w.frame); k = topLevel(w.frame, w.dir, w.i, w.j, w.k); } else { const g = frameNear(ax, ay, ax, ay, 4); if (g) { f = g; k = Math.round((a.z ?? g.z) - g.z); } } if (k !== undefined) k += o.lift ?? 0;
    }
    if (!f) return `${an(type)} lies on walls`; P.frame = f;
    let i0 = Math.min(ax, bx), i1 = Math.max(ax, bx), j0 = Math.min(ay, by), j1 = Math.max(ay, by), only = null;
    if (i1 - i0 < 1 || j1 - j0 < 1) {                                  // drawn along one wall, or not drawn at all: it covers what the walls shut in there
      const tries = i1 - i0 < 1 && j1 - j0 < 1 ? [[i0, j0], [i0 - 1, j0], [i0, j0 - 1], [i0 - 1, j0 - 1]] : i1 - i0 < 1 ? [[i0, (j0 + j1) >> 1], [i0 - 1, (j0 + j1) >> 1]] : [[(i0 + i1) >> 1, j0], [(i0 + i1) >> 1, j0 - 1]];
      for (const [i, j] of tries) { const s = shutIn(f.id, k - 1, i, j); if (!s) continue; const is = s.list.map((c) => c[0]), js = s.list.map((c) => c[1]), all = i1 - i0 < 1 && j1 - j0 < 1; if (all || i1 - i0 < 1) { i0 = Math.min(...is); i1 = Math.max(...is) + 1; } if (all || j1 - j0 < 1) { j0 = Math.min(...js); j1 = Math.max(...js) + 1; } only = s.seen; break; }
      if (!only) { if (i1 - i0 < 1) { if ((o.side?.[0] ?? 1) > 0) i1++; else i0--; } if (j1 - j0 < 1) { if ((o.side?.[1] ?? 1) > 0) j1++; else j0--; } }
    }
    const w = i1 - i0, h = j1 - j0, z = f.z + k; P.size = [w, h, 0]; P.x = (i0 + i1) / 2; P.y = (j0 + j1) / 2;
    const old = others(type, mat, f, 'z', i0, j0, k, i1, j1, k); if (only) for (const id of old) { const q = pieces.get(id); eachFace(q, (i, j) => { if (!only.has(`${i},${j}`)) old.delete(id); }); } P.swap = [...old];
    P.pieces = cut(w, h, (u, v) => (!face(f.id, 'z', i0 + u, j0 + v, k) || replaced([i0 + u, j0 + v, k], f, 'z', old)) && (!only || only.has(`${i0 + u},${j0 + v}`))).map((c) => make(type, mat, f, 'z', i0 + c.u, j0 + c.v, k, c.w, c.h));
    if (!P.pieces.length) return `${an((face(f.id, 'z', i0, j0, k)?.type ?? type).replace('_', ' '))} is there already`; const L = under4(i0, j0, i1, j1); if (z < L.hi) return 'the land is too high here';
    for (const p of P.pieces) { const q = blocks(p.i, p.j, z - 0.04, p.i + p.w, p.j + p.h, z + 0.04, p); if (q) return q; }
    if (o.me && stands(o.me, i0, j0, i1, j1) && z > o.me.z + STEP_M && z < o.me.z + 1.85) return 'you stand in the way';
    return null;
  }

  function planOpening(P, a, b, o) {
    const type = P.tool, Q = PIECES[type];
    if (type === 'roof_vent') {
      const w = (o.turn ?? 0) % 2 ? Q.h : Q.w, h = (o.turn ?? 0) % 2 ? Q.w : Q.h; let best = null, off = 1.2;
      for (const p of G.pieces) if (p.type === 'roof' || p.type === 'floor') { const e = Math.max(Math.abs(topOf(p) - a.z), p.i - a.x, a.x - p.i - p.w, p.j - a.y, a.y - p.j - p.h, 0); if (e < off) { off = e; best = p; } }
      if (!best) return 'a roof vent goes into a roof'; const f = frame(best.frame), k = best.k, i = Math.round(a.x - w / 2), j = Math.round(a.y - h / 2), on = (u, v) => { const e = face(f.id, 'z', u, v, k); return e?.type === 'roof' || e?.type === 'floor'; }; P.frame = f; P.size = [w, h, 0];
      for (const [u, v] of ASIDE) { let ok = true; for (let c = 0; c < w * h && ok; c++) ok = on(i + u + (c % w), j + v + ((c / w) | 0)); if (ok) { P.pieces = [make(type, 'timber', f, 'z', i + u, j + v, k, w, h)]; P.x = i + u + w / 2; P.y = j + v + h / 2; return null; } }
      P.pieces = [make(type, 'timber', f, 'z', i, j, k, w, h)]; P.x = i + w / 2; P.y = j + h / 2; return face(f.id, 'z', i, j, k)?.type === type ? 'a roof vent is there already' : 'not enough roof here';
    }
    const at = wallNear(a, 0.6); if (!at) return `${an(Q.name.toLowerCase())} goes into a wall`;
    const f = frame(at.frame), X = at.dir === 'x', plane = X ? at.i : at.j, u0 = Q.w === 1 ? (X ? at.j : at.i) : Math.round((X ? a.y : a.x) - Q.w / 2), k = DOORS[type] ? footLevel(at.frame, at.dir, at.i, at.j, at.k, a.n) : at.k; P.frame = f; P.size = [Q.w, 0, Q.h];
    const put = (u) => { P.pieces = [X ? make(type, 'timber', f, 'x', plane, u, k, Q.w, Q.h) : make(type, 'timber', f, 'y', u, plane, k, Q.w, Q.h)]; P.x = X ? plane : u + Q.w / 2; P.y = X ? u + Q.w / 2 : plane; }, cell = (u, v) => (X ? face(f.id, 'x', plane, u, k + v) : face(f.id, 'y', u, plane, k + v));
    const taken = face(f.id, at.dir, at.i, at.j, at.k)?.type !== 'wall'; if (!taken) for (let n = 0; n <= 2 * Q.w - 2; n++) { const u = u0 + (n % 2 ? 1 : -1) * Math.ceil(n / 2); let ok = true; for (let c = 0; c < Q.w * Q.h && ok; c++) ok = cell(u + (c % Q.w), (c / Q.w) | 0)?.type === 'wall'; if (ok) { put(u); return null; } }
    put(u0); let other = taken ? face(f.id, at.dir, at.i, at.j, at.k)?.type ?? null : null; for (let c = 0; c < Q.w * Q.h && !other; c++) { const e = cell(u0 + (c % Q.w), (c / Q.w) | 0); if (e && OPENS[e.type]) other = e.type; }
    return other ? `${an(PIECES[other].name.toLowerCase())} is there already` : `${an(Q.name.toLowerCase())} needs ${Q.w} × ${Q.h} m of wall`;
  }
  const ASIDE = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];

  function planStairs(P, a, b, o) {
    const dir = WAYS[(((o.turn ?? 0) % 4) + 4) % 4], ns = dir === 'n' || dir === 's', w = PIECES.stairs.w, i = ns ? Math.round(a.x - w / 2) : Math.floor(a.x), j = ns ? Math.floor(a.y) : Math.round(a.y - w / 2), s = under(i + 0.5, j + 0.5, a.z - 0.6), up = dir === 'n' || dir === 'e' ? 1 : -1; let f, k;
    if (s.on !== 'land') { f = frame(s.frame); k = s.k; } else { f = frameNear(i, j, i + w, j + w, 12); if (!f) return 'stairs lead up to a floor'; k = Math.floor(neat(s.z + 0.3 - f.z)); }
    let H = 0; for (let h = 1; h <= 8 && !H; h++) { let on = true; for (let c = 0; c < w && on; c++) on = ns ? has(f.id, k + h)(i + c, j + up * h) : has(f.id, k + h)(i + up * h, j + c); if (on) H = h; }   // up to the first floor that begins where they end
    if (!H || o.height) H = clamp(Math.round(o.height ?? 4), 1, 8); P.frame = f; const p = make('stairs', 'timber', f, dir, i, j, k, w, H), [i0, j0, k0, i1, j1] = span(p); P.pieces = [p]; P.size = [ns ? w : H, ns ? H : w, H]; P.x = (i0 + i1) / 2; P.y = (j0 + j1) / 2;
    if (f.z + k > s.z + 0.35) return 'nothing to stand on here';
    for (let n = 0; n < H; n++) for (let c = 0; c < w; c++) {           // each metre of the way up, with room for a head above it
      const x = ns ? i + c : i + up * n, y = ns ? j + up * n : j + c, z = f.z + k + n; if (land.height(x + 0.5, y + 0.5) > z + 1) return 'the land is too high here'; const q = inBox(x, y, z, x + 1, y + 1, z + 2.6, { but: 'foundation' }); if (q) return inTheWay(q);
    }
    for (const q of G.pieces) if (q.type === 'foundation' && q.i < i1 && q.i + q.w > i0 && q.j < j1 && q.j + q.h > j0 && topOf(q) > f.z + k0 + EDGE) return 'a foundation stands in the way';
    return null;
  }

  // What a w x d footprint would stand on: { z } or { why }
  function standing(i, j, w, d, z) {
    let on = 0, off = 0, top = null; for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) { const s = under(i + a + 0.5, j + b + 0.5, z); if (s.on === 'land') off++; else { on++; if (top === null) top = s.z; else if (Math.abs(top - s.z) > 1e-6) return { why: 'the floor is not level here' }; } }
    if (on && off) return { why: 'half of it would stand on nothing' }; if (on) return { z: top }; const L = under4(i, j, i + w, j + d);
    return L.off ? { why: 'the map ends here' } : L.wet ? { why: 'there is water here' } : L.hi - L.lo > LEVEL_M ? { why: 'too steep here' } : { z: neat(L.hi) };
  }
  // A machine or a store: beside what is in the way, if there is room within two metres
  function planThing(P, a, b, o) {
    const store = P.tool === 'store', M = store ? STORE : MACHINES[P.tool], turn = (((o.turn ?? 0) % 4) + 4) % 4, w = M.size[turn % 2 ? 1 : 0], d = M.size[turn % 2 ? 0 : 1], h = M.size[2], i0 = Math.round(a.x - w / 2), j0 = Math.round(a.y - d / 2), z0 = a.z ?? land.height(a.x, a.y);
    const tryAt = (i, j) => { const s = standing(i, j, w, d, z0 - 0.4); if (s.why) return s; const q = inBox(i, j, s.z, i + w, j + d, s.z + h); return q ? { z: s.z, why: q.type === 'roof' || q.type === 'floor' ? `the ${q.name} is too low here` : inTheWay(q) } : stands(o.me, i, j, i + w, j + d) && o.me.z < s.z + h && o.me.z > s.z - 1.5 ? { z: s.z, why: 'you stand in the way' } : s; };
    let i = i0, j = j0, s = tryAt(i, j); if (s.why && o.nudge !== false) for (const [u, v] of NUDGE) { const q = tryAt(i0 + u, j0 + v); if (!q.why) { s = q; i = i0 + u; j = j0 + v; break; } }
    const it = { i, j, z: s.z ?? neat(land.height(i + w / 2, j + d / 2)), turn, w, d, h }; if (store) P.store = it; else P.machine = { kind: P.tool, ...it }; P.size = [w, d, h]; P.x = i + w / 2; P.y = j + d / 2; P.crate = !store && (G.crates?.[P.tool] ?? 0) > 0; P.cost = P.crate ? {} : { ...M.cost };
    if (!s.why && !store && G.machines.length >= LIMIT.machines) return 'there are too many machines'; return s.why ?? null;
  }
  const NUDGE = []; for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) if (u || v) NUDGE.push([u, v]); NUDGE.sort((p, q) => p[0] * p[0] + p[1] * p[1] - q[0] * q[0] - q[1] * q[1]);

  // ---- belts ----
  const STEEP = Math.tan(BELT.slope_deg * Math.PI / 180), FAR_M = 1000;
  const steep = (x, y) => { const s = land.slope?.(x, y); if (s) return s.tan; const e = 2, gx = (land.height(x + e, y) - land.height(x - e, y)) / (2 * e), gy = (land.height(x, y + e) - land.height(x, y - e)) / (2 * e); return Math.hypot(gx, gy); };
  const shut = (x, y) => { const g = land.ground?.(x, y); return g === 2 || g === 3 || steep(x, y) > STEEP; };
  function clearRun(x0, y0, x1, y1, bad) { const l = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(l / 2); for (let q = 1; q < n; q++) if (bad(x0 + (x1 - x0) * q / n, y0 + (y1 - y0) * q / n)) return false; return true; }
  // The way of a belt from a heap to a store: straight, or bent round what is too steep, on a grid of 4 m; null when there is none.
  // Where the heap itself lies on steep ground it begins beside it, as near as it can: a belt takes from a heap up to BELT.ends_m off.
  // Where steep ground can't be avoided it may cross it slantwise (steps), climbing no more than its 20 degrees itself, give or take a grid step.
  function route(x0, y0, x1, y1, slant = false) {
    const c = 4, wide = Math.max(60, Math.hypot(x1 - x0, y1 - y0) * 0.4), i0 = Math.floor((Math.min(x0, x1) - wide) / c), j0 = Math.floor((Math.min(y0, y1) - wide) / c), W = Math.ceil((Math.max(x0, x1) + wide) / c) - i0 + 1, H = Math.ceil((Math.max(y0, y1) + wide) / c) - j0 + 1; if (W * H > 150000) return null;   // never so within FAR_M
    const state = new Uint8Array(W * H), high = new Float32Array(W * H).fill(NaN), px = (n) => (i0 + (n % W)) * c, py = (n) => (j0 + ((n / W) | 0)) * c, near = (x, y) => Math.min(Math.hypot(x - x0, y - y0), Math.hypot(x - x1, y - y1)) < 7, z = (n) => { let h = high[n]; if (h !== h) h = high[n] = level(px(n), py(n)); return h; };
    const bad = (x, y) => !near(x, y) && (slant ? off(x, y) : shut(x, y)), closed = (n) => { if (!state[n]) state[n] = bad(px(n), py(n)) ? 2 : slant && steep(px(n), py(n)) > STEEP ? 3 : 1; return state[n] === 2; };
    const clear = (ax, ay, bx, by) => clearRun(ax, ay, bx, by, bad) && (!slant || gentle(ax, ay, bx, by, near)); if (clear(x0, y0, x1, y1)) return [[x0, y0], [x1, y1]];
    const node = (x, y) => (Math.round(y / c) - j0) * W + Math.round(x / c) - i0, s = node(x0, y0), e = node(x1, y1), cost = new Float64Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1), heap = [], ex = px(e), ey = py(e), far = (n) => Math.hypot(px(n) - ex, py(n) - ey);
    const add = (v, n) => { let k = heap.push([v, n]) - 1; while (k) { const q = (k - 1) >> 1; if (heap[q][0] <= heap[k][0]) break; [heap[q], heap[k]] = [heap[k], heap[q]]; k = q; } }, take = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; for (let k = 0; ;) { let m = k; const a = 2 * k + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (a + 1 < heap.length && heap[a + 1][0] < heap[m][0]) m = a + 1; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return t; };
    const begin = (n, v) => { if (v < cost[n]) { cost[n] = v; add(v + far(n), n); } }, r = Math.floor((BELT.ends_m - 1) / c); begin(s, 0); for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const n = s + u + v * W, d = Math.hypot(px(n) - x0, py(n) - y0); if (d > 6 && d < BELT.ends_m - 1 && !closed(n)) begin(n, 12 + 3 * d); }   // a start further off has to be worth it
    while (heap.length) {
      const [v, n] = take(); if (n === e) break; if (v > cost[n] + far(n) + 1e-6) continue; const cx = n % W, cy = (n / W) | 0;
      for (const [u, w, l] of slant ? SIXTEEN : EIGHT) { if (cx + u < 0 || cy + w < 0 || cx + u >= W || cy + w >= H) continue; const m = n + u + w * W; if (closed(m) || (slant && Math.abs(z(m) - z(n)) > STEEP * c * l && !near(px(m), py(m)) && !near(px(n), py(n)))) continue; const q = cost[n] + c * l * (state[m] === 3 ? 1.5 : 1); if (q < cost[m] - 1e-9) { cost[m] = q; from[m] = n; add(q + far(m), m); } }
    }
    if (!Number.isFinite(cost[e])) return null; const way = [[x1, y1]]; let n = e; while (from[n] >= 0) { n = from[n]; way.push([px(n), py(n)]); } if (n === s) way[way.length - 1] = [x0, y0]; way.reverse();
    const line = [way[0]]; for (let n = 0; n < way.length - 1;) { let m = Math.min(way.length - 1, n + 60); while (m > n + 1 && !clear(...way[n], ...way[m])) m--; line.push(way[m]); n = m; }   // pulled tight
    return line;
  }
  const EIGHT = [], SIXTEEN = []; for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) { const l = Math.hypot(u, v), a = Math.max(Math.abs(u), Math.abs(v)); if (a === 1) { EIGHT.push([u, v, l]); SIXTEEN.push([u, v, l]); } else if (a === 2 && Math.abs(u) + Math.abs(v) === 3) SIXTEEN.push([u, v, l]); }
  const level = (x, y) => (land.base ?? land.height)(x, y), off = (x, y) => { const g = land.ground?.(x, y); return g !== undefined ? g !== 0 : steep(x, y) > 0.7; };                     // without the small bumps; no walker gets there
  const gentle = (x0, y0, x1, y1, near) => { const l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(l / 4)); let was = level(x0, y0); for (let q = 1; q <= n; q++) { const x = x0 + (x1 - x0) * q / n, y = y0 + (y1 - y0) * q / n, h = level(x, y); if (Math.abs(h - was) > STEEP * l / n && !near(x, y)) return false; was = h; } return true; };
  const storeAt = (p, most = 3) => { let best = null, least = most; for (const s of G.stores) { const d = Math.hypot(Math.max(0, s.i - p.x, p.x - s.i - s.w), Math.max(0, s.j - p.y, p.y - s.j - s.d)); if (d < least) { least = d; best = s; } } return best; };
  const heapAt = (p, most = 6) => { let best = null, least = most; for (const h of G.heaps) { const d = Math.hypot(h.x - p.x, h.y - p.y); if (d < least) { least = d; best = h; } } return best; };
  // a and b in either order: one at a store, the other at a heap or a deposit. opts.from: { x, y, item }, the deposit when no heap is there yet. opts.item
  function planBelt(P, a, b, o) {
    const s = (o.to && G.stores.find((q) => q.id === o.to)) ?? storeAt(b) ?? storeAt(a), other = s && storeAt(b) !== s ? b : a, h = heapAt(other, 6) ?? (o.item || o.from ? null : heapAt(other, BELT.ends_m)), from = o.from ? { x: o.from.x, y: o.from.y, item: o.from.item } : h ? { x: h.x, y: h.y, item: h.item } : o.item ? { x: other.x, y: other.y, item: o.item } : null;
    const p0 = from ?? a, p1 = s ? sideOf(s, p0) : [b.x, b.y], straight = () => { const line = [[p0.x, p0.y], p1]; P.belt = { item: from?.item ?? null, from: from ?? { x: p0.x, y: p0.y, item: null }, to: s?.id ?? null, line, m: Math.hypot(p1[0] - p0.x, p1[1] - p0.y) }; P.size = [P.belt.m, 0, 0]; [P.x, P.y] = s ? [s.i + s.w / 2, s.j + s.d / 2] : p1; };
    straight(); if (!from) return s ? 'a belt begins at a deposit' : 'a belt runs from a deposit to a store'; if (!s) return 'a belt ends at a store'; if (P.belt.m > FAR_M) { P.belt.m = Math.round(P.belt.m); return 'too far for a belt'; }
    const line = keep(`route${from.x.toFixed(1)} ${from.y.toFixed(1)} ${s.id}`, () => route(from.x, from.y, p1[0], p1[1]) ?? route(from.x, from.y, p1[0], p1[1], true)); if (!line) { P.belt.m = Math.round(P.belt.m); return 'too steep for a belt'; }
    let m = 0; for (let n = 1; n < line.length; n++) m += Math.hypot(line[n][0] - line[n - 1][0], line[n][1] - line[n - 1][1]); P.belt.line = line.map(([x, y]) => [neat(x), neat(y)]); P.belt.from = { x: P.belt.line[0][0], y: P.belt.line[0][1], item: from.item }; P.belt.m = Math.round(m * 10) / 10; P.size = [P.belt.m, 0, 0]; P.cost = price(BELT.cost_m, m);
    if (G.belts.some((q) => q.to === s.id && q.from.item === from.item && Math.hypot(q.from.x - from.x, q.from.y - from.y) < BELT.ends_m)) return 'a belt runs there already'; return null;
  }
  const sideOf = (s, p) => {                                           // the middle of the side of a store that faces a place, just outside it
    const x = s.i + s.w / 2, y = s.j + s.d / 2, dx = p.x - x, dy = p.y - y; return Math.abs(dx) * s.d > Math.abs(dy) * s.w ? [x + Math.sign(dx) * (s.w / 2 + 0.3), y] : [x, y + (Math.sign(dy) || 1) * (s.d / 2 + 0.3)];
  };

  // ---- what it costs, and whether the stores near here have it ----
  const mid = (s) => [s.i + s.w / 2, s.j + s.d / 2];
  function lacking(cost, x, y) {                                       // null, or why not
    if (!pay || !Object.keys(cost).length) return null; const S = G.stores.filter((s) => { const [u, v] = mid(s); return Math.hypot(u - x, v - y) <= STORE.reach_m + TINY; }); if (!S.length) return `no store within ${STORE.reach_m} m`;
    for (const k in cost) { let n = 0; for (const s of S) n += s.goods[k] ?? 0; if (n < cost[k] - TINY) return `not enough ${words(k)}: ${Math.floor(n + TINY)} of ${cost[k]}`; } return null;
  }
  const words = (k, n = 2) => { const I = ITEMS[k], name = (I?.name ?? k).toLowerCase(); return I?.count && n !== 1 && !/(copper|wire)$/.test(name) ? `${name}s` : name; }, many = (cost) => Object.keys(cost).map((k) => (ITEMS[k]?.count ? `${cost[k]} ${words(k, cost[k])}` : `${cost[k]} kg ${words(k)}`)).join(', ');
  const nameOf = (tool) => PIECES[tool]?.name ?? MACHINES[tool]?.name ?? (tool === 'store' ? STORE.name : BELT.name);
  function sizeText({ tool, size, pieces: ps, belt }) {
    if (!size || OPENS[tool] || tool === 'store' || MACHINES[tool]) return ''; const [x, y, z] = size; if (belt) return `${Math.round(belt.m)} m`; if (tool === 'wall') return x && y ? ` ${x} × ${y} × ${z} m` : ` ${x || y} × ${z} m`; return tool === 'stairs' ? ` ${z} m up` : ` ${x} × ${y} m`;
  }
  const HOW = { foundation: planFoundation, wall: planWall, roof: planLid, floor: planLid, door: planOpening, big_door: planOpening, roof_vent: planOpening, wall_vent: planOpening, stairs: planStairs, store: planThing, belt: planBelt };
  function plan(tool, a, b = null, opts = {}) {
    const P = { tool, pieces: [], machine: null, store: null, belt: null, frame: null, size: null, x: 0, y: 0, cost: {}, swap: [], ok: false, why: null, text: '', stands: false }, make = HOW[tool] ?? (MACHINES[tool] ? planThing : null), p = vec(a), q = vec(b ?? a); if (!make) { P.why = 'nobody knows how to build that'; return P; }
    P.x = p.x; P.y = p.y; let why = make(P, p, q, opts) ?? null; if (P.pieces.length) { P.cost = {}; for (const c of P.pieces) sum(P.cost, c.paid); if (!why && G.pieces.length + P.pieces.length > LIMIT.pieces) why = 'there are too many pieces'; }
    P.stands = !why; P.hinder = why; P.text = `${nameOf(tool)}${P.belt ? ' ' : ''}${sizeText(P)}`; if (P.swap.length) P.text += `, in place of ${[...new Set(P.swap.map((id) => WALLS[pieces.get(id).mat].name.toLowerCase()))].join(' and ')}`; return afford(P);
  }
  function afford(P) { P.why = P.hinder ?? lacking(P.cost, P.x, P.y); P.ok = !P.why; return P; }                    // asked again whenever the stores have changed

  // ---- placing, taking down, undo ----
  const weed = (list, stays) => { let n = 0; for (const q of list) if (stays(q)) list[n++] = q; list.length = n; };                    // in place: others hold the same list
  const step = (s) => { G.undo.push(s); if (G.undo.length > 40) G.undo.splice(0, G.undo.length - 40); }, tidy = () => { const used = new Set(G.pieces.map((p) => p.frame)), gone = G.frames.filter((f) => !used.has(f.id)); weed(G.frames, (f) => used.has(f.id)); return gone; };   // a frame with nothing in it is forgotten
  const count = (list) => { const n = new Map(); for (const p of list) n.set(p.type, (n.get(p.type) ?? 0) + 1); return [...n].map(([t, c]) => (c === 1 || t === 'stairs' ? (t === 'stairs' ? 'stairs' : an(PIECES[t].name.toLowerCase())) : `${c} ${PIECES[t].name.toLowerCase()}s`)).join(', '); };
  function place(P) {
    if (!P || !P.pieces.length || !P.stands) return []; if (pay && Object.keys(P.cost).length && !pay(P.x, P.y, { ...P.cost })) { afford(P); P.why ??= 'not enough in the stores near here'; P.ok = false; return []; }
    let f = P.frame; if (f.fresh) { f = { id: G.next++, z: f.z }; G.frames.push(f); } const ids = []; for (const q of P.pieces) { const p = { id: G.next++, ...q, frame: f.id, paid: { ...q.paid } }; G.pieces.push(p); lay(p); ids.push(p.id); }
    const old = P.swap.map((id) => pieces.get(id)).filter(Boolean); if (old.length) { const back = pull(old); give?.(P.x, P.y, back); }
    step({ did: 'placed', ids, at: [P.x, P.y], ...(old.length ? { old } : {}) }); changed(); return ids;
  }
  // What comes down with a piece: openings that would hang in the air
  function hangers(p) { const out = []; for (const q of G.pieces) if (OPENS[q.type] && q.id !== p.id && q.frame === p.frame && q.dir === p.dir) { let left = false, touch = false; eachFace(q, (i, j, k) => { const l = layers.get(faceKey(q.frame, q.dir, i, j, k)) ?? []; if (l.some((e) => e.id === p.id)) { touch = true; if (!l.some((e) => !OPENS[e.type] && e.id !== p.id)) left = true; } }); if (touch && left) out.push(q); } return out; }
  // (+) Why a piece can't be taken down, or null
  function holds(id) {
    const p = pieces.get(id); if (!p) return 'nothing to take down'; if (p.type !== 'foundation' && p.type !== 'floor') return null; const z = topOf(p), on = (m) => Math.abs(m.z - z) < 0.3 && m.i < p.i + p.w && m.i + m.w > p.i && m.j < p.j + p.h && m.j + m.d > p.j;
    const m = G.machines.find(on); if (m) return `${an((MACHINES[m.kind]?.name ?? 'machine').toLowerCase())} stands on it`; return G.stores.some(on) ? `a ${STORE.name.toLowerCase()} stands on it` : null;
  }
  function pull(list) { const ids = new Set(list.map((p) => p.id)), back = {}; for (const p of list) { strip(p); sum(back, p.paid ?? {}); } weed(G.pieces, (p) => !ids.has(p.id)); return back; }
  function remove(id) {
    const p = pieces.get(id); if (!p || holds(id)) return null; const list = [p, ...hangers(p)], back = pull(list), gone = tidy(), [i0, j0, , i1, j1] = span(p), at = [(i0 + i1) / 2, (j0 + j1) / 2];
    if (Object.keys(back).length) give?.(at[0], at[1], { ...back }); step({ did: 'taken', pieces: list, frames: gone, at }); changed(); return back;
  }
  function undo() {
    const s = G.undo.pop(); if (!s) return 'Nothing to undo';
    if (s.did === 'placed') { const list = s.ids.map((id) => pieces.get(id)).filter(Boolean); if (!list.length) return undo(); const stuck = list.map((p) => holds(p.id)).find(Boolean); if (stuck) { G.undo.push(s); return `${stuck[0].toUpperCase()}${stuck.slice(1)}`; } const all = s.old ? list : [...new Set([...list, ...list.flatMap(hangers)])], cost = {}; for (const p of s.old ?? []) sum(cost, p.paid ?? {});
      const worth = {}; for (const p of all) sum(worth, p.paid ?? {}); if (Object.keys(worth).length) give?.(s.at[0], s.at[1], { ...worth });
      if (s.old && pay && !pay(s.at[0], s.at[1], { ...cost })) { pay(s.at[0], s.at[1], worth); G.undo.push(s); return `Not enough to put the old ones back: ${many(cost)}`; }     // the old material has been used since
      for (const p of s.old ?? []) { G.pieces.push(p); lay(p); } pull(all); tidy(); changed(); return `Undone: ${count(list)}`; }
    if (s.did === 'taken') {
      const cost = {}; for (const p of s.pieces) sum(cost, p.paid ?? {}); if (pay && Object.keys(cost).length && !pay(s.at[0], s.at[1], { ...cost })) { G.undo.push(s); const w = lacking(cost, s.at[0], s.at[1]) ?? 'not enough in the stores near here'; return `${w[0].toUpperCase()}${w.slice(1)}`; }
      for (const f of s.frames) if (!frame(f.id)) G.frames.push(f); for (const p of s.pieces) { G.pieces.push(p); lay(p); } changed(); return `Put back: ${count(s.pieces)}`;
    }
    return links.undo?.(s) ?? undo();                                  // a machine, a store or a belt: the tool knows whom to ask
  }
  function setOpen(id, on) { const p = pieces.get(id); if (!p || !OPENS[p.type]) return false; if (!!p.open !== !!on) { p.open = !!on; entries.get(id).open = p.open; changed(); } return true; }

  return {
    G, get version() { return version; }, faces, face, plan, place, remove, undo, setOpen, ray, solids, under, free,
    get frames() { return G.frames; }, get pieces() { return G.pieces; }, piece: (id) => pieces.get(id) ?? null, frame,                                    // (+)
    afford, holds, step, levels, tops, corners, topCorners, topLevel, footLevel, wallNear, shutIn, nameOf, costText: many, span, link(more) { links = { ...links, ...more }; }, touch: changed,   // (+)
  };
}

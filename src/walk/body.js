// The walker's body: where the feet may go and how fast, by the planner's own rules. Pure: no DOM, no three.js.
// Map axes: x east, y north, z up, in metres and seconds; compass degrees. It moves in ticks of 1/120 s whatever the
// frame rate, and x, y, z lie between the last two ticks, so a slow computer walks exactly as far as a fast one.
import { HALF_M, LIMITS, SPEEDS_M_S } from '../constants.js';

export const GRAVITY = 9.81, JUMP_M = 1.1, STEP_UP_M = 0.4, RADIUS_M = 0.3, TALL_M = 1.8, EDGE_M = 6;
const TICK = 1 / 120, RAD = Math.PI / 180, STEEP = Math.tan(LIMITS.walk_max_slope_deg * RAD), GENTLE = Math.tan(25 * RAD), WALL = Math.tan(38 * RAD), JUMP_V = Math.sqrt(2 * GRAVITY * JUMP_M);
const FLOAT_M = 1.2;                         // a swimmer's feet hang this far under the water: the eyes stay half a metre above it
const SWIM_M_S = 1.5, CLIMB_M_S = 1.8;       // swimming, and being helped out of a hole
const BACK_UP_M = 0.5;                       // on ground too steep to walk you may go up this much above the lowest point reached
const PINCH_M = 0.4;
const GUARD = 0.5;                           // over an edge you go only when you walk at it, not along it (30 degrees)
const ASIDE = [0.02, 0.1, 0.25, 0.5, 0.9];    // how far to the side it looks for the way past a corner
const HUG_S = 0.6;                          // once it follows a contour it does so for a moment
const STUCK_S = 3, STUCK_M = 3, NEARBY = 120; // no way made for so long: look for a way out, up to so many squares off, then three times as far
const ease = (rate) => 1 - Math.exp(-rate * TICK), QUICK = ease(20), SLIP = ease(3), AIR = ease(1.5), WET = ease(4), SOFT = ease(8);
const num = (v) => (v = Number(v), v === v ? v : 0), clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// go: { fwd -1..1, side -1..1, sprint, jump, yaw in compass degrees }
export function createBody(land, { x = 0, y = 0 } = {}) {
  const { n, step, top, W } = land, LIM = HALF_M - EDGE_M, solids = [];
  let X = 0, Y = 0, Z = 0, vx = 0, vy = 0, vz = 0, px = 0, py = 0, pz = 0, left = 0;   // now, and one tick ago
  let contact = true, boxed = false, mark = Infinity, lift = 0, pl = 0, rest = 0, ox = 0, oy = 0, pox = 0, poy = 0, sx = 0, sy = 0;       // on something; on a box; lowest point on a steep slope; eye minus feet; seconds on the ground
  let hop = 0, hug = 0, rub = 0, stuck = 0, ax = 0, ay = 0, az = 0, way = null, shore = null, shoreT = 0, mode = 'walk', dry = null;
  let gx = 0, gy = 0, bx = 0, by = 0, kx = 0, ky = 0;                                                   // results of incline() and out of push()

  // ---- the squares ----
  const square = (x, y) => clamp(Math.floor((HALF_M - y) / step), 0, n - 2) * n + clamp(Math.floor((x + HALF_M) / step), 0, n - 2);
  // The planner's rule for a place. It also walks through the point where two walkable squares touch only by their corners;
  // a body needs a little width there, so within PINCH_M of such a point the ground counts as walkable.
  function ground(x, y) {
    const g = land.ground(x, y); if (g !== 1 && g !== 2) return g;
    const cx = Math.round((x + HALF_M) / step) * step - HALF_M, cy = HALF_M - Math.round((HALF_M - y) / step) * step, ex = x - cx, ey = y - cy; if (Math.abs(ex) + Math.abs(ey) > PINCH_M) return g;
    const sx = ex < 0 ? -1 : 1, sy = ey < 0 ? -1 : 1; return land.ground(cx + sx, cy - sy) === 0 && land.ground(cx - sx, cy + sy) === 0 && land.ground(cx - sx, cy - sy) !== 0 ? 0 : g;
  }
  function incline(i) {                       // mean slope of a square, uphill, into gx, gy
    const a = top[i], b = top[i + 1], c = top[i + n], d = top[i + n + 1];
    gx = (b - a + d - c) / (2 * step); gy = (a - c + b - d) / (2 * step);
  }
  function around(x, y) {                     // uphill over the closed squares around a place, as a unit vector into gx, gy: false where it's level
    const i = square(x, y); let sx = 0, sy = 0;
    for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) if (ground(x + c * step, y + r * step)) { const j = i - r * n + c; if (j < 0 || j >= n * (n - 1)) continue; incline(j); sx += gx; sy += gy; }
    const l = Math.sqrt(sx * sx + sy * sy); if (l < 1e-6) return false; gx = sx / l; gy = sy / l; return true;
  }
  function level(x, y) {                      // the open water's level in a square, or -Infinity
    const i = square(x, y); let l = -Infinity;
    for (let k = 0; k < 4; k++) { const j = i + (k & 1) + (k >> 1) * n; if (W.waterKind[j] && !W.frozen[j] && W.waterLevel[j] > l) l = W.waterLevel[j]; }
    return l;
  }

  // ---- boxes: { x, y, z0, z1, hx, hy, heading }, hx half the length along the heading, hy half the width across it ----
  function over(b, x, y, more) {              // is the place above or inside the box's outline?
    const a = (b.heading ?? 90) * RAD, s = Math.sin(a), c = Math.cos(a), dx = x - b.x, dy = y - b.y;
    return Math.abs(dx * s + dy * c) <= b.hx + more && Math.abs(dx * c - dy * s) <= b.hy + more;
  }
  const far = (b, x, y) => { const r = b.hx + b.hy + 1; return Math.abs(b.x - x) > r || Math.abs(b.y - y) > r; };
  // What carries the feet at a place: the ground, the water for a swimmer, or a box whose top is at most a step above them
  function floor(x, y, z) {
    let f = land.height(x, y); boxed = false;
    if (ground(x, y) === 2) { const l = level(x, y) - FLOAT_M; if (l > f) f = l; }
    for (const b of solids) if (b.z1 > f && b.z1 <= z + STEP_UP_M && !far(b, x, y) && over(b, x, y, 0.1)) { f = b.z1; boxed = true; }
    return f;
  }
  // Push a place out of the boxes' sides, into bx, by. False: it was in none.
  function push(x, y, z) {
    let hit = false; bx = x; by = y;
    for (let round = 0; round < 3; round++) {
      let again = false;
      for (const b of solids) {
        if (far(b, bx, by) || b.z1 <= z + STEP_UP_M || b.z0 >= z + TALL_M) continue;
        const a = (b.heading ?? 90) * RAD, s = Math.sin(a), c = Math.cos(a), dx = bx - b.x, dy = by - b.y; let u = dx * s + dy * c, v = dx * c - dy * s;
        const cu = clamp(u, -b.hx, b.hx), cv = clamp(v, -b.hy, b.hy), d = Math.sqrt((u - cu) * (u - cu) + (v - cv) * (v - cv));
        if (d >= RADIUS_M - 1e-9) continue;
        if (d > 1e-9) { u = cu + (u - cu) / d * RADIUS_M; v = cv + (v - cv) / d * RADIUS_M; }
        else if (b.hx - Math.abs(u) < b.hy - Math.abs(v)) u = (u < 0 ? -1 : 1) * (b.hx + RADIUS_M); else v = (v < 0 ? -1 : 1) * (b.hy + RADIUS_M);
        bx = b.x + u * s + v * c; by = b.y + u * c - v * s; hit = again = true;
      }
      if (!again) break;
    }
    return hit;
  }

  const inside = (x, y, z) => { for (const b of solids) if (!far(b, x, y) && b.z1 > z + STEP_UP_M && b.z0 < z + TALL_M && over(b, x, y, RADIUS_M - 0.02)) return true; return false; };
  // Is there a straight way out from between the boxes, 6 m of it, in any direction?
  function room(x, y) {
    if (!solids.some((b) => !far(b, x, y) || Math.hypot(b.x - x, b.y - y) < 8 + b.hx + b.hy)) return true;
    for (let k = 0; k < 16; k++) { const s = Math.sin(k * Math.PI / 8), c = Math.cos(k * Math.PI / 8); let ok = true; for (let d = 0.4; d <= 6 && ok; d += 0.4) { const u = x + s * d, v = y + c * d; ok = ground(u, v) === 0 && !inside(u, v, land.height(u, v)); } if (ok) return true; }
    return false;
  }
  // The nearest walkable place outside every box, up to 40 m off: where boxes overlap, pushing alone can end in the next one
  function clearOf(x, y) {
    for (let r = 0.5; r <= 40; r += r < 6 ? 0.5 : 2) for (let k = 0, m = Math.max(8, Math.ceil(r * 4)); k < m; k++) { const a = k / m * 2 * Math.PI, u = x + Math.sin(a) * r, v = y + Math.cos(a) * r; if (Math.abs(u) < LIM && Math.abs(v) < LIM && ground(u, v) === 0 && !inside(u, v, land.height(u, v)) && room(u, v) && free(u, v)) return [u, v]; }
    return null;
  }

  // ---- may the feet go there? ----
  function closed(x, y, dx, dy) {
    const g = ground(x, y);
    if (g === 3) return true;
    if (solids.length) { const was = boxed, f = floor(x, y, Z), on = boxed; boxed = was; if (on) return false; if (was) return f > Z + STEP_UP_M; }   // onto a box, or off it and down
    if (mode === 'slope') return g !== 2 && land.base(x, y) > mark + BACK_UP_M;
    if (mode === 'water') return g === 1 && land.base(x, y) > level(X, Y) - FLOAT_M + BACK_UP_M;
    if (g === 0) return land.base(x, y) - land.base(X, Y) > WALL * Math.sqrt((x - X) * (x - X) + (y - Y) * (y - Y));   // the foot of a wall, rounded into the square beside it
    if (g !== 1) return true;
    // too steep: only ever down it, and only on purpose: down the square itself and down the slope it belongs to
    if (land.base(x, y) >= land.base(X, Y)) return true; const l = Math.sqrt(dx * dx + dy * dy) || 1;
    incline(square(x, y)); if (-(dx * gx + dy * gy) <= GUARD * l * Math.sqrt(gx * gx + gy * gy)) return true;
    return !(around(x, y) && -(dx * gx + dy * gy) > GUARD * l);
  }
  const pass = (dx, dy) => { const x = clamp(X + dx, -LIM, LIM), y = clamp(Y + dy, -LIM, LIM); if (closed(x, y, dx, dy)) return false; X = x; Y = y; return true; };
  // One tick over the ground: straight on. Where that is closed: along the side of the square in the way; round its corner, if
  // that is near; and where neither gets you on (the inner corners of the squares), along the slope's own contour for a moment.
  // kx, ky: the part of the pace that is kept, so that it slides on evenly.
  function go(dx, dy) {
    const d = Math.sqrt(dx * dx + dy * dy), X0 = X, Y0 = Y; kx = ky = 0; if (d < 1e-7) return; hug -= TICK;
    const ux = dx / d, uy = dy / d, past = (x, y, f) => !closed(x + ux * f, y + uy * f, ux, uy);
    if (hug > 0 && !(past(X, Y, 1) && past(X, Y, 2) && past(X, Y, 3)) && around(X + ux, Y + uy)) {   // still along that wall: go straight on, not into every corner of its squares
      const a = dx * gx + dy * gy, tx = dx - a * gx, ty = dy - a * gy; if (tx * tx + ty * ty > d * d * 4e-4 && pass(tx, ty)) { hug = HUG_S; kx = tx; ky = ty; return; }
    }
    if (pass(dx, dy)) { kx = X - X0; ky = Y - Y0; return; } rub = HUG_S;
    const wall = around(clamp(X + dx, -LIM, LIM), clamp(Y + dy, -LIM, LIM)), a = wall ? dx * gx + dy * gy : 0, tx = dx - a * gx, ty = dy - a * gy, l = wall ? Math.sqrt(tx * tx + ty * ty) : 0, wide = Math.abs(dx) >= Math.abs(dy);
    if (hug <= 0) {                           // the side of the square, unless the contour leads the same way and faster
      const ox = Math.abs(dx) > 0.35 * d && !(dx * tx > 0 && l > Math.abs(dx)), oy = Math.abs(dy) > 0.35 * d && !(dy * ty > 0 && l > Math.abs(dy));
      if (wide && ox && pass(dx, 0)) { kx = dx; return; } if (oy && pass(0, dy)) { ky = dy; return; } if (!wide && ox && pass(dx, 0)) { kx = dx; return; }
    }
    for (const e of ASIDE) for (let k = -1; k <= 1; k += 2) {
      const sx = -uy * k, sy = ux * k, x = X + sx * e, y = Y + sy * e; if (closed(x, y, sx, sy) || !past(x, y, d) || !past(x, y, 0.2) || !past(x, y, 0.2 + 1.5 * e) || closed(X + sx * e / 2, Y + sy * e / 2, sx, sy)) continue;
      const m = Math.min(d, e); if (pass(sx * m, sy * m)) { kx = dx; ky = dy; return; }
    }
    if (l > d * 0.02) {
      hug = HUG_S; kx = tx; ky = ty; if (pass(tx, ty)) return;
      const sx = Math.sign(tx) * Math.min(l, Math.abs(tx) * 8), sy = Math.sign(ty) * Math.min(l, Math.abs(ty) * 8);   // round a corner at the same pace
      if (sx * dx >= sy * dy ? pass(sx, 0) || pass(0, sy) : pass(0, sy) || pass(sx, 0)) return;
    }
    kx = ky = 0; if (wide && pass(dx, 0)) kx = dx; else if (pass(0, dy)) ky = dy; else if (!wide && pass(dx, 0)) kx = dx;
  }

  // ---- a way out: over closed ground to ground for walking, the cheapest, where a metre up costs as much as six along ----
  let cost = null, from = null, behind = null;
  const rough = (x, y) => { let b = land.base(x, y); if (ground(x, y) === 2) b = Math.max(b, level(x, y) - FLOAT_M); return b; };
  // Can you walk (or slide down) away from here? Only where 16,000 walkable squares can be reached (0.26 km²): the largest basin with
  // walls all round, east of the ice mountain, has 10,000. What was found open or shut is kept, so only the first question about a
  // place takes long (some 30 ms); the search for a way out asks about hundreds of squares of the same basin.
  const MANY = 16000; let known = null;                                  // 1 shut, 2 open
  function free(x, y) {
    known ??= new Uint8Array(n * n); const c0 = Math.floor((x + HALF_M) / step), r0 = Math.floor((HALF_M - y) / step), i0 = r0 * n + c0; if (known[i0]) return known[i0] === 2;
    const seen = new Set([i0]), list = [i0], flat = [ground((c0 + 0.5) * step - HALF_M, HALF_M - (r0 + 0.5) * step) === 0]; let good = 0, open = false;   // flat: from there you also walk back here
    for (let q = 0; q < list.length && !open; q++) {
      const i = list[q], c = i % n, r = (i - c) / n, x0 = (c + 0.5) * step - HALF_M, y0 = HALF_M - (r + 0.5) * step, g0 = ground(x0, y0), z0 = rough(x0, y0); if (g0 === 0 && ++good >= MANY) { open = true; break; }
      for (let k = 0; k < 4; k++) {
        const cc = c + [1, -1, 0, 0][k], rr = r + [0, 0, 1, -1][k], id = rr * n + cc; if (cc < 0 || rr < 0 || cc >= n || rr >= n || seen.has(id) || known[id] === 1) continue;
        const x1 = (cc + 0.5) * step - HALF_M, y1 = HALF_M - (rr + 0.5) * step, g1 = ground(x1, y1); if (g1 === 3 || (g1 === 2 && g0 !== 2) || ((g0 || g1) && g1 !== 2 && rough(x1, y1) > z0)) continue;
        if (known[id] === 2) { open = true; break; } seen.add(id); list.push(id); flat.push(flat[q] && g1 === 0);
      }
    }
    if (open) { for (let q = 0; q < list.length; q++) if (flat[q] || q === 0) known[list[q]] = 2; } else for (const i of list) known[i] = 1;
    return open;
  }
  // A shore worth swimming to: a dozen walkable squares within 300, even if they lie in a basin (from there wayOut goes on)
  function landing(x, y) {
    const seen = new Set(), list = [[Math.floor((x + HALF_M) / step), Math.floor((HALF_M - y) / step)]]; let good = 0;
    for (let q = 0; q < list.length && q < 300; q++) {
      const [c, r] = list[q], x0 = (c + 0.5) * step - HALF_M, y0 = HALF_M - (r + 0.5) * step, g0 = ground(x0, y0), z0 = rough(x0, y0); if (g0 === 0 && ++good >= 12) return true;
      for (let k = 0; k < 4; k++) {
        const cc = c + [1, -1, 0, 0][k], rr = r + [0, 0, 1, -1][k], id = rr * n + cc, x1 = (cc + 0.5) * step - HALF_M, y1 = HALF_M - (rr + 0.5) * step, g1 = ground(x1, y1);
        if (seen.has(id) || g1 === 3 || (g1 === 2 && g0 !== 2) || ((g0 || g1) && g1 !== 2 && rough(x1, y1) > z0)) continue;
        seen.add(id); list.push([cc, rr]);
      }
    }
    return list.length >= 300;
  }
  function wayOut(REACH) {
    const S = REACH * 2 + 1; if (cost?.length !== S * S) { cost = new Float32Array(S * S); from = new Int32Array(S * S); } cost.fill(Infinity);
    const c0 = Math.floor((X + HALF_M) / step) - REACH, r0 = Math.floor((HALF_M - Y) / step) - REACH, px = (c) => (c0 + c + 0.5) * step - HALF_M, py = (r) => HALF_M - (r0 + r + 0.5) * step, heap = [];
    const add = (c, i) => { let k = heap.push([c, i]) - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const take = () => { const t = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; for (let k = 0; ;) { let m = k, a = 2 * k + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (++a < heap.length && heap[a][0] < heap[m][0]) m = a; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return t; };
    const s = REACH * S + REACH; cost[s] = 0; from[s] = -1; add(0, s);
    while (heap.length) {
      const [t, i] = take(); if (t > cost[i]) continue;
      const r = (i / S) | 0, c = i - r * S, x = px(c), y = py(r);
      if (i !== s && ground(x, y) === 0 && free(x, y)) { const line = []; for (let k = i; k >= 0; k = from[k]) line.push([px(k % S), py((k / S) | 0)]); line.pop(); return line.reverse(); }
      const z = i === s ? Z : rough(x, y);
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc; if ((!dr && !dc) || rr < 0 || cc < 0 || rr >= S || cc >= S) continue;
        const qx = px(cc), qy = py(rr); if (Math.abs(qx) > LIM || Math.abs(qy) > LIM) continue;
        const u = Math.fround(t + step * Math.sqrt(dr * dr + dc * dc) + 6 * Math.max(0, rough(qx, qy) - z)), j = rr * S + cc;   /* rounded like cost: else ways of equal length are queued again and again, without end on a wide floor */
        if (u < cost[j]) { cost[j] = u; from[j] = i; add(u, j); }
      }
    }
    return null;
  }
  // From deep water to the nearest shore you can walk out at, through water only, so round the headlands: places, or null
  // home: only a shore within a few metres of that place will do
  function ashore(home = null) {
    behind ??= new Int32Array(n * n); const s = square(X, Y), line = [s]; let end = -1; behind[s] = -1;          // 0: not seen yet
    const mid = (i) => { const r = (i / n) | 0; return [(i - r * n + 0.5) * step - HALF_M, HALF_M - (r + 0.5) * step]; }, deep = (i) => { const p = mid(i); return ground(p[0], p[1]); };
    for (let q = 0; q < line.length && q < (home ? 6000 : 3e5) && end < 0; q++) for (let k = 0; k < 8 && end < 0; k++) {
      const i = line[q], dc = [1, -1, 0, 0, 1, 1, -1, -1][k], dr = [0, 0, 1, -1, 1, -1, 1, -1][k], j = i + dc + dr * n; if (behind[j]) continue; const g = deep(j); if (g !== 2 && g !== 0) continue;
      if (dc && dr && (deep(i + dc) !== 2 || deep(i + dr * n) !== 2)) continue; if (g === 0) { const p = mid(j); if ((home && (p[0] - home[0]) ** 2 + (p[1] - home[1]) ** 2 > 36) || !landing(p[0], p[1])) continue; }
      behind[j] = i + 1; line.push(j); if (g === 0) end = j;
    }
    const out = []; for (let i = end; i >= 0 && i !== s; i = behind[i] - 1) out.push(mid(i)); for (const i of line) behind[i] = 0;
    return end < 0 ? null : out.reverse();
  }

  // ---- one tick ----
  function tick(wx, wy, pushing, sprint) {
    px = X; py = Y; pz = Z; pl = lift; pox = ox; poy = oy;
    const g = ground(X, Y), s = land.slope(X, Y); let bump = land.detail(X, Y);
    mode = way ? 'climb' : !contact ? 'air' : boxed ? 'walk' : g === 2 ? 'water' : g === 1 || (s.tan > WALL && ground(X - s.x / s.tan * 2.5, Y - s.y / s.tan * 2.5) === 0) ? 'slope' : 'walk';
    if (mode !== 'slope') mark = Infinity; if (mode !== 'water') shore = null; if (contact && g === 0) { dry ??= [X, Y]; dry[0] = X; dry[1] = Y; }   // the last dry place: a jump into deep water ends back there
    const pace = sprint ? SPEEDS_M_S.sprint : SPEEDS_M_S.walk; rest = contact ? rest + TICK : 0; hop -= TICK;

    if (mode === 'climb') {                   // helped out of a hole: along the way found, whatever the slope
      const p = way[0], dx = p[0] - X, dy = p[1] - Y, d = Math.sqrt(dx * dx + dy * dy), up = d > 1e-6 ? (s.x * dx + s.y * dy) / d : 0, k = Math.min(8, CLIMB_M_S + way.length * step / 20) * TICK / Math.sqrt(1 + up * up);   // a long way out goes faster
      if (d <= k) { X = p[0]; Y = p[1]; way.shift(); if (!way.length) way = null; } else { X += dx / d * k; Y += dy / d * k; }
      vx = (X - px) / TICK; vy = (Y - py) / TICK; vz = 0; Z = floor(X, Y, Z); contact = true; return ease2(bump);
    }
    if (mode === 'walk') {
      const deep = boxed ? 0 : level(X, Y) - Z, v = pace * (deep > 0 ? 1 - 0.3 * Math.min(1, deep / LIMITS.wade_depth_m) : 1);
      // the speed counts over the ground, up and down too, as the planner measures: so less of it is left for the map
      const along = pushing && !boxed ? (s.x * wx + s.y * wy) / pushing : 0, k = v / Math.sqrt(1 + along * along);
      vx += (wx * k - vx) * QUICK; vy += (wy * k - vy) * QUICK; if (!pushing && vx * vx + vy * vy < 0.01) vx = vy = 0;
      if (hop > 0 && rest > 0.08) { contact = false; vz = JUMP_V; mode = 'air'; hop = 0; }
    } else if (mode === 'slope') {            // too steep: it slides at a steady pace and the keys steer; where it is gentle for a bit, you walk
      const t = s.tan, ux = t > 1e-6 ? s.x / t : 0, uy = t > 1e-6 ? s.y / t : 0, a = wx * ux + wy * uy, cos = 1 / Math.sqrt(1 + t * t), w = SPEEDS_M_S.walk;
      let k = clamp((t - GENTLE) / (STEEP - GENTLE), 0, 1); k = k * k * (3 - 2 * k);
      const slide = (Math.min(25, 2.5 + 7.5 * Math.max(0, t - STEEP)) * k + 0.6 * (1 - k) * Math.min(1, t * 10)) * cos * (1 - 0.25 * a), side = w * (1 - 0.4 * k), up = w * cos * (a > 0 ? (1 - k) * (1 - k) : 1 - 0.4 * k), rate = QUICK + (SLIP - QUICK) * k;
      vx += (((wx - a * ux) * side + a * ux * up - ux * slide) - vx) * rate; vy += (((wy - a * uy) * side + a * uy * up - uy * slide) - vy) * rate;
      mark = Math.min(mark, land.base(X, Y));
    } else if (mode === 'water') {            // out of your depth: you swim slowly, and it carries you to the nearest shore
      shoreT += TICK; if (!shore || shoreT > 2 + shore.length / 20) { shoreT = 0; shore = (dry && Math.hypot(dry[0] - X, dry[1] - Y) < 60 && ashore(dry)) || ashore(); if (!shore) { shore = []; way = wayOut(); } }
      while (shore.length > 1 && Math.hypot(shore[0][0] - X, shore[0][1] - Y) < 1.5) shore.shift();
      const carry = Math.min(12, SWIM_M_S + shore.length * step / 15);   // far out, where only a jump on the map can put you, faster
      let dx = 0, dy = 0; if (shore.length) { dx = shore[0][0] - X; dy = shore[0][1] - Y; const d = Math.sqrt(dx * dx + dy * dy); dx /= d; dy /= d; }
      const back = Math.min(0, wx * dx + wy * dy); wx -= back * dx; wy -= back * dy;   // no swimming against it
      vx += (wx * SWIM_M_S + dx * carry - vx) * WET; vy += (wy * SWIM_M_S + dy * carry - vy) * WET;
    } else if (pushing) { vx += (wx * pace - vx) * AIR; vy += (wy * pace - vy) * AIR; }

    const X0 = X, Y0 = Y, was = boxed;
    if (contact) {
      const vb = s.x * vx + s.y * vy;
      go(vx * TICK, vy * TICK); if (sides(X0, Y0)) { kx = X - X0; ky = Y - Y0; }
      vx = kx / TICK; vy = ky / TICK;
      const f = floor(X, Y, Z);
      const q = boxed || was ? null : land.slope(X, Y), v1 = q ? q.x * vx + q.y * vy : 0;
      if (q && (mode === 'slope' || q.tan > WALL) && mode !== 'water' && vb - v1 > 1.3 * GRAVITY * TICK) {   // over a lip the ground falls away faster than a body does: it lets go
        vz = Math.min(0, vb); Z = Math.max(f, Z + vz * TICK); contact = Z <= f;
      } else if (mode === 'slope' && q) { Z = f; vz = v1; }
      else if (f >= Z - (was || boxed ? STEP_UP_M : 1)) { Z = f; vz = 0; }   // feet stay on the ground downhill, and step off low boxes
      else { contact = false; vz = 0; boxed = false; }
    } else fly(s);
    if (contact && pz !== Z && mode === 'walk') return ease2(bump);
    lift *= 0.92;
  }
  // The eye follows the land's large shape at once and its small bumps a little later. bump: the detail under the feet before the tick.
  function ease2(bump) { lift = clamp((lift - (boxed ? Z - pz : land.detail(X, Y) - bump)) * 0.92, -0.5, 0.5); }
  // Along a wall the feet pick their way round the corners of 4 m squares; the eye goes straight on, at most a hand's width or two off them
  function aside() {
    const vx = (X - px) / TICK, vy = (Y - py) / TICK;
    rub -= TICK; if (rub > 0 && mode === 'walk' && vx * vx + vy * vy > 0.09 * (sx * sx + sy * sy)) { sx += (vx - sx) * SOFT; sy += (vy - sy) * SOFT; ox += (sx - vx) * TICK; oy += (sy - vy) * TICK; } else { sx = vx; sy = vy; }
    const l = Math.sqrt(ox * ox + oy * oy), k = 0.975 * (l > 0.4 ? 0.4 / l : 1); ox *= k; oy *= k;
  }
  function sides(X0, Y0) {                    // the boxes' sides: slide along them, or stay where you were
    if (!solids.length || !push(X, Y, Z)) return false;
    if (closed(bx, by, bx - X0, by - Y0) || (push(bx, by, Z) && Math.hypot(bx - X, by - Y) > 1)) { X = X0; Y = Y0; } else { X = bx; Y = by; }
    return true;
  }
  function fly() {                            // in the air: a parabola, until something is under the feet or in the way
    const head = Z + TALL_M; let z = Z + vz * TICK - GRAVITY * TICK * TICK / 2; vz -= GRAVITY * TICK;
    if (vz > 0) for (const b of solids) if (b.z0 >= head - 0.05 && b.z0 < z + TALL_M && !far(b, X, Y) && over(b, X, Y, RADIUS_M)) { z = b.z0 - TALL_M; vz = 0; }
    const X0 = X, Y0 = Y, dx = vx * TICK, dy = vy * TICK, x = clamp(X + dx, -LIM, LIM), y = clamp(Y + dy, -LIM, LIM), f = floor(x, y, Z);
    if (f <= z) { X = x; Y = y; Z = z; boxed = false; if (sides(X0, Y0)) { vx = (X - X0) / TICK; vy = (Y - Y0) / TICK; Z = Math.max(z, land.height(X, Y)); } return; }
    const q = land.slope(x, y), g = ground(x, y); if (boxed || g === 2 || (g === 0 && q.tan <= WALL)) { X = x; Y = y; Z = f; if (g === 2 && !boxed) { vx *= 0.2; vy *= 0.2; } return down(); }   // a splash takes the pace away
    const t = q.tan || 1, ux = q.x / t, uy = q.y / t, a = dx * ux + dy * uy;
    if (a > 0) {                              // a wall too steep to walk: no way in, only along it and down
      const into = vx * ux + vy * uy; vx -= into * ux; vy -= into * uy;
      const x2 = clamp(X + dx - a * ux, -LIM, LIM), y2 = clamp(Y + dy - a * uy, -LIM, LIM), f2 = floor(x2, y2, Z);
      if (f2 <= z + 0.03) { X = x2; Y = y2; Z = Math.max(z, f2); if (f2 < z) return; } else { const f0 = floor(X, Y, Z); if (f0 < z) { Z = z; return; } Z = f0; vx = vy = 0; }
    } else { X = x; Y = y; Z = f; }
    if (!boxed) { const v = Math.min(30, -vz * t / (1 + t * t)); if (v > 0) { vx -= ux * v; vy -= uy * v; } }   // the fall goes on as a slide
    down();
  }
  function down() { contact = true; lift = clamp(lift + vz * 0.012, -0.25, 0.5); vz = 0; }   // the knees give a little

  // ---- never stuck ----
  function check(pushing) {
    if (!pushing || way || (X - ax) * (X - ax) + (Y - ay) * (Y - ay) + (Z - az) * (Z - az) > STUCK_M * STUCK_M) { stuck = 0; ax = X; ay = Y; az = Z; return; }
    stuck += TICK; if (stuck < STUCK_S || !contact) return;
    stuck = 0; ax = X; ay = Y; az = Z; if (!boxed && solids.length && ground(X, Y) !== 2 && (inside(X, Y, Z) || !room(X, Y))) { const p = clearOf(X, Y); if (p) { X = p[0]; Y = p[1]; Z = floor(X, Y, land.height(X, Y)); vx = vy = vz = 0; } return; }
    if (boxed || ground(X, Y) === 2) return;
    if (ground(X, Y) === 1 || !free(X, Y)) way = wayOut(NEARBY) ?? wayOut(NEARBY * 3);
  }

  const body = {
    x: 0, y: 0, z: 0, eyeX: 0, eyeY: 0, eyeZ: 0, vx: 0, vy: 0, vz: 0, speed: 0, onGround: true, mode: 'walk', solids,
    // dt in seconds, up to 0.1; go as above
    step(dt, go) {
      const a = num(go?.yaw) * RAD, f = clamp(num(go?.fwd), -1, 1), r = clamp(num(go?.side), -1, 1), sin = Math.sin(a), cos = Math.cos(a); let wx = f * sin + r * cos, wy = f * cos - r * sin, l = Math.sqrt(wx * wx + wy * wy);
      if (l > 1) { wx /= l; wy /= l; l = 1; } if (l < 0.02) wx = wy = l = 0;
      left += clamp(num(dt), 0, 0.1); if (go?.jump) hop = 0.12;
      while (left >= TICK) { left -= TICK; tick(wx, wy, l, !!go?.sprint); aside(); check(l); }
      show();
    },
    // Set the feet down somewhere: on the ground, on the ice, on the water; beside a box, not in it
    put(x, y) {
      X = clamp(num(x), -LIM, LIM); Y = clamp(num(y), -LIM, LIM); Z = land.height(X, Y); if (push(X, Y, Z)) { X = bx; Y = by; if (inside(X, Y, land.height(X, Y)) || !room(X, Y)) { const p = clearOf(X, Y); if (p) [X, Y] = p; } } dry = null; Z = floor(X, Y, land.height(X, Y));
      vx = vy = vz = lift = pl = left = stuck = hug = rub = hop = ox = oy = pox = poy = sx = sy = 0; rest = 1; contact = true; way = shore = null; mark = Infinity; ax = px = X; ay = py = Y; az = pz = Z; mode = 'walk'; show();
    },
  };
  function show() {
    const t = left / TICK; body.x = px + (X - px) * t; body.y = py + (Y - py) * t; body.z = Math.max(pz + (Z - pz) * t, land.height(body.x, body.y)); body.eyeX = body.x + pox + (ox - pox) * t; body.eyeY = body.y + poy + (oy - poy) * t; body.eyeZ = body.z + pl + (lift - pl) * t;
    body.vx = vx; body.vy = vy; body.vz = vz; body.onGround = contact; body.mode = mode;
    const s = contact && !boxed ? land.slope(X, Y) : null, up = s ? s.x * vx + s.y * vy : 0; body.speed = Math.sqrt(vx * vx + vy * vy + up * up); if (body.speed < 1e-3) body.speed = 0;
  }
  body.put(x, y);
  return body;
}

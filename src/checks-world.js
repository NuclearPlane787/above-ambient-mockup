// Is it a good world, and not only a playable one? Seven checks beside the nine in checks.js, which registers them and lends
// its walking tools through ctx (importing them here would go round in a circle). The limits are in LIMITS; the numbers
// below only say how a thing is measured.
import { LIMITS, RESOURCES, REQUIRED_SITES, REGION_MAIN_SITE } from './constants.js';
import { dist, inPolygon, nearestOnLine, resample, siteFrame, siteDistance } from './geometry.js';
import { meanAt } from './climate.js';

const EMPTY_CELL_M = 16;                                       // land is counted in squares this wide
const HUB_CELL_M = 16, HUB_LINK_M = 224, HUB_EDGE_M = 232, HUB_TRIES = 20000;   // walking squares; longest way between two pieces of them; no spot this near the map's edge; draws before giving up
const SINK_REACH_M = LIMITS.sink.reach_m ?? 1500;              // a site's sink is at most this far from its edge
const ICE_KG_M3 = 917, MELT_J_KG = 334000, YEAR_S = 365.25 * 86400, SHORE_M = 4;
const NEIGHBOUR_M = 150, OPEN_GAP_M = 400;                     // regions this near are neighbours; this near with no third one between, too
const LINE_M = 10, CLIFF_TAN = 1, ICE_EDGE_M = 8, BORDER_EVERY_M = 200, BORDER_SIDE_M = 300, OUTLINE_M = 25;

const m0 = (v) => `${Math.round(v)} m`, pc1 = (v) => `${(v * 100).toFixed(1)}%`, c1 = (v) => `${v.toFixed(1)} °C`, at = (x, y) => `(${Math.round(x)}, ${Math.round(y)})`;
const mw = (v) => (v < 9.95 ? `${v.toFixed(1)} MW` : `${Math.round(v)} MW`), count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []), has = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
const good = (text, more) => ({ ok: true, text, ...more }), bad = (text, more) => ({ ok: false, text, ...more });
const half = (w) => (w.n - 1) * w.step / 2, onMap = (w, x, y) => Math.abs(x) <= half(w) && Math.abs(y) <= half(w);
const nearIdx = (w, x, y) => { const k = w.n - 1, f = (v) => Math.max(0, Math.min(k, Math.round(v / w.step))); return f(half(w) - y) * w.n + f(x + half(w)); };
const eraOf = (s) => s.era ?? REQUIRED_SITES[s.id]?.era, nameOf = (o) => { const s = o.name || String(o.id ?? '?').replace(/_/g, ' '); return s[0].toUpperCase() + s.slice(1); };
// The member of a set of points nearest to its middle: the middle itself may lie outside (an island, a bend).
function middleOf(P) {
  let x = 0, y = 0, best = null, d = Infinity; for (const p of P) { x += p[0]; y += p[1]; } x /= P.length; y /= P.length;
  for (const p of P) { const q = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); if (q < d) { d = q; best = p; } }
  return best;
}
const depositsOn = (layout, world) => list(layout.deposits).filter((d) => has(d) && RESOURCES[d.resource] && onMap(world, d.x, d.y));

// ---- 1. places: deposits nearer to each other than apart_m are one place ----
export function placesOf(D, apart = LIMITS.places.apart_m) {
  const g = D.map((_, i) => i), top = (i) => (g[i] === i ? i : (g[i] = top(g[i])));
  for (let i = 0; i < D.length; i++) for (let j = 0; j < i; j++) if (dist(D[i].x, D[i].y, D[j].x, D[j].y) < apart) g[top(i)] = top(j);
  const by = new Map(); D.forEach((d, i) => { const k = top(i); by.set(k, [...(by.get(k) ?? []), d]); });
  return [...by.values()].map((v) => ({ deposits: v, x: v.reduce((s, d) => s + d.x, 0) / v.length, y: v.reduce((s, d) => s + d.y, 0) / v.length }));
}
function checkPlaces(layout, world) {
  const { apart_m, least } = LIMITS.places, all = depositsOn(layout, world);
  return Object.entries(RESOURCES).map(([id, r]) => {
    const D = all.filter((d) => d.resource === id), P = placesOf(D), need = least[r.era] ?? 1, name = `${r.name} (Era ${r.era})`, item = { value: P.length, limit: need, points: P.map((p) => [p.x, p.y]) };
    if (!D.length) return bad(`${name}: no deposit on the map, at least ${need} needed`, item);
    const cx = P.reduce((t, p) => t + p.x, 0) / P.length, cy = P.reduce((t, p) => t + p.y, 0) / P.length, merged = D.length > P.length ? `. ${count(D.length, 'deposit')}, but those nearer than ${m0(apart_m)} to each other count as one` : '';
    // one deposit: point at it. Several: a star from their middle to each, so the map shows them all
    return (P.length >= need ? good : bad)(`${name}: ${count(P.length, 'place')}, at least ${need}: ${P.map((p) => at(p.x, p.y)).join(' ')}${merged}`, { ...item, ...(D.length === 1 ? { x: D[0].x, y: D[0].y } : { line: D.flatMap((d) => [[cx, cy], [d.x, d.y]]) }) });
  });
}

// ---- 2. empty land ----
export function emptyLand(layout, world, cellM = EMPTY_CELL_M) {
  const D = depositsOn(layout, world), k = Math.max(1, Math.round(cellM / world.step)), n = Math.floor((world.n - 1) / k) + 1, cell = k * world.step, H = half(world), N = n * n;
  const near = new Float32Array(N).fill(-1), X = Float64Array.from(D, (d) => d.x), Y = Float64Array.from(D, (d) => d.y), far2 = LIMITS.empty.far_m ** 2; let dry = 0, far = 0;
  for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) {
    if (world.waterKind[(r * world.n + c) * k]) continue;
    const x = c * cell - H, y = H - r * cell; let b = Infinity;
    for (let q = 0; q < X.length; q++) { const dx = X[q] - x, dy = Y[q] - y, d = dx * dx + dy * dy; if (d < b) b = d; }
    near[i] = b; dry++; if (b > far2) far++;
  }
  const sorted = near.filter((v) => v >= 0).sort(), seen = new Uint8Array(N); let big = null;
  for (let s = 0; s < N; s++) if (near[s] > far2 && !seen[s]) {      // patches: squares that touch along a side
    const P = [s]; seen[s] = 1;
    for (let q = 0; q < P.length; q++) { const i = P[q], c = i % n; for (const j of [c ? i - 1 : -1, c < n - 1 ? i + 1 : -1, i - n, i + n]) if (j >= 0 && j < N && !seen[j] && near[j] > far2) { seen[j] = 1; P.push(j); } }
    if (!big || P.length > big.length) big = P;
  }
  const xy = (i) => [(i % n) * cell - H, H - Math.floor(i / n) * cell], out = { dry_km2: dry * cell * cell / 1e6, share: dry ? far / dry : 0, median_m: dry ? Math.sqrt(sorted[dry >> 1]) : 0, patch: null };
  if (big && D.length) {
    const [x, y] = middleOf(big.map(xy)), i = big.reduce((a, b) => (near[b] > near[a] ? b : a)), d = D.reduce((a, b) => (dist(b.x, b.y, x, y) < dist(a.x, a.y, x, y) ? b : a));
    out.patch = { x, y, km2: big.length * cell * cell / 1e6, far_m: Math.sqrt(near[i]), nearest: d };
  }
  return out;
}
function checkEmpty(layout, world) {
  const { far_m, most_far, median_m } = LIMITS.empty; if (!depositsOn(layout, world).length) return [bad('No deposit on the map: all of its land is empty')];
  const e = emptyLand(layout, world), p = e.patch; if (!e.dry_km2) return [bad('No dry land on the map')];
  const where = p && { x: p.x, y: p.y, line: [[p.x, p.y], [p.nearest.x, p.nearest.y]] };
  const patch = p ? ` Largest empty patch: ${p.km2.toFixed(2)} km² around ${at(p.x, p.y)}, up to ${m0(p.far_m)} from a deposit; from its middle the nearest is ${RESOURCES[p.nearest.resource].name.toLowerCase()} at ${at(p.nearest.x, p.nearest.y)}` : '';
  return [(e.share <= most_far ? good : bad)(`${pc1(e.share)} of the ${e.dry_km2.toFixed(1)} km² of dry land is more than ${m0(far_m)} from any deposit, limit ${pc1(most_far)}.${patch}`, { ...where, value: e.share, limit: most_far }),
    (e.median_m < median_m ? good : bad)(`Half of the dry land is within ${m0(e.median_m)} of a deposit, limit ${m0(median_m)}`, { ...where, value: e.median_m, limit: median_m })];
}

// ---- 3. no hub ----
// All walks between many spots need one search of the whole map for each spot. On checks.js's 8 m grid the three draws take
// half a minute, so this has a grid of its own: 16 m squares, open where the 8 m moves through them are, whole numbers
// (256 = one square) and flat arrays. A search opens its squares ring by ring, each ring one square wide.
// Ways too narrow for the wide squares would be lost, and with them whole valleys. So every piece but the largest spreads over
// the 8 m grid until it meets another one: there the two squares get a link as long as the walk between them, one every 64 m.
function linksOf(g, canMove, n, f, piece) {
  const N = g.n * g.n, from = new Int32Array(N).fill(-1), far = new Float32Array(N), queue = new Int32Array(N), M = g.moves, best = new Map(), size = []; let end = 0;
  for (const p of piece) size[p] = (size[p] ?? 0) + 1; size[0] = 0; const main = size.reduce((a, v, p) => (v > size[a] ? p : a), 0), square = (r, c) => (r % f || c % f ? -1 : piece[r / f * n + c / f] ? r / f * n + c / f : -1);
  for (let i = 0; i < piece.length; i++) if (piece[i] && piece[i] !== main) { const q = ((i / n | 0) * g.n + i % n) * f; from[q] = i; queue[end++] = q; }
  for (let a = 0; a < end; a++) {
    const q = queue[a], c = q % g.n, r = (q - c) / g.n, o = from[q];
    for (const m of M) {
      const c2 = c + m.dc, r2 = r + m.dr; if (c2 < 0 || r2 < 0 || c2 >= g.n || r2 >= g.n || !canMove(g, (r * g.fine + c) * g.k, m)) continue;
      const j = r2 * g.n + c2, own = square(r2, c2), t = own >= 0 ? own : from[j], d = far[q] + m.len + (own >= 0 || t < 0 ? 0 : far[j]); if (d > HUB_LINK_M) continue;
      if (t < 0) { from[j] = o; far[j] = d; queue[end++] = j; continue; }
      const p1 = piece[o], p2 = piece[t]; if (p1 === p2) continue;
      const key = (Math.min(p1, p2) * size.length + Math.max(p1, p2)) * 65536 + (r >> 3) * 256 + (c >> 3), old = best.get(key); if (!old || d < old.d) best.set(key, { d, a: o, b: t });
    }
  }
  return [...best.values()];
}
const grids = new WeakMap();
function hubGrid(g, canMove, cellM) {
  const f = Math.max(1, Math.round(cellM / g.cell)), made = grids.get(g) ?? grids.set(g, new Map()).get(g); if (made.has(f)) return made.get(f);
  const n = Math.floor((g.n - 1) / f) + 1, N = n * n, k = f * g.k, open = new Uint16Array(N), M = g.moves, hop = Int32Array.from(M, (m) => m.dr * n + m.dc);
  for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) for (let m = 0; m < 16; m++) {
    const { dc, dr } = M[m]; if (c + dc < 0 || r + dr < 0 || c + dc >= n || r + dr >= n) continue;
    let q = (r * g.fine + c) * k, s = 0; for (; s < f && canMove(g, q, M[m]); s++) q += (dr * g.fine + dc) * g.k;
    if (s === f) open[i] |= 1 << m;
  }
  const piece = new Int32Array(N), stack = new Int32Array(N);  // which squares hang together: 1, 2, 3...; 0 = no way in or out
  for (let s = 0, id = 0; s < N; s++) if (open[s] && !piece[s]) { let top = 1; stack[0] = s; piece[s] = ++id; while (top) { const i = stack[--top]; for (let m = open[i]; m; m &= m - 1) { const j = i + hop[31 - Math.clz32(m & -m)]; if (!piece[j]) { piece[j] = id; stack[top++] = j; } } } }
  const link = new Map(), cell = f * g.cell, up = Int32Array.from({ length: 1 + piece.reduce((a, b) => Math.max(a, b), 0) }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  if (f > 1) for (const { a, b, d } of linksOf(g, canMove, n, f, piece)) { for (const [i, j] of [[a, b], [b, a]]) { if (!link.has(i)) link.set(i, []); link.get(i).push([j, Math.round(256 * d / cell)]); } up[top(piece[a])] = top(piece[b]); }
  const linked = new Uint8Array(N); for (const i of link.keys()) linked[i] = 1; for (let i = 0; i < N; i++) piece[i] = top(piece[i]);
  const G = { n, cell, open, piece, hop, link, linked, len: Int32Array.from(M, (m) => Math.round(256 * Math.sqrt(m.dc * m.dc + m.dr * m.dr))), dist: new Int32Array(N), prev: new Int32Array(N), done: new Uint8Array(N), ring: Array.from({ length: link.size ? 16 : 4 }, () => new Int32Array(N)) };
  made.set(f, G); return G;
}
const FAR = 0x7fffffff;
// Shortest walks from one square until every goal (goal[i] = 1) is reached; prev leads back. goals = how many there are.
function search(G, from, goal, goals) {
  const { open, hop, len, link, linked, dist: d, prev, done, ring } = G, last = ring.length - 1, size = new Int32Array(last + 1); let waiting = 1;
  d.fill(FAR); done.fill(0); d[from] = 0; prev[from] = -1; ring[0][0] = from; size[0] = 1;
  for (let b = 0; waiting > 0; b = (b + 1) & last) {
    const R = ring[b];
    while (size[b] > 0) {
      const i = R[--size[b]]; waiting--; if (done[i]) continue; done[i] = 1; if (goal[i] && --goals <= 0) return;
      const di = d[i];
      for (let m = open[i]; m; m &= m - 1) {
        const k = 31 - Math.clz32(m & -m), j = i + hop[k], v = di + len[k];
        if (v < d[j]) { d[j] = v; prev[j] = i; const t = (v >> 8) & last; ring[t][size[t]++] = j; waiting++; }
      }
      if (linked[i]) for (const [j, l] of link.get(i)) if (di + l < d[j]) { d[j] = di + l; prev[j] = i; const t = (d[j] >> 8) & last; ring[t][size[t]++] = j; waiting++; }
    }
  }
}
// The spots of one draw: [x, y], outside the start's region, dry, off the ice, and reached by a walk from the start.
export function hubSpots(layout, world, field, seed, many = LIMITS.hub.spots) {
  const H = half(world) - HUB_EDGE_M, home = list(layout.regions).find((r) => list(r.polygon).length > 2 && inPolygon(r.polygon, layout.start.x, layout.start.y)), out = [];
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let t = 0; t < HUB_TRIES && out.length < many; t++) {
    const x = rnd() * 2 * H - H, y = rnd() * 2 * H - H; if (home && inPolygon(home.polygon, x, y)) continue;
    const i = nearIdx(world, x, y); if (world.waterKind[i] || world.ice?.[i]) continue;
    if (field.dist[Math.round((half(world) - y) / field.step) * field.n + Math.round((x + half(world)) / field.step)] < Infinity) out.push([x, y]);
  }
  return out;
}
// The square each spot stands for: the nearest one of the piece of ground that most of them are on, or -1.
function hubNodes({ n, cell, piece }, spots, H) {
  const near = (x, y, ok) => {
    const c0 = Math.round((x + H) / cell), r0 = Math.round((H - y) / cell); let best = -1, bd = Infinity;
    for (let r = Math.max(0, r0 - 3); r <= Math.min(n - 1, r0 + 3); r++) for (let c = Math.max(0, c0 - 3); c <= Math.min(n - 1, c0 + 3); c++) { const d = (r - r0) ** 2 + (c - c0) ** 2; if (d < bd && ok(piece[r * n + c])) { bd = d; best = r * n + c; } }
    return best;
  };
  const votes = new Map(); for (const [x, y] of spots) { const p = piece[near(x, y, Boolean)]; if (p) votes.set(p, (votes.get(p) ?? 0) + 1); }
  const main = [...votes].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0])[0]; return spots.map(([x, y]) => near(x, y, (p) => p && p === main));
}
// Do the walks from the start to every spot come out as long as on the 8 m grid? If not, the wide squares miss a way.
function agrees(G, node, spots, field, H) {
  search(G, node[0], new Uint8Array(G.dist.length), Infinity);
  return spots.every(([x, y], k) => { const d = field.dist[Math.round((H - y) / field.step) * field.n + Math.round((x + H) / field.step)]; return G.dist[node[k]] * G.cell / 256 < d * 1.05 + 100; });
}
// How many of all walks between the spots pass each square of square_m, tried at four offsets -> the busiest, no two of them neighbours
export function hubTraffic(layout, world, ctx, seed, many = LIMITS.hub.spots, cells) {
  const S = LIMITS.hub.square_m, H = half(world), { start } = layout, field = ctx.walkField(world, start.x, start.y), spots = hubSpots(layout, world, field, seed, many), from = [[start.x, start.y], ...spots]; let G, node;
  // the wide squares do it when no spot is cut off on them and the walks from the start agree; else the 8 m grid, in three times the time
  for (const cellM of cells ?? [HUB_CELL_M, field.step]) { G = hubGrid(field.graph, ctx.canMove, cellM); node = hubNodes(G, from, H); if (!node.includes(-1) && agrees(G, node, from, field, H)) break; }
  node = node.slice(1).filter((i) => i >= 0);
  const { n, cell, prev } = G;
  // From each spot to all the more central ones, so most searches stay small.
  const C = node.map((i) => i % n), R = node.map((i) => Math.floor(i / n)), mc = C.reduce((a, b) => a + b, 0) / node.length, mr = R.reduce((a, b) => a + b, 0) / node.length, off = (i) => (i % n - mc) ** 2 + (Math.floor(i / n) - mr) ** 2; node.sort((a, b) => off(a) - off(b) || a - b);
  // the squares a place lies in, across and down, at each offset; places are counted in half steps, so the middle of a move counts too
  const offs = [[0, 0], [S / 2, 0], [0, S / 2], [S / 2, S / 2]], W = Math.ceil(2 * H / S) + 2, lane = (o) => Uint8Array.from({ length: 2 * n }, (_, q) => Math.floor((q * cell / 2 + o) / S)), cols = offs.map((o) => lane(o[0])), rows = offs.map((o) => lane(o[1]));
  const hits = offs.map(() => new Uint32Array(W * W)), stamp = offs.map(() => new Uint32Array(W * W)), goal = new Uint8Array(n * n); let walks = 0;
  for (let a = 1; a < node.length; a++) {
    let goals = 0; for (let b = 0; b < a; b++) if (!goal[node[b]]) { goal[node[b]] = 1; goals++; }
    search(G, node[a], goal, goals);
    for (let b = 0; b < a; b++) {
      goal[node[b]] = 0; walks++;
      for (let i = node[b], c = i % n, r = (i - c) / n; ;) {
        const p = prev[i], pc = p < 0 ? c : p % n, pr = p < 0 ? r : (p - pc) / n;
        for (let k = 0; k < 4; k++) for (let e = 0; e < 2; e++) { const s = rows[k][r + (e ? pr : r)] * W + cols[k][c + (e ? pc : c)]; if (stamp[k][s] !== walks) { stamp[k][s] = walks; hits[k][s]++; } }
        if (p < 0) break; i = p; c = pc; r = pr;
      }
    }
  }
  const all = []; hits.forEach((h, k) => h.forEach((v, s) => { if (v) all.push({ share: v / walks, x: (s % W + 0.5) * S - offs[k][0] - H, y: H - ((Math.floor(s / W) + 0.5) * S - offs[k][1]) }); }));
  all.sort((p, q) => q.share - p.share); const top = []; for (const p of all) if (top.length < 4 && !top.some((q) => dist(p.x, p.y, q.x, q.y) < 1.75 * S)) top.push(p);
  return { spots: node.length, walks, top, cell_m: cell };
}
function checkHub(layout, world, ctx) {
  const { square_m: S, spots, seeds, most } = LIMITS.hub, s = layout.start;
  if (!has(s) || !onMap(world, s.x, s.y)) return [bad('No start point on the map to walk from')];
  if (ctx.slow === false) return [good(world.step > 4 ? `Not measured on this coarse map (${m0(world.step)} samples); the full map does it` : 'Left out of this pass, since it takes a second or two', { skipped: true })];
  return seeds.map((seed, i) => {
    const t = hubTraffic(layout, world, ctx, seed), name = `Draw ${i + 1} of ${seeds.length}`, b = t.top[0];
    if (t.spots < spots || !b) return bad(`${name}: only ${t.spots} of ${spots} random spots outside the start's region can be walked to`, { x: s.x, y: s.y, value: t.spots, limit: spots });
    const q = S / 2, item = { x: b.x, y: b.y, value: b.share, limit: most, line: [[-q, -q], [q, -q], [q, q], [-q, q], [-q, -q]].map(([u, v]) => [b.x + u, b.y + v]), top: t.top };
    return (b.share <= most ? good : bad)(`${name}: ${pc1(b.share)} of ${t.walks} walks pass the busiest ${m0(S)} square, around ${at(b.x, b.y)}, limit ${pc1(most)}${t.top[1] ? `; next ${pc1(t.top[1].share)} around ${at(t.top[1].x, t.top[1].y)}` : ''}`, item);
  });
}

// ---- 4. choice ----
function checkChoice(layout, world, ctx) {
  const { eras, sites, walk_m } = LIMITS.choice, s = layout.start; if (!has(s) || !onMap(world, s.x, s.y)) return [bad('No start point on the map to walk from')];
  const field = ctx.walkField(world, s.x, s.y);
  return eras.map((era) => {
    const all = list(layout.sites).filter((q) => has(q) && eraOf(q) === era).map((q) => ({ q, p: ctx.pathTo(field, q.x, q.y) })), L = (o) => o.p?.length_m ?? Infinity, near = all.filter((o) => L(o) <= walk_m).sort((a, b) => L(a) - L(b)), rest = all.filter((o) => !near.includes(o));
    const show = rest[0] ?? near[near.length - 1] ?? { q: s }, say = (o) => `${nameOf(o.q)} ${o.p ? m0(L(o)) : `at ${at(o.q.x, o.q.y)} can't be walked to`}`;
    const text = `Era ${era}: ${count(near.length, 'site')} within ${m0(walk_m)} on foot, at least ${sites}${near.length ? `: ${near.map(say).join(', ')}` : ''}${rest.length ? `. Not counted: ${rest.map(say).join(', ')}` : ''}`;
    return (near.length >= sites ? good : bad)(text, { x: show.q.x, y: show.q.y, ...(show.p && { line: show.p.line }), value: near.length, limit: sites });
  });
}

// ---- 5. sinks: how much heat each water can take ----
// Width of an outline across a line's direction, `back` metres before the line's end.
function widthAcross(poly, line, back) {
  let i = line.length - 1, left = back; while (i > 1 && left > dist(line[i][0], line[i][1], line[i - 1][0], line[i - 1][1])) { left -= dist(line[i][0], line[i][1], line[i - 1][0], line[i - 1][1]); i--; }
  const a = line[i], b = line[i - 1], l = dist(a[0], a[1], b[0], b[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, x = a[0] + ux * Math.min(left, l), y = a[1] + uy * Math.min(left, l); let lo = -Infinity, hi = Infinity;
  for (let j = 0; j < poly.length; j++) {                      // where the outline crosses the line square to the flow
    const p = poly[j], q = poly[(j + 1) % poly.length], s = (p[0] - x) * ux + (p[1] - y) * uy, t = (q[0] - x) * ux + (q[1] - y) * uy; if ((s > 0) === (t > 0)) continue;
    const k = s / (s - t), v = (p[0] + (q[0] - p[0]) * k - x) * -uy + (p[1] + (q[1] - p[1]) * k - y) * ux; if (v >= 0) hi = Math.min(hi, v); else lo = Math.max(lo, v);
  }
  return Number.isFinite(hi - lo) ? { width: hi - lo, x, y } : { width: 0, x, y };
}
function sinksOf(layout, world) {
  const K = LIMITS.sink, geo = world?.geometry ?? {}, out = [], H = half(world), drawn = (key, part) => list(geo[key]?.length ? geo[key] : layout?.[key]).filter((o) => list(o[part]).length > (part === 'polygon' ? 2 : 1));
  const wet = (poly, kind, every) => {                         // the water samples inside an outline
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), s = world.step * every, f = (v) => Math.max(0, Math.min(world.n - 1, Math.round(v / s) * every)), P = [];
    for (let r = f(H - Math.max(...ys)); r <= f(H - Math.min(...ys)); r += every) for (let c = f(Math.min(...xs) + H); c <= f(Math.max(...xs) + H); c += every) if (world.waterKind[r * world.n + c] === kind) { const x = c * world.step - H, y = H - r * world.step; if (inPolygon(poly, x, y)) P.push([x, y]); }
    return P;
  };
  const add = (o, kind, v) => out.push({ id: o.id, name: nameOf(o), kind, mw: null, no_limit: false, frozen: !!o.frozen, counts: false, x: null, y: null, ...v });
  for (const o of drawn('lakes', 'polygon')) {
    const P = wet(o.polygon, 1, 1), area = P.length * world.step ** 2, v = area * K.lake_w_m2 / 1e6, [x, y] = P.length ? middleOf(P) : o.polygon[0];
    add(o, 'lake', { mw: v, counts: !o.frozen && v > 0, x, y, area_m2: area, edge: o.polygon, closed: true, why: `${(area / 1e6).toFixed(2)} km² at ${K.lake_w_m2} W/m²${o.frozen ? ', but it is frozen over and does not count' : ''}` });
  }
  for (const o of drawn('rivers', 'points')) {
    const flow = list(layout?.rivers).find((r) => r.id === o.id)?.flow_m3_s ?? o.flow_m3_s, known = Number.isFinite(flow) && flow >= 0, v = known ? flow * K.river_mw_per_m3s : null, [x, y] = o.points[o.points.length >> 1];
    add(o, 'river', { mw: v, counts: known && v > 0 && !o.frozen, x, y, flow_m3_s: known ? flow : null, edge: o.points, reach: (Number.isFinite(o.width) ? o.width : 0) / 2, why: known ? `${flow} m³/s at ${K.river_mw_per_m3s} MW each${o.frozen ? ', but it is frozen and does not count' : ''}` : 'no flow_m3_s in the layout, so the heat it takes can\'t be worked out' });
  }
  for (const o of drawn('glaciers', 'polygon')) {
    const line = list(o.line ?? o.points), front = o.front ?? 30, falls = line.length > 1 && line[0][2] - line[line.length - 1][2] > front, q = falls ? widthAcross(o.polygon, line, o.snout ?? 420) : { width: 0 };
    const v = front * q.width * K.glacier_m_per_year * ICE_KG_M3 * MELT_J_KG / YEAR_S / 1e6, e = line[line.length - 1] ?? middleOf(o.polygon);
    add(o, 'glacier', { mw: v, counts: v > 0, frozen: true, x: e[0], y: e[1], front_m: front, width_m: q.width, edge: o.polygon, closed: true, why: falls ? `a front ${m0(front)} thick and ${m0(q.width)} wide coming down ${m0(K.glacier_m_per_year)} a year, melted` : 'no snout of its own: its ice leaves through the others' });
  }
  for (const o of drawn('sea', 'polygon')) {
    let P = wet(o.polygon, 3, Math.max(1, Math.round(64 / world.step))); if (!P.length) P = wet(o.polygon, 3, 1);   // a wide sea needs few samples, a narrow one all of them
    const [x, y] = P.length ? middleOf(P) : o.polygon[0];
    add(o, 'sea', { no_limit: P.length > 0, counts: P.length > 0 && !o.frozen, x, y, edge: o.polygon, closed: true, why: P.length ? 'no limit' : 'drawn, but no water of it is on the map' });
  }
  return out;
}
// Every lake, river, glacier and sea with the heat it can take: { id, name, kind, mw, no_limit, frozen, counts, x, y, why, ... }.
// mw is null for the sea (no_limit) and for a river without a flow; counts = false: frozen over, or nothing to give.
export const heatSinks = (layout, world) => sinksOf(layout, world).map(({ edge, closed, reach, ...s }) => s);
// From a site's edge to the nearest water of a sink, on the map.
function toSink(site, k, world) {
  const f = siteFrame(site), best = { d: Infinity, x: site.x, y: site.y };
  if (k.closed && inPolygon(k.edge, site.x, site.y)) return { ...best, d: 0 };
  for (const p of (k.shore ??= resample(k.edge, SHORE_M, !!k.closed).filter((q) => onMap(world, q[0], q[1])))) { const d = Math.max(0, siteDistance(site, p[0], p[1], f) - (k.reach ?? 0)); if (d < best.d) { best.d = d; best.x = p[0]; best.y = p[1]; } }
  return best;
}
const can = (k) => (k.no_limit ? 'no limit' : k.mw === null ? 'flow not known' : k.frozen && k.kind !== 'glacier' ? 'frozen over' : mw(k.mw));
function checkSinks(layout, world) {
  const sinks = sinksOf(layout, world), items = [];
  if (!sinks.length) items.push(bad('No lake, river, glacier or sea on the map'));
  for (const k of sinks) items.push((k.mw === null && !k.no_limit ? bad : good)(`${k.name} (${k.kind}): ${k.no_limit ? k.why : k.mw === null ? k.why : `${mw(k.mw)}, ${k.why}`}`, { x: k.x, y: k.y, value: k.no_limit ? Infinity : k.mw ?? undefined }));
  for (const [era, load] of Object.entries(LIMITS.sink.load_mw)) {
    const sites = list(layout.sites).filter((s) => has(s) && eraOf(s) === +era); if (!sites.length) { items.push(bad(`No Era ${era} site to cool`)); continue; }
    for (const s0 of sites) {
      const s = Array.isArray(s0.flat_m) ? s0 : { ...s0, flat_m: REQUIRED_SITES[s0.id]?.flat_m ?? [0, 0] }, near = sinks.map((k) => ({ k, ...toSink(s, k, world) })).sort((a, b) => a.d - b.d);
      const big = near.find((q) => q.k.counts && (q.k.no_limit || q.k.mw >= load)), ok = !!big && big.d <= SINK_REACH_M, small = near.filter((q) => q !== big && q.d <= SINK_REACH_M && !(big && q.d > big.d)).slice(0, 3);
      const text = `${nameOf(s)} (Era ${era}, load ${load} MW, a placeholder): ${big ? `${ok ? '' : 'the nearest sink big enough is '}${big.k.name}, ${can(big.k)}, ${m0(big.d)} from its edge, limit ${m0(SINK_REACH_M)}` : 'no sink on the map is big enough'}${small.length ? `. Nearer, but not enough: ${small.map((q) => `${q.k.name} (${can(q.k)}) at ${m0(q.d)}`).join(', ')}` : ''}`;
      items.push((ok ? good : bad)(text, { x: ok ? big.x : s.x, y: ok ? big.y : s.y, value: big ? big.d : undefined, limit: SINK_REACH_M, sink: ok ? big.k.id : null, ...(big && { line: [[s.x, s.y], [big.x, big.y]] }) }));
    }
  }
  return items;
}

// ---- 6. no sudden borders ----
const surfaceAt = (world, ctx, x, y) => { const i = nearIdx(world, x, y), g = ctx.groundAt(world, x, y); return world.waterKind[i] ? Math.max(g, world.waterLevel[i]) : g; };
function steepAt(w, x, y) {                                    // slope of the ground between four samples, as a tangent
  const k = w.n - 2, c = Math.max(0, Math.min(k, Math.floor((x + half(w)) / w.step))), r = Math.max(0, Math.min(k, Math.floor((half(w) - y) / w.step))), i = r * w.n + c, h = w.h;
  const a = h[i], b = h[i + 1], d = h[i + w.n], e = h[i + w.n + 1], u = Math.max(Math.abs(b - a), Math.abs(e - d)), v = Math.max(Math.abs(d - a), Math.abs(e - b)); return Math.sqrt(u * u + v * v) / w.step;
}
// Does the way from a to b, 8 m longer at both ends, run over the ice's own edge?
function overIceEdge(w, a, b) {
  const L = dist(...a, ...b) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; let on = false, off = false;
  for (let s = -ICE_EDGE_M; s <= L + ICE_EDGE_M; s += w.step / 2) if (w.ice[nearIdx(w, a[0] + ux * s, a[1] + uy * s)]) on = true; else off = true;
  return on && off;
}
function iceNear(w, x, y, reach) {                             // metres to the nearest ice, Infinity beyond reach
  if (w.ice?.[nearIdx(w, x, y)]) return 0; const H = half(w), k = w.n - 1, s = w.step; let best = Infinity;
  for (let r = Math.max(0, Math.ceil((H - y - reach) / s)); r <= Math.min(k, Math.floor((H - y + reach) / s)); r++) for (let c = Math.max(0, Math.ceil((x - reach + H) / s)); c <= Math.min(k, Math.floor((x + reach + H) / s)); c++) if (w.ice[r * w.n + c]) { const dx = c * s - H - x, dy = H - r * s - y, d = dx * dx + dy * dy; if (d < best) best = d; }
  best = Math.sqrt(best); return best <= reach ? best : Infinity;
}
const crosses = (a, b, p, q) => { const s = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); return s(a, b, p) > 0 !== s(a, b, q) > 0 && s(p, q, a) > 0 !== s(p, q, b) > 0; };
// Pairs of regions that meet: { a, b, gap, line: a's outline }. Up to 400 m of open country may lie between them.
export function neighbours(regions) {
  const out = [], R = regions.map((r) => ({ r, line: resample(r.polygon, OUTLINE_M, true) }));
  for (let i = 0; i < R.length; i++) for (let j = 0; j < i; j++) {
    let best = { d: Infinity }; for (const [p, q] of [[R[j], R[i]], [R[i], R[j]]]) for (const s of p.line) { const n = nearestOnLine(q.r.polygon, s[0], s[1], true), d = inPolygon(q.r.polygon, s[0], s[1]) ? 0 : n.d; if (d < best.d) best = { d, p: s, q: d ? [n.x, n.y] : s }; }
    const between = () => resample([best.p, best.q], OUTLINE_M).some((s) => R.some((o) => o !== R[i] && o !== R[j] && inPolygon(o.r.polygon, s[0], s[1])));
    if (best.d <= NEIGHBOUR_M || (best.d <= OPEN_GAP_M && !between())) out.push({ a: R[j].r, b: R[i].r, line: R[j].line, gap: best.d });
  }
  return out;
}
// The changes of the mean temperature inside every 100 m of a straight line, biggest first.
function changes(layout, world, ctx, a, b) {
  const L = dist(a[0], a[1], b[0], b[1]), n = Math.floor(L / LINE_M), w = Math.min(n, Math.round(LIMITS.border.per_m / LINE_M)), T = [], out = [], p = (s) => [a[0] + (b[0] - a[0]) * s * LINE_M / L, a[1] + (b[1] - a[1]) * s * LINE_M / L]; if (n < 1) return out;
  for (let i = 0; i <= n; i++) { const [x, y] = p(i); T.push(meanAt(layout, x, y, surfaceAt(world, ctx, x, y))); }
  for (let i = 0; i + w <= n; i++) { let lo = Infinity, hi = -Infinity; for (let j = i; j <= i + w; j++) { if (T[j] < lo) lo = T[j]; if (T[j] > hi) hi = T[j]; } const [x, y] = p(i + w / 2); out.push({ v: hi - lo, x, y, from: p(i), to: p(i + w), t0: T[i], t1: T[i + w] }); }
  return out.sort((q, s) => s.v - q.v);
}
// Why a change may be sudden there, or null: a cliff across the stretch, or ice.
function excuse(world, cliffs, q) {
  for (const c of cliffs) for (let i = 1; i < c.line.length; i++) if (crosses(q.from, q.to, c.line[i - 1], c.line[i])) return 'across a cliff';
  const L = dist(...q.from, ...q.to), n = Math.max(1, Math.ceil(L / world.step)); for (let i = 0; i <= n; i++) if (steepAt(world, q.from[0] + (q.to[0] - q.from[0]) * i / n, q.from[1] + (q.to[1] - q.from[1]) * i / n) > CLIFF_TAN) return 'across ground steeper than 45°';
  return world.ice && overIceEdge(world, q.from, q.to) ? "over the ice's edge" : null;
}
function worstOf(world, cliffs, C) { let let_go = null; for (const q of C) { const why = excuse(world, cliffs, q); if (!why) return { worst: q, let_go }; let_go ??= { ...q, why }; } return { worst: null, let_go }; }
function mainPoint(layout, r) {
  const s = list(layout.sites).find((q) => q.id === REGION_MAIN_SITE[r.id] && has(q)) ?? list(layout.sites).find((q) => q.region === r.id && has(q)) ?? (has(r.landmark) ? r.landmark : null); return s && [s.x, s.y];
}
function checkBorders(layout, world, ctx) {
  const { most_c, per_m } = LIMITS.border, R = list(layout.regions).filter((r) => list(r.polygon).length > 2 && Number.isFinite(r.climate?.mean_c)), P = neighbours(R), items = [], probes = [];
  if (!P.length) return [bad(R.length < 2 ? 'Fewer than two regions with an outline and a climate' : `No two regions lie within ${m0(OPEN_GAP_M)} of each other: no border to look at`)];
  const cliffs = list(world.geometry?.cliffs?.length ? world.geometry.cliffs : layout.cliffs).map((c) => ({ line: list(c.line ?? c.points) }));
  for (const { a, b, gap, line } of P) {
    const name = `${nameOf(a)} to ${nameOf(b)}`, p = mainPoint(layout, a), q = mainPoint(layout, b), W = p && q && worstOf(world, cliffs, changes(layout, world, ctx, p, q)), w = W?.worst, g = W?.let_go;
    const allowed = g && g.v > most_c ? `. ${c1(g.v)} at ${at(g.x, g.y)} is allowed, ${g.why}` : '', over = w && w.v > most_c, ice = over && world.ice ? iceNear(world, w.x, w.y, 1000) : Infinity;
    if (!W) { items.push(bad(`${name}: ${nameOf(p ? b : a)} has no site and no landmark to measure from`)); }
    else if (!w) { items.push(good(`${name}: all of it across cliffs or the ice's edge${allowed}`, { ...(g && { x: g.x, y: g.y }), line: [p, q] })); }
    else items.push((over ? bad : good)(`${name}: at most ${c1(w.v)} in ${m0(per_m)}, at ${at(w.x, w.y)}, limit ${c1(most_c)}${over ? `. The mean goes from ${c1(w.t0)} to ${c1(w.t1)} there with no cliff to explain it${ice < Infinity ? `; the nearest ice is ${m0(ice)} away, and only its own edge would excuse it` : ''}` : ''}${allowed}`, { x: w.x, y: w.y, value: w.v, limit: most_c, line: [p, q] }));
    // the border itself: from 300 m on one side to 300 m on the other, every 200 m
    for (let i = 0; i < line.length; i += Math.round(BORDER_EVERY_M / OUTLINE_M)) {
      const s = line[i], n = nearestOnLine(b.polygon, s[0], s[1], true); if (n.d > Math.max(NEIGHBOUR_M, gap + NEIGHBOUR_M / 2)) continue;
      const u = line[(i + 1) % line.length], l = dist(s[0], s[1], u[0], u[1]) || 1; let ux = (u[1] - s[1]) / l, uy = (s[0] - u[0]) / l;   // square to a's outline, out of a
      if (n.d > OUTLINE_M && !inPolygon(b.polygon, s[0], s[1])) { ux = (n.x - s[0]) / n.d; uy = (n.y - s[1]) / n.d; } else if (inPolygon(a.polygon, s[0] + ux * 5, s[1] + uy * 5)) { ux = -ux; uy = -uy; }
      const x = (s[0] + n.x) / 2, y = (s[1] + n.y) / 2, from = [x - ux * BORDER_SIDE_M, y - uy * BORDER_SIDE_M], to = [x + ux * BORDER_SIDE_M, y + uy * BORDER_SIDE_M]; if (!onMap(world, ...from) || !onMap(world, ...to)) continue;
      const v = worstOf(world, cliffs, changes(layout, world, ctx, from, to)).worst; probes.push({ name, v: v?.v ?? 0, x: v?.x ?? x, y: v?.y ?? y, line: [from, to] });
    }
  }
  if (probes.length) {
    probes.sort((p, q) => q.v - p.v); const w = probes[0], over = probes.filter((p) => p.v > most_c), spots = []; for (const p of over) if (spots.length < 6 && !spots.some((q) => dist(p.x, p.y, q.x, q.y) < 2 * BORDER_EVERY_M)) spots.push(p);
    items.push(good(`For information, since a line between two sites can miss a bad place: ${count(probes.length, 'short line')} straight across the borders, one every ${m0(BORDER_EVERY_M)}. The worst changes by ${c1(w.v)} in ${m0(per_m)}, at ${at(w.x, w.y)} (${w.name}). ${over.length ? `${over.length} pass ${c1(most_c)}: ${spots.map((p) => `${c1(p.v)} at ${at(p.x, p.y)}`).join(', ')}` : `None passes ${c1(most_c)}`}`, { x: w.x, y: w.y, value: w.v, line: w.line, probes: over.map((p) => ({ v: p.v, x: p.x, y: p.y, name: p.name })) }));
  }
  return items;
}

// ---- 7. pinpoint: can you tell exactly where you are, without the map? ----
// From eye level on every square of dry land you can walk to: something one of a kind near by, and a second one anywhere, each
// standing clear of the land in front by so many degrees. Trees are left out.
export const PINPOINT = { square_m: 32, eye_m: 1.7, near_m: 600, clear_deg: 2, least: 0.8, least_start: 0.85 };
const LANDMARK_R = { cone: (f) => f.r * 0.9, whale: (f) => f.w ?? f.r / 2, horn: (f) => Math.min(f.r, 150), fin: (f) => Math.min(100, lengthOf(f.points) / 2) }, lengthOf = (P) => { let s = 0; for (let i = 1; i < P.length; i++) s += dist(P[i][0], P[i][1], P[i - 1][0], P[i - 1][1]); return s; };
const surfaceOf = (w) => { const S = new Float32Array(w.h.length); for (let i = 0; i < S.length; i++) S[i] = Math.max(0, w.waterKind[i] ? Math.max(w.h[i], w.waterLevel[i]) : w.h[i]); return S; };   // what an eye sees: the land, the water where there is some
function betweenOf(world, S) { const { n, step } = world, H = half(world), top = n - 1.001; return (x, y) => { const c = Math.min(top, Math.max(0, (x + H) / step)), r = Math.min(top, Math.max(0, (H - y) / step)), i = c | 0, j = r | 0, u = c - i, v = r - j, k = j * n + i; return (S[k] * (1 - u) + S[k + 1] * u) * (1 - v) + (S[k + n] * (1 - u) + S[k + n + 1] * u) * v; }; }
// Everything there is one of: { name, x, y, foot, top, r }: the regions' landmarks, the formations, and a named waymark if there is no other of its kind, with a name or without.
// r: this much of the land before its middle is its own, and hides nothing of it
export function oneOfAKind(layout, world, S = surfaceOf(world)) {
  const { n, step } = world, H = half(world), at = betweenOf(world, S), ring = (x, y, r) => { const v = Float32Array.from({ length: 24 }, (_, k) => at(x + Math.cos(k * Math.PI / 12) * r, y + Math.sin(k * Math.PI / 12) * r)).sort(); return v[12]; };
  const highest = (x, y, r) => { let z = -Infinity; for (let b = -Math.ceil(r / step); b <= r / step; b++) for (let a = -Math.ceil(r / step); a <= r / step; a++) { const X = x + a * step, Y = y + b * step; if (a * a + b * b > r * r / step / step || Math.abs(X) > H || Math.abs(Y) > H) continue; const i = Math.round((H - Y) / step) * n + Math.round((X + H) / step); if (S[i] > z) z = S[i]; } return z; };
  const ofLand = (o, r) => ({ name: nameOf(o), x: o.x, y: o.y, r, foot: ring(o.x, o.y, r), top: highest(o.x, o.y, Math.min(r, 200)) }), kinds = {}, marks = list(layout.marks).filter((m) => { if (has(m)) kinds[m.kind] = (kinds[m.kind] ?? 0) + 1; return has(m) && m.name; });
  const featureAt = (m) => { let best = null, d = Infinity; for (const f of list(layout.features)) { const far = f.points ? nearestOnLine(f.points, m.x, m.y).d : dist(f.x, f.y, m.x, m.y); if (f.kind !== 'pit' && f.kind !== 'flow' && far < Math.max(30, (f.r ?? 0) / 2) && far < d) { d = far; best = f; } } return best; };
  return [
    ...list(layout.regions).map((r) => r.landmark).filter(has).map((m) => { const f = featureAt(m); return ofLand(m, f ? Math.max(25, LANDMARK_R[f.kind]?.(f) ?? f.r) : 150); }),
    ...list(layout.formations).filter(has).map((f) => { const r = Math.min(f.width_m / 2, 40); if (f.made === 'land') return { ...ofLand(f, Math.max(20, f.width_m / 2)), r }; const foot = at(f.x, f.y); return { name: nameOf(f), x: f.x, y: f.y, r, foot, top: foot + f.height_m }; }),   // a mesh stands on its foot; land is as high as it is
    ...marks.filter((m) => kinds[m.kind] === 1).map((m) => { const foot = at(m.x, m.y); return { name: m.name, x: m.x, y: m.y, r: 4, foot, top: foot + (m.size_m ?? 5) }; }),
  ];
}
// What every square says: 0: nothing near by is in view, 1: something is, but no second one, 2: exactly where you are; 255: water, or out of reach. field: the walk from the start
export function pinpoint(layout, world, field) {
  const S = surfaceOf(world), at = betweenOf(world, S), T = oneOfAKind(layout, world, S), H = half(world), { square_m: Q, eye_m, near_m, clear_deg } = PINPOINT, N = Math.floor(2 * H / Q), says = new Uint8Array(N * N).fill(255), least = clear_deg * Math.PI / 180, many = T.length;
  const X = Float64Array.from(T, (t) => t.x), Y = Float64Array.from(T, (t) => t.y), top = Float64Array.from(T, (t) => t.top), foot = Float64Array.from(T, (t) => t.foot), R = Float64Array.from(T, (t) => t.r), far2 = Float64Array.from(T, (t) => (Math.max(t.r + 4, (t.top - t.foot) / 2 / Math.tan(least / 2))) ** 2), D = new Float64Array(many), order = [];   // beyond far2 all of it is less than clear_deg tall
  // is enough of it clear of the land between? Out from the eye, until something hides it
  const clear = (x, y, e, k) => {
    const d = D[k]; if (d < R[k] + 4) return true; const up = Math.atan((top[k] - e) / d); if (up - Math.atan((foot[k] - e) / d) < least) return false;
    const over = Math.tan(up - least), ux = (X[k] - x) / d, uy = (Y[k] - y) / d, end = d - R[k]; for (let t = 8; t < end; t += t < 400 ? 6 : 12) if (at(x + ux * t, y + uy * t) - e > over * t) return false; return true;
  };
  for (let r = 0, i = 0; r < N; r++) for (let c = 0; c < N; c++, i++) {
    const x = (c + 0.5) * Q - H, y = H - (r + 0.5) * Q, j = nearIdx(world, x, y); if (world.waterKind[j] || !(field.dist[Math.round((H - y) / field.step) * field.n + Math.round((x + H) / field.step)] < Infinity)) continue;
    const e = at(x, y) + eye_m; order.length = 0; for (let k = 0; k < many; k++) { const a = X[k] - x, b = Y[k] - y, q = a * a + b * b; if (q < far2[k]) { D[k] = Math.sqrt(q); order.push(k); } }
    let near = -1; for (const k of order) if (D[k] < near_m && clear(x, y, e, k)) { near = k; break; }
    if (near < 0) { says[i] = 0; continue; }
    says[i] = 1; order.sort((a, b) => (top[b] - foot[b]) / D[b] - (top[a] - foot[a]) / D[a]); for (const k of order) if (k !== near && clear(x, y, e, k)) { says[i] = 2; break; }
  }
  return { says, n: N, things: T };
}
// A formation is as wide as it says across its front and at most 30 m deep here: no railway through it, no site under it, nothing of it in the runway's approaches
function inTheWay(layout, world) {
  const F = list(layout.formations).filter(has), rails = list(world.geometry?.routes).filter((r) => r.kind === 'rail' && list(r.line).length > 1), runway = list(layout.sites).find((s) => s.id === 'runway' && has(s) && Array.isArray(s.flat_m)), out = []; if (!F.length) return out;
  const ground = betweenOf(world, surfaceOf(world)), fr = runway && siteFrame(runway);
  for (const f of F) {
    const a = (f.yaw_deg ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), w = (f.width_m ?? 0) / 2, deep = Math.min(w, 15), P = []; for (let u = -w; u <= w; u += Math.max(4, w / 8)) P.push([f.x + u * c, f.y - u * s]); const say = (what, x, y) => out.push(bad(`${nameOf(f)} at ${at(f.x, f.y)} ${what}`, { x: x ?? f.x, y: y ?? f.y }));
    for (const r of rails) { const q = P.map((p) => nearestOnLine(r.line, p[0], p[1])).reduce((m, v) => (v.d < m.d ? v : m)); if (q.d < deep + 4) say(`stands on the railway ${nameOf(r)}`, q.x, q.y); }
    for (const o of list(layout.sites)) if (has(o) && Array.isArray(o.flat_m) && P.some((p) => siteDistance(o, p[0], p[1]) < deep)) say(`stands on the site ${nameOf(o)}`);
    if (runway) for (const p of P) { const dx = p[0] - runway.x, dy = p[1] - runway.y, u = Math.abs(dx * fr.ux + dy * fr.uy) - fr.hl, v = Math.abs(dx * fr.vx + dy * fr.vy); if (u < 0 || u > LIMITS.approach_length_m || v > fr.hw) continue; const end = Math.sign(dx * fr.ux + dy * fr.uy), over = Math.max(0, ground(f.x, f.y)) + (f.made === 'land' ? 0 : f.height_m) - ground(runway.x + end * fr.hl * fr.ux, runway.y + end * fr.hl * fr.uy) - u * LIMITS.approach_slope; if (over > 0) { say(`stands ${m0(over)} into the runway's approach`); break; } }
  }
  return out.length ? out : [good(`None of the ${count(F.length, 'formation')} stands on a railway, on a site or in the runway's approaches`, { x: F[0].x, y: F[0].y })];
}
function checkPinpoint(layout, world, ctx) {
  if (!has(layout.start)) return [bad('The layout has no start point to walk from')];
  const { square_m: Q, near_m, least, least_start } = PINPOINT, field = ctx.field ?? ctx.walkField(world, layout.start.x, layout.start.y), { says, n, things } = pinpoint(layout, world, field), H = half(world), km2 = (q) => q * Q * Q / 1e6, xy = (i) => [(i % n + 0.5) * Q - H, H - (Math.floor(i / n) + 0.5) * Q];
  const home = list(layout.regions).find((r) => list(r.polygon).length > 2 && inPolygon(r.polygon, layout.start.x, layout.start.y)), all = [0, 0, 0], start = [0, 0, 0], inHome = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) if (says[i] < 3) { all[says[i]]++; if (home && inPolygon(home.polygon, ...xy(i))) { inHome[i] = 1; start[says[i]]++; } }
  const sum = (v) => v[0] + v[1] + v[2], share = (v) => v[2] / (sum(v) || 1), items = []; if (!sum(all)) return [bad('No dry land can be walked to from the start')];
  // where it doesn't: patches of squares that touch, the largest first
  const seen = new Uint8Array(n * n), patches = []; for (let s = 0; s < n * n; s++) if (says[s] < 2 && !seen[s]) { const P = [s]; seen[s] = 1; for (let q = 0; q < P.length; q++) { const c = P[q] % n, r = (P[q] - c) / n; for (let b = Math.max(0, r - 1); b <= Math.min(n - 1, r + 1); b++) for (let a = Math.max(0, c - 1); a <= Math.min(n - 1, c + 1); a++) { const j = b * n + a; if (!seen[j] && says[j] < 2) { seen[j] = 1; P.push(j); } } } patches.push(P); }
  patches.sort((a, b) => b.length - a.length); const spotOf = (P) => {
    const [x, y] = middleOf(P.map(xy)), t = things.length ? things.reduce((a, b) => (dist(b.x, b.y, x, y) < dist(a.x, a.y, x, y) ? b : a)) : null, d = t ? dist(t.x, t.y, x, y) : Infinity, alone = P.filter((i) => says[i] === 1).length > P.length / 2;
    return { x, y, km2: km2(P.length), start: inHome[P[0]] === 1, text: `${km2(P.length).toFixed(2)} km² around ${at(x, y)}${inHome[P[0]] ? `, in ${nameOf(home)}` : ''}: ${alone ? 'one in view, no second' : !t ? 'nothing to steer by' : d < near_m ? `${t.name}, ${m0(d)} away, is hidden or too low` : `the nearest is ${t.name}, ${m0(d)} away`}` };
  }, spots = patches.slice(0, 8).map(spotOf), worst = (mine) => { const P = mine ? patches.find((q) => inHome[q[0]]) : patches[0]; return P ? spotOf(P) : null; };
  const line = (v, name, limit, w) => (share(v) >= limit ? good : bad)(`${name}: ${pc1(share(v))} of the ${km2(sum(v)).toFixed(1)} km² of dry land you can walk to says exactly where you are, at least ${pc1(limit)}. Nothing one of a kind in view within ${near_m} m: ${pc1(v[0] / (sum(v) || 1))}; only that one, no second: ${pc1(v[1] / (sum(v) || 1))}${w ? `. Worst: ${w.text}` : ''}`, { x: w?.x ?? layout.start.x, y: w?.y ?? layout.start.y, value: share(v), limit });
  items.push(line(all, 'Everywhere', least, worst(false))); if (home && sum(start)) items.push(line(start, nameOf(home), least_start, worst(true)));
  for (const o of inTheWay(layout, world)) items.push(o); const marks = list(layout.regions).filter((r) => has(r.landmark)).length, own = list(layout.formations).filter(has).length, twins = list(layout.marks).filter((m) => has(m) && m.name && !things.some((t) => t.name === m.name)).map((m) => m.name);
  if (spots.length) items.push(good(`For information, the ${spots.length} largest of ${count(patches.length, 'area')} without: ${spots.map((s) => s.text).join('; ')}`, { x: spots[0].x, y: spots[0].y, points: spots.map((s) => [s.x, s.y]), spots }));
  items.push(good(`${count(things.length, 'one-of-a-kind thing')}: ${count(marks, 'landmark')}, ${count(own, 'formation')}, ${count(things.length - marks - own, 'named waymark')}${twins.length ? `. Not counted, because there are more of their kind: ${twins.join(', ')}` : ''}`, { x: things[0]?.x ?? layout.start.x, y: things[0]?.y ?? layout.start.y, points: things.map((t) => [t.x, t.y]) }));
  return items;
}

// [id, title, check(layout, world, ctx)]; ctx = { ...WALK_TOOLS, slow } from checks.js
export const WORLD_CHECKS = [['places', 'Several places for every resource', checkPlaces], ['empty', 'Little empty land', checkEmpty], ['hub', 'No hub: walks spread over the map', checkHub],
  ['choice', 'A choice of sites in Eras 4 to 6', checkChoice], ['sinks', 'Every site has a sink big enough', checkSinks], ['borders', 'No sudden borders', checkBorders], ['pinpoint', 'Pinpoint: you can tell exactly where you are', checkPinpoint]];

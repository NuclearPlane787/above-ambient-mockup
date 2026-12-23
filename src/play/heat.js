// Heat: one air temperature for each room, walls in layers, air through doors and vents, by the rules of GAME-BRIEF.md ("Heat in
// the mockup"). Pure. Watts, joules, metres, °C, and real seconds: every heat capacity is divided by HEAT.fast.
// A step is implicit: all layers of all walls and the air of all rooms are solved together for its end. So it is stable at any
// dt, and what leaves one place arrives at the next to the last digit.
const FLAT_M = 1e-9;

// One m² of a wall, made ready for steps of dt. g: W/K from the air into the first layer, from layer to layer, and out again.
// m, e: the pivots and factors of its three-banded equations. u, v: what 1 °C more in the air on either side adds to each layer.
function slab(mat, inner, dt, H) {
  const n = mat.layers, R = mat.d / mat.k / n, c = mat.c * 1000 / n / H.fast / dt, g = new Float64Array(n + 1).fill(1 / R), m = new Float64Array(n), e = new Float64Array(n);
  g[0] = 1 / (H.r_in + R / 2); g[n] = 1 / ((inner ? H.r_in : H.r_out) + R / 2);
  for (let i = 0; i < n; i++) { m[i] = 1 / (c + g[i] + g[i + 1] - (i ? g[i] * e[i - 1] : 0)); e[i] = g[i + 1] * m[i]; }
  const s = { n, c, g, m, e }, one = (at, q) => { const x = new Float64Array(n); x[at] = q; return solve(s, x, x); }; s.u = one(0, g[0]); s.v = one(n - 1, g[n]); return s;
}
function solve({ n, g, m, e }, rhs, x) {
  x[0] = rhs[0] * m[0]; for (let i = 1; i < n; i++) x[i] = (rhs[i] + g[i] * x[i - 1]) * m[i];
  for (let i = n - 2; i >= 0; i--) x[i] += e[i] * x[i + 1]; return x;
}

// ---- air through openings: m³/s each way are open x √(ΔT / T), and `open` depends on the openings alone ----
// Each opening by itself: 0.2 A √(g H). A low and a high one: 0.6 A₁A₂ / √(A₁² + A₂²) x √(2 g h). For any number of them: the height
// where nothing flows lies so that as much comes in below it as leaves above it, which for two is the same formula. The draught
// is used alone; only where the heights hardly differ (or a small vent stands beside a big door) is the openings' own exchange the larger.
export function openness(list, H) {
  let own = 0, lo = Infinity, hi = -Infinity; for (const o of list) { own += H.door * o.area * Math.sqrt(H.g * o.height); if (o.z < lo) lo = o.z; if (o.z > hi) hi = o.z; }
  if (!(hi - lo > FLAT_M)) return own;
  for (let r = 0; r < 60; r++) { const mid = (lo + hi) / 2; let net = 0; for (const o of list) net += o.z > mid ? o.area * Math.sqrt(o.z - mid) : -o.area * Math.sqrt(mid - o.z); if (net > 0) lo = mid; else hi = mid; }
  let up = 0; for (const o of list) if (o.z > lo) up += o.area * Math.sqrt(o.z - lo); return Math.max(own, H.stack * Math.sqrt(2 * H.g) * up);
}

export function createHeat(N, saved = null) {
  const H = N.HEAT, slabs = new Map(); let rooms = [], walls = [], links = [], at = new Map(), out = 0, given = 0, lost = 0, M = new Float64Array(0), X = new Float64Array(0);
  const slabOf = (mat, inner, dt) => { const key = `${mat} ${inner ? 1 : 0} ${dt}`; let s = slabs.get(key); if (!s) { if (slabs.size > 64) slabs.clear(); slabs.set(key, s = slab(N.WALLS[mat] ?? N.WALLS.timber, inner, dt, H)); } return s; };
  const layersOf = (mat) => (N.WALLS[mat] ?? N.WALLS.timber).layers, still = () => ({ wall: 0, vent: 0, ground: 0, source: 0, air: 0, flow: 0 });
  const made = (id, V, ground, T, more) => ({ id, V, ground, T, q: still(), ...more });

  if (typeof saved === 'string') saved = JSON.parse(saved);
  if (saved?.rooms) {                                                   // a number that got lost, or another count of layers than today's: as cold as outdoors, not NaN for ever after
    const sane = (v, or) => (Number.isFinite(v) ? v : or); out = sane(saved.To, 0); rooms = saved.rooms.map((r) => made(r.id, sane(r.V, 1), sane(r.ground, 0), sane(r.T, out))); at = new Map(rooms.map((r, i) => [r.id, i]));
    walls = (saved.walls ?? []).filter((w) => rooms[w.a] && (w.b < 0 || rooms[w.b])).map((w) => { const n = layersOf(w.mat); return { a: w.a, b: w.b, mat: w.mat, area: sane(w.area, 0), faces: null, frame: null, T: Float64Array.from({ length: n }, (_, i) => (w.T?.length === n ? sane(w.T[i], out) : out)), x: new Float64Array(n) }; });
    links = (saved.links ?? []).filter((l) => rooms[l.a] && (l.b < 0 || rooms[l.b]) && Number.isFinite(l.open)).map(({ a, b, open }) => ({ a, b, open }));
  }

  // ---- after a change ----
  // The warmth of the air stays in its cells and that of a wall in its faces, so rooms can grow, split and join. What is new is as cold as outdoors.
  const bits = (r) => { if (r.grid) return r.grid; const c = r.cells, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let n = 0; n < c.length; n++) { const a = n % 3; if (c[n] < lo[a]) lo[a] = c[n]; if (c[n] >= hi[a]) hi[a] = c[n] + 1; }
    const w = hi[0] - lo[0], d = hi[1] - lo[1], b = new Uint8Array(w * d * (hi[2] - lo[2])); for (let n = 0; n < c.length; n += 3) b[((c[n + 2] - lo[2]) * d + c[n + 1] - lo[1]) * w + c[n] - lo[0]] = 1; return r.grid = { lo, hi, w, d, b }; };
  function airOf(r, To) {
    const twin = at.has(r.id) ? rooms[at.get(r.id)] : null, c = r.cells; if (twin && (!twin.cells || !c)) return twin.T; if (!c) return To;
    if (twin && twin.cells.length === c.length && c.every((v, n) => v === twin.cells[n])) return twin.T;
    let left = c.length / 3, sum = 0; const all = left;
    for (const o of rooms) {
      if (!o.cells || o.frame !== r.frame) continue; const { lo, hi, w, d, b } = bits(o); let n = 0;
      for (let p = 0; p < c.length; p += 3) if (c[p] >= lo[0] && c[p] < hi[0] && c[p + 1] >= lo[1] && c[p + 1] < hi[1] && c[p + 2] >= lo[2] && c[p + 2] < hi[2] && b[((c[p + 2] - lo[2]) * d + c[p + 1] - lo[1]) * w + c[p] - lo[0]]) n++;
      if (n === all) return o.T; sum += n * o.T; left -= n;
    }
    return (sum + left * To) / all;
  }
  function rebuild(list, To) {
    const next = list.map((r) => made(r.id, r.volume, r.ground ?? 0, airOf(r, To), { cells: r.cells ?? null, frame: r.frame })), index = new Map(list.map((r, i) => [r.id, i])), was = new Map(), pairs = new Map(), fresh = [], doors = new Map();
    walls.forEach((w, n) => { if (!w.faces) return; let f = was.get(w.frame); if (!f) was.set(w.frame, f = new Map()); for (const c of w.faces) { const side = c % 2; f.set(c - side, n * 2 + side); } });
    const named = (w) => (r) => (r < 0 ? 'out' : w[r]?.id), then = named(rooms), now = named(next);
    list.forEach((r, a) => {
      for (const s of r.walls) {
        if (!(s.area > 0)) continue; const b = s.to === 'out' ? -1 : index.get(s.to) ?? -1, key = `${Math.min(a, b < 0 ? a : b)} ${Math.max(a, b)} ${b < 0} ${s.mat}`;
        if (pairs.has(key)) { const p = pairs.get(key); if (b >= 0 && p.a !== a) p.area = Math.max(p.area, s.area); else p.area += s.area; continue; }       // both rooms list the wall they share
        const w = { a, b, mat: s.mat, area: s.area, faces: s.faces ?? null, frame: r.frame, T: null, x: null }; pairs.set(key, w); fresh.push(w);
      }
      for (const o of r.openings ?? []) {
        if (!o.open) continue; const b = o.to === 'out' ? -1 : index.get(o.to) ?? -1; if (b >= 0 && b < a) continue; const key = `${a} ${b}`; if (!doors.has(key)) doors.set(key, { a, b, list: [] }); doors.get(key).list.push(o);
      }
    });
    for (const w of fresh) {
      const n = layersOf(w.mat), T = new Float64Array(n), from = new Map(); w.T = T; w.x = new Float64Array(n); const known = w.faces && was.get(w.frame);
      if (known) for (const c of w.faces) { const side = c % 2, o = known.get(c - side); let k = -1; if (o !== undefined && walls[o >> 1].mat === w.mat) k = (o >> 1) * 2 + ((o & 1) === side ? 0 : 1); from.set(k, (from.get(k) ?? 0) + 1); }      // the wall it was in, and whether its layers count from the other side now
      else { const p = now(w.a), q = now(w.b), o = walls.findIndex((v) => v.mat === w.mat && ((then(v.a) === p && then(v.b) === q) || (then(v.a) === q && then(v.b) === p))); if (o >= 0) { const kept = Math.min(1, walls[o].area / w.area); from.set(o * 2 + (then(walls[o].a) === p ? 0 : 1), kept); if (kept < 1) from.set(-1, 1 - kept); } else from.set(-1, 1); }
      const layer = (k, i) => (k < 0 ? To : walls[k >> 1].T[k & 1 ? n - 1 - i : i]);
      if (from.size === 1) { const [k] = from.keys(); for (let i = 0; i < n; i++) T[i] = layer(k, i); }
      else { let all = 0; for (const v of from.values()) all += v; for (const [k, v] of from) for (let i = 0; i < n; i++) T[i] += layer(k, i) * v / all; }
    }
    links = [...doors.values()].map(({ a, b, list: l }) => ({ a, b, open: openness(l, H) })); rooms = next; walls = fresh; at = index; out = To;
  }

  // ---- a step ----
  const kelvin = H.k0, carry = (l, Ta, Tb) => { const T = (Ta + Tb) / 2 + kelvin; return l.open * Math.sqrt(Math.abs(Ta - Tb) / T); };       // m³/s each way
  function step(dt, To, watts) {
    const n = rooms.length; out = To; if (!n) return; if (X.length < n) { M = new Float64Array(n * n); X = new Float64Array(n); } M.fill(0, 0, n * n);
    for (let r = 0; r < n; r++) { const o = rooms[r], q = o.q; o.C = o.V * H.rho / (o.T + kelvin) * H.cp / H.fast / dt; q.source = watts?.get?.(o.id) || 0; q.wall = q.vent = q.flow = 0; M[r * n + r] = o.C + H.u_ground * o.ground; X[r] = o.C * o.T + q.source + H.u_ground * o.ground * To; }
    for (const w of walls) {                                             // the layers' own part of the answer into x; what the air on each side adds comes when the air is known
      const s = w.s = slabOf(w.mat, w.b >= 0, dt), { c, g, u, v } = s, l = s.n - 1, T = w.T, x = w.x, a = w.a, b = w.b; for (let i = 0; i <= l; i++) x[i] = c * T[i]; solve(s, x, x);
      M[a * n + a] += w.area * g[0] * (1 - u[0]); X[a] += w.area * g[0] * x[0]; const over = w.area * g[0] * v[0];
      if (b < 0) X[a] += over * To; else { M[a * n + b] -= over; M[b * n + a] -= over; M[b * n + b] += w.area * g[l + 1] * (1 - v[l]); X[b] += w.area * g[l + 1] * x[l]; }
    }
    for (const l of links) {                                             // the flow by the temperatures at the step's start
      const Ta = rooms[l.a].T, Tb = l.b < 0 ? To : rooms[l.b].T; l.flow = carry(l, Ta, Tb); l.K = l.flow * H.rho / ((Ta + Tb) / 2 + kelvin) * H.cp; const { a, b, K } = l;
      M[a * n + a] += K; if (b < 0) X[a] += K * To; else { M[a * n + b] -= K; M[b * n + a] -= K; M[b * n + b] += K; }
    }
    for (let p = 0; p < n; p++) for (let r = p + 1; r < n; r++) { const f = M[r * n + p] / M[p * n + p]; if (!f) continue; for (let c = p + 1; c < n; c++) M[r * n + c] -= f * M[p * n + c]; X[r] -= f * X[p]; }      // no pivots needed: every diagonal outweighs its row
    for (let r = n - 1; r >= 0; r--) { let x = X[r]; for (let c = r + 1; c < n; c++) x -= M[r * n + c] * X[c]; X[r] = x / M[r * n + r]; }
    for (const w of walls) {
      const { u, v, g } = w.s, l = w.s.n - 1, Ta = X[w.a], Tb = w.b < 0 ? To : X[w.b], T = w.T, x = w.x; for (let i = 0; i <= l; i++) T[i] = x[i] + u[i] * Ta + v[i] * Tb;
      const into = w.area * g[0] * (Ta - T[0]), off = w.area * g[l + 1] * (T[l] - Tb); rooms[w.a].q.wall += into; if (w.b < 0) lost += off * dt; else rooms[w.b].q.wall -= off;
    }
    for (const l of links) { const q = l.K * (X[l.a] - (l.b < 0 ? To : X[l.b])); rooms[l.a].q.vent += q; if (l.b < 0) { rooms[l.a].q.flow += l.flow; lost += q * dt; } else rooms[l.b].q.vent -= q; }
    for (let r = 0; r < n; r++) { const o = rooms[r], q = o.q; q.ground = H.u_ground * o.ground * (X[r] - To); q.air = o.C * (X[r] - o.T); o.T = X[r]; given += q.source * dt; lost += q.ground * dt; }
  }

  const get = (id) => rooms[at.get(id)];
  return {
    rebuild, step,
    T: (id) => get(id)?.T ?? out,                                        // out in the open it is as warm as outdoors
    air: (id) => get(id)?.q.flow ?? 0,                                   // m³/s from outdoors, and as much back out
    info(id) { const o = get(id); if (!o) return null; const { wall, vent, ground, source, air } = o.q; return { T: o.T, wall, vent, ground, source, air }; },      // W: source = wall + vent + ground + air, the last being what warms the air itself
    save: () => ({ v: 1, To: out, rooms: rooms.map((r) => ({ id: r.id, V: r.V, ground: r.ground, T: r.T })), walls: walls.map((w) => ({ a: w.a, b: w.b, mat: w.mat, area: w.area, T: Array.from(w.T) })), links: links.map(({ a, b, open }) => ({ a, b, open })) }),
    // For the tests: J given and lost since it was made, and held now in air and walls, counted from 0 °C
    sums() { let held = 0; for (const o of rooms) held += o.V * H.rho * H.cp / H.fast * Math.log((o.T + kelvin) / kelvin); for (const w of walls) { let t = 0; for (const x of w.T) t += x; held += w.area * (N.WALLS[w.mat] ?? N.WALLS.timber).c * 1000 / H.fast * t / w.T.length; } return { given, lost, held }; },
  };
}

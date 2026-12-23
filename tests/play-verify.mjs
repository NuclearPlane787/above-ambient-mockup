// The verifier's own model of rooms, heat and mass, to hold the game against. It is written from the words and tables of
// briefs/GAME-BRIEF.md ("Heat in the mockup") and briefs/V0-3-0.md (part 2), and from the shapes in src/play/CONTRACT.md.
// It imports nothing from src/play: whatever is wrong there can't be wrong here for the same reason. Slow and plain on purpose.

// ---- the brief's numbers, typed a second time ----
export const KELVIN = 273.15, GRAVITY = 9.81, CP = 1005, AIR = 353, SPEED = 36, DAY_S = 2400;
export const R_IN = 0.13, R_OUT = 0.04, U_GROUND = 0.3, LAYERS = 10;
export const WALL = {
  brick: { d: 0.24, k: 0.70, store: 363e3, n: LAYERS }, timber: { d: 0.05, k: 0.13, store: 40e3, n: LAYERS },
  steel: { d: 0.002, k: 50, store: 7.7e3, n: 1 }, panel: { d: 0.10, k: 0.04, store: 8.4e3, n: LAYERS },
};
export const GIVES_KW = { stove: 10, kiln: 20, bloomery: 60, press: 8, crusher: 5, assembler: 2 };
export const FUEL_KW = { timber: 6.9, charcoal: 13.9 };                     // for 1 kg a real minute
export const hourAt = (t, from = 0) => (from + t / 100) % 24;                // 2,400 real seconds are a day: 100 s an hour
// −20 °C at 05:00, −4 °C at 14:00, half a cosine each way
export function outdoors(hour) {
  const since = (((hour - 5) % 24) + 24) % 24, up = since < 9 ? (1 - Math.cos(Math.PI * since / 9)) / 2 : (1 + Math.cos(Math.PI * (since - 9) / 15)) / 2;
  return -20 + 16 * up;
}

// ---- the two rules for air, in m³ a second ----
// T is the mean of the two temperatures, in kelvin: the brief doesn't say which, but only the mean gives its table to the degree.
export const between = (a, b) => (a + b) / 2 + KELVIN;
export const throughDoor = (area, high, dT, T) => 0.2 * area * Math.sqrt(GRAVITY * high * Math.abs(dT) / T);
export const draught = (a, b, apart, dT, T) => 0.6 * a * b / Math.sqrt(a * a + b * b) * Math.sqrt(2 * GRAVITY * apart * Math.abs(dT) / T);
// The same draught for any number of openings: find the height where nothing flows, so that as much comes in below it as
// goes out above it. For two openings this is the brief's formula to the last digit (tested).
export function chimney(open, dT, T) {
  let lo = Infinity, hi = -Infinity; for (const o of open) { lo = Math.min(lo, o.z); hi = Math.max(hi, o.z); }
  if (!(hi - lo > 1e-9)) return 0;
  const net = (n) => open.reduce((s, o) => s + o.area * Math.sign(o.z - n) * Math.sqrt(Math.abs(o.z - n)), 0);
  for (let r = 0; r < 60; r++) { const m = (lo + hi) / 2; if (net(m) > 0) lo = m; else hi = m; }
  const n = (lo + hi) / 2; return 0.6 * Math.sqrt(2 * GRAVITY * Math.abs(dT) / T) * open.reduce((s, o) => s + (o.z > n ? o.area * Math.sqrt(o.z - n) : 0), 0);
}
// Air between a room and the outdoors. A low and a high opening: the draught alone (V0-3-0.md). Openings at much the same
// height make next to no draught; then each breathes by itself, so take whichever is more.
export function breath(open, dT, T) { return Math.max(chimney(open, dT, T), open.reduce((s, o) => s + throughDoor(o.area, o.height, dT, T), 0)); }

// ---- rooms as data: [{ id, volume, ground, walls: [{ mat, area, to }], openings: [{ area, height, z, open, to }] }] ----
// One plain box of one material, measured inside
export const box = (w, d, h, mat, openings = [], id = 1) => ({ id, volume: w * d * h, ground: w * d, walls: [{ mat, area: 2 * (w + d) * h + w * d, to: 'out' }], openings: openings.map((o) => ({ to: 'out', open: true, ...o })) });
// Walls between two rooms are in both lists: count each once
function slabsOf(rooms) {
  const at = new Map(rooms.map((r, i) => [r.id, i])), out = [];
  rooms.forEach((r, i) => { for (const w of r.walls) { if (!(w.area > 0)) continue; const b = w.to === 'out' ? -1 : at.get(w.to); if (b < 0 || b > i) out.push({ a: i, b, mat: w.mat, area: w.area, faces: w.faces ?? [] }); } });
  return out;
}
function doorsOf(rooms) {
  const at = new Map(rooms.map((r, i) => [r.id, i])), out = [];
  rooms.forEach((r, i) => { for (const o of r.openings) if (o.open && o.to !== 'out' && at.get(o.to) > i) out.push({ a: i, b: at.get(o.to), area: o.area, height: o.height }); });
  return out;
}
const outside = (r) => r.openings.filter((o) => o.open && o.to === 'out');
export const uOf = (mat, inner = false, rInner = R_IN) => { const m = WALL[mat]; return 1 / (R_IN + m.d / m.k + (inner ? rInner : R_OUT)); };

// Watts that leave a room at T, everything settled. others: the temperatures of all rooms
function lost(rooms, slabs, doors, i, T, To, others) {
  const r = rooms[i], K = between(T, To); let q = U_GROUND * r.ground * (T - To) + breath(outside(r), T - To, K) * AIR / K * CP * (T - To);
  for (const s of slabs) if (s.a === i || s.b === i) { const o = s.b < 0 ? To : others[s.a === i ? s.b : s.a]; q += uOf(s.mat, s.b >= 0) * s.area * (T - o); }
  for (const d of doors) if (d.a === i || d.b === i) { const o = others[d.a === i ? d.b : d.a], W = between(T, o); q += throughDoor(d.area, d.height, T - o, W) * AIR / W * CP * (T - o); }
  return q;
}
// Settled temperatures: each room's heat in and out made equal by halving, one room after the other until none moves
export function settle(rooms, To, watts = {}) {
  const slabs = slabsOf(rooms), doors = doorsOf(rooms), T = rooms.map(() => To);
  for (let round = 0; round < 500; round++) {
    let moved = 0;
    for (let i = 0; i < rooms.length; i++) {
      let lo = To - 100, hi = To + 20000; const W = watts[rooms[i].id] ?? 0;
      for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (lost(rooms, slabs, doors, i, m, To, T) < W) lo = m; else hi = m; }
      moved = Math.max(moved, Math.abs(T[i] - (lo + hi) / 2)); T[i] = (lo + hi) / 2;
    }
    if (moved < 1e-7) break;
  }
  return Object.fromEntries(rooms.map((r, i) => [r.id, T[i]]));
}

// The day by small explicit steps: every flow from the temperatures of one moment, then everything moves at once.
// step(dt, To, watts): watts { roomId: W }. change(rooms, To): what stays keeps its warmth, what's new is as cold as outdoors.
export const stepFor = (rooms) => rooms.some((r) => r.walls.some((w) => w.mat === 'steel')) ? 0.005 : 0.02;
export function createModel(first, To0) {
  let rooms = first, T = rooms.map(() => To0), slabs = [], doors = [], open = [];
  const born = (s, t) => { const m = WALL[s.mat], r = m.d / m.k / m.n; return { ...s, x: new Float64Array(m.n).fill(t), n: m.n, c: m.store / SPEED / m.n, r, ra: R_IN + r / 2, rb: (s.b < 0 ? R_OUT : R_IN) + r / 2 }; };
  const again = () => { doors = doorsOf(rooms); open = rooms.map(outside); };
  slabs = slabsOf(rooms).map((s) => born(s, To0)); again();
  const model = {
    T: (id) => T[rooms.findIndex((r) => r.id === id)],
    step(dt, To, watts = {}) {
      const Q = rooms.map((r, i) => (watts[r.id] ?? 0) - U_GROUND * r.ground * (T[i] - To));
      rooms.forEach((r, i) => { if (!open[i].length) return; const K = between(T[i], To); Q[i] -= breath(open[i], T[i] - To, K) * AIR / K * CP * (T[i] - To); });
      for (const d of doors) { const dT = T[d.a] - T[d.b], K = between(T[d.a], T[d.b]), q = throughDoor(d.area, d.height, dT, K) * AIR / K * CP * dT; Q[d.a] -= q; Q[d.b] += q; }
      for (const s of slabs) {
        const x = s.x, last = s.n - 1; let into = (T[s.a] - x[0]) / s.ra; const off = (x[last] - (s.b < 0 ? To : T[s.b])) / s.rb;
        Q[s.a] -= into * s.area; if (s.b >= 0) Q[s.b] += off * s.area;
        for (let l = 0; l <= last; l++) { const on = l < last ? (x[l] - x[l + 1]) / s.r : off; x[l] += (into - on) * dt / s.c; into = on; }
      }
      rooms.forEach((r, i) => { T[i] += Q[i] * dt / (r.volume * AIR / (T[i] + KELVIN) * CP / SPEED); });
    },
    // For rooms with their cells and faces (countRooms). The air that was in a cell and the warmth that was in a face stay
    // in it; a slab is the mean of its faces, which is exact, as they're alike and have the same air on both sides.
    change(next, To) {
      const air = new Map(), warm = new Map(), key = (c) => c.join(), sets = (list) => list.map((r) => new Set(r.cells.map(key))), above = (set, f) => set.has(f.slice(f.lastIndexOf(':') + 1));      // is the room on the east, north or upper side of a face?
      rooms.forEach((r, i) => { for (const c of r.cells) air.set(key(c), T[i]); }); const was = sets(rooms), is = sets(next);
      for (const w of slabs) for (const f of w.faces) warm.set(f + w.mat, { x: w.x, up: above(was[w.a], f) });
      T = next.map((r) => r.cells.reduce((t, c) => t + (air.get(key(c)) ?? To), 0) / r.cells.length); rooms = next;
      slabs = slabsOf(rooms).map((w) => { const n = born(w, 0); for (const f of w.faces) { const o = warm.get(f + w.mat), x = !o ? n.x.map(() => To) : o.up === above(is[w.a], f) ? o.x : [...o.x].reverse(); x.forEach((v, l) => { n.x[l] += v / w.faces.length; }); } return n; });   // seen from the other side now: turned round
      again();
    },
    stored: () => slabs.reduce((s, w) => s + w.area * w.c * w.x.reduce((a, b) => a + b, 0), 0),
  };
  return model;
}
// Run it for so many real seconds from an hour of the day; see(t, model) is called every `every` seconds
export function day(rooms, { from = 17, seconds = DAY_S, dt = stepFor(rooms), watts = () => ({}), every = 1, see = () => {}, start = outdoors(from) } = {}) {
  const m = createModel(rooms, start), n = Math.round(seconds / dt), each = Math.round(every / dt);
  for (let i = 0; i < n; i++) { const t = i * dt; if (i % each === 0) see(t, m); m.step(dt, outdoors(hourAt(t, from)), watts(t)); }
  see(seconds, m); return m;
}

// ---- rooms found by a slow and simple rule, from the pieces alone ----
export const OPENS = { door: 1, big_door: 1, roof_vent: 1, wall_vent: 1 };
// Every face a piece covers: [dir, i, j, k]. Stairs close nothing.
export function facesOfPiece(p) {
  const out = []; if (p.type === 'stairs' || !'xyz'.includes(p.dir)) return out;
  for (let a = 0; a < p.w; a++) for (let b = 0; b < p.h; b++) out.push(p.dir === 'z' ? ['z', p.i + a, p.j + b, p.k] : p.dir === 'x' ? ['x', p.i, p.j + a, p.k + b] : ['y', p.i + a, p.j, p.k + b]);
  return out;
}
export const faceKey = (frame, dir, i, j, k) => `${frame}:${dir}:${i},${j},${k}`;
export function facesOf(pieces) {
  const map = new Map();
  for (const over of [false, true]) for (const p of pieces) if (!!OPENS[p.type] === over) for (const [d, i, j, k] of facesOfPiece(p)) map.set(faceKey(p.frame, d, i, j, k), { id: p.id, type: p.type, mat: p.mat, open: !!p.open });
  return map;
}
// Every cell starts with a number of its own; neighbours with no face between them take the smaller one, over and over,
// until nothing changes. Cell 0 is outside, and so is all that ends up with its number.
export function countRooms(pieces) {
  const faces = facesOf(pieces), found = [], byId = new Map(pieces.map((p) => [p.id, p]));
  for (const frame of new Set(pieces.map((p) => p.frame))) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of pieces) if (p.frame === frame) for (const [, ...c] of facesOfPiece(p)) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], c[a] - 2); hi[a] = Math.max(hi[a], c[a] + 1); }
    const [nx, ny, nz] = lo.map((v, a) => hi[a] - v + 1); if (!(nx > 0)) continue;
    const N = nx * ny * nz, tag = Int32Array.from({ length: N }, (_, c) => c), shut = [new Uint8Array(N), new Uint8Array(N), new Uint8Array(N)], stride = [1, nx, nx * ny], cell = (i, j, k) => (i - lo[0]) + nx * ((j - lo[1]) + ny * (k - lo[2]));
    for (const key of faces.keys()) { const [f, d, at] = key.split(':'); if (f !== String(frame)) continue; const [i, j, k] = at.split(',').map(Number); shut['xyz'.indexOf(d)][cell(i, j, k)] = 1; }   // the face on a cell's low side
    for (let again = true; again;) {
      again = false;
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = i + nx * (j + ny * k), at = [i, j, k]; for (let a = 0; a < 3; a++) { if (!at[a] || shut[a][c]) continue; const o = c - stride[a], m = Math.min(tag[c], tag[o]); if (tag[c] !== m || tag[o] !== m) { tag[c] = tag[o] = m; again = true; } } }
    }
    const rooms = new Map();
    for (let c = 0; c < N; c++) if (tag[c]) { if (!rooms.has(tag[c])) rooms.set(tag[c], { id: `${frame}/${tag[c]}`, frame, cells: [], volume: 0, ground: 0, walls: [], openings: [] }); const r = rooms.get(tag[c]); r.cells.push([c % nx + lo[0], Math.floor(c / nx) % ny + lo[1], Math.floor(c / nx / ny) + lo[2]]); r.volume++; }
    for (const r of rooms.values()) {
      const walls = new Map(), opens = new Map();
      for (const [i, j, k] of r.cells) for (let a = 0; a < 3; a++) for (const up of [0, 1]) {
        const at = [i, j, k]; at[a] += up; const e = faces.get(faceKey(frame, 'xyz'[a], ...at)); if (!e) continue;
        const beside = [i, j, k]; beside[a] += up ? 1 : -1; const other = tag[cell(...beside)], to = other ? rooms.get(other).id : 'out'; if (to === r.id) continue;
        if (e.type === 'foundation' && a === 2 && !up) { r.ground++; continue; }
        if (OPENS[e.type]) { const o = opens.get(e.id) ?? { id: e.id, type: e.type, area: 0, lo: Infinity, hi: -Infinity, open: e.open, to, mat: e.mat }; o.area++; o.lo = Math.min(o.lo, at[2]); o.hi = Math.max(o.hi, at[2] + (a === 2 ? 0 : 1)); opens.set(e.id, o); if (e.open) continue; }   // a shut one is a wall of its own stuff
        const w = walls.get(`${e.mat} ${to}`) ?? { mat: e.mat, area: 0, to, faces: [] }; w.area++; w.faces.push(faceKey(frame, 'xyz'[a], ...at)); walls.set(`${e.mat} ${to}`, w);
      }
      r.walls = [...walls.values()]; r.openings = [...opens.values()].map((o) => { const p = byId.get(o.id); return { id: o.id, type: o.type, area: o.area, height: o.hi > o.lo ? o.hi - o.lo : Math.min(p.w, p.h), z: (o.lo + o.hi) / 2, open: o.open, to: o.to }; });
      found.push(r);
    }
  }
  return found;
}
// A stand-in for A's build, just enough for findRooms: the pieces and their faces
export function standIn(pieces, frames = [{ id: 1, z: 100 }]) { const faces = facesOf(pieces); return { version: 1, faces, face: (f, d, i, j, k) => faces.get(faceKey(f, d, i, j, k)), G: { pieces, frames }, pieces, frames }; }

// ---- every kilogram there is, by the shapes in the contract ----
// kg: { item: kg of one }. recipes: { id: { in, out, air } }. What came in from the ground or as a gift is the caller's to know.
export function kilograms(G, kg, recipes) {
  const sum = (goods, where) => Object.entries(goods ?? {}).reduce((s, [item, n]) => { if (!(item in kg) || !Number.isFinite(n) || n < -1e-9) throw new Error(`${where}: ${n} of ${item}`); return s + n * kg[item]; }, 0), at = {};
  at.stores = G.stores.reduce((s, q) => s + sum(q.goods, q.name ?? 'store') + sum(q.paid, 'store paid'), 0);
  at.pack = G.pack.item ? sum({ [G.pack.item]: G.pack.n }, 'pack') : 0;
  at.heaps = G.heaps.reduce((s, h) => s + sum({ [h.item]: h.n }, 'heap'), 0);
  at.batches = G.machines.reduce((s, m) => s + (m.doing ? sum(recipes[m.doing].in, m.kind) : 0), 0);
  at.built = [...G.pieces, ...G.machines, ...G.belts].reduce((s, p) => s + sum(p.paid, p.type ?? p.kind ?? 'belt'), 0);
  at.belts = G.belts.reduce((s, b) => s + sum(b.goods, 'belt') + (b.load && b.from ? sum({ [b.from.item]: b.load }, 'belt') : 0), 0);
  at.air = G.air_kg; at.spent = G.spent_kg;
  at.all = Object.values(at).reduce((a, b) => a + b, 0); return at;
}

// ---- how fast a machine goes ----
// Full speed from −5 to 70 °C, in a straight line down to a stop at −20 and at 90; once stopped, on again above −15 or below 50
export function speedAt(T, stopped = false) {
  if (stopped === 'cold' ? T > -15 : stopped === 'hot' ? T < 50 : false) stopped = false;
  if (!stopped) stopped = T <= -20 ? 'cold' : T >= 90 ? 'hot' : false;
  return { v: stopped ? 0 : T < -5 ? (T + 20) / 15 : T > 70 ? (90 - T) / 20 : 1, stopped };
}

// ---- helpers ----
export function dice(seed) {                                               // a small generator of its own, the same row of numbers for the same seed
  let s = seed >>> 0 || 1; const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; for (let i = 0; i < 5; i++) next();
  return { next, int: (a, b) => a + Math.floor(next() * (b - a + 1)), pick: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
}
export function flatLand(z = 100, edges = {}) {                             // level ground with the walk's questions, for parts that need a land
  const at = () => z;
  return { n: 3, step: 4, size: 8064, base: at, height: at, detail: () => 0, amplitude: () => 0, ground: () => 0, water: () => null, walkable: () => true, inside: () => true, slope: () => ({ x: 0, y: 0, tan: 0 }),
    kind: () => ({ id: 'pine_valley', name: 'Level ground', trees: 0, tree: 0, snow: 0, rock: 0, mean: -12, wet: 0.4, geology: 0, ice: false }), temperature: (x, y, hour) => outdoors(hour), ...edges };
}
// A box house from pieces: w x d x h inside, its low corner at i, j, k. doors etc. are added by the caller. cut: the longest piece
export function boxPieces(ids, { i = 0, j = 0, k = 0, w, d, h, mat = 'brick', roof = mat, frame = 1, floor = 'foundation', cut = 4, skip = () => false }) {
  const out = [], put = (p) => { if (!skip(p)) out.push({ id: ids.next++, frame, open: false, paid: {}, ...p }); };
  const tiles = (W, H, f, c = cut) => { for (let a = 0; a < W; a += c) for (let b = 0; b < H; b += c) f(a, b, Math.min(c, W - a), Math.min(c, H - b)); };
  if (floor === 'foundation') tiles(w, d, (a, b, W, H) => put({ type: 'foundation', mat: 'timber', dir: 'z', i: i + a, j: j + b, k, w: W, h: H }));
  else if (floor) tiles(w, d, (a, b, W, H) => put({ type: 'floor', mat: floor, dir: 'z', i: i + a, j: j + b, k, w: W, h: H }));
  if (roof) tiles(w, d, (a, b, W, H) => put({ type: 'roof', mat: roof, dir: 'z', i: i + a, j: j + b, k: k + h, w: W, h: H }));
  for (const x of [i, i + w]) tiles(d, h, (a, b, W, H) => put({ type: 'wall', mat, dir: 'x', i: x, j: j + a, k: k + b, w: W, h: H }));
  for (const y of [j, j + d]) tiles(w, h, (a, b, W, H) => put({ type: 'wall', mat, dir: 'y', i: i + a, j: y, k: k + b, w: W, h: H }));
  return out;
}
export const opening = (ids, type, dir, i, j, k, open = true, frame = 1) => { const [w, h] = { door: [1, 2], big_door: [4, 4], roof_vent: [2, 1], wall_vent: [1, 1] }[type]; return { id: ids.next++, type, mat: 'timber', frame, dir, i, j, k, w, h, open, paid: {} }; };

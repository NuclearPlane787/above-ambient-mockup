// A made-up game for looking at what src/play/looks.js draws (tools/play-looks.html): a brick workshop, a timber hut, every machine cold and hot, a belt.
// The rooms are found by the real rooms.js; temperatures are set by hand, so any of them can be photographed.
import * as N from '../src/play/numbers.js';
import { newGame } from '../src/play/saves.js';
import { createBuild } from '../src/play/build.js';
import { findRooms } from '../src/play/rooms.js';
export async function demo(ctx) {
  const { land, layout, state, bus } = ctx, at = layout.start, station = { x: at.x, y: at.y, z: land.height(at.x, at.y) }, G = newGame(N, { station, seed: 1, land, layout }), X = Math.floor(at.x) + 10, Y = Math.floor(at.y), top = (x, y, w, d) => { let z = -1e9; for (let i = 0; i <= w; i++) for (let j = 0; j <= d; j++) z = Math.max(z, land.height(x + i, y + j)); return Math.ceil((z + 0.15) * 20) / 20; };
  G.machines = []; G.pieces = []; G.frames = []; const id = () => G.next++, P = (type, mat, frame, dir, i, j, k, w, h, open = false) => { G.pieces.push({ id: id(), type, mat, frame, dir, i, j, k, w, h, open, paid: {} }); return G.pieces[G.pieces.length - 1]; };
  const box = (x, y, w, d, h, mat, roof = mat, piers = true) => {
    const f = { id: id(), z: top(x, y, w, d) }; G.frames.push(f); for (let a = 0; a < w; a += 4) for (let b = 0; b < d; b += 4) { P('foundation', 'timber', f.id, 'z', x + a, y + b, 0, Math.min(4, w - a), Math.min(4, d - b)); P('roof', roof, f.id, 'z', x + a, y + b, h, Math.min(4, w - a), Math.min(4, d - b)); }
    for (let k = 0; k < h; k += 4) { const t = Math.min(4, h - k); for (let a = 0; a < w; a += 4) for (const e of [0, d]) P('wall', mat, f.id, 'y', x + a, y + e, k, Math.min(4, w - a), t); for (let b = 0; b < d; b += 4) for (const e of [0, w]) P('wall', mat, f.id, 'x', x + e, y + b, k, Math.min(4, d - b), t); } void piers; return f;
  };
  const machine = (kind, i, j, z, turn, more = {}) => { const [w, d, h] = N.MACHINES[kind].size, s = turn % 2; G.machines.push({ id: id(), kind, i, j, z, turn, w: s ? d : w, d: s ? w : d, h, on: true, recipe: null, doing: null, left: 0, off: false, v: 1, why: null, temp: 20, burnt: 0, paid: null, ...more }); return G.machines[G.machines.length - 1]; };
  // the workshop: 12 x 12 x 6 m of brick
  const A = box(X, Y - 6, 12, 12, 6, 'brick', 'timber'), door = P('door', 'timber', A.id, 'x', X, Y - 1, 0, 1, 2, true), big = P('big_door', 'timber', A.id, 'y', X + 4, Y - 6, 0, 4, 4, false), vent = P('roof_vent', 'timber', A.id, 'z', X + 5, Y + 3, 6, 2, 1, true), low = P('wall_vent', 'timber', A.id, 'x', X, Y - 5, 1, 1, 1, true);
  machine('bloomery', X + 8, Y + 2, A.z, 2, { doing: 'bloom' }); machine('press', X + 3, Y + 3, A.z, 2, { doing: 'bars' }); machine('assembler', X + 7, Y - 3, A.z, 3, { doing: 'frame' }); machine('crusher', X + 2, Y - 1, A.z, 1, { doing: 'crushed' });
  // the hut: 6 x 6 x 4 m of timber
  const B = box(X + 2, Y + 12, 6, 6, 4, 'timber'), hutDoor = P('door', 'timber', B.id, 'x', X + 2, Y + 14, 0, 1, 2, false), hutVent = P('wall_vent', 'timber', B.id, 'y', X + 5, Y + 12, 2, 1, 1, false); machine('stove', X + 5, Y + 15, B.z, 3); machine('press', X + 6, Y + 13, B.z, 3, { doing: 'bars', v: 0.8 });
  // out in the open: one of each, in a row
  const z = (i, j, w, d) => top(i, j, w, d) - 0.15, row = []; let i = X - 1; for (const kind of ['stove', 'kiln', 'crusher', 'bloomery', 'press', 'assembler']) { const [w, d] = N.MACHINES[kind].size; row.push(machine(kind, i, Y - 14, z(i, Y - 14, w, d), 2, { temp: -24, v: ['stove', 'kiln', 'bloomery'].includes(kind) ? 1 : 0.2 })); i += w + 2; }
  // the other two materials, half built, with stairs and a floor
  const C = { id: id(), z: top(X + 16, Y - 4, 8, 8) }; G.frames.push(C); for (let a = 0; a < 8; a += 4) for (let b = 0; b < 8; b += 4) P('foundation', 'timber', C.id, 'z', X + 16 + a, Y - 4 + b, 0, 4, 4); P('wall', 'steel', C.id, 'x', X + 16, Y - 4, 0, 4, 4); P('wall', 'steel', C.id, 'x', X + 16, Y, 0, 4, 4); P('wall', 'panel', C.id, 'y', X + 16, Y + 4, 0, 4, 4); P('wall', 'panel', C.id, 'y', X + 20, Y + 4, 0, 4, 4); P('floor', 'timber', C.id, 'z', X + 16, Y, 3, 4, 4); P('stairs', 'timber', C.id, 'n', X + 20, Y - 3, 0, 2, 3); P('roof', 'steel', C.id, 'z', X + 20, Y, 4, 4, 4);
  // a heap and a belt
  G.heaps.push({ id: id(), item: 'rubiginite', x: X + 34, y: Y + 22, n: 900 }, { id: id(), item: 'clay', x: X + 1, y: Y - 18, n: 400 }); G.belts.push({ id: id(), from: { x: X + 34, y: Y + 22, item: 'rubiginite' }, to: 1, line: [[X + 33, Y + 21], [X + 24, Y + 10], [X - 1, Y + 9]], m: 20, on: true, paid: {} });
  G.stores.push({ id: id(), i: X + 13, j: Y + 1, z: z(X + 13, Y + 1, 2, 2), turn: 1, w: 2, d: 2, h: 2, home: false, name: 'Store 2', goods: { bar: 40, plate: 60, slag: 300, brick: 90 }, paid: {} });
  const build = createBuild(G, N, land, { pay: () => true, give() {} }), T = new Map(), sim = { version: 1, rooms: findRooms(build), outside: land.temperature(at.x, at.y, state.hour), hole: null, heat: { T: (n) => T.get(n) ?? 20 }, advance() {} }, game = { G, N, land, state, bus, build, sim, tool: { on: false, ghost: null, taking: false }, look: null, visor: false };
  const byHeight = (h) => sim.rooms.find((r) => r.box[5] - r.box[2] === h || r.size?.[2] === h); const works = byHeight(6), hut = byHeight(4);
  const warm = (a, b) => { if (works) T.set(works.id, a); if (hut) T.set(hut.id, b); for (const m of G.machines) if (!row.includes(m)) m.temp = m.j < Y + 10 ? a : b; }; warm(38, 21);
  return { game, T, works, hut, warm, row, door, big, vent, low, hutDoor, hutVent, X, Y, A, B, C, outdoors: (h) => { sim.outside = h; }, survey() { sim.rooms = findRooms(build); } };
}

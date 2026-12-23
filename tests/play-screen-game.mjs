// A game made by hand, for looking at the screen (tools/play-screen.html) and for testing it (play-screen.test.mjs): the walk's state, a G,
// and a sim, a tool and a build that answer as src/play/CONTRACT.md says. There are no rules in here, only answers.
import * as N from '../src/play/numbers.js';

export const STATES = ['first', 'build', 'closed', 'hole', 'machine', 'board', 'orders', 'store', 'visor', 'keys'];
export function makeBus() { const m = new Map(); return { on(n, f) { (m.get(n) ?? m.set(n, new Set()).get(n)).add(f); return () => m.get(n).delete(f); }, emit(n, v) { for (const f of [...m.get(n) ?? []]) f(v); } }; }
const at = (day, hour) => ((day - 1) * 24 + hour - N.CLOCK.start_hour) * 100, clock = (t) => { const h = N.CLOCK.start_hour + t / 100; return { day: 1 + Math.floor(h / 24), hour: h % 24 }; };
const said = (t, text, from = 'survey') => ({ t, ...clock(t), text, from });

// One night of 560 slots for each machine. f(q): speed at q of the night, or null
const strip = (name, f, n = 560) => ({ name, v: Array.from({ length: n }, (_, i) => { const v = f(i / 560); return v === null ? null : Math.round(100 * Math.min(1, Math.max(0, v))) / 100; }) });
const cold = (q) => 1.35 - 2.4 * Math.sin(Math.PI * Math.min(1, q * 1.02)) * q;
export function nights() {
  return [
    { day: 1, from_t: at(1, 17.5), to_t: at(2, 7.5), iron_s: 850, made: {}, gaps: [], strips: { 11: strip('Bloomery', (q) => q > 0.62 ? null : 1), 12: strip('Crusher', (q) => q % 0.17 < 0.05 ? cold(q) : null), 13: strip('Press', cold), 14: strip('Assembler', (q) => q < 0.12 ? null : cold(q) - 0.05) },
      result: { pass: false, iron: 0.61, slowest: 0, why: 'No iron from 02:12 to 07:30: the bloomery was waiting for crushed ore. Press: stood still at 02:10, too cold at −21 °C. Slow from 21:40. Assembler: stood still at 01:51, too cold at −21 °C. Slow from 21:12.' } },
    { day: 2, from_t: at(2, 17.5), to_t: at(3, 7.5), iron_s: 1390, made: { frame: 8 }, gaps: [], strips: { 11: strip('Bloomery', () => 1), 12: strip('Crusher', (q) => q % 0.17 < 0.05 ? 1 : null), 13: strip('Press', (q) => q > 0.55 && q < 0.64 ? 0.86 : 1), 14: strip('Assembler', (q) => q < 0.05 ? null : 1), 15: strip('Press 2', (q) => q < 0.3 ? null : 1) },
      result: { pass: true, iron: 0.99, slowest: 0.86, why: 'Iron all night, and no machine below 80%.' } },
  ];
}
const machine = (id, kind, i, j, more = {}) => { const [w, d, h] = N.MACHINES[kind].size; return { id, kind, i, j, z: 100.5, turn: 0, w, d, h, on: true, recipe: null, doing: null, left: 0, off: false, v: 1, why: null, temp: 21, burnt: 0, no: 1, ...more }; };
export const ROOM = { id: 3, frame: 7, cells: Int32Array.from([12, 12, 0, 13, 12, 0]), volume: 864, box: [6, 6, 0, 18, 18, 6], size: [12, 12, 6], ground: 144, walls: [], openings: [] };
export const HOLE = { x: 6, y: 9.5, z: 101.5, w: 1, h: 2, text: 'a gap of 1 × 2 m in the west wall' };

export function makeGame(s = 'first') {
  const t = { first: 4, build: 60, closed: 190, hole: 180, machine: 420, board: at(2, 7.7), orders: at(2, 9.2), store: 300, visor: 560, keys: 1 }[s] ?? 0, now = clock(t), bus = makeBus(), hear = new Map(), calls = [];
  const G = {
    v: 1, name: 'My game', map: 'f', seed: 1, next: 40, t, ...now, era: 1, rate: s === 'machine' ? 8 : 1, me: { x: 12, y: 12, yaw: 90, pitch: 0 }, frames: [{ id: 7, z: 100.5 }], pieces: [{ id: 21, type: 'door', mat: 'timber', frame: 7, dir: 'x', i: 18, j: 11, k: 0, w: 1, h: 2, open: false, paid: {} }, { id: 22, type: 'wall', mat: 'timber', frame: 7, dir: 'x', i: 18, j: 6, k: 0, w: 4, h: 4, open: false, paid: {} }],
    machines: [machine(11, 'bloomery', 14, 14, { recipe: 'bloom', doing: 'bloom', left: 130 }), machine(12, 'crusher', 8, 14, { recipe: 'crushed', v: 0, why: 'goods' }), machine(13, 'press', 16, 10, { doing: 'bars', left: 40, v: 0.7, why: 'cold', temp: -10 }), machine(14, 'kiln', 8, 8, { v: 0, why: 'no recipe chosen' }), machine(15, 'stove', 11, 16)],
    stores: [{ id: 1, i: 20, j: 10, z: 100, turn: 3, w: 2, d: 2, h: 2, home: true, name: 'Station store', goods: { timber: 412, rubiginite: 210, crushed: 40, charcoal: 96.5, slag: 48, bloom: 1, bar: 3, plate: 7, rod: 31, frame: 2 } }], heaps: [], belts: [],
    crates: { bloomery: 1, crusher: 1, press: 1, assembler: 1, kiln: 1, stove: 1 }, pack: s === 'store' ? { item: 'clay', n: 60 } : s === 'closed' ? { item: 'timber', n: 100 } : { item: null, n: 0 },
    orders: { at: 0, made: {}, since: 0, due: null, done: [] }, said: [said(0, N.ORDERS[0].text)], nights: [], heat: null, air_kg: 0, spent_kg: 0, dug_kg: 0, undo: [],
  };
  if (s === 'board' || s === 'orders') {
    G.nights = nights().slice(0, s === 'board' ? 2 : 1); G.orders = { at: 2, made: { frame: 6 }, since: at(1, 23), due: at(3, 17.5), done: [{ id: 'iron', t: 380, day: 1, met: true }, { id: 'ten', t: 2500, day: 2, met: true }] };
    G.said.push(said(380, `That is iron. ${N.ORDERS[1].text}`), said(at(2, 7.5), 'Night 1, 17:30 to 07:30. No iron from 02:12 to 07:30: the bloomery was waiting for crushed ore.', 'log'), said(at(2, 9.1), `Ten frames received. Sent with thanks: a bloomery in its crate, a press in its crate, 600 kg timber in the store. ${N.ORDERS[2].text}`));
  }
  const state = { x: 12, y: 12, z: 100.5, yaw: 90, pitch: -4, eye: 1.7, speed: 0, moving: false, hour: now.hour, days: now.day - 1, rate: 1, t: 0, dt: 0, paused: false, riding: null, temp: -14.2, kind: { name: 'Valley floor' }, panel: null };
  const inside = s === 'closed' || s === 'machine' || s === 'visor', warm = s === 'visor' ? 48.4 : 21.3, by = (id) => G.machines.find((m) => m.id === id) ?? G.stores.find((q) => q.id === id) ?? null;
  const emit = (name, e = {}) => { for (const f of [...hear.get(name) ?? []]) f(e); }, log = (name, ...a) => { calls.push([name, ...a]); };
  const sim = {
    rooms: inside ? [ROOM] : [], room: () => inside ? ROOM : null, tempAt: () => inside ? warm : -14.2, outside: -14.2, hole: s === 'hole' ? HOLE : null, version: 1, at: by, emit,
    describe(l) {
      if (l.kind === 'machine') { const m = by(l.id), d = N.MACHINES[m.kind], what = N.RECIPES[m.doing]; return { title: d.name, lines: !m.on ? ['Switched off'] : m.why === 'cold' ? ['70% · too cold, −10 °C', `${what.name}, 0:57 left`] : m.why === 'goods' ? ['Waiting for rubiginite', 'Air +21 °C'] : m.why ? ['No recipe chosen'] : what ? [`Working · ${what.name.toLowerCase()}, 2:10 left`] : ['Burning'], keys: [['E', d.recipes.length > 1 ? 'choose what it makes' : 'switch it on or off']] }; }
      if (l.kind === 'store') return { title: 'Station store', lines: ['412 kg timber · 210 kg rubiginite · 97 kg charcoal', '48 kg slag · 40 kg crushed ore · 7 iron plates'], keys: [['E', 'look inside']] };
      if (l.kind === 'crates') return { title: 'Crates', lines: ['Bloomery, crusher, press, assembler, kiln, stove'], keys: [['E', 'build']] };
      if (l.kind === 'piece') { const p = G.pieces.find((q) => q.id === l.id), opens = !!N.PIECES[p.type].m2; return { title: N.PIECES[p.type].name, lines: [opens ? p.open ? 'Open' : 'Shut' : N.WALLS[p.mat].name], keys: opens ? [['E', p.open ? 'shut it' : 'open it']] : [] }; }
      if (l.kind === 'deposit') return { title: 'Clay', lines: [], keys: [['E', 'hold: fill your pack'], ['Q', 'hold: dig a heap, for a belt']] }; return { title: '', lines: [], keys: [] };
    },
    use(l) { log('use', l); if (l.kind === 'machine' || l.kind === 'store') emit('panel', { name: l.kind, id: l.id }); if (l.kind === 'board') emit('panel', { name: 'board' }); if (l.kind === 'crates') emit('panel', { name: 'build' }); return { said: null }; },
    setRecipe(id, r) { log('setRecipe', id, r); by(id).recipe = r; }, switch(id) { log('switch', id); const m = by(id); m.on = !m.on; },
    pay(x, y, cost) { log('pay', cost); const g = G.stores[0].goods; for (const k in cost) if ((g[k] ?? 0) < cost[k]) return false; for (const k in cost) g[k] -= cost[k]; return true; }, give(x, y, goods) { log('give', goods); const g = G.stores[0].goods; for (const k in goods) g[k] = (g[k] ?? 0) + goods[k]; },
    on(name, f) { (hear.get(name) ?? hear.set(name, new Set()).get(name)).add(f); return () => hear.get(name).delete(f); },
  };
  const cost = (o) => Object.entries(o).map(([k, n]) => `${n}${N.ITEMS[k].count ? '' : ' kg'} ${N.ITEMS[k].name.toLowerCase().replace('iron ', '')}`).join(', '), how = { wall: 'rectangle', foundation: 'rectangle', floor: 'rectangle', roof: 'rectangle', belt: 'line' }, solid = new Set(['wall', 'floor', 'roof']);
  const tool = {
    on: false, id: null, mat: 'timber', height: 4, level: 0, ghost: null, first: null, taking: false,
    list: () => [...Object.entries(N.PIECES).map(([id, p], i) => ({ id, name: p.name, group: 'piece', key: String(i + 1), how: how[id] ?? 'spot', mats: solid.has(id) ? ['timber', 'brick'] : ['timber'], cost: p.cost ? cost(p.cost) : tool.mat === 'brick' ? '0.25 brick, 0.4 kg quicklime a m²' : '3 kg timber a m²' })),
      ...[...Object.entries(N.MACHINES).map(([id, m]) => ({ id, name: m.name, cost: cost(m.cost), count: G.crates[id] ?? 0 })), { id: 'store', name: 'Store', cost: cost(N.STORE.cost) }, { id: 'belt', name: 'Belt line', cost: '1 kg timber, 0.1 rod a m' }].map((e, i) => ({ ...e, group: 'machine', key: String(i + 1), how: how[e.id] ?? 'spot', mats: [] }))],
    pick(id) { log('pick', id); tool.id = id; if (id !== null) tool.on = true; tool.first = tool.ghost = null; tool.taking = false; }, nextMat() { log('nextMat'); tool.mat = tool.mat === 'timber' ? 'brick' : 'timber'; }, turn() { log('turn'); }, lift(n) { log('lift', n); tool.height += n; }, take() { log('take'); tool.taking = !tool.taking; tool.first = tool.ghost = null; if (tool.taking) tool.on = true; }, cancel() { log('cancel'); if (tool.first) tool.first = null; else if (tool.taking) tool.taking = false; else tool.id = null; tool.ghost = null; }, click() { log('click'); return { said: 'Placed' }; },
  };
  const look = { x: 17, y: 12, z: 101.4, dist: 4.6 }, looks = { first: { kind: 'crates', id: 0 }, closed: { kind: 'machine', id: 11 }, hole: null, machine: { kind: 'machine', id: 13 }, visor: { kind: 'machine', id: 13 }, store: { kind: 'store', id: 1 }, build: null }[s];
  if (s === 'build') { tool.pick('wall'); tool.first = { x: 6, y: 6, z: 100.5 }; tool.ghost = { pieces: [{ type: 'wall', mat: 'timber', frame: 7, dir: 'x', i: 18, j: 6, k: 0, w: 4, h: 4 }], cost: { timber: 576 }, x: 12, y: 12, ok: false, hinder: null, why: 'not enough timber', text: 'Wall 12 × 12 × 4 m' }; calls.length = 0; }
  const game = { G, N, state, bus, sim, tool, build: { version: 1, faces: new Map(), undo: () => 'Undone: a wall' }, land: { temperature: (x, y, h) => -12 + 7 * Math.cos(2 * Math.PI * (h - 14.5) / 24) }, looks: null, look: looks ? { ...look, ...looks } : null, visor: s === 'visor', busy: 0, calls };
  return game;
}
// What happens in a state once the screen is there
export function begin(screen, game, s) {
  screen.update(0.2); if (s === 'closed') { game.sim.emit('closed', { room: ROOM, text: 'Closed: 12 × 12 × 6 m' }); game.sim.emit('slow', { id: 13, text: 'Press: 96% · too cold, −6 °C' }); } if (s === 'hole') game.sim.emit('hole', HOLE);
  const panel = { machine: ['machine', 13], board: ['board'], orders: ['orders'], store: ['store', 1], keys: ['keys'] }[s]; if (panel) screen.open(...panel); screen.update(0.2);
}

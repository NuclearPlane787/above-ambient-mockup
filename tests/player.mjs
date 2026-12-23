// The scripted player: Era 1 from the arrival at 16:30 to its test, on the real land, with a player's hands and a player's speeds.
//   node tests/player.mjs [--style learner|sheltered|open] [--to 2-07:30]    one game: when it had what, and how each night went
//   node tests/player.mjs --compare [--to 2-17:00]                            what a night in the open costs: open, learner and sheltered beside each other
//   node tests/player.mjs --huts [--heat 60,40,25,20,15] [--sizes 8,10]       how warm the huts of a first evening get, with one bloomery and with two
//                         [--crusher]                                         the same with a crusher that never rests, as after a big load of ore
// --set MACHINES.bloomery.heat_kw=25   another number for this run, as often as you like
// --fast                               F while there is nothing to do      --think 2   seconds to make up its mind before each thing it does
// --size 8                             how many metres wide and deep its hut is, up to 12      --only bloomery,crusher   sets up no other machine
// --no-belts                           everything home by hand             --ahead 6   blooms' worth of ore and charcoal it likes to have in the store
// --flat                               level ground, no map: much faster, the ways as long as on the map      --say   everything it does and reads      --json
// It presses, clicks, walks and holds E like anybody, through the public functions of build, tool and sim: 0.4 s a key, 0.6 s to aim and
// click, 4.5 m/s on the pad, 8 m/s on the planner's way to a deposit. It knows what the screen says, and nothing about heat.
// learner: machines on the bare ground, a hut round them after the first bad night; opens a door, then a vent, when something is too hot.
// sheltered: the hut before the first night. open: never builds.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { serialize, deserialize } from 'node:v8';
import { createHash } from 'node:crypto';
import * as NUMBERS from '../src/play/numbers.js';
import * as rooms from '../src/play/rooms.js';
import * as heat from '../src/play/heat.js';
import { createBuild } from '../src/play/build.js';
import { createTool } from '../src/play/tool.js';
import { createSim } from '../src/play/sim.js';
import { newGame } from '../src/play/saves.js';
import { mass, stock } from '../src/play/goods.js';
import { hhmm, whenIs, dayAt } from '../src/play/era1.js';

const WALK = 4.5, SPRINT = 8, CLICK_S = 0.6, KEY_S = 0.4, READ_S = 5, EYE_M = 1.7, FRAME_S = 0.05, ARM_M = 5, CACHE = '/tmp/above-ambient/player-world.bin';
export const STYLES = ['open', 'learner', 'sheltered'];

// ---- the numbers, with this run's own ----
export function numbers(sets = []) {
  const N = Object.fromEntries(Object.entries(NUMBERS).map(([k, v]) => [k, structuredClone(v)]));
  for (const s of sets) {
    const [path, text] = s.split(/=(.*)/s), keys = path.split('.'), last = keys.pop(); let o = N; for (const k of keys) { o = o?.[k]; } if (!o || !(last in o)) throw new Error(`--set ${path}: numbers.js has no such thing`);
    try { o[last] = JSON.parse(text); } catch { o[last] = text; }
  }
  return N;
}

// ---- the land, and the ways to what an Era 1 player digs ----
const EAR1 = ['timber', 'clay', 'limestone', 'copper', 'rubiginite'], at = (f) => new URL(f, import.meta.url);
// The planner's walk to where a deposit begins: { i, item, m, x, y, cx, cy }
function wayTo(path, d, i) {
  const L = path.line, all = path.plan_m || 1; let m = 0;
  for (let k = 1; k < L.length; k++) { const [ax, ay] = L[k - 1], [bx, by] = L[k], l = Math.hypot(bx - ax, by - ay); for (let s = 0; s < l; s++) { const x = ax + (bx - ax) * s / l, y = ay + (by - ay) * s / l; if (Math.hypot(x - d.x, y - d.y) < d.radius_m - 4) return { i, item: d.resource, m: (m + s) * path.length_m / all, x, y, cx: d.x, cy: d.y }; } m += l; }
  return { i, item: d.resource, m: path.length_m, x: d.x, y: d.y, cx: d.x, cy: d.y };
}
export async function realLand() {                                     // made once and kept in /tmp: it takes half a minute
  const { createLand } = await import('../src/walk/land.js'), layout = JSON.parse(readFileSync(at('../world/layouts/f.json'), 'utf8')), h = createHash('sha1');
  for (const f of ['../world/layouts/f.json', ...['gen', 'formations'].flatMap((d) => readdirSync(at(`../src/${d}/`)).filter((n) => n.endsWith('.js') && !/^(shapes|view|glb|symbols)/.test(n)).sort().map((n) => `../src/${d}/${n}`)), ...['constants', 'geometry', 'colour', 'climate', 'biomes', 'checks', 'walk/cover'].map((n) => `../src/${n}.js`)]) h.update(readFileSync(at(f)));
  const key = h.digest('hex'); let kept = null; if (existsSync(CACHE)) try { kept = deserialize(readFileSync(CACHE)); } catch { kept = null; }
  if (kept?.key !== key) {
    const { generate } = await import('../src/gen/generate.js'), { buildCover } = await import('../src/walk/cover.js'), { walkField, pathTo } = await import('../src/checks.js'), world = generate(layout, { step: 4 }), cover = buildCover(layout, world), field = walkField(world, layout.start.x, layout.start.y);
    const ways = layout.deposits.map((d, i) => [d, i]).filter(([d]) => EAR1.includes(d.resource) && Math.hypot(d.x - layout.start.x, d.y - layout.start.y) < 1500).map(([d, i]) => { const p = pathTo(field, d.x, d.y); return p && wayTo(p, d, i); }).filter(Boolean), { n, step, h: high, waterKind, waterLevel, frozen, ice } = world;
    kept = { key, world: { n, step, h: high, waterKind, waterLevel, frozen, ice }, cover: { mix: cover.mix }, ways }; try { mkdirSync('/tmp/above-ambient', { recursive: true }); writeFileSync(CACHE, serialize(kept)); } catch { /* next time again */ }
  }
  return { land: createLand(layout, kept.world, kept.cover), start: layout.start, deposits: layout.deposits, ways: kept.ways };
}
export function flatLand() {                                            // level ground at the station's height, its own outdoor curve and the same ways
  const start = { x: -2740, y: 2280 }, z = 176, D = [['timber', -2592, 2456, 110, 123], ['clay', -2900, 2240, 45, 123], ['copper', -2560, 2080, 35, 238], ['limestone', -2628, 2546, 60, 233], ['rubiginite', -2620, 1890, 40, 372]], curve = (h) => { const s = (h + 19) % 24; return s < 9 ? (1 - Math.cos(Math.PI * s / 9)) / 2 : (1 + Math.cos(Math.PI * (s - 9) / 15)) / 2; };
  const deposits = D.map(([resource, x, y, radius_m]) => ({ resource, x, y, radius_m, kind: 'rich' })), ways = D.map(([item, x, y, r, m], i) => { const l = Math.hypot(x - start.x, y - start.y), u = (l - r + 4) / l; return { i, item, m, x: start.x + (x - start.x) * u, y: start.y + (y - start.y) * u, cx: x, cy: y }; });
  return { land: { height: () => z, temperature: (x, y, h) => -20 + 16 * curve(h) }, start, deposits, ways };
}

// ---- one game with one player in it ----
export function createGame(N, { land, start, deposits, ways }) {
  const station = { x: start.x, y: start.y, z: land.height(start.x, start.y) }, G = newGame(N, { station, seed: 1 }); let sim = null;
  const build = createBuild(G, N, land, { pay: (...a) => sim.pay(...a), give: (...a) => sim.give(...a) }); sim = createSim({ G, N, build, rooms, heat, outdoors: (h) => land.temperature(station.x, station.y, h), land, deposits });
  return { G, N, build, sim, tool: createTool({ G, N, build, sim, land }), land, station, ways, deposits };
}
// Metres from the hut's south-west corner: what stands where. The middle and the way to the door stay free; the kiln stands outside, 2 m east of the floor (OUT)
const OUT = 99, SPOT = { bloomery: [[0, 6], [2, 6]], press: [[6, 6], [6, 4]], crusher: [[0, 0]], assembler: [[5, 0]], kiln: [[OUT, 0]] }, DOOR = 3, PAGE = { piece: 1, machine: 2 };

export function createPlayer(game, { style = 'learner', fast = false, belts = true, ahead = 6, think = 2, size = 8, height = 4, only = null, tell = null } = {}) {
  const { G, N, build, sim, tool, land, station, ways } = game, C = N.CLOCK, me = { x: station.x, y: station.y }, log = { did: [], made: {}, at: {}, orders: [], nights: [], air: [], closed: null, said: [], gap: { s: 0 } }, inbox = [], hut = { x: Math.floor(station.x) + 12, y: Math.floor(station.y) - 4, w: size, d: size, h: height, z: null, stands: false, door: null, vent: null, level: 0, moved: -99 };
  let real = 0, last = 0, quarter = -1, lastG = 0, page = PAGE.piece, open = false, hush = 0; const frames = [], clock = () => hhmm(G.t, C), when = (t = G.t) => ({ day: dayAt(t, C), clock: hhmm(t, C), min: +(t / 60).toFixed(1), real_min: +(real / 60).toFixed(1) });
  const say = (text) => tell?.(`${String(G.day)}  ${clock()}  ${(G.t / 60).toFixed(1).padStart(5)}  ${text}`);
  sim.on('made', ({ item, n }) => { log.made[item] = (log.made[item] ?? 0) + n; log.at[item] ??= when(); if (item === 'frame') frames.push(G.t); });
  sim.on('message', (m) => { inbox.push(m); }); sim.on('order', (e) => { log.orders.push({ id: N.ORDERS[e.at - 1]?.id, met: e.met, ...when() }); }); sim.on('closed', (e) => { log.closed ??= { text: e.text, ...when() }; say(e.text); });
  sim.on('night', ({ night }) => { const slow = Object.values(night.strips).map((s) => [Math.min(1, ...s.v.filter((v) => v !== null)), s.name]).sort((a, b) => a[0] - b[0])[0]; log.nights.push({ night: night.day, pass: night.result.pass, iron: night.result.iron, slowest: night.result.slowest, who: slow?.[1] ?? null, why: night.result.why, frames: frames.length, ...when() }); });
  for (const n of ['slow', 'stop', 'hot']) sim.on(n, (e) => { hush++; say(`! ${e.text}`); }); sim.on('say', (e) => say(`  "${e.text}"`));

  // ---- time, and the body ----
  function pass(s, stop = null) { while (s > 1e-9) { const dt = Math.min(s, FRAME_S); sim.advance(dt); real += dt; s -= dt; if (hut.stands && Math.floor(G.t / 25) !== quarter) { quarter = Math.floor(G.t / 25); log.air.push([G.t, sim.tempAt(hut.x + 4.5, hut.y + 3.5, hut.z + 1)]); } if (stop?.()) return false; } return true; }
  const feet = () => build.under(me.x, me.y, land.height(me.x, me.y) + 1.5).z, eye = () => ({ x: me.x, y: me.y, z: feet() + EYE_M }), key = (n = 1) => pass(KEY_S * n);
  const towards = ([x, y, z]) => { const e = eye(), d = [x - e.x, y - e.y, z - e.z], l = Math.hypot(...d) || 1; return [e, { x: d[0] / l, y: d[1] / l, z: d[2] / l }]; };
  const within = (x, y) => hut.stands && x > hut.x && x < hut.x + hut.w && y > hut.y && y < hut.y + hut.d;
  function go(x, y, near = 0) {                                         // on the pad: in a straight line, but in and out of the hut by its door, which it shuts behind it if it was shut
    if (within(x, y) !== within(me.x, me.y)) { const u = hut.x + DOOR + 0.5, out = within(me.x, me.y), side = (o) => hut.y + (o ? -1.4 : 1.4), leaf = build.piece(hut.door), touch = () => { const l = use([u, hut.y, hut.z + 1.1]); if (l?.id !== hut.door) throw new Error(`looked at ${JSON.stringify(l)}, not at the door`); }, shut = !leaf.open; step(u, side(!out)); if (shut) touch(); step(u, side(out)); if (shut) touch(); }
    step(x, y, near);
  }
  function step(x, y, near = 0) {
    const l = Math.hypot(x - me.x, y - me.y) - near; if (l <= 0.05) return; const n = Math.ceil(l / 2), u = (x - me.x) / (l + near), v = (y - me.y) / (l + near); for (let k = 0; k < n; k++) { me.x += u * l / n; me.y += v * l / n; pass(l / n / (l > 12 ? SPRINT : WALK)); }
  }
  function look(p) { const [e, d] = towards(p), a = build.ray(e, d, ARM_M), b = sim.ray(e, d, ARM_M); return b && (!a || b.dist <= a.dist + 0.05) ? b : a && a.kind !== 'land' ? a : b ?? null; }     // as play.js puts it together
  const use = (p) => { pass(CLICK_S); const l = look(p); key(); if (!l) return null; sim.use(l); return l; };

  // ---- building: keys for the bar, then the crosshair, moved until the ghost is what it wants ----
  function pick(id) { const e = tool.list().find((q) => q.id === id), want = PAGE[e.group]; if (!open) { key(); open = true; } if (page !== want) { key(); page = want; } key(); if (tool.id === id) tool.pick(null); tool.pick(id); }
  const away = () => { if (open) { key(); tool.pick(null); tool.on = false; open = false; } };
  const around = ([x, y, z]) => [[0, 0], [0.3, 0.3], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0, 0.5], [0, -0.5], [0.5, 0], [-0.5, 0]].map(([u, v]) => [x + u, y + v, z]);
  function click(p, good, what) {
    pass(CLICK_S); let g = null; for (const q of around(p)) { g = tool.aim(...towards(q)); if (g && good(g)) { const r = tool.click(); return r; } pass(0.2); }
    throw new Error(`${what} at ${clock()}: ${g ? g.why ?? g.text : 'no ghost'}`);
  }
  const begins = (x, y) => (g) => g.pieces.length > 0 && !/steep|water|way/.test(g.hinder ?? '') && !!g, ends = (w, d) => (g) => g.ok && g.size[0] === w && g.size[1] === d;
  function draw(id, a, b, w, d) { pick(id); click(a, begins(a[0], a[1]), `${id}, first corner`); if (tool.first && (tool.first.x !== a[0] || tool.first.y !== a[1])) throw new Error(`${id} begins at ${tool.first.x}, ${tool.first.y}, not at ${a}`); return click(b, ends(w, d), `${id} of ${w} × ${d} m`).ids; }
  function put(kind, i, j, z) { pick(kind); const [w, d] = N.MACHINES[kind].size, r = click([i + w / 2, j + d / 2, z], (g) => g.ok && g.machine?.i === i && g.machine?.j === j, kind); return G.machines.find((m) => m.id === r.ids[0]); }
  const machines = (kind) => G.machines.filter((m) => m.kind === kind), inside = (m) => hut.stands && m.i >= hut.x && m.i < hut.x + hut.w && m.j >= hut.y && m.j < hut.y + hut.d;
  const have = (k) => stock(G.stores, k), store = G.stores[0], depot = [store.i + 1, store.j + 1, store.z + 1];

  // ---- what it does: each is one decision ----
  function setUp(kind, z = null) {
    const n = machines(kind).length, [p, v] = SPOT[kind][n] ?? SPOT[kind][0], out = p === OUT, u = out ? Math.ceil(hut.w / 4) * 4 + 2 : p; if (out) go(hut.x + u + 1, hut.y + v - 3); else go(hut.x + 4.5, hut.y + (hut.stands ? 3.5 : -2.5)); const m = put(kind, hut.x + u, hut.y + v, z ?? (hut.z !== null && !out ? hut.z : land.height(hut.x + u, hut.y + v))); say(`set up the ${kind}`); if (kind === 'kiln') recipe(m, 'charcoal'); return m;
  }
  const beside = (m) => { go(m.i + m.w / 2, m.j - 1.6); };
  function recipe(m, r) { beside(m); use([m.i + m.w / 2, m.j + 0.1, m.z + 1]); pass(CLICK_S); sim.setRecipe(m.id, r); key(); }
  function toggle(m) { beside(m); use([m.i + m.w / 2, m.j + 0.1, m.z + 1]); pass(CLICK_S); sim.switch(m.id); key(); say(`the ${m.kind} ${m.on ? 'on' : 'off'}`); }
  function takeDown(list) { key(); tool.take(); open = true; for (const m of list) { pass(CLICK_S); tool.aim(...towards([m.i + m.w / 2, m.j + m.d / 2, m.z + m.h / 2])); if (tool.ghost?.id !== m.id) { go(m.i + m.w / 2, m.j - 2.5); pass(CLICK_S); tool.aim(...towards([m.i + m.w / 2, m.j + 0.2, m.z + 0.8])); } if (tool.ghost?.id !== m.id) throw new Error(`can't take down the ${m.kind}`); tool.click(); } key(); tool.take(); away(); }
  function floor() { go(hut.x + 4.5, hut.y - 3); const w = Math.ceil(hut.w / 4) * 4, d = Math.ceil(hut.d / 4) * 4, g = land.height(hut.x, hut.y); draw('foundation', [hut.x, hut.y, g], [hut.x + w, hut.y + d, g + 0.15], w, d); hut.z = G.frames.at(-1).z; say(`foundations, ${w} × ${d} m`); }
  function shell() {                                                   // walls, roof and door, from the middle of the floor
    const { x, y, w, d, h, z } = hut; go(x + 4.5, y + 3.5); draw('wall', [x, y, z], [x + w, y + d, z], w, d); draw('roof', [x, y, z + h], [x + w, y + d, z + h], w, d); pick('door'); [hut.door] = click([x + DOOR + 0.5, y, z + 1.1], (g) => g.ok && g.pieces[0]?.dir === 'y', 'door').ids; hut.stands = true; hut.moved = G.t; say(`walls, a roof and a door, ${w} × ${d} × ${h} m`); away();
  }
  const cost = () => { const { w, d, h } = hut, a = 2 * (w + d) * h + w * d; return a * N.WALLS.timber.cost.timber + Math.ceil(w / 4) * Math.ceil(d / 4) * N.PIECES.foundation.cost.timber + N.PIECES.door.cost.timber; };
  function move(up) {                                                  // the door first, then a vent in the roof: open more, or shut again
    const p = hut.level + (up ? 1 : 0), leaf = p === 1 ? hut.door : hut.vent; go(hut.x + 4.5, hut.y + 3.5);
    if (p === 2 && up && !hut.vent) { if (have('timber') < N.PIECES.roof_vent.cost.timber || have('rod') < N.PIECES.roof_vent.cost.rod) return; pick('roof_vent'); [hut.vent] = click([hut.x + 4.5, hut.y + 4.5, hut.z + hut.h], (g) => g.ok, 'roof vent').ids; away(); }
    const id = up && p === 2 ? hut.vent : leaf, q = build.piece(id), spot = q.dir === 'z' ? [q.i + q.w / 2, q.j + q.h / 2, hut.z + q.k] : [q.i + 0.5, q.j, hut.z + 1.1]; if (q.dir !== 'z') go(q.i + 0.5, hut.y + 2.2); const l = use(spot); if (l?.id !== id) throw new Error(`looked at ${JSON.stringify(l)}, not at the opening`); hut.level += up ? 1 : -1; hut.moved = G.t; say(`${up ? 'opened' : 'shut'} the ${q.type.replace('_', ' ')}`);
  }
  const way = (item) => ways.filter((w) => w.item === item).sort((a, b) => a.m - b.m)[0];
  function travel(w, back = false) { const n = Math.ceil(w.m / 8), [x0, y0, x1, y1] = back ? [w.x, w.y, store.i - 1.6, store.j + 1] : [me.x, me.y, w.x, w.y], v = back || w.m > 40 ? SPRINT : WALK; for (let k = 1; k <= n; k++) { me.x = x0 + (x1 - x0) * k / n; me.y = y0 + (y1 - y0) * k / n; pass(w.m / n / v); } }
  function dig(w, key_, until) { const a = Math.atan2(w.cy - me.y, w.cx - me.x), p = [me.x + Math.cos(a) * 3, me.y + Math.sin(a) * 3, land.height(me.x + Math.cos(a) * 3, me.y + Math.sin(a) * 3)]; pass(CLICK_S); for (let t = 0, full = 0; t < 70 && (key_ === 'q' || full < 1) && !until?.(); t += FRAME_S) { const l = look(p); if (!l) throw new Error(`nothing to dig: ${w.item}`); full = sim.hold(l, FRAME_S, key_); pass(FRAME_S); } }
  const drop = () => { const l = use(depot); if (l?.kind !== 'store' || G.pack.item) throw new Error(`the pack didn't go into the store: ${JSON.stringify(l)}`); };
  function haul(item) { const w = way(item); away(); travel(w); dig(w, 'e'); travel(w, true); drop(); say(`100 kg of ${item} by hand`); trips[item] = (trips[item] ?? 0) + 1; }
  const trips = {}, lines = {};
  function heap(item, kg) { const w = way(item); away(); travel(w); const h0 = () => G.heaps.find((h) => h.item === item)?.n ?? 0; dig(w, 'q', () => h0() >= kg - 1); say(`a heap of ${Math.round(h0())} kg ${item}`); return w; }
  function belt(item, kg = 2000) {
    const w = heap(item, kg), h = G.heaps.find((q) => q.item === item); pick('belt'); click([h.x, h.y, land.height(h.x, h.y) + 0.2], () => true, `belt for ${item}`); if (!tool.first?.item) throw new Error(`the belt doesn't begin at the ${item}`); dig(w, 'e'); travel(w, true); lines[item] = click(depot, (g) => g.ok && !!g.belt?.to, `belt for ${item}, at the store`).ids?.[0]; const b = G.belts.at(-1); say(`a belt for ${item}, ${Math.round(b.m)} m`); away(); if (G.pack.item) drop();
  }
  const beltCost = (item) => { const m = way(item).m * 1.12 + 12; return { timber: N.BELT.cost_m.timber * m, rod: Math.ceil(N.BELT.cost_m.rod * m) }; };

  // ---- its mind: the first thing on the list that is so ----
  const wants = (k) => !only || only.includes(k);
  const burns = () => Math.max(1, machines('bloomery').length), ore = () => have('rubiginite') + have('crushed'), kiln = () => machines('kiln')[0], bad = () => log.nights.some((n) => !n.pass), keep = () => (style === 'learner' && bad() && !hut.stands ? cost() + 20 : 0);
  const seen = () => G.machines.filter((m) => inside(m) && !N.MACHINES[m.kind].hardy && m.on && (m.v > 0 || m.off)), told = (why) => seen().some((m) => m.off === why || (m.why === why && m.v < N.TEMPER.tell)), hot = () => told('hot'), cold = () => told('cold');
  function next() {
    if (inbox.length) return ['read a message', () => { const m = inbox.shift(); pass(READ_S); log.said.push(m.text); say(`read: ${m.text}`); }];
    if (hut.stands && G.t - hut.moved > 20) { if (hot() && hut.level < 2) return ['too hot in there', () => move(true)]; if (cold() && hut.level > 0) return ['too cold in there', () => move(false)]; }
    if (style === 'sheltered' && hut.z === null) return ['lay foundations', () => { floor(); for (const k of ['bloomery', 'crusher', 'press', 'assembler'].filter(wants)) setUp(k, hut.z); }];
    if (style === 'sheltered' && !hut.stands) return ['walls and a roof', shell];
    if (style === 'learner' && bad() && !hut.stands && have('timber') >= cost() && have('rod') >= N.PIECES.door.cost.rod) return ['a hut round the machines', () => { if (kiln()?.on && have('timber') < cost() + 220) toggle(kiln()); const list = G.machines.filter((m) => m.i >= hut.x && m.i < hut.x + hut.w && m.j >= hut.y && m.j < hut.y + hut.d), kinds = list.map((m) => m.kind); go(hut.x + 4.5, hut.y + 3.5); takeDown(list); floor(); for (const k of kinds) setUp(k, hut.z); shell(); }];
    for (const k of ['bloomery', 'crusher', 'press', 'assembler', 'kiln'].filter(wants)) if (G.crates[k] > 0 && machines(k).length < SPOT[k].length) return [`set up the ${k}`, () => { setUp(k); away(); }];
    const K = kiln(), want = N.RECIPES.bloom.in, need = { ore: ahead * burns() * want.crushed, coal: ahead * burns() * want.charcoal }, spare = have('timber') - keep();
    if (K && K.on && !K.doing && spare < 112 && have('timber') >= 106) return ['the kiln would burn the timber for the hut', () => toggle(K)];
    if (K && !K.on && spare >= 112 && have('charcoal') < need.coal * 1.3) return ['charcoal again', () => toggle(K)]; if (K && K.on && have('charcoal') > need.coal * 2.2 + 60) return ['enough charcoal', () => toggle(K)];
    const short = { rubiginite: ore() / need.ore, timber: Math.min((have('charcoal') + Math.max(0, spare) / 4.3) / need.coal, style === 'learner' && !hut.stands && bad() ? have('timber') / cost() - 0.05 : Infinity) }, first = short.timber <= short.rubiginite ? 'timber' : 'rubiginite';
    if (short[first] < 1) {
      if (belts && lines[first]) { if ((G.heaps.find((h) => h.item === first)?.n ?? 0) < 5) return [`dig more ${first}`, () => { const w = heap(first, first === 'timber' ? 2000 : 1000); dig(w, 'e'); travel(w, true); drop(); }]; }
      else { const c = beltCost(first), rods = have('rod') - (hut.vent ? 0 : 4); if (belts && trips[first] > 0 && rods >= c.rod && have('timber') - keep() >= c.timber + (K?.on ? 220 : 0)) return [`a belt for ${first}`, () => belt(first, first === 'timber' ? 2000 : 1000)]; return [`fetch ${first}`, () => haul(first)]; }
    }
    return null;
  }
  function live(end) {                                                 // until so many seconds of the game's clock
    let idle = 0; while (G.t < end - 1e-6) {
      const job = next(), n = hush;
      if (job) { if (G.rate > 1) { key(); G.rate = 1; } const g = real - last; if (g > log.gap.s) log.gap = { s: g, from: `${dayAt(lastG, C)}-${hhmm(lastG, C)}`, to: `${G.day}-${clock()}`, before: job[0] }; pass(think); try { job[1](); } catch (e) { say(`FAILED: ${job[0]}: ${e.message}`); log.failed = [...(log.failed ?? []), `${G.day}-${clock()} ${job[0]}: ${e.message}`]; tool.cancel(); tool.cancel(); tool.pick(null); if (tool.taking) tool.take(); tool.on = false; open = false; pass(5); if (log.failed.length > 40) throw e; } log.did.push([job[0], +(G.t / 60).toFixed(1)]); last = real; lastG = G.t; idle = 0; continue; }
      if (fast && G.rate === 1 && idle > 3) { key(); G.rate = C.fast; } const t0 = real; pass(Math.max(FRAME_S, Math.min(1, (end - G.t) / G.rate)), () => hush !== n || inbox.length > 0); idle += real - t0;
    }
    if (real - last > log.gap.s) log.gap = { s: real - last, from: `${dayAt(lastG, C)}-${hhmm(lastG, C)}`, to: `${G.day}-${clock()}`, before: 'the end' }; return log;
  }
  return { live, log, hut, me, frames, setUp, floor, shell, move, pass, get real() { return real; }, framesBy: (t) => frames.filter((f) => f <= t).length };
}

// ---- the command line ----
const list = (args, k) => args.flatMap((a, i) => (a === `--${k}` ? [args[i + 1]] : [])), until = (text, C) => { const [, d, h, m] = /^(\d+)-(\d+):(\d+)$/.exec(text) ?? []; if (!d) throw new Error(`--to ${text}: a day and an hour, as in 2-07:30`); return whenIs(+d, +h + m / 60, C); };
export function play(N, world, opts, to) { const g = createGame(N, world), m0 = mass(g.G, N), p = createPlayer(g, opts), log = p.live(to); return { game: g, player: p, log, lost_kg: mass(g.G, N) - m0 }; }
// How warm a hut gets: built at 16:30, everything in it at work from the start at the pace of its bloomeries, enough of everything in the store. The mean over one bloom's 240 s round each hour
const HOURS = [[1, 18], [1, 22], [2, 5], [2, 14]], OPEN = ['shut', 'door open', 'door and roof vent open'];
export function hutAir(N, world, { size = 8, kw, n = 1, open = 0, crusher = false } = {}) {
  const g = createGame(N, world), { G, sim } = g, p = createPlayer(g, { style: 'sheltered', think: 0, size }), S = G.stores[0].goods, C = N.CLOCK, B = N.RECIPES.bloom, T = [], v = {}; Object.assign(S, { timber: 5000, charcoal: 5000, crushed: 9000, rubiginite: crusher ? 9000 : 0, rod: 200, bloom: 2 * n, plate: 4 * n }); G.crates.bloomery = G.crates.press = n;
  p.floor(); for (let k = 0; k < n; k++) { p.setUp('bloomery', p.hut.z); p.setUp('press', p.hut.z); } p.setUp('crusher', p.hut.z); p.setUp('assembler', p.hut.z); p.shell(); for (let k = 0; k < open; k++) p.move(true); const x = p.hut.x + 4.5, y = p.hut.y + 3.5, z = p.hut.z + 1;
  while (G.t < whenIs(2, 15.5, C)) { if (!crusher) S.rubiginite = (S.rubiginite ?? 0) + n * B.in.crushed / B.s * C.step_s; sim.advance(C.step_s); T.push([G.t, sim.tempAt(x, y, z)]); for (const m of G.machines) if (m.v < 1 && (m.why === 'hot' || m.why === 'cold')) { const o = v[m.kind] ??= { cold: 1, hot: 1 }; o[m.why] = Math.min(o[m.why], m.v); } }
  const t70 = T.find((q) => q[1] >= 70), round = HOURS.map(([d, h]) => { const t = whenIs(d, h, C), w = T.filter((q) => Math.abs(q[0] - t) <= 120).map((q) => q[1]); return { hour: h, mean: w.reduce((a, b) => a + b, 0) / w.length, low: Math.min(...w), high: Math.max(...w) }; });
  return { size, kw, n, open: OPEN[open], round, over70_s: t70?.[0] ?? null, slowest: v, air: T };
}
const signed = (v) => `${v < 0 ? '−' : '+'}${Math.abs(Math.round(v))}`;
function hutTable(all) {
  const f = signed; console.log('hut (m)      kW each  bloomeries  openings                  18:00  22:00  05:00  14:00   lowest..highest');
  for (const r of all) console.log(`${`${r.size} × ${r.size} × 4`.padEnd(13)}${String(r.kw).padStart(6)}${String(r.n).padStart(10)}    ${r.open.padEnd(24)} ${r.round.map((q) => f(q.mean).padStart(6)).join(' ')}   ${f(Math.min(...r.round.map((q) => q.low)))}..${f(Math.max(...r.round.map((q) => q.high)))}`);
}
const pct = (v) => `${Math.round(v * 100)}%`, stamp = (w) => (w ? `${String(w.min).padStart(6)} min   day ${w.day}, ${w.clock}` : '     –');

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  const args = process.argv.slice(2), opt = (k, or) => list(args, k)[0] ?? or, on = (k) => args.includes(`--${k}`), N = numbers(list(args, 'set')), world = on('flat') ? flatLand() : await realLand(), C = N.CLOCK, by = (day, hour) => whenIs(day, hour, C);
  const opts = { style: opt('style', 'learner'), fast: on('fast'), belts: !on('no-belts'), ahead: +opt('ahead', 6), think: +opt('think', 2), size: +opt('size', 8), only: opt('only', null)?.split(',') ?? null, tell: on('say') ? (t) => console.log(t) : null };
  if (on('huts')) {
    const all = []; for (const size of opt('sizes', '8,10').split(',').map(Number)) for (const kw of opt('heat', '60,40,25,20,15').split(',').map(Number)) for (const n of [1, 2]) for (const open of [0, 1, 2]) all.push(hutAir(numbers([...list(args, 'set'), `MACHINES.bloomery.heat_kw=${kw}`]), world, { size, kw, n, open, crusher: on('crusher') }));
    if (on('json')) console.log(JSON.stringify(all, null, 1)); else hutTable(all);
  }
  else if (on('compare')) {
    const to = until(opt('to', '2-17:00'), C), out = STYLES.map((style) => { const r = play(N, world, { ...opts, style, tell: null }, to); return { style, first_iron: r.log.at.bloom ?? null, closed: r.log.closed, frames_0730: r.player.framesBy(by(2, 7.5)), frames_1700: r.player.framesBy(by(2, 17)), nights: r.log.nights, gap: r.log.gap, failed: r.log.failed ?? [], lost_kg: r.lost_kg }; });
    if (on('json')) console.log(JSON.stringify(out, null, 1)); else { console.log('style       first iron   closed      frames by 07:30   by 17:00   first night'); for (const o of out) console.log(`${o.style.padEnd(11)} ${`${o.first_iron?.min ?? '–'} min`.padEnd(12)} ${(o.closed ? `${o.closed.day}-${o.closed.clock}` : 'never').padEnd(11)} ${String(o.frames_0730).padStart(8)} ${String(o.frames_1700).padStart(15)}     ${o.nights[0] ? `${o.nights[0].pass ? 'passed' : 'failed'}, iron ${pct(o.nights[0].iron)}, ${o.nights[0].who} ${pct(o.nights[0].slowest)}` : ''}${o.failed.length ? `   ${o.failed.length} things failed` : ''}`); }
  } else {
    const to = until(opt('to', '3-07:30'), C), { log, player, lost_kg, game } = play(N, world, opts, to), night = log.nights.find((n) => n.pass);
    if (on('json')) console.log(JSON.stringify({ style: opts.style, fast: opts.fast, set: list(args, 'set'), real_min: +(player.real / 60).toFixed(1), first_iron: log.at.bloom ?? null, first_frame: log.at.frame ?? null, closed: log.closed, orders: log.orders, nights: log.nights, gap: log.gap, frames: player.frames.length, passed: night ?? null, made: log.made, did: log.did, failed: log.failed ?? [], lost_kg }, null, 1));
    else {
      console.log(`${opts.style}: a bloomery gives ${N.MACHINES.bloomery.heat_kw} kW${opts.fast ? ', with fast-forward' : ''}${list(args, 'set').length ? `, ${list(args, 'set').join(', ')}` : ''}\n`);
      console.log(`first iron           ${stamp(log.at.bloom)}\nfirst frame          ${stamp(log.at.frame)}\nfirst closed room    ${stamp(log.closed)}${log.closed ? `   ${log.closed.text}` : ''}`);
      for (const o of log.orders) console.log(`order "${o.id}"`.padEnd(21) + `${stamp(o)}   ${o.met ? 'met' : 'missed'}`);
      for (const n of log.nights) console.log(`night ${n.night}`.padEnd(21) + `${n.pass ? 'PASSED' : 'failed'}   iron ${pct(n.iron)} of it, slowest ${n.who} ${pct(n.slowest)}, ${n.frames} frames made by 07:30\n${' '.repeat(21)}${n.why}`);
      console.log(`no decision for      ${(log.gap.s / 60).toFixed(1).padStart(6)} min   from ${log.gap.from} to ${log.gap.to}, then: ${log.gap.before}\ndecisions            ${String(log.did.length).padStart(6)}\nplayed               ${(game.G.t / 60).toFixed(1).padStart(6)} min, ${(player.real / 60).toFixed(1)} of them real${night ? `; the test passed after ${night.real_min} real minutes` : ''}`);
      const airAt = (day, hour) => { const t = by(day, hour), w = log.air.filter((q) => Math.abs(q[0] - t) <= 120); return w.length ? signed(w.reduce((a, q) => a + q[1], 0) / w.length) : null; }, air = [1, 2, 3, 4].flatMap((d) => [5, 14, 18, 22].map((h) => [d, h, airAt(d, h)])).filter((q) => q[2]); if (air.length) console.log(`air in the hut         ${air.map(([d, h, v]) => `${d}-${String(h).padStart(2, '0')}:00 ${v}`).join('   ')}`);
      if (log.failed) console.log(`\n${log.failed.length} things it couldn't do:\n  ${log.failed.slice(0, 8).join('\n  ')}`); if (Math.abs(lost_kg) > 1e-3) console.log(`MASS: ${lost_kg} kg off`);
    }
  }
}

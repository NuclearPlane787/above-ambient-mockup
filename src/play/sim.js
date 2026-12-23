// The game's clock and its fixed steps, and what the player's hands do. Everything lasting is in G; what is kept here can be found again
// from it. However the frames fall, the same actions at the same steps give the same G. Pure: no DOM, no three.js.
import * as NUMBERS from './numbers.js';
import { RESOURCES } from '../constants.js';
import { add, amount, called, dig, give, heapNear, listed, midX, midY, missing, none, pay, put, runBelts, storeNear, degrees } from './goods.js';
import { firstRecipe, handBack, nameOf, pace, run, states } from './machines.js';
import { TEST_TEXT, SLOT_S, beginNight, dayAt, endNight, endSlot, hourAt, iron, made, meetOrder, missOrder, morning, orderNow, progress, running, strip, tell } from './era1.js';

const HOT_ROOM = 65, HOT_AGAIN = 60, NEAR_HEAP = 8, HEAPS = 4, TELL_S = 20, STAND_KG = 20, GONE = 60, SMALL = 1e-9;   // a heap takes four diggings
const OPENS = { door: 1, big_door: 1, roof_vent: 1, wall_vent: 1 }, cap = (s) => s[0].toUpperCase() + s.slice(1);
export const roomText = (r) => (r.size ? r.size.join(' × ') + ' m' : `${Math.round(r.volume)} m³`);

// rooms, heat: the modules rooms.js and heat.js. outdoors(hour) -> °C at the station. deposits: [{ resource, x, y, radius_m, kind }]
export function createSim({ G, N = NUMBERS, build, rooms: R, heat: H, outdoors, land = null, deposits = [] }) {
  const C = N.CLOCK, STEP = C.step_s, hooks = new Map(), at = new Map(), watts = new Map(), o = {}, back = {}, hot = new Set(), hand = { on: null, s: 0 }, eye = { x: 0, y: 0, z: 0, dx: 0, dy: 1, on: false };   // eye: where the last look came from, the player as he is now
  let left = 0, seen = null, rooms = [], version = 1, placed = 0, hole = null, told = null, until = 0, asked = '', last = 0, extent = [], outside = outdoors(hourAt(G.t, C)), heat;
  try { heat = H.createHeat(N, G.heat ?? null); } catch { heat = H.createHeat(N, null); }
  const emit = (name, v = {}) => { for (const f of hooks.get(name) ?? []) f(v); }, say = (text) => { if (text) emit('say', { text }); return { said: text ?? null }; };
  const brake = () => { if (G.rate > 1) { G.rate = 1; emit('rate', { rate: 1 }); } }, changed = () => { version++; };   // changed: what stands somewhere, not what lies in it: everything is drawn afresh then
  const message = (m) => { brake(); emit('message', m); };

  // ---- who stands where: after a change of walls, machines or stores ----
  const cellOf = (m) => [m.i + (m.w >> 1) + 0.5, m.j + (m.d >> 1) + 0.5, m.z + 0.5], keyOf = (r) => `${r.frame}:${r.box.join()}:${r.volume}`;
  function settle() { placed = version; at.clear(); for (const m of G.machines) at.set(m.id, { room: R.roomAt(rooms, build, ...cellOf(m))?.id ?? null, store: storeNear(G.stores, midX(m), midY(m), N.STORE.reach_m) }); }
  function survey(quiet) {
    const was = new Set(rooms.map(keyOf)); rooms = R.findRooms(build); seen = build.version; heat.rebuild(rooms, outside); settle(); measure(); if (quiet) last = G.pieces.at(-1)?.id ?? 0; const now = new Set(rooms.map(keyOf));
    for (const k of hot) if (!now.has(k)) hot.delete(k); if (quiet) { for (const r of rooms) if (heat.T(r.id) > HOT_ROOM) hot.add(keyOf(r)); return; }
    const fresh = rooms.filter((r) => !was.has(keyOf(r))); for (const r of fresh) emit('closed', { room: r, text: `Closed: ${roomText(r)}` });
    if (!fresh.length) for (const k of was) if (!now.has(k)) { emit('opened', {}); break; } told = null; gapNear(true);
  }
  // Somebody stands in a box that isn't closed: where is its hole? Asked after every change and whenever you step into another cell.
  // Whoever builds from outside is told about the piece just put up, for a while.
  const inBox = (x, y, z) => extent.some((e) => x > e[0] && x < e[2] && y > e[1] && y < e[3] && z > e[4] && z < e[5]), gapAt = (x, y, z) => (inBox(x, y, z) && !R.roomAt(rooms, build, x, y, z) ? R.findHole?.(build, x, y, z) ?? null : null);
  function measure() {                                               // the space each building takes, so that most questions need no search
    const by = new Map(); for (const f of G.frames) by.set(f.id, [Infinity, Infinity, -Infinity, -Infinity, f.z, f.z + 1, f.z]);
    for (const p of G.pieces) { const e = by.get(p.frame); if (!e) continue; const flat = p.dir === 'z'; e[0] = Math.min(e[0], p.i); e[1] = Math.min(e[1], p.j); e[2] = Math.max(e[2], p.i + (p.dir === 'x' ? 0 : p.w)); e[3] = Math.max(e[3], p.j + (flat ? p.h : p.dir === 'x' ? p.w : 0)); e[4] = Math.min(e[4], e[6] + p.k); e[5] = Math.max(e[5], e[6] + p.k + (flat ? 0 : p.h)); }
    extent = [...by.values()];
  }
  function gapNear(built) {
    const was = hole, on = eye.on, x = on ? eye.x : G.me.x, y = on ? eye.y : G.me.y, z = (on ? eye.z - 0.7 : (land?.height(x, y) ?? 0) + 1.2), cell = `${Math.floor(x)} ${Math.floor(y)} ${Math.floor(z * 2)}`; if (!built && cell === asked && !(hole && hole === told && G.t > until)) return; asked = cell; hole = gapAt(x, y, z);
    const p = built ? G.pieces[G.pieces.length - 1] : null, f = p && G.frames.find((q) => q.id === p.frame);
    if (!hole && f && p.id !== last) { const h = f.z + p.k, u = p.w / 2, v = p.h / 2; for (const q of p.dir === 'z' ? [[p.i + u, p.j + v, h - 0.5], [p.i + u, p.j + v, h + 0.5]] : p.dir === 'x' ? [[p.i - 0.5, p.j + u, h + 0.5], [p.i + 0.5, p.j + u, h + 0.5]] : p.dir === 'y' ? [[p.i + u, p.j - 0.5, h + 0.5], [p.i + u, p.j + 0.5, h + 0.5]] : []) if ((hole = gapAt(...q))) { told = hole; until = G.t + TELL_S; break; } }
    if (p) last = p.id; if (!hole && !built && told && G.t <= until) hole = told; if (hole && was?.text !== hole.text) emit('hole', hole);
  }

  // ---- one step ----
  const first = ((N.TEST.from - C.start_hour + 24) % 24) * C.day_s / 24;
  function step() {
    if (G.t === 0) for (const m of G.said) emit('message', m);
    G.t += STEP; G.hour = hourAt(G.t, C); G.day = dayAt(G.t, C); outside = outdoors(G.hour);
    if (build.version !== seen) survey(false); else { if (placed !== version) settle(); if (extent.length) gapNear(false); }
    const night = running(G); let fire = false, idle = null; watts.clear();
    for (const m of G.machines) {
      const q = at.get(m.id), T = q.room === null ? outside : heat.T(q.room), was = m.v > 0; run(m, q.store, G, N, STEP, T, o);
      if (o.watts && q.room !== null) watts.set(q.room, (watts.get(q.room) ?? 0) + o.watts);
      if (o.made) { made(G, N, o.made); for (const k in N.RECIPES[o.made].out) emit('made', { item: k, n: N.RECIPES[o.made].out[k], id: m.id }); }
      watch(m, was, T); if (night) strip(night, m, o.work, STEP, N);
      if (m.kind === 'bloomery') { if (m.v > 0) fire = true; else idle ??= m; }
    }
    heat.step(STEP, outside, watts);
    for (const r of rooms) { const T = heat.T(r.id), k = T > HOT_AGAIN ? keyOf(r) : null; if (T > HOT_ROOM) { if (!hot.has(k)) { hot.add(k); emit('hot', { room: r, T, text: `${degrees(T, true)} in the ${roomText(r)} room` }); brake(); } } else if (!k && hot.size) hot.delete(keyOf(r)); }
    if (G.belts.length) runBelts(G, N, STEP, belt);
    if (progress(G, N)) { const m = meetOrder(G, N); changed(); emit('order', { at: G.orders.at, met: true }); message(m); }
    else if (G.orders.due !== null && G.t >= G.orders.due) { const m = missOrder(G, N); emit('order', { at: G.orders.at, met: false }); message(m); }
    if (night) {
      iron(night, G, fire, fire ? null : idle ? standing(idle) : 'no bloomery was set up', STEP); if (Math.abs((G.t - night.from_t) / SLOT_S % 1) < SMALL) endSlot(night, G, N);
      if (G.t >= night.to_t - SMALL) { const e = endNight(G, N); emit('night', { night: e.night }); message(tell(G, C, e.text, 'log')); if (e.era) emit('era', { era: e.era }); const s = morning(G, N); if (s) message(s); }
    }
    if (G.t >= first && (G.t - first) % C.day_s === 0 && !running(G)) beginNight(G, N);
  }
  // Why a bloomery stands, for the board
  function standing(m) {
    const name = `the ${nameOf(m, N).toLowerCase()}`; if (m.why === 'switched off') return `${name} was switched off`; if (m.why === 'no store') return `${name} had no store within ${N.STORE.reach_m} m`; if (m.why !== 'goods') return `${name} was not lit`;
    const s = states(m, at.get(m.id)?.store?.goods, N)[0]; return `${name} was ${s[0].toLowerCase()}${s.slice(1)}`;
  }
  // Clearly slower than it could go (1), below what the test asks (2), or stopped (3): each said once, and again only after it has been well back in
  // range. A fire that goes out is said too.
  function watch(m, was, T) {
    const K = N.TEMPER; if (!m.on) { m.slow = 0; return; }
    const level = m.off ? 3 : m.v <= 0 || m.v >= K.tell ? 0 : m.v < N.TEST.speed ? 2 : 1;
    if (level > m.slow && o.work) { m.slow = level; emit(level > 2 ? 'stop' : 'slow', { id: m.id, why: m.why, text: `${nameOf(m, N)}: ${states(m, null, N)[0]}` }); brake(); }
    else if (level < m.slow) { if (m.slow > 2) m.slow = 2; const p = pace(T, m.off, K, back); if (m.slow > 1 && p.v > N.TEST.speed + 0.1) m.slow = 1; if (T > K.cold_full + 0.5 && T < K.hot_full - 0.5) m.slow = 0; }
    if (was && m.v === 0 && N.MACHINES[m.kind].hardy && (m.why === 'goods' || m.why === 'fuel' || m.why === 'no store')) { emit('stop', { id: m.id, why: m.why, text: `${nameOf(m, N)}: ${states(m, at.get(m.id)?.store?.goods, N)[0]}` }); brake(); }
  }
  function belt(b, h, q) { const on = q > 0; if (!!b.on !== on) { b.on = on; if (!on && h) say(`The heap of ${called(h.item, N)} is used up`); } if (h && (h.n > STAND_KG) !== (h.n + q > STAND_KG)) changed(); }

  // ---- by hand ----
  const mayDig = (item) => !!N.ITEMS[item] && (RESOURCES[item]?.era ?? 99) <= G.era, plain = (item) => (N.ITEMS[item]?.name ?? RESOURCES[item]?.name ?? item).toLowerCase(), notYet = (item) => ((RESOURCES[item]?.era ?? 1) > G.era ? `Not before Era ${RESOURCES[item].era}` : 'No use for it yet');
  const inHand = (look) => (look.dist ?? 0) <= N.HAND.reach_m + 0.5 || (look.kind === 'deposit' && eye.on && deposits[look.id] && inside(deposits[look.id], eye.x, eye.y));   // a visor or the build bar looks farther than an arm reaches
  const inside = (d, x, y) => (d.x - x) ** 2 + (d.y - y) ** 2 <= d.radius_m ** 2, digs = (look) => look?.kind === 'deposit' || look?.kind === 'heap';
  const carrying = () => G.pack.item && G.pack.n > SMALL, HEAP_MOST = N.HAND.heap_kg * HEAPS;
  const thing = (look) => { const H_ = look.kind === 'heap' ? G.heaps.find((h) => h.id === look.id) : null; return { heap: H_, item: H_?.item ?? look.item ?? deposits[look.id]?.resource ?? null }; };
  // E held (the pack, 5 kg at a time) or Q held (a heap, 25 kg at a time): whole portions, so that no sum depends on the frame rate. -> how full, 0..1
  function hold(look, dt, key = 'E') {
    if (!digs(look) || !(dt > 0) || !inHand(look)) return 0; const { heap, item } = thing(look), heaping = /q/i.test(key), H_ = N.HAND, kg = N.ITEMS[item]?.kg ?? 1; if (!item || !mayDig(item)) return 0;
    const on = `${heaping}:${item}:${look.kind}:${look.id}`; if (hand.on !== on) { hand.on = on; hand.s = 0; }
    if (!heaping) {
      if (carrying() && G.pack.item !== item) return 0; const every = 5 * H_.fill_s / H_.pack_kg; hand.s += dt;
      while (hand.s >= every - SMALL) {
        const room = H_.pack_kg / kg - G.pack.n, from = heap && heap.n > SMALL ? heap : null, n = Math.min(5 / kg, room, from ? from.n : Infinity); if (n <= SMALL) { hand.s = 0; break; }
        hand.s -= every; if (from) { from.n -= n; if (from.n <= SMALL) from.n = 0; if (from.n <= STAND_KG && from.n + n > STAND_KG) changed(); } else dig(G, N, item, n); G.pack.item = item; G.pack.n += n;
      }
      return Math.min(1, (G.pack.n * kg + Math.max(0, hand.s) / every * 5) / H_.pack_kg);
    }
    const every = 25 * H_.heap_s / H_.heap_kg; let h = heap ?? heapNear(G, item, look.x, look.y, NEAR_HEAP); if (h && h.n * kg >= HEAP_MOST - SMALL) return 1; hand.s += dt;
    while (hand.s >= every - SMALL) {
      if (!h) { const [x, y] = heapPlace(look); h = { id: G.next++, item, x, y, n: 0 }; G.heaps.push(h); }
      hand.s -= every; const n = h.n; h.n += dig(G, N, item, Math.min(25, HEAP_MOST - n * kg) / kg); if (n <= STAND_KG && h.n > STAND_KG) changed(); if (h.n * kg >= HEAP_MOST - SMALL) return 1;
    }
    return Math.min(1, (((h?.n ?? 0) * kg) % H_.heap_kg + Math.max(0, hand.s) / every * 25) / H_.heap_kg);
  }
  function heapPlace(look) {                                         // where you look, but not on your own feet
    const dx = look.x - eye.x, dy = look.y - eye.y, d = Math.hypot(dx, dy), l = Math.hypot(eye.dx, eye.dy); if (!eye.on || (d >= 2.6 && d <= N.HAND.reach_m + 1)) return [look.x, look.y];
    const ux = l > 1e-6 ? eye.dx / l : 0, uy = l > 1e-6 ? eye.dy / l : 1; return [eye.x + ux * 2.6, eye.y + uy * 2.6];
  }
  // E, once
  function use(look) {
    if (!look) return { said: null };
    if (digs(look)) { const { item } = thing(look); hand.on = null; if (!item || !mayDig(item)) return say(item ? `${cap(plain(item))}: ${notYet(item).toLowerCase().replace('era', 'Era')}` : null); return carrying() && G.pack.item !== item ? say(`You carry ${amount(G.pack.item, G.pack.n, N)}`) : { said: null }; }
    if (look.kind === 'machine') { emit('panel', { name: 'machine', id: look.id }); return { said: null }; }
    if (look.kind === 'store') {
      if (!inHand(look)) return { said: null }; const s = G.stores.find((q) => q.id === look.id); if (!s) return { said: null }; if (!carrying()) { emit('panel', { name: 'store', id: s.id }); return { said: null }; }
      const text = `${cap(amount(G.pack.item, G.pack.n, N))} into the store`; put(s.goods, G.pack.item, G.pack.n); G.pack.item = null; G.pack.n = 0; return say(text);
    }
    if (look.kind === 'piece') { const p = G.pieces.find((q) => q.id === look.id); if (p && OPENS[p.type]) build.setOpen(p.id, !p.open); return { said: null }; }
    if (look.kind === 'board') emit('panel', { name: 'board' }); if (look.kind === 'crates') emit('panel', { name: 'build' });
    return { said: null };
  }

  // Out of a store into the pack, as much as it holds. One kind at a time: what you carried of another goes back
  function take(id, item) {
    const s = G.stores.find((q) => q.id === id); if (!s || !(s.goods[item] > SMALL)) return { said: null }; if (carrying() && G.pack.item !== item) { put(s.goods, G.pack.item, G.pack.n); G.pack.item = null; G.pack.n = 0; }
    const I = N.ITEMS[item], most = I.count ? Math.floor(N.HAND.pack_kg / I.kg) : N.HAND.pack_kg / I.kg, n = Math.min(s.goods[item], most - (carrying() ? G.pack.n : 0)); if (n > SMALL) { put(s.goods, item, -n); G.pack.n = (carrying() ? G.pack.n : 0) + n; G.pack.item = item; }
    return { said: `You carry ${amount(G.pack.item, G.pack.n, N)}` };
  }

  // ---- building: machines, stores and belts (pieces are build.js's) ----
  const short = (x, y, cost) => { const m = missing(G, N, x, y, cost); return m && `Not enough in the stores near here: ${Object.keys(m).map((k) => `${amount(k, m[k].have, N)} of ${m[k].need}`).join(', ')}`; };
  const refuse = (text) => { say(text); const none_ = []; none_.said = text; return none_; };
  const box = (q) => ({ i: q.i, j: q.j, z: q.z, turn: q.turn ?? 0, w: q.w, d: q.d, h: q.h });
  const numberOf = (kind) => { let n = 1; while (G.machines.some((m) => m.kind === kind && m.no === n)) n++; return n; };
  // Taken down and put back where it was, a thing is itself again, by its id and number: older undo steps, a store's belts and the night's strip
  // know it by those. Its recipe and its switch come back with an undo, not when somebody sets it up anew
  const spot = (what, q) => (what === 'belt' ? `belt ${q.from.x} ${q.from.y} ${q.item ?? q.from.item} ${q.to?.id ?? q.to}` : `${what} ${q.kind ?? ''} ${q.i} ${q.j} ${q.z} ${q.turn ?? 0}`);
  function leave(what, q) { const { id, no = null, name = null, recipe = null, on = true } = q; (G.gone ??= []).push({ spot: spot(what, q), id, no, name, recipe, on }); if (G.gone.length > GONE) G.gone.shift(); }
  function again(what, q) {
    const key = spot(what, q), n = (G.gone ??= []).findLastIndex((o) => o.spot === key), o = n < 0 ? null : G.gone.splice(n, 1)[0]; return o && ![...G.machines, ...G.stores, ...G.belts].some((v) => v.id === o.id) ? o : { id: G.next++ };
  }
  function place(plan) {                                             // -> [id], or [] with .said: why not
    if (!plan || plan.ok === false) return refuse(plan?.why ? cap(plan.why) : 'Not here'); const it = plan.machine ?? plan.store;
    if (it && !plan.tool && build.free?.(it.i, it.j, it.z, it.w, it.d, it.h) === false) return refuse('Something else stands there now');           // not from build.plan, which has looked: an undo
    if (plan.machine) {
      const q = plan.machine, K = N.MACHINES[q.kind], x = q.i + q.w / 2, y = q.j + q.d / 2; if (!K || K.era > G.era) return refuse('Not in this era'); if (G.machines.length >= N.LIMIT.machines) return refuse(`${N.LIMIT.machines} machines is the most`);
      let paid = null; if (G.crates[q.kind] > 0) G.crates[q.kind]--; else { if (!pay(G, N, x, y, K.cost)) return refuse(short(x, y, K.cost)); paid = { ...K.cost }; }
      const byHand = !!plan.tool, was = again('machine', q), no = was.no && !G.machines.some((m) => m.kind === q.kind && m.no === was.no) ? was.no : numberOf(q.kind);
      const m = { id: was.id, kind: q.kind, ...box(q), on: byHand || (was.on ?? true), recipe: (!byHand && was.recipe) || firstRecipe(q.kind, N), doing: null, left: 0, off: false, v: 0, why: null, temp: outside, burnt: 0, no, paid, slow: 0 };
      G.machines.push(m); m.temp = tempAt(...cellOf(m)); changed(); return [m.id];
    }
    if (plan.store) {
      const q = plan.store, x = q.i + q.w / 2, y = q.j + q.d / 2, cost = N.STORE.cost; if (!pay(G, N, x, y, cost)) return refuse(short(x, y, cost));
      const was = again('store', q), named = (name) => G.stores.some((s) => s.name === name); let n = 2; while (named(`${N.STORE.name} ${n}`)) n++;
      const s = { id: was.id, ...box(q), home: false, name: was.name && !named(was.name) ? was.name : `${N.STORE.name} ${n}`, goods: {}, paid: { ...cost } }; G.stores.push(s); changed(); return [s.id];
    }
    if (plan.belt) {
      const q = plan.belt, s = G.stores.find((k) => k.id === (q.to?.id ?? q.to)); if (!s) return refuse('A belt ends at a store'); const cost = { ...plan.cost }; if (none(cost)) for (const k in N.BELT.cost_m) cost[k] = Math.ceil(N.BELT.cost_m[k] * q.m - 1e-6);
      if (!pay(G, N, midX(s), midY(s), cost)) return refuse(short(midX(s), midY(s), cost));
      const b = { id: again('belt', q).id, from: { x: q.from.x, y: q.from.y, item: q.item ?? q.from.item }, to: s.id, line: q.line.map((p) => [p[0], p[1]]), m: q.m, paid: cost, on: false }; G.belts.push(b); changed(); return [b.id];
    }
    return refuse('Not here');
  }
  // Everything comes back: what was paid into the nearest store, a crate's machine into its crate, a batch as the goods it was. -> goods given back
  function takeDown(id) {
    const m = G.machines.find((q) => q.id === id); if (m) {
      const back = add(handBack(m, N), m.paid ?? {}); leave('machine', m); G.machines.splice(G.machines.indexOf(m), 1); if (!m.paid) G.crates[m.kind] = (G.crates[m.kind] ?? 0) + 1; if (!none(back)) give(G, midX(m), midY(m), back); changed();
      say(`${nameOf(m, N)}: ${m.paid ? '' : 'back in its crate'}${!m.paid && !none(back) ? ', ' : ''}${none(back) ? '' : `${listed(back, N)} back in the store`}`); return back;
    }
    const s = G.stores.find((q) => q.id === id); if (s) {
      if (s.home) { say("The station's own store stays"); return {}; } const back = add({ ...s.goods }, s.paid ?? {}); for (const b of G.belts.filter((q) => q.to === id)) add(back, b.paid ?? {}); G.belts = G.belts.filter((q) => q.to !== id);
      give(G, midX(s), midY(s), back, s); leave('store', s); G.stores.splice(G.stores.indexOf(s), 1); changed(); say(`${s.name}: ${listed(back, N, 3)} in the next store`); return back;
    }
    const b = G.belts.find((q) => q.id === id); if (b) { const back = { ...b.paid }, e = b.line[b.line.length - 1]; leave('belt', b); G.belts.splice(G.belts.indexOf(b), 1); give(G, e[0], e[1], back); changed(); say(`Belt line: ${listed(back, N)} back in the store`); return back; }
    return {};
  }
  function setRecipe(id, recipe = null) {                            // a batch of something else goes back into the store as it was
    const m = G.machines.find((q) => q.id === id), K = m && N.MACHINES[m.kind]; if (!m || (recipe !== null && !K.recipes.includes(recipe))) return { said: null }; m.recipe = recipe;
    if (m.doing && m.doing !== recipe && (recipe || !K.auto)) { const back = handBack(m, N); give(G, midX(m), midY(m), back); return say(`${cap(listed(back, N))} back in the store`); }
    return { said: null };
  }
  function toggle(id) { const m = G.machines.find((q) => q.id === id); if (!m) return { said: null }; m.on = !m.on; if (!m.on) { m.v = 0; m.why = 'switched off'; } return { said: null }; }

  // ---- what a look meets ----
  const crated = () => { for (const k in G.crates) if (G.crates[k] > 0) return true; return false; }, heapSize = (h) => { const r = Math.min(2.6, 0.55 + 0.42 * Math.cbrt(h.n / 60)); return { r, high: r * 0.62 }; };   // as looks-machines.js draws it
  const boxes = function* () { for (const m of G.machines) yield ['machine', m]; for (const s of G.stores) yield ['store', s]; if (G.board) yield ['board', G.board]; if (G.yard && crated()) yield ['crates', G.yard]; };
  function hit(from, dir, x0, y0, z0, x1, y1, z1) {                  // how far to a box, or -1
    let a = 0, b = Infinity; for (const [p, d, lo, hi] of [[from.x, dir.x, x0, x1], [from.y, dir.y, y0, y1], [from.z, dir.z, z0, z1]]) { if (Math.abs(d) < 1e-12) { if (p < lo || p > hi) return -1; continue; } const u = (lo - p) / d, v = (hi - p) / d; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); }
    return b >= a ? a : -1;
  }
  function ground(from, dir, most) {                                 // how far to the land, or Infinity
    if (!land) return Infinity; let d0 = 0; const over = (d) => from.z + dir.z * d - land.height(from.x + dir.x * d, from.y + dir.y * d); if (over(0) < 0) return Infinity;
    for (let d = 0.25; d <= most + 0.125; d += 0.25) { if (over(d) <= 0) { let a = d0, b = d; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (over(m) > 0) a = m; else b = m; } return b; } d0 = d; }
    return Infinity;
  }
  // from, dir: { x, y, z }, dir of length 1, in map axes. Standing in a deposit you look at it wherever you look, if nothing else is in the way
  function ray(from, dir, most = N.HAND.reach_m) {
    eye.x = from.x; eye.y = from.y; eye.z = from.z; eye.dx = dir.x; eye.dy = dir.y; eye.on = true;
    let best = null, d = most + SMALL; const take = (kind, id, e, item) => { d = e; best = { kind, id, x: from.x + dir.x * e, y: from.y + dir.y * e, z: from.z + dir.z * e, dist: e }; if (item) best.item = item; };
    for (const [kind, q] of boxes()) { const e = hit(from, dir, q.i, q.j, q.z, q.i + q.w, q.j + q.d, q.z + q.h); if (e >= 0 && e < d) take(kind, q.id ?? 0, e); }
    for (const h of G.heaps) { const z = land?.height(h.x, h.y) ?? 0, { r, high } = heapSize(h), e = hit(from, dir, h.x - r, h.y - r, z - 0.2, h.x + r, h.y + r, z + Math.max(0.25, high)); if (e >= 0 && e < d) take('heap', h.id, e, h.item); }
    const g = ground(from, dir, Math.min(d, most)); if (g < d) { for (const b of G.belts) if (onLine(b.line, from.x + dir.x * g, from.y + dir.y * g, 0.7)) { take('belt', b.id, g, b.from.item); return best; } }
    if (!best || g < d) { const e = Math.min(g, most), x = from.x + dir.x * e, y = from.y + dir.y * e, i = deposits.findIndex((q) => inside(q, x, y) || (g > most && inside(q, from.x, from.y))); if (i >= 0) { take('deposit', i, e, deposits[i].resource); if (g > most && land) best.z = land.height(x, y); } }
    return best;
  }
  function onLine(L, x, y, near) { for (let i = 1; i < L.length; i++) { const [ax, ay] = L[i - 1], [bx, by] = L[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, u = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0; if ((ax + dx * u - x) ** 2 + (ay + dy * u - y) ** 2 <= near * near) return true; } return false; }
  function solids(x, y, reach, list = []) {                          // as body.js wants them: heading 90, so hx is the half along x
    for (const [, q] of boxes()) { const cx = midX(q), cy = midY(q); if (Math.abs(cx - x) <= reach + q.w / 2 && Math.abs(cy - y) <= reach + q.d / 2) list.push({ x: cx, y: cy, z0: q.z - 0.5, z1: q.z + q.h, hx: q.w / 2, hy: q.d / 2, heading: 90 }); }
    for (const h of G.heaps) if (h.n > STAND_KG && Math.abs(h.x - x) <= reach + 2 && Math.abs(h.y - y) <= reach + 2) { const z = land?.height(h.x, h.y) ?? 0, { r, high } = heapSize(h); list.push({ x: h.x, y: h.y, z0: z - 0.5, z1: z + high, hx: r * 0.7, hy: r * 0.7, heading: 90 }); }
    return list;
  }

  // ---- what is said about what you look at: short lines, state and reason first ----
  function describe(look) { const out = words(look); if (look && !inHand(look) && (digs(look) || look.kind === 'store')) out.keys = []; return out; }      // out of reach: named, but no key does anything there
  function words(look) {
    const out = { title: '', lines: [], keys: [] }; if (!look) return out;
    if (look.kind === 'machine') { const m = G.machines.find((q) => q.id === look.id); if (!m) return out; out.title = nameOf(m, N); out.lines = states(m, at.get(m.id)?.store?.goods, N); if (!N.MACHINES[m.kind].hardy && !out.lines.some((s) => s.includes('°C'))) out.lines.push(`Air ${degrees(m.temp, true)}`); out.keys.push(['E', N.MACHINES[m.kind].recipes.length > 1 ? 'choose what it makes' : 'switch it on or off']); return out; }
    if (look.kind === 'store') { const s = G.stores.find((q) => q.id === look.id); if (!s) return out; const k = Object.keys(s.goods).filter((i) => s.goods[i] > 0.005).sort((a, b) => s.goods[b] * N.ITEMS[b].kg - s.goods[a] * N.ITEMS[a].kg); out.title = s.name; if (!k.length) out.lines.push('Empty'); for (let i = 0; i < k.length && i < 9; i += 3) out.lines.push(cap(k.slice(i, i + 3).map((q) => amount(q, s.goods[q], N)).join(' · '))); if (k.length > 9) out.lines.push(`and ${k.length - 9} more`); out.keys.push(['E', carrying() ? `put down ${amount(G.pack.item, G.pack.n, N)}` : 'look inside']); return out; }
    if (digs(look)) {
      const { heap, item } = thing(look); if (!item) return out; const name = plain(item), may = mayDig(item); out.title = heap ? `Heap of ${name}` : cap(name); if (heap) out.lines.push(heap.n > 0.5 ? `${amount(item, heap.n, N)}${G.belts.some((b) => b.on && heapNear(G, b.from.item, b.from.x, b.from.y, N.BELT.ends_m, true) === heap) ? ` · the belt takes ${N.BELT.kg_min} kg a minute` : ''}` : 'Used up');
      if (!may) { out.lines.push(notYet(item)); return out; } const kg = N.ITEMS[item].kg, full = carrying() && G.pack.n * N.ITEMS[G.pack.item].kg > N.HAND.pack_kg - 0.5, h = heap ?? heapNear(G, item, look.x, look.y, NEAR_HEAP); if (carrying()) out.lines.push(full ? `Your pack is full: ${amount(G.pack.item, G.pack.n, N)}` : `Your pack: ${amount(G.pack.item, G.pack.n, N)}, of ${N.HAND.pack_kg} kg`);
      if (!full && (!carrying() || G.pack.item === item)) out.keys.push(['E', 'hold: fill your pack']); if (!h || h.n * kg < HEAP_MOST - 0.5) out.keys.push(['Q', heap ? 'hold: dig more onto the heap' : 'hold: dig a heap, for a belt']); return out;
    }
    if (look.kind === 'belt') { const b = G.belts.find((q) => q.id === look.id); if (!b) return out; out.title = N.BELT.name; out.lines.push(b.on ? `Working · ${called(b.from.item, N)}, ${N.BELT.kg_min} kg a minute` : `No ${called(b.from.item, N)} in the heap`); return out; }
    if (look.kind === 'piece') { const p = G.pieces.find((q) => q.id === look.id); if (!p) return out; const K = N.PIECES[p.type]; out.title = K?.name ?? p.type; if (OPENS[p.type]) { out.lines.push(p.open ? 'Open' : 'Shut'); out.keys.push(['E', p.open ? 'shut it' : 'open it']); } else if (p.type !== 'foundation' && p.type !== 'stairs' && N.WALLS[p.mat]) out.lines.push(N.WALLS[p.mat].name); return out; }
    if (look.kind === 'board') { out.title = 'The board'; out.lines.push(TEST_TEXT(N)); const n = [...G.nights].reverse().find((q) => q.result); if (n) out.lines.push(`Last night: iron ${Math.round(n.result.iron * 100)}% of the time, slowest machine ${Math.round(n.result.slowest * 100)}%`); out.keys.push(['E', 'read it']); return out; }
    if (look.kind === 'crates') { out.title = 'Crates'; const k = Object.keys(G.crates).filter((q) => G.crates[q] > 0); out.lines.push(k.length ? cap(k.map((q) => (G.crates[q] > 1 ? `${G.crates[q]} × ` : '') + N.MACHINES[q].name.toLowerCase()).join(', ')) : 'Empty'); out.keys.push(['E', 'build']); return out; }
    return out;
  }
  const room = (x, y, z) => R.roomAt(rooms, build, x, y, z) ?? null, tempAt = (x, y, z) => { const r = room(x, y, z); return r ? heat.T(r.id) : outside; };

  G.hour = hourAt(G.t, C); G.day = dayAt(G.t, C); survey(true);
  return {
    // dt: real seconds. A step is 0.25 s of the game at normal speed; what's left over waits for the next frame. -> steps done
    advance(dt) {
      if (!(dt > 0)) return 0; left += dt * G.rate; let n = 0;
      while (left >= STEP - SMALL) { const r = G.rate; left -= STEP; step(); n++; if (G.rate < r) left = Math.max(0, left) * G.rate / r; }
      return n;
    },
    get rooms() { return rooms; }, get outside() { return outside; }, get version() { return version; }, get hole() { return hole; }, heat,
    get hour() { return hourAt(G.t + Math.max(0, left), C); },        // between two steps too, for the sun
    room, tempAt, ray, solids, place, takeDown, use, hold, take, outdoors, setRecipe, switch: toggle, describe,
    at: (id) => G.machines.find((m) => m.id === id) ?? G.stores.find((s) => s.id === id) ?? null, storeOf: (id) => at.get(id)?.store ?? null, roomOf: (id) => at.get(id)?.room ?? null,
    pay: (x, y, cost) => pay(G, N, x, y, cost), give: (x, y, goods) => { give(G, x, y, goods); }, short, order: () => orderNow(G, N),
    on(name, f) { (hooks.get(name) ?? hooks.set(name, new Set()).get(name)).add(f); return () => hooks.get(name).delete(f); },
  };
}

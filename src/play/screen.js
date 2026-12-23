// Everything the player reads and clicks in Play: the day and the order, the room you stand in or the hole in it, what you look at,
// what you carry, the build bar, the messages, and the panels: orders (O), the board, a machine's recipes, a store, the keys (H).
// Plain DOM inside host, styles in play.css. It reads `game` and calls `tool` and `sim`; the rules are theirs, not kept here.
import { el, fmt, duration } from '../ui/dom.js';
import { VISOR, RAMP, rampAt } from './looks-ramp.js';

export const KEYS = [
  ['Getting about', [['Click or drag', 'look'], ['W A S D', 'walk'], ['Shift', 'sprint'], ['Space', 'jump'], ['E', 'use what you look at'], ['E, held', 'fill your pack'], ['Q, held', 'dig a heap'], ['M', 'map'], ['N', 'sound']]],
  ['Building', [['B', 'build bar on or off'], ['1 to 9', 'choose; again: put away'], ['0', 'pieces or machines'], ['Click or Enter', 'place'], ['R', 'turn'], ['C', 'other material'], ['+ and −', 'higher, lower'], ['X', 'take down'], ['Z', 'undo']]],
  ['The rest', [['O', 'orders, messages, the board'], ['V', 'thermal visor'], ['F', 'fast-forward on or off'], ['P', 'games: save, open, begin'], ['H', 'these keys'], ['Escape', 'one step back; then the planner']]],
];
const FOV = 62, RAD = Math.PI / 180;                                    // the walk's camera (walk.js), top to bottom
const TELL_S = 9, SHOW = 3, SAME = /(copper|wire)$/;

// ---- words and sums: no DOM from here to createScreen
const two = (n) => String(n).padStart(2, '0'), num = Number.isFinite, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), dist = (a, b, c, d) => Math.hypot(a - c, b - d);
export const clock = (h) => { const m = Math.floor((((h % 24) + 24) % 24) * 60 + 1e-6) % 1440; return `${two(Math.floor(m / 60))}:${two(m % 60)}`; };
export const signed = (t, d = 0) => { if (!num(t)) return '–'; const v = Math.round(t * 10 ** d) / 10 ** d + 0; return `${v > 0 ? '+' : ''}${fmt(v, d)} °C`; };
export const percent = (v) => `${Math.floor(clamp(v, 0, 1) * 100 + 1e-6)}%`;            // rounded down: 79.9% is not 80%
export const when = (t, C) => { const h = C.start_hour + t * 24 / C.day_s; return { day: 1 + Math.floor(h / 24), hour: ((h % 24) + 24) % 24 }; };   // real seconds since the arrival → day and hour
const hours = (h) => h < 2 ? `${Math.max(0, Math.round(h * 60))} min` : `${fmt(h)} h`;   // on the game's clock
// 40 kg crushed ore; 2 iron plates; 5 copper wire
export function amount(N, item, n) {
  const d = N.ITEMS[item], q = Math.round(n * 10) / 10, digits = q % 1 ? 1 : 0; if (!d) return `${fmt(q, digits)} ${item}`;
  const name = d.name.toLowerCase(); return d.count ? `${fmt(q, digits)} ${name}${q === 1 || SAME.test(name) ? '' : 's'}` : `${fmt(q, digits)} kg ${name}`;
}
export const goods = (N, list, join = ', ') => Object.entries(list ?? {}).filter(([, n]) => n > 1e-6).map(([k, n]) => amount(N, k, n)).join(join);
export const lack = (cost, have) => Object.fromEntries(Object.entries(cost ?? {}).map(([k, n]) => [k, n - (have[k] ?? 0)]).filter(([, n]) => n > 1e-6));
// What the stores in reach of a place hold, added up. Only to show it: whether they pay is the sim's to say.
export function stock(G, N, x, y) { const out = {}; for (const s of G.stores) if (dist(s.i + s.w / 2, s.j + s.d / 2, x, y) <= N.STORE.reach_m) for (const [k, n] of Object.entries(s.goods)) out[k] = (out[k] ?? 0) + n; return out; }
// How much of a thing the pack takes: whole pieces, or kilos
export const packful = (N, item) => { const d = N.ITEMS[item]; return d?.count ? Math.max(1, Math.floor(N.HAND.pack_kg / d.kg + 1e-6)) : N.HAND.pack_kg; };
// The order in hand: { at, of, text, wants: [{ item, made, n }], due: { day, hour, left_h } | null }, or null when all are done
export function order(G, N) {
  const o = N.ORDERS[G.orders.at]; if (!o || o.era > (G.era ?? 1)) return null; const d = G.orders.due, t = num(d) ? d : num(d?.t) ? d.t : null, w = t !== null ? when(t, N.CLOCK) : d && num(d.hour) ? d : null;
  return { at: G.orders.at + 1, of: N.ORDERS.length, text: o.text, wants: Object.entries(o.want).map(([item, n]) => ({ item, n, made: Math.min(n, G.orders.made?.[item] ?? 0) })), due: w && { day: w.day, hour: w.hour, left_h: t === null ? null : (t - G.t) * 24 / N.CLOCK.day_s } };
}
export const closed = (r) => `Closed: ${r.size ? `${r.size.map((v) => fmt(v)).join(' × ')} m` : `${fmt(r.volume)} m³`}`;

// The night's strip: five bands of speed, told apart by how light they are, by their pattern and by the number written in them
export const BANDS = [['full', '100%'], ['good', 'at least'], ['half', 'below that'], ['slow', 'under 40%'], ['stop', 'stopped'], ['idle', 'nothing to do']];
export const band = (v, pass = 0.8) => v === null || v === undefined ? 'idle' : v >= 0.995 ? 'full' : v >= pass ? 'good' : v >= 0.4 ? 'half' : v > 0.005 ? 'slow' : 'stop';
export function runs(v, pass) {                                         // neighbours of one band become one run
  const out = []; for (let i = 0; i < v.length; i++) { const b = band(v[i], pass), r = out.at(-1); if (r?.band === b) { r.n++; r.sum += v[i] ?? 0; r.min = Math.min(r.min, v[i] ?? 1); } else out.push({ band: b, from: i, n: 1, sum: v[i] ?? 0, min: v[i] ?? 1 }); }
  return out.map((r) => ({ band: r.band, from: r.from, n: r.n, mean: r.sum / r.n, min: r.min }));
}
export const slowest = (v) => v.reduce((a, b) => b === null || b === undefined ? a : a === null ? b : Math.min(a, b), null);
export function verdict(night, N, t) {                                  // { head, text, iron, slowest }: the sim says why, the two numbers stand beside it
  const r = night.result, said = (x) => `${x[0].toUpperCase()}${x.slice(1)}${/[.]$/.test(x) ? '' : '.'}`; if (r) return { head: r.pass ? 'Passed' : 'Not passed', text: r.why ? said(r.why) : `Iron was made for ${percent(r.iron)} of the night.`, iron: r.iron, slowest: r.slowest };
  const low = Object.values(night.strips).map((s) => slowest(s.v)).filter(num); return { head: 'Not over yet', text: '', iron: clamp((night.iron_s ?? 0) / Math.max(1, t - night.from_t), 0, 1), slowest: low.length ? Math.min(...low) : null };
}

// Where a place appears: x, y from the middle of the picture, 1 = its edge; depth in metres in front of you, negative behind
export function seen(me, p, aspect, fov = FOV) {
  const a = me.yaw * RAD, b = me.pitch * RAD, dx = p.x - me.x, dy = p.y - me.y, dz = p.z - (me.z + me.eye), f = dx * Math.sin(a) + dy * Math.cos(a), right = dx * Math.cos(a) - dy * Math.sin(a);
  const depth = f * Math.cos(b) + dz * Math.sin(b), up = dz * Math.cos(b) - f * Math.sin(b), k = Math.tan(fov / 2 * RAD) * Math.max(0.01, Math.abs(depth)); return { depth, right, up, x: right / (k * aspect), y: up / k };
}
// The mark for it: { on: true, x, y } when it is in the picture, else { on: false, turn }: which way it lies, in degrees clockwise from up
export function mark(s, most = 0.9) {
  if (s.depth > 0.05 && Math.abs(s.x) <= most && Math.abs(s.y) <= most) return { on: true, x: s.x, y: s.y };
  return { on: false, turn: s.depth > 0.05 ? Math.round(Math.atan2(s.right, s.up) / RAD) : s.right < 0 ? -90 : 90 };                           // at your back: the shorter way round
}
export const side = (s) => { const a = Math.atan2(s.right, s.depth) / RAD; return Math.abs(a) < 35 ? 'in front of you' : Math.abs(a) > 130 ? 'behind you' : a < 0 ? 'to your left' : 'to your right'; };

const digit = (code) => /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1] ?? null;

// host: where the walk's own text stands too. game: see CONTRACT.md. Beside the contract: say(text, seconds), bar(on), and game.busy (0..1, how far E held down has come)
export function createScreen(host, game) {
  const { state, bus } = game, N = game.N, off = [], cap = (k) => el('kbd', { class: 'aap-cap' }, k), box = (name, props = {}, ...kids) => el('div', { class: `aap-${name}`, hidden: true, ...props }, ...kids);
  if (![...document.querySelectorAll('link')].some((l) => /\/play\.css/.test(l.href ?? ''))) document.head.append(el('link', { id: 'aap-css', rel: 'stylesheet', href: new URL('./play.css', import.meta.url).href }));   // play.js has it loaded already
  const orderBox = box('order', { role: 'group', 'aria-label': 'Day and order' }), roomBox = box('room', { role: 'group', 'aria-label': 'The room' }), tell = el('div', { class: 'aap-tell', role: 'status' }), sayBox = box('say', { role: 'status' }), feed = el('div', { class: 'aap-feed', role: 'log', 'aria-label': 'Messages' }), scale = box('scale', { role: 'group', 'aria-label': 'Thermal visor' });
  const lookBox = box('look', { role: 'group', 'aria-label': 'What you look at' }), hand = box('hand', { role: 'group', 'aria-label': 'In your hand' }), slots = el('div', { class: 'aap-slots', role: 'toolbar', 'aria-label': 'Build bar' }), now_ = el('div', { class: 'aap-now' }), build = box('build', {}, hand, slots, now_);
  const pack = box('pack', { role: 'group', 'aria-label': 'Your pack' }), hints = el('div', { class: 'aap-hints' }), dot = box('dot', { 'aria-hidden': 'true' }), pointer = box('mark', { 'aria-hidden': 'true' }), rush = box('rush', { 'aria-hidden': 'true' }), holder = box('holder');
  const hud = el('div', { class: 'aap-hud' }, rush, orderBox, el('div', { class: 'aap-top' }, roomBox, sayBox), tell, feed, scale, el('div', { class: 'aap-low' }, lookBox, build), el('div', { class: 'aap-corner' }, hints, pack), dot, pointer), root = el('div', { class: 'aap-screen' }, hud, holder); host.append(root);
  hints.append(...[['V', 'visor'], ['F', `${N.CLOCK.fast}× faster`], ['B', 'build'], ['O', 'orders'], ['H', 'keys']].map(([k, what]) => el('span', {}, cap(k), what)));

  let now = 0, next = 0, sayFor = 0, told = null, hole = null, panel = null, page = 'piece', lastSaid = null, dead = false, greeted = false, wired = null; const shown = [];
  // A region is drawn again only when what it says has changed; '' hides it
  function show(node, sig, make) {
    if (node.sig === sig) return false; node.sig = sig; const kids = sig === '' ? [] : [make()].flat(9).filter((k) => k !== null && k !== undefined && k !== false); node.replaceChildren(...kids); node.hidden = !kids.length; return true;
  }
  const put = (node, text) => show(node, text ?? '', () => text), keysOf = (list) => list?.length ? el('span', { class: 'aap-keys' }, list.map(([k, what]) => el('span', {}, cap(k), what))) : null;
  const say = (text, seconds = 5) => { if (text) { put(sayBox, String(text)); sayFor = seconds; } };
  const meter = (share, label) => el('span', { class: 'aap-meter', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(100 * share) }, el('i', { style: `width:${(100 * clamp(share, 0, 1)).toFixed(1)}%` }));
  const head = () => state.z + (state.eye ?? 1.7) * 0.6;                   // the room you are in is the one round your chest, not the floor under it

  // ---- what the sim tells
  function wire() {                                                    // game.sim may come after the screen, or be another one after a load
    const sim = game.sim; if (!sim?.on || wired === sim) return; wired = sim; const on = (name, f) => { const o = sim.on(name, (e) => { if (!dead && game.sim === sim) f(e ?? {}); }); if (typeof o === 'function') off.push(o); };
    on('say', (e) => say(e.text)); on('closed', (e) => { told = { text: e.text ?? closed(e.room), room: e.room, until: now + TELL_S }; tell.textContent = told.text; next = 0; }); on('opened', () => { told = { text: 'No longer closed', room: null, until: now + 5 }; tell.textContent = told.text; next = 0; });
    on('hole', (e) => { hole = num(e.x) ? e : null; if (hole) { told = null; tell.textContent = `Not closed: ${hole.text}`; } next = 0; }); on('panel', (e) => { if (e.name === 'build') { close(); flip('machine'); bar(true); } else open(e.name, e.id); });       // E on a machine, a store, the board or the crates
    for (const name of ['slow', 'stop']) on(name, (e) => { const text = e.text ?? about({ kind: 'machine', id: e.id })?.title; if (text) notice(text, `m${e.id}`); });
    on('hot', (e) => { if (e.text || e.room) notice(e.text ?? `${signed(roomTemp(e.room))} in a room`, 'hot'); });
    on('night', () => notice(['The night is on the board: ', cap('O')], 'night', 16)); on('order', () => { orderBox.sig = null; next = 0; });
  }
  function roomTemp(r) {                                               // of any room, you needn't stand in it
    const f = game.G.frames.find((q) => q.id === r.frame), c = r.cells; return f && c?.length ? game.sim.tempAt(c[0] + 0.5, c[1] + 0.5, f.z + c[2] + 0.5) : NaN;
  }

  // ---- messages, top right: the last three for as long as reading takes; all of them stay in the orders panel
  function post(node, seconds, id = null) {
    if (id !== null) unpost(id); shown.push({ node, id, until: now + seconds }); feed.append(node); while (shown.length > SHOW) shown.shift().node.remove();
  }
  const unpost = (id) => { const i = shown.findIndex((q) => q.id === id); if (i >= 0) { shown[i].node.remove(); shown.splice(i, 1); } };
  const notice = (what, id, seconds = 7) => post(el('div', { class: 'aap-note' }, what), seconds, id), stamp = (m) => `${m.from === 'survey' ? 'The survey' : 'Log'} · day ${m.day}, ${clock(m.hour)}`;
  function messages() {
    const said = game.G.said; let i = said.length - 1; while (i >= 0 && said[i] !== lastSaid) i--; if (i < 0 && lastSaid) i = said.length - 2;
    if (!lastSaid) { i = said.length - 1; while (i >= 0 && game.G.t - said[i].t < 20) i--; }                     // a game just begun or loaded: only what is fresh
    for (const m of said.slice(i + 1)) post(el('div', { class: 'aap-message' }, el('span', { class: 'aap-dim' }, stamp(m)), el('p', {}, m.text)), 10 + m.text.length / 12); lastSaid = said.at(-1) ?? lastSaid ?? null;
    while (shown.length && shown[0].until < now) shown.shift().node.remove(); for (let k = shown.length - 1; k > 0; k--) if (shown[k].until < now) shown.splice(k, 1)[0].node.remove();
  }

  // ---- always there
  const wants = (o) => o.wants.map((w) => el('div', { class: 'aap-want' }, el('span', {}, N.ITEMS[w.item]?.name ?? w.item), meter(w.made / w.n, N.ITEMS[w.item]?.name ?? w.item), el('b', {}, `${fmt(Math.floor(w.made))} / ${fmt(w.n)}`)));
  const dueText = (d) => d && `By ${clock(d.hour)} on day ${d.day}${num(d.left_h) ? d.left_h > 0 ? ` · ${hours(d.left_h)} left` : ' · late' : ''}`;
  function drawOrder() {
    const { G } = game, o = order(G, N), fast = G.rate > 1; rush.hidden = !fast;
    show(orderBox, JSON.stringify([G.day, G.rate, o && { ...o, due: dueText(o.due) }]), () => [el('div', { class: 'aap-head' }, el('b', {}, `Day ${G.day}`), fast && el('span', { class: 'aap-fast' }, `▸▸ ${G.rate}× faster`), o && el('span', { class: 'aap-dim' }, `Order ${o.at} of ${o.of}`)),
      o ? [el('p', {}, o.text), wants(o), o.due && el('p', { class: 'aap-due' }, dueText(o.due))] : el('p', {}, 'Every order so far is done.')]);
  }
  function drawRoom() {
    const { sim } = game, r = sim.room(state.x, state.y, head()); if (sim.hole !== undefined) hole = sim.hole; if (hole && dist(hole.x, hole.y, state.x, state.y) > 25) hole = null; if (told && told.until < now) told = null;
    let text = '', sure = false; if (r) { text = `${closed(r)} · ${signed(sim.tempAt(state.x, state.y, head()))}`; sure = told?.room?.id === r.id; hole = null; }
    else if (told) { text = told.room ? `${told.text} · ${signed(roomTemp(told.room))}` : told.text; sure = true; } else if (hole) text = `Not closed: ${hole.text}, ${side(seen(state, hole, 1.6))}`;
    put(roomBox, text); roomBox.className = `aap-room${sure ? ' aap-new' : ''}${hole ? ' aap-open' : ''}`;
  }
  const about = (l) => { const d = l && game.sim.describe?.(l); return d?.title ? d : null; };
  // The number for a thing is the one looks.js paints with the visor on: a machine's skin, the surface of a wall on your side of it, else the air
  function tempOf(l) {
    const { sim, G } = game, H = N.HEAT; if (l.kind === 'machine') { const t = game.looks?.plants?.find?.((o) => o.q?.id === l.id)?.skin ?? sim.at(l.id)?.temp; if (num(t)) return t; }
    const p = l.kind === 'piece' ? G.pieces.find((q) => q.id === l.id) : null, d = [state.x - l.x, state.y - l.y, state.z + state.eye - l.z], a = Math.hypot(...d) || 1, n = d.map((v) => v / a), k = p ? 'xyz'.indexOf(p.dir) : -1; if (k >= 0) { n.fill(0); n[k] = d[k] < 0 ? -1 : 1; }
    const beside = (m) => { const q = [l.x + n[0] * m, l.y + n[1] * m, l.z + n[2] * m]; return { T: sim.tempAt(...q), r: sim.room(...q) ? H.r_in : H.r_out }; }, here = beside(0.5); if (!p || k < 0) return here.T; if (p.type === 'foundation') return sim.outside;
    const there = beside(-0.5), W = N.WALLS[p.mat]; return here.T + (there.T - here.T) * (N.PIECES[p.type]?.m2 ? 0.5 : here.r / (here.r + W.d / W.k + there.r));
  }
  function drawLook() {
    const l = panel ? null : game.look, t = about(l), d = !building() ? t : t && game.visor ? { title: t.title } : null, held = game.busy > 0 ? Math.round(game.busy * 50) / 50 : 0, warm = game.visor && l ? signed(tempOf(l), 1) : ''; if (d?.lines?.length > 4) d.lines.length = 4;
    show(lookBox, d || warm ? JSON.stringify([d, held, warm]) : '', () => [el('div', { class: 'aap-head' }, d && el('b', {}, d.title), warm && el('b', { class: 'aap-warm' }, warm)), d?.lines?.length ? el('p', {}, d.lines.map((s, i) => [i > 0 && el('br'), s])) : null, held > 0 && meter(held, 'Held'), keysOf(d?.keys)]);
    dot.hidden = !!panel; dot.className = `aap-dot${d?.keys?.length ? ' aap-some' : ''}`;
  }
  function drawPack() {                                                // the bar has keys of its own, and stands where the hints are
    hints.hidden = building() || !!panel;
    const p = game.G.pack, d = N.ITEMS[p.item], some = d && p.n > 1e-6, kg = some ? p.n * d.kg : 0;
    show(pack, `${p.item}${Math.round(p.n * 10)}`, () => some ? [el('span', {}, 'Pack: ', el('b', {}, amount(N, p.item, p.n))), meter(kg / N.HAND.pack_kg, 'Full')] : el('span', { class: 'aap-dim' }, 'Pack: empty'));
  }

  // ---- the build bar
  const mats = (e) => e?.mats?.length > 1 ? e.mats : null, crates = (e) => e.count > 0;
  function unit(e, mat) {                                              // what one of it costs, or one metre, from the tables: only to say what is lacking before you try
    const p = N.PIECES[e.id]; if (crates(e)) return {}; return p?.cost ?? (p ? N.WALLS[mat]?.cost : N.MACHINES[e.id]?.cost ?? (e.id === 'store' ? N.STORE.cost : e.id === 'belt' ? N.BELT.cost_m : {})) ?? {};
  }
  // All on one page where their keys differ; else pieces and machines take turns (0)
  function pages(list) { const keys = list.map((e) => e.key), one = new Set(keys).size === keys.length; if (!one && !list.some((e) => e.group === page)) page = list[0]?.group; return { one, on: one ? list : list.filter((e) => e.group === page) }; }
  function drawBuild() {
    const t = game.tool; build.hidden = !building(); if (build.hidden) { slots.sig = null; return; } const list = t.list(), { one, on } = pages(list), g = t.ghost, me = list.find((e) => e.id === t.id), have = stock(game.G, N, num(g?.x) ? g.x : state.x, num(g?.y) ? g.y : state.y);
    const sig = JSON.stringify([page, one, on.map((e) => [e.id, e.key, e.cost, e.count, goods(N, lack(unit(e, t.mat), have))])]);
    if (slots.sig !== sig) {
      const focus = slots.contains?.(document.activeElement) ? document.activeElement.getAttribute?.('data-id') : null; slots.sig = sig;
      slots.replaceChildren(...on.map((e) => { const short = goods(N, lack(unit(e, t.mat), have)), n = crates(e) ? `${e.count} in ${e.count > 1 ? 'crates' : 'a crate'}` : null; return el('button', { type: 'button', 'data-id': e.id, class: `aap-slot${short ? ' aap-short' : ''}`, 'aria-pressed': 'false', 'aria-label': `${e.key}: ${e.name}, ${n ?? e.cost}${short ? `, you lack ${short}` : ''}`, onclick: (ev) => { choose(e.id); if (ev?.detail > 0) ev.currentTarget?.blur?.(); } }, el('span', { class: 'aap-head' }, cap(e.key), el('b', {}, e.name)), el('span', { class: 'aap-cost' }, n ?? e.cost), short && el('span', { class: 'aap-lack' }, `you lack ${short}`)); }),
        ...one ? [] : [el('button', { type: 'button', 'data-id': '', class: 'aap-slot aap-turn', onclick: (ev) => { flip(); if (ev?.detail > 0) ev.currentTarget?.blur?.(); } }, el('span', { class: 'aap-head' }, cap('0'), el('b', {}, page === 'piece' ? 'Machines' : 'Pieces')), el('span', { class: 'aap-cost' }, page === 'piece' ? 'stores and belts too' : 'walls, roofs, doors'))]);
      if (focus !== null) [...slots.children].find((b) => b.getAttribute('data-id') === focus)?.focus?.();
    }
    for (const b of slots.children) { const p = String(!!t.id && !t.taking && b.getAttribute('data-id') === t.id); if (b.getAttribute('aria-pressed') !== p && b.getAttribute('data-id')) b.setAttribute('aria-pressed', p); }
    const cost = g?.cost ?? {}, short = lack(cost, have), poor = Object.keys(short).length > 0, skins = mats(me), high = /^(wall|stairs)$/.test(t.id), level = /^(foundation|floor|roof)$/.test(t.id), why = g && !g.ok ? g.hinder ?? (poor ? null : g.why) : null, back = goods(N, g?.back);
    show(hand, me || t.taking ? JSON.stringify([t.id, t.taking, t.mat, t.height, t.level, g?.text, why, cost, short, back]) : '', () => t.taking ? [el('div', { class: 'aap-head' }, el('b', {}, g?.text || 'Take down: nothing in reach'), back && el('span', {}, `gives back ${back}`)), g?.why && el('div', { class: 'aap-warm' }, g.why)]
      : [el('div', { class: 'aap-head' }, el('b', {}, g?.text || me.name), skins && el('span', {}, N.WALLS[t.mat]?.name ?? t.mat), high && !g?.text && el('span', {}, `${t.height} m high`), level && t.level ? el('span', {}, `level ${t.level > 0 ? '+' : '−'}${Math.abs(t.level)}`) : null, crates(me) && el('span', { class: 'aap-dim' }, 'from its crate')),
        Object.keys(cost).length > 0 && el('div', {}, Object.entries(cost).map(([k, n], i) => [i > 0 && ', ', el('span', { class: short[k] ? 'aap-warm' : null }, `${amount(N, k, n)}${short[k] ? ` (you have ${fmt(Math.floor(have[k] ?? 0))})` : ''}`)])), why && el('div', { class: 'aap-warm' }, why)]);
    const drag = me && me.how !== 'spot', click = !drag ? 'place it' : t.first ? 'end here' : me.id === 'belt' ? 'begin at a heap or a store' : 'begin here';
    const keys = (t.taking ? [['Click', 'take it down'], ['X', 'stop']] : [me && ['Click', click], me && !drag && ['R', 'turn'], skins && ['C', 'material'], high ? ['+ −', 'height'] : level && ['+ −', 'level'], ['X', 'take down']]).concat([['Z', 'undo'], ['B', 'put away']]).filter(Boolean);
    show(now_, JSON.stringify(keys), () => keysOf(keys));
  }
  const building = () => !!(game.tool?.on || game.tool?.taking);
  function bar(on = !building()) { const t = game.tool; if (!t) return; if (!on) { if (t.taking) t.take(); t.pick(null); } t.on = !!on; next = 0; }
  function choose(id) { const t = game.tool; t.on = true; if (t.taking) t.take(); t.pick(t.id === id && !t.first ? null : id); next = 0; }           // the same again puts it away: Escape first frees the pointer
  const flip = (to = page === 'piece' ? 'machine' : 'piece') => { page = to; next = 0; };

  // ---- the visor's scale, at the left edge
  function drawScale() {
    const y = (t) => (100 * rampAt(t)).toFixed(1), l = game.look, t = game.visor && l ? tempOf(l) : null, here = game.visor ? game.sim.tempAt(state.x, state.y, head()) : 0, ticks = []; for (let v = VISOR.from; v <= VISOR.to; v += 20) ticks.push(v);
    show(scale, game.visor ? `${Math.round(here)},${num(t) ? Math.round(t) : ''}` : '', () => [el('b', {}, '°C'), el('div', { class: 'aap-ramp', style: `background:linear-gradient(to top, ${RAMP.map(([q, c]) => `${c} ${100 * q}%`).join(', ')})` }, ticks.map((v) => el('span', { class: 'aap-tick', style: `bottom:${y(v)}%` }, fmt(v))), num(t) && el('i', { class: 'aap-needle', style: `bottom:${y(t)}%` })), el('span', {}, 'Air here ', el('b', {}, signed(here)))]);
  }

  // ---- the hole: looks.js draws its edge where it is. Out of the picture, an arrow on a wide ring points to it, clear of the visor's scale, the lines above and the bar below
  function drawMark() {
    const w = root.clientWidth || 1280, h = root.clientHeight || 720, m = hole && !panel ? mark(seen(state, hole, w / h)) : null; pointer.hidden = !m || m.on; if (pointer.hidden) return;
    const a = m.turn * RAD, x = clamp(w / 2 + 0.42 * w * Math.sin(a), game.visor ? 172 : 40, w - 40), y = clamp(h / 2 - 0.34 * h * Math.cos(a), 118, h - (building() ? 270 : 150)); pointer.setAttribute('style', `left:${Math.round(x)}px;top:${Math.round(y)}px;--turn:${m.turn}deg`);
  }

  // ---- panels: one at a time. state.panel frees the pointer (input.js), and gives it back when it closes
  function shut() { if (!panel) return; const p = panel; panel = null; if (state.panel === p.name) state.panel = null; p.dispose?.(); p.node.remove(); holder.replaceChildren(); holder.hidden = true; }
  const play = () => { close(); game.ctx?.input?.lock?.(); };                // input.js gives the pointer back by itself, but only where it had been taken before
  function close() { if (!panel) return true; shut(); document.activeElement?.blur?.(); next = 0; bus.emit('panel', null); return true; }
  function open(name, id = game.look?.id ?? null) {
    if (name === null || name === undefined) return close(); const make = { orders: ordersPanel, board: boardPanel, machine: machinePanel, store: storePanel, keys: keysPanel }[name]; if (!make || (state.panel && !panel)) return false;
    const p = make(id); if (!p) return false; shut(); state.panel = name; panel = { name, id, ...p }; holder.className = `aap-holder aap-in-${name}`; holder.hidden = false; holder.replaceChildren(el('div', { class: 'aap-behind', onclick: close }), panel.node); (panel.first ?? panel.node).focus({ preventScroll: true }); next = 0; bus.emit('panel', name); return true;
  }
  const button = (text, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, text), card = (title, ...kids) => el('div', { class: 'aap-card', role: 'dialog', 'aria-label': title, tabindex: '-1' }, el('div', { class: 'aap-head' }, el('h2', {}, title), button('×', close, { class: 'aap-x', 'aria-label': 'Close', title: 'Close (Escape)' })), ...kids);
  const tabs = (at) => el('div', { class: 'aap-tabs' }, [['orders', 'Orders and messages'], ['board', 'The board']].map(([name, text], i) => button([cap(String(i + 1)), text], () => open(name), { 'aria-pressed': String(name === at) })));
  function refill(node, kids) {                                        // new contents under a focus: it stays on the same button
    const id = node.contains?.(document.activeElement) ? document.activeElement.getAttribute?.('data-id') : null; node.replaceChildren(...kids.flat(9).filter(Boolean)); if (id) node.querySelector?.(`[data-id="${id}"]`)?.focus?.({ preventScroll: true });
  }

  function keysPanel() { const go = button('Play', play, { class: 'aap-main' }); return { first: go, node: card('Keys', el('div', { class: 'aap-cols' }, KEYS.map(([title, list]) => el('div', {}, el('h3', {}, title), el('dl', {}, list.map(([k, what]) => [el('dt', {}, k), el('dd', {}, what)]))))), go) }; }

  function ordersPanel() {
    const body = el('div', { class: 'aap-scroll' }), node = card('Orders', tabs('orders'), body); let sig = '';
    const tick = () => {
      const { G } = game, o = order(G, N), s = JSON.stringify([o && { ...o, due: dueText(o.due) }, G.said.length, G.orders.done.length]); if (s === sig) return; sig = s;
      refill(body, [el('h3', {}, o ? `Order ${o.at} of ${o.of}` : 'Orders'), o ? [el('p', {}, o.text), wants(o), o.due && el('p', { class: 'aap-due' }, dueText(o.due))] : el('p', {}, G.orders.done.some((d) => d.met === false) ? 'No order is open.' : 'Every order so far is done.'),
        G.orders.at > 0 && [el('h3', {}, 'Before'), el('ul', {}, N.ORDERS.slice(0, G.orders.at).map((q) => { const met = G.orders.done.find((d) => d.id === q.id)?.met !== false; return el('li', {}, el('span', { 'aria-hidden': 'true' }, met ? '✓ ' : '✕ '), goods(N, q.want), met ? null : el('b', {}, ' · not in time'), el('span', { class: 'aap-dim' }, ` · ${q.text}`)); }))],
        el('h3', {}, 'Messages'), G.said.length ? el('ol', {}, G.said.slice().reverse().map((m) => el('li', {}, el('span', { class: 'aap-dim' }, stamp(m)), el('p', {}, m.text)))) : el('p', { class: 'aap-dim' }, 'None yet.')]);
    };
    tick(); return { node, tick };
  }

  // The night as strips: one for each machine from 17:30 to 07:30, and under them the outdoor temperature on the same hours
  function outdoors(hour) { const s = game.G.stores[0], f = game.outdoors ?? game.sim.outdoors; return f ? f(hour) : game.land?.temperature?.(s?.i ?? state.x, s?.j ?? state.y, hour) ?? NaN; }
  const svg = (tag, props, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...kids); return e; };
  function boardPanel() {
    unpost('night');
    const body = el('div', { class: 'aap-scroll' }), before = button('‹', () => step(-1), { 'aria-label': 'The night before', 'data-id': 'before' }), after = button('›', () => step(1), { 'aria-label': 'The night after', 'data-id': 'after' }), name = el('b'), which = el('div', { class: 'aap-head aap-which' }, before, name, after), node = card('The board', tabs('board'), which, body); let sig = '', at = null;
    const step = (by) => { const last = Math.max(0, game.G.nights.length - 1), i = clamp((at ?? last) + by, 0, last); at = i === last ? null : i; sig = ''; tick(); };
    const pass = N.TEST.speed, least = Object.keys(N.TEST.least ?? {}), from = N.TEST.from, long = (N.TEST.to - from + 24) % 24, hourAt = (q) => clock(from + long * q);
    function strip(s, part) {
      const list = runs(s.v, pass), all = s.v.length || 1, words = list.slice(0, 12).map((r) => `${hourAt(r.from / all * part)} ${r.band === 'idle' ? 'nothing to do' : r.band === 'stop' ? 'stopped' : percent(r.mean)}`).join(', ');
      return el('div', { class: 'aap-strip', role: 'img', 'aria-label': `${s.name}: ${words}` }, list.map((r) => { const wide = r.n / all * part, a = hourAt(r.from / all * part), b = hourAt((r.from + r.n) / all * part), t = r.band === 'stop' ? '0%' : percent(r.mean); return el('i', { class: `aap-run aap-v-${r.band}`, style: `flex-grow:${r.n}`, title: `${a} to ${b}: ${r.band === 'idle' ? 'nothing to do' : r.band === 'stop' ? 'stopped' : t}` }, r.band !== 'idle' && wide > 0.07 && el('b', {}, t)); }), part < 1 && el('i', { class: 'aap-run aap-v-later', style: `flex-grow:${Math.max(1e-3, all * (1 / Math.max(part, 1e-3) - 1))}` }));
    }
    function curve() {
      const P = Array.from({ length: 57 }, (_, i) => [i / 56, outdoors((from + long * i / 56) % 24)]).filter((p) => num(p[1])); if (P.length < 2) return null; const lo = Math.min(...P.map((p) => p[1])), hi = Math.max(...P.map((p) => p[1])), y = (t) => 6 + 44 * (hi - t) / Math.max(1, hi - lo), low = P.find((p) => p[1] === lo);
      return { lo, hi, node: el('div', { class: 'aap-curve', role: 'img', 'aria-label': `Outdoors: ${signed(P[0][1])} at ${hourAt(0)}, lowest ${signed(lo)} at ${hourAt(low[0])}, ${signed(P.at(-1)[1])} at ${hourAt(1)}` }, svg('svg', { viewBox: '0 0 1000 56', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('polyline', { points: P.map(([q, t]) => `${(1000 * q).toFixed(1)},${y(t).toFixed(1)}`).join(' ') })),
        el('span', { style: 'left:4px;top:0' }, signed(P[0][1])), el('span', { style: `left:${(100 * low[0]).toFixed(1)}%;bottom:0;transform:translateX(${low[0] > 0.85 ? '-100%' : '-50%'})` }, signed(lo))) };
    }
    const tick = () => {
      const { nights } = game.G, i = at === null ? nights.length - 1 : clamp(at, 0, nights.length - 1), n = nights[i], part = !n || n.result ? 1 : clamp((game.G.t - n.from_t) / (long / 24 * N.CLOCK.day_s), 0.001, 1), rows = n ? Object.entries(n.strips) : [], v = n && verdict(n, N, game.G.t);
      const s = JSON.stringify([i, nights.length, n?.result, rows.map(([id, r]) => [id, r.v.length]), v]); if (s === sig) return; sig = s; which.hidden = !n; able(before, i > 0); able(after, i < nights.length - 1); put(name, n ? `Night of day ${n.day}` : ''); const ask = el('p', { class: 'aap-dim' }, `Judged every night, ${clock(from)} to ${clock(N.TEST.to)}: iron being made for ${percent(N.TEST.iron_share)} of it, ${least.length ? `${goods(N, N.TEST.least)} made, ` : ''}and no machine with work below ${percent(pass)}.`);
      if (!n) return refill(body, [ask, el('p', {}, 'No night yet.')]); const c = curve(), marks = [0, 2.5, 4.5, 6.5, 8.5, 10.5, 12.5, 14].filter((h) => h <= long);
      refill(body, [ask,
        el('p', { class: 'aap-verdict' }, el('b', { class: n.result && !n.result.pass ? 'aap-warm' : null }, n.result ? `${n.result.pass ? '✓' : '✗'} ${v.head}` : v.head), ' ', v.text),
        el('p', {}, 'Iron ', el('b', { class: v.iron < N.TEST.iron_share && n.result ? 'aap-warm' : null }, percent(v.iron)), n.result ? ' of the night' : ' of the time so far', num(v.slowest) && [' · slowest machine ', el('b', { class: v.slowest < pass ? 'aap-warm' : null }, percent(v.slowest))], n.made && least.map((k) => [' · ', el('b', { class: (n.made[k] ?? 0) < N.TEST.least[k] && n.result ? 'aap-warm' : null }, goods(N, { [k]: n.made[k] ?? 0 }) || `no ${N.ITEMS[k].name.toLowerCase()}`), ' made'])),
        el('div', { class: 'aap-night' }, el('span'), el('div', { class: 'aap-hours', 'aria-hidden': 'true' }, marks.map((h) => el('span', { style: `left:${(100 * h / long).toFixed(2)}%` }, clock(from + h)))), el('span', { class: 'aap-dim' }, 'Slowest'),
          rows.length ? rows.map(([, r]) => { const low = slowest(r.v); return [el('span', { class: 'aap-name' }, r.name), strip(r, part), el('b', { class: low !== null && low < pass ? 'aap-warm' : null }, low === null ? '–' : percent(low))]; }) : [el('span'), el('p', { class: 'aap-dim' }, n.result && i < nights.length - 1 ? 'Its strips are not kept.' : 'No machine has had work.'), el('span')],
          c && [el('span', { class: 'aap-name' }, 'Outdoors'), c.node, el('span')]),
        el('div', { class: 'aap-legend' }, BANDS.map(([b, text]) => el('span', {}, el('i', { class: `aap-run aap-v-${b}` }), b === 'good' ? `${percent(pass)} and more` : b === 'half' ? `40% to ${percent(pass)}` : text)))]);
    };
    tick(); return { node, tick, key(code) { if (code !== 'ArrowLeft' && code !== 'ArrowRight') return false; step(code === 'ArrowLeft' ? -1 : 1); return true; } };
  }

  // The buttons of a panel are made once, and only their words change after that: one replaced between press and release loses the click
  const press = (b, on) => { const v = String(!!on); if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v); }, able = (b, yes) => { const v = String(!yes); if (b.getAttribute('aria-disabled') !== v) b.setAttribute('aria-disabled', v); };
  function machinePanel(id) {
    const m = game.sim.at(id), d = m && N.MACHINES[m.kind]; if (!d) return null; const lines = el('p', { class: 'aap-state', role: 'status' }), batch = el('div'), word = el('b'), does = el('span', { class: 'aap-dim' }), turn = () => { game.sim.switch(id); tick(); }, set = (r) => { game.sim.setRecipe(id, r); tick(); };
    const own = d.recipes.map((r) => [r, N.RECIPES[r]]).filter(([, r]) => r), rows = [...own, ...d.auto ? [[null, null]] : []], only = own.length === 1 && !d.auto, first = d.auto?.map((k) => N.RECIPES[k].name.toLowerCase()).join(', ');
    const items = rows.map(([r, t], i) => { const has = el('span', { class: 'aap-dim' }); return { r, t, has, b: el('button', { type: 'button', class: 'aap-item', 'data-id': `r${r}`, onclick: () => set(r) }, cap(String(i + 1)), el('span', { class: 'aap-what' }, el('b', {}, t?.name ?? 'By itself'), el('span', {}, t ? `${goods(N, t.in)} → ${goods(N, t.out)}` : `the first it has the goods for: ${first}`), t && has)) }; });
    const power = el('button', { type: 'button', class: 'aap-item', 'data-id': 'switch', onclick: turn }, cap('0'), el('span', { class: 'aap-what' }, word, does)), node = card(d.name, lines, batch, el('div', { class: 'aap-rows aap-scroll' }, items.length ? items.map((q) => q.b) : el('p', { class: 'aap-dim' }, 'It burns timber or charcoal from the store.')), power);
    const tick = () => {
      const q = game.sim.at(id); if (!q) return close(); const s = about({ kind: 'machine', id, x: q.i, y: q.j, z: q.z })?.lines ?? [], have = stock(game.G, N, q.i + q.w / 2, q.j + q.d / 2), doing = N.RECIPES[q.doing];
      show(lines, s.join('\n'), () => s.map((l, i) => [i > 0 && el('br'), l])); show(batch, doing ? `${q.doing}${Math.round(50 * q.left / doing.s)}` : '', () => el('div', { class: 'aap-want' }, el('span', {}, doing.name), meter(1 - q.left / doing.s, 'This batch'), el('b', {}, percent(1 - q.left / doing.s))));
      for (const { r, t, has, b } of items) { press(b, (q.recipe ?? null) === r || (only && !q.recipe)); if (t) put(has, `${duration(t.s)} at full speed · in the store: ${Object.keys(t.in).map((k) => amount(N, k, Math.floor(have[k] ?? 0))).join(', ')}${Object.keys(lack(t.in, have)).length ? ' (too little)' : ''}`); }
      press(power, q.on); put(word, q.on ? 'On' : 'Off'); put(does, q.on ? 'switch it off' : 'switch it on');
    };
    tick(); return { node, tick, first: items.find((q) => q.b.getAttribute('aria-pressed') === 'true')?.b ?? power, key(code) { const k = digit(code); if (k === null) return false; if (k === '0') turn(); else if (rows[k - 1]) set(rows[k - 1][0]); return true; } };
  }

  // A store: what lies in it, and as much of one thing as the pack takes
  function take(id, item) {
    const { sim, G } = game, s = sim.at(id); if (!s || !(s.goods[item] > 0)) return; if (sim.take) { const a = sim.take(id, item); say(a?.said ?? (typeof a === 'string' ? a : null)); return; }
    const x = s.i + s.w / 2, y = s.j + s.d / 2, p = G.pack; if (p.item && p.n > 0 && p.item !== item) { sim.give(x, y, { [p.item]: p.n }); p.item = null; p.n = 0; }                 // one kind at a time: the rest goes back
    const n = Math.min(s.goods[item], packful(N, item) - (p.item === item ? p.n : 0)); if (n > 0 && sim.pay(x, y, { [item]: n }) !== false) { p.n = (p.item === item ? p.n : 0) + n; p.item = item; }
  }
  function storePanel(id) {
    const s0 = game.sim.at(id); if (!s0?.goods) return null; const carry = el('div'), list = el('div', { class: 'aap-rows aap-scroll' }), node = card(s0.name || N.STORE.name, list, carry), made = new Map(); let rows = null;
    const putIn = () => { const { G, sim } = game, s = sim.at(id), p = G.pack; if (s && p.item && p.n > 0) { sim.give(s.i + s.w / 2, s.j + s.d / 2, { [p.item]: p.n }); p.item = null; p.n = 0; } tick(); }, get = (k) => { take(id, k); tick(); };
    const row = (k) => { const number = cap(''), much = el('b'), more = el('span', { class: 'aap-dim' }); return { number, much, more, b: el('button', { type: 'button', class: 'aap-item', 'data-id': k, onclick: () => get(k) }, number, el('i', { class: 'aap-chip', style: `background:${N.ITEMS[k].colour}` }), el('span', { class: 'aap-what' }, much), more) }; };
    const tick = () => {
      const s = game.sim.at(id), p = game.G.pack; if (!s) return close(); const now_ = Object.keys(N.ITEMS).filter((k) => s.goods[k] > 0.05), some = p.item && p.n > 1e-6; for (const k of now_) if (!made.has(k)) made.set(k, row(k));
      if (rows?.join() !== now_.join()) { rows = now_; refill(list, rows.length ? rows.map((k) => made.get(k).b) : [el('p', { class: 'aap-dim' }, 'Nothing in it.')]); }
      rows.forEach((k, i) => { const { number, much, more, b } = made.get(k), n = Math.min(s.goods[k], packful(N, k) - (p.item === k ? p.n : 0)), full = n < 0.05; put(number, i < 9 ? String(i + 1) : ' '); put(much, amount(N, k, s.goods[k])); put(more, full ? 'your pack is full' : `take ${amount(N, k, n)}`); able(b, !full); });
      show(carry, some ? `${p.item}${p.n}` : ' ', () => some ? el('button', { type: 'button', class: 'aap-item', 'data-id': 'back', onclick: putIn }, cap('0'), el('span', { class: 'aap-what' }, el('b', {}, `Your pack: ${amount(N, p.item, p.n)}`)), el('span', { class: 'aap-dim' }, 'put it in')) : el('p', { class: 'aap-dim' }, `Your pack is empty. It holds ${fmt(N.HAND.pack_kg)} kg, one kind at a time.`));
    };
    tick(); return { node, tick, first: rows.length ? list.children[0] : null, key(code) { const k = digit(code); if (k === null) return false; if (k === '0') putIn(); else if (rows[k - 1]) get(rows[k - 1]); return true; } };
  }

  // ---- keys. True when the screen has used it. The walk's own map keeps its keys to itself
  function key(code) {
    if (dead) return false; const t = game.tool, k = digit(code);
    if (panel) {
      if (code === 'Escape' || code === 'KeyE') return close(); if (panel.key?.(code)) return true; const sheets = /orders|board/.test(panel.name), to = sheets && { 1: 'orders', 2: 'board' }[k]; if (to) return panel.name === to || open(to); if (code === 'KeyO') return sheets ? close() : open('orders'); if (code === 'KeyH') return panel.name === 'keys' ? close() : open('keys');
      if (code === 'KeyB') { close(); bar(true); return true; } if (code === 'KeyM') { close(); return false; } return code !== 'KeyN';                       // the map takes the panel's place, the sound goes on and off
    }
    if (state.panel) return false; next = 0;
    if (code === 'KeyH') return open('keys'); if (code === 'KeyO') return open(shown.some((q) => q.id === 'night') ? 'board' : 'orders'); if (code === 'KeyB') { bar(); return true; }           // while it says that the night is on the board, that is where O goes
    if (!t || !building()) return false;
    if (k === '0') { flip(); return true; } if (k) { const e = pages(t.list()).on.find((q) => String(q.key) === k); if (e) choose(e.id); return true; }
    if (code === 'Escape') { if (t.taking || t.first || t.id) t.cancel(); else bar(false); return true; }                  // one step back at a time
    return false;                                                      // E, R, C, +, −, X, Z, V, F and Enter are play.js's own
  }
  root.addEventListener('keydown', (e) => {                            // with the focus on something of ours the window would hear it as well
    if (e.metaKey || e.ctrlKey || e.altKey) return; const c = e.code, press = c === 'Enter' || c === 'NumpadEnter' || c === 'Space'; if (!panel) { if (press) e.stopPropagation(); return; }
    if (c === 'Tab') { const all = [...panel.node.querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement), to = all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]; e.preventDefault(); to?.focus(); e.stopPropagation(); return; }
    if (press) { e.stopPropagation(); return; } if (panel.name === 'keys' && /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(c)) { close(); return; } if (c === 'KeyN') return; if (c === 'KeyM') { close(); return; }
    if (e.repeat || key(c)) { if (!/^(Arrow|Page|Home|End)/.test(c)) e.preventDefault(); e.stopPropagation(); }
  });
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'click', 'wheel']) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });

  function update(dt = 1 / 60) {
    if (dead) return; if (panel && state.panel !== panel.name) shut(); const away = /^(map|guess)$/.test(state.panel ?? ''); hud.hidden = away; if (away) return;                // the walk's map lies over everything
    if (!greeted) { greeted = true; if (game.G.t < 1 && !state.panel) open('keys'); }                                      // a new game begins with the keys, as the walk does
    now += dt; if (panel) for (const q of shown) q.until += dt; drawMark(); if (sayFor > 0 && (sayFor -= dt) <= 0) put(sayBox, ''); if (now < next) return; next = now + 0.1;
    wire(); if (!game.sim) return; drawOrder(); drawRoom(); messages(); drawLook(); drawBuild(); drawPack(); drawScale(); panel?.tick?.();
  }
  wire();
  return { update, open, key, say, bar, get panel() { return panel?.name ?? null; }, get root() { return root; }, dispose() { if (dead) return; shut(); dead = true; for (const f of off) f(); root.remove(); } };
}

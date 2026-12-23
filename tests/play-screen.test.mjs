// Play's screen: its sums, and the screen itself in a small stand-in for the DOM. node --test tests/play-screen.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../src/play/numbers.js';
import { makeGame, begin, nights, STATES, HOLE, ROOM } from './play-screen-game.mjs';

// ---- a DOM just big enough: elements, attributes, text, focus, events that rise ----
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.attrs = new Map(); this.kids = []; this.parent = null; this.ears = new Map(); this.style = {}; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); } getAttribute(k) { return this.attrs.get(k) ?? null; } removeAttribute(k) { this.attrs.delete(k); }
  get hidden() { return this.attrs.has('hidden'); } set hidden(v) { if (v) this.attrs.set('hidden', ''); else this.attrs.delete('hidden'); }
  get className() { return this.attrs.get('class') ?? ''; } set className(v) { this.attrs.set('class', v); } get disabled() { return this.attrs.has('disabled'); }
  get children() { return this.kids.filter((k) => k instanceof El); }
  append(...list) { for (const k of list) { const n = k instanceof El ? k : String(k); if (n instanceof El) { n.remove(); n.parent = this; } this.kids.push(n); } }
  remove() { if (!this.parent) return; if (document.activeElement && this.contains(document.activeElement)) document.activeElement = document.body; this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  replaceChildren(...list) { for (const k of this.children) k.remove(); this.kids = []; this.append(...list); }
  contains(n) { for (let p = n; p; p = p.parent) if (p === this) return true; return false; }
  get textContent() { return this.kids.map((k) => k instanceof El ? k.textContent : k).join(''); } set textContent(v) { this.replaceChildren(...(v === '' ? [] : [v])); }
  focus() { document.activeElement = this; } blur() { if (document.activeElement === this) document.activeElement = document.body; }
  addEventListener(n, f) { (this.ears.get(n) ?? this.ears.set(n, []).get(n)).push(f); } removeEventListener() {}
  fire(type, more = {}) { const e = { type, target: this, detail: 0, stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; }, ...more }; for (let p = this; p && !e.stopped; p = p.parent) { e.currentTarget = p; p[`on${type}`]?.(e); for (const f of p.ears.get(type) ?? []) f(e); } return e; }
  click() { return this.disabled ? null : this.fire('click'); }
  all() { return this.children.flatMap((k) => [k, ...k.all()]); }
  querySelectorAll(q) { const m = /^(\w*)(?:\.([\w-]+))?(?:\[([\w-]+)="([^"]*)"\])?(:not\(:disabled\))?$/.exec(q); if (!m) throw new Error(`the stand-in doesn't know ${q}`); return this.all().filter((e) => (!m[1] || e.tagName === m[1].toUpperCase()) && (!m[2] || e.className.split(' ').includes(m[2])) && (!m[3] || e.getAttribute(m[3]) === m[4]) && (!m[5] || !e.disabled)); }
  querySelector(q) { return this.querySelectorAll(q)[0] ?? null; }
}
globalThis.document = { createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), head: new El('head'), body: new El('body'), activeElement: null, querySelectorAll: (q) => document.head.querySelectorAll(q) }; document.activeElement = document.body;
const S = await import('../src/play/screen.js');

const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} should be ${b} ± ${tol}`), visible = (e) => { for (let p = e; p; p = p.parent) if (p.hidden) return false; return true; };
function open(s) { const game = makeGame(s), host = new El('div'), screen = S.createScreen(host, game), root = host.children[0]; begin(screen, game, s); return { game, screen, host, root, text: (c) => root.querySelectorAll(`.${c}`).filter(visible).map((e) => e.textContent).join(' | '), wait: (sec) => { for (let i = 0; i < sec * 10; i++) screen.update(0.1); } }; }
const words = (e) => visible(e) ? [...e.kids.flatMap((k) => k instanceof El ? words(k) : [k]), ...['title', 'aria-label'].map((a) => e.getAttribute(a)).filter(Boolean)] : [];

test('hours, days, degrees and percent as they are written', () => {
  assert.equal(S.clock(17.5), '17:30'); assert.equal(S.clock(24), '00:00'); assert.equal(S.clock(7.499999999), '07:30'); assert.equal(S.clock(-1), '23:00');
  assert.deepEqual(S.when(0, N.CLOCK), { day: 1, hour: 16.5 }); assert.deepEqual(S.when(750, N.CLOCK), { day: 2, hour: 0 }); assert.deepEqual(S.when(2400, N.CLOCK), { day: 2, hour: 16.5 });
  assert.deepEqual([21.4, 0.3, -0.3, -10.2].map((t) => S.signed(t)), ['+21 °C', '0 °C', '0 °C', '−10 °C']); assert.equal(S.signed(-4.26, 1), '−4.3 °C'); assert.equal(S.signed(NaN), '–');
  assert.equal(S.percent(0.7999), '79%'); assert.equal(S.percent(0.8), '80%'); assert.equal(S.percent(1.2), '100%');
});
test('goods in their own units, with plurals', () => {
  assert.equal(S.amount(N, 'crushed', 40), '40 kg crushed ore'); assert.equal(S.amount(N, 'rubiginite', 12.34), '12.3 kg rubiginite'); assert.equal(S.amount(N, 'plate', 2), '2 iron plates'); assert.equal(S.amount(N, 'frame', 1), '1 frame'); assert.equal(S.amount(N, 'wire', 5), '5 copper wire');
  assert.equal(S.goods(N, { timber: 1200, brick: 0, rod: 4 }), '1,200 kg timber, 4 iron rods'); assert.deepEqual(S.lack({ timber: 10, rod: 2 }, { timber: 4, rod: 2 }), { timber: 6 }); assert.equal(S.packful(N, 'timber'), 100); assert.equal(S.packful(N, 'bar'), 13); assert.equal(S.packful(N, 'bloom'), 5);
  const G = { stores: [{ i: 0, j: 0, w: 2, d: 2, goods: { timber: 5 } }, { i: 30, j: 0, w: 2, d: 2, goods: { timber: 7, rod: 1 } }, { i: 90, j: 0, w: 2, d: 2, goods: { timber: 100 } }] }; assert.deepEqual(S.stock(G, N, 10, 1), { timber: 12, rod: 1 });
});
test('the order: how far it is and when it is due; none when all are done or the era is not open', () => {
  const { G } = makeGame('orders'), o = S.order(G, N); assert.equal(o.at, 3); assert.deepEqual(o.wants, [{ item: 'frame', n: 20, made: 6 }]); assert.deepEqual([o.due.day, o.due.hour], [3, 17.5]); near(o.due.left_h, 32.3, 0.01);
  G.orders.made.frame = 25; assert.equal(S.order(G, N).wants[0].made, 20); G.orders.at = N.ORDERS.length; assert.equal(S.order(G, N), null); assert.equal(S.order({ ...G, orders: { at: 0, made: {} }, era: 1 }, { ...N, ORDERS: [{ era: 2, want: {} }] }), null);
});
test('a night becomes runs of one band, and the bands meet at the speed that is asked for', () => {
  assert.deepEqual([1, 0.995, 0.99, 0.8, 0.79, 0.4, 0.39, 0.01, 0, null].map((v) => S.band(v)), ['full', 'full', 'good', 'good', 'half', 'half', 'slow', 'slow', 'stop', 'idle']);
  const r = S.runs([1, 1, 0.9, 0.7, 0.5, null, null, 0]); assert.deepEqual(r.map((q) => [q.band, q.from, q.n]), [['full', 0, 2], ['good', 2, 1], ['half', 3, 2], ['idle', 5, 2], ['stop', 7, 1]]); near(r[2].mean, 0.6, 1e-9); assert.equal(r[2].min, 0.5); assert.deepEqual(S.runs([]), []);
  assert.equal(S.slowest([null, 0.8, 0.3, null]), 0.3); assert.equal(S.slowest([null]), null);
});
test('the verdict: the sim\'s own words, and a night that is not over has none yet', () => {
  const [bad, good] = nights(); assert.equal(S.verdict(good, N, 0).head, 'Passed'); const v = S.verdict(bad, N, 0); assert.equal(v.head, 'Not passed'); assert.match(v.text, /^No iron from 02:12/); assert.equal(v.iron, 0.61);
  const w = S.verdict({ ...good, result: null, iron_s: 350 }, N, good.from_t + 700); assert.equal(w.head, 'Not over yet'); near(w.iron, 0.5, 1e-9); assert.equal(w.slowest, 0.86);
});
test('where a hole appears: over it when it is in the picture, else an arrow at the edge, the shorter way round', () => {
  const me = { x: 0, y: 0, z: 0, eye: 1.7, yaw: 90, pitch: 0 }, look = (p, more = {}) => S.mark(S.seen({ ...me, ...more }, p, 1.6));
  const mid = look({ x: 10, y: 0, z: 1.7 }); assert.ok(mid.on); near(Math.hypot(mid.x, mid.y), 0, 1e-9); const r = look({ x: 10, y: -3, z: 1.7 }); assert.ok(r.on && r.x > 0 && Math.abs(r.y) < 1e-9, 'south is to the right of somebody who looks east'); assert.ok(look({ x: 10, y: 0, z: 4 }).y > 0);
  const right = look({ x: 1, y: -10, z: 1.7 }); assert.deepEqual([right.on, right.turn], [false, 90]); const back = look({ x: -10, y: 1, z: 1.7 }); assert.deepEqual([back.on, back.turn], [false, -90]); assert.equal(look({ x: 4, y: 0, z: 9 }).turn, 0, 'above'); assert.equal(Math.abs(look({ x: 2, y: 0, z: 0 }).turn), 180, 'at your feet');
  const up = S.seen({ ...me, pitch: 45 }, { x: 10, y: 0, z: 11.7 }, 1.6); near(up.x, 0, 1e-9); near(up.y, 0, 1e-9); near(up.depth, Math.hypot(10, 10), 1e-9);
  assert.deepEqual([[10, 0], [0, 10], [0, -10], [-10, 1]].map(([x, y]) => S.side(S.seen(me, { x, y, z: 1 }, 1.6))), ['in front of you', 'to your left', 'to your right', 'behind you']);
});

test('every state draws, and says nothing about what to do against cold or heat', () => {
  const tip = /\b(insulat|warm (it|the|up)|cool (it|the|down)|too thin|should|try |tip|ventilat|open a|close the|shut the|build a|add a|better)\b/i;
  for (const s of STATES) { const q = open(s); q.wait(1); const all = words(q.root).join('\n'); assert.ok(all.length > 100, s); assert.doesNotMatch(all, /undefined|NaN|\[object|null/, `${s}: ${all}`); assert.doesNotMatch(all, tip, s); assert.doesNotMatch(all, /!/, s); q.screen.dispose(); assert.equal(q.host.children.length, 0, s); }
});
test('the day, the order and the first message; the message goes, and stays in the orders panel', () => {
  const q = open('first'); assert.match(q.text('aap-order'), /^Day 1Order 1 of 3Make iron\..*Iron bloom0 \/ 1$/); assert.match(q.text('aap-message'), /The survey · day 1, 16:30Make iron/); q.wait(40); assert.equal(q.text('aap-message'), '');
  assert.equal(q.screen.key('KeyO'), true); assert.equal(q.screen.panel, 'orders'); assert.match(q.text('aap-card'), /MessagesThe survey · day 1, 16:30Make iron/); q.game.G.said.push({ t: 5, day: 1, hour: 16.6, text: 'Something new', from: 'log' }); q.wait(1); assert.match(q.text('aap-message'), /Log · day 1, 16:36Something new/); assert.match(q.text('aap-card'), /MessagesLog · day 1, 16:36Something new/);
  q.game.G.rate = 8; q.wait(0.3); assert.match(q.text('aap-fast'), /8×/); assert.ok(visible(q.root.querySelector('.aap-rush'))); q.game.G.rate = 1; q.wait(0.3); assert.equal(q.text('aap-fast'), ''); assert.ok(!visible(q.root.querySelector('.aap-rush')));
});
test('a closed room is said at once with its temperature; a hole with its place and an arrow', () => {
  const q = open('closed'); assert.equal(q.text('aap-room'), 'Closed: 12 × 12 × 6 m · +21 °C'); assert.ok(q.root.querySelector('.aap-room').className.includes('aap-new')); q.wait(12); assert.ok(!q.root.querySelector('.aap-room').className.includes('aap-new')); assert.equal(q.text('aap-room'), 'Closed: 12 × 12 × 6 m · +21 °C');
  const h = open('hole'); assert.equal(h.text('aap-room'), `Not closed: ${HOLE.text}, behind you`); const m = h.root.querySelector('.aap-mark'); assert.ok(visible(m)); assert.match(m.getAttribute('style'), /^left:1178px;top:360px;--turn:90deg$/); h.game.state.yaw = 270; h.game.state.pitch = 0; h.wait(0.2); assert.ok(!visible(m), 'in the picture its edge is drawn by looks.js'); assert.match(h.text('aap-room'), /in front of you$/); h.game.state.yaw = 90; h.wait(0.2); assert.ok(visible(m));
  const place = () => /^left:(\d+)px;top:(\d+)px;--turn:(-?\d+)deg$/.exec(m.getAttribute('style')).slice(1).map(Number); h.game.state.yaw = 45; h.game.visor = true; h.wait(0.2); assert.deepEqual(place(), [172, 360, -90], 'clear of the visor\'s scale'); h.game.visor = false; h.game.state.yaw = 270; h.game.state.pitch = 60; h.wait(0.2); assert.equal(place()[1], 570, 'above what you look at'); assert.ok(Math.abs(place()[2]) > 150, 'below the picture'); h.game.tool.on = true; h.wait(0.2); assert.equal(place()[1], 450, 'above the bar'); h.game.tool.on = false; h.game.state.pitch = -70; h.wait(0.2); assert.ok(place()[1] >= 118 && place()[1] < 150 && Math.abs(place()[2]) < 40, 'above the picture, under the lines at the top'); h.game.state.pitch = 0; h.game.state.yaw = 90; h.wait(0.2);
  h.game.state.x = 90; h.wait(0.2); assert.equal(h.text('aap-room'), ''); assert.ok(!visible(m)); h.game.state.x = 12; h.game.sim.hole = null; h.game.sim.room = () => ROOM; h.wait(0.2); assert.match(h.text('aap-room'), /^Closed: 12/);
});
test('what you look at: its state and why, and the keys for it; how far a held key has come', () => {
  const q = open('visor'); assert.match(q.text('aap-look'), /Press−10\.0 °C70% · too cold, −10 °C.*Echoose what it makes/); assert.match(q.text('aap-scale'), /°C.*Air here \+48 °C/); q.game.visor = false; q.game.busy = 0.4; q.wait(0.2); assert.equal(q.text('aap-scale'), ''); assert.equal(q.root.querySelector('.aap-look').querySelector('.aap-meter').getAttribute('aria-valuenow'), '40');
  q.game.look = { kind: 'piece', id: 21, x: 18, y: 11, z: 101 }; q.game.busy = 0; q.wait(0.2); assert.match(q.text('aap-look'), /^DoorShutEopen it$/); q.game.look = null; q.wait(0.2); assert.equal(q.text('aap-look'), '');
});
test('the build bar: numbers choose, 0 turns the page, what is lacking stands beside what it costs', () => {
  const q = open('build'), { tool, calls } = q.game; assert.match(q.text('aap-hand'), /^Wall 12 × 12 × 4 mTimber576 kg timber \(you have 412\)$/); assert.match(q.text('aap-now'), /Clickend here.*Cmaterial.*height.*Xtake down.*Zundo.*Bput away/);
  const names = () => q.root.querySelectorAll('.aap-slot').map((b) => b.querySelector('b').textContent); assert.deepEqual(names(), [...Object.values(N.PIECES).map((p) => p.name), 'Machines']); assert.equal(q.screen.key('Digit3'), true); assert.deepEqual(calls.at(-1), ['pick', 'floor']); q.screen.key('Digit3'); assert.equal(tool.id, null, 'the same again puts it away'); q.screen.key('Digit3'); q.wait(0.2); assert.equal(q.root.querySelector('button[data-id="floor"]').getAttribute('aria-pressed'), 'true');
  q.screen.key('Digit0'); q.wait(0.2); assert.deepEqual(names().slice(0, 2), ['Stove', 'Kiln']); assert.equal(names().at(-1), 'Pieces'); assert.match(q.root.querySelector('button[data-id="kiln"]').textContent, /1 in a crate/); q.game.G.crates.kiln = 0; q.wait(0.2); const kiln = q.root.querySelector('button[data-id="kiln"]'); assert.ok(kiln.className.includes('aap-short')); assert.match(kiln.getAttribute('aria-label'), /you lack 18 bricks, 30 kg clay/); assert.match(kiln.textContent, /you lack 18 bricks, 30 kg clay$/);
  kiln.click(); assert.equal(tool.id, 'kiln'); q.screen.key('Escape'); assert.equal(tool.id, null); q.wait(0.2); assert.ok(visible(q.root.querySelector('.aap-build')), 'the bar stays'); assert.equal(q.screen.key('Escape'), true); q.wait(0.2); assert.ok(!visible(q.root.querySelector('.aap-build'))); assert.equal(q.screen.key('Escape'), false, 'the next one is the walk\'s'); assert.equal(q.screen.key('Digit1'), false);
  assert.match(q.text('aap-hints'), /^Vvisor.*Hkeys$/); q.screen.key('KeyB'); q.wait(0.2); assert.equal(q.text('aap-hints'), '', 'the bar stands there'); assert.ok(visible(q.root.querySelector('.aap-build'))); for (const k of ['KeyR', 'KeyC', 'KeyX', 'KeyZ', 'KeyV', 'KeyF', 'Enter', 'KeyE', 'Equal']) assert.equal(q.screen.key(k), false, `${k} is play.js's`);
});
test('E on a machine opens its recipes: numbers choose, 0 is the switch, and the pointer is free meanwhile', () => {
  const q = open('first'), heard = []; q.game.bus.on('panel', (p) => heard.push(p)); q.game.sim.use({ kind: 'machine', id: 13 }); assert.equal(q.screen.panel, 'machine'); assert.equal(q.game.state.panel, 'machine'); const card = q.root.querySelector('.aap-card'); assert.match(card.textContent, /Press.*70% · too cold, −10 °C.*1Wrought iron1 iron bloom → 2 iron bars, 2 kg slag.*2Plate and rod.*3Copper wire.*4By itselfthe first it has the goods for: plate and rod, wrought iron.*0On/);
  q.screen.key('Digit2'); assert.equal(q.game.sim.at(13).recipe, 'plates'); assert.equal(card.querySelector('button[data-id="rplates"]').getAttribute('aria-pressed'), 'true'); q.screen.key('Digit4'); assert.equal(q.game.sim.at(13).recipe, null); q.screen.key('Digit0'); assert.equal(q.game.sim.at(13).on, false); assert.match(card.textContent, /Switched off/); assert.match(card.textContent, /0Off/);
  assert.equal(q.screen.key('KeyQ'), true, 'nothing gets past an open panel'); assert.equal(q.screen.key('Escape'), true); assert.equal(q.game.state.panel, null); assert.deepEqual(heard, ['machine', null]); assert.equal(q.screen.key('Escape'), false);
  q.screen.open('keys'); q.game.sim.use({ kind: 'crates', id: 0 }); q.wait(0.2); assert.equal(q.screen.panel, null); assert.match(q.root.querySelector('.aap-slot').textContent, /Stove/); q.game.sim.use({ kind: 'machine', id: 11 }); assert.equal(q.root.querySelector('button[data-id="rbloom"]').getAttribute('aria-pressed'), 'true');
});
test('a store: what is in it, and as much into the pack as it takes; one kind at a time, nothing lost', () => {
  const q = open('store'), { G } = q.game, s = G.stores[0], all = () => Object.entries(s.goods).reduce((a, [k, n]) => a + n * N.ITEMS[k].kg, 0) + G.pack.n * (N.ITEMS[G.pack.item]?.kg ?? 0), before = all(); assert.match(q.text('aap-card'), /Station store×1412 kg timbertake 100 kg timber/); assert.match(q.text('aap-card'), /Your pack: 60 kg clay/);
  q.screen.key('Digit1'); assert.deepEqual(G.pack, { item: 'timber', n: 100 }); assert.equal(s.goods.clay, 60); assert.equal(s.goods.timber, 312); near(all(), before, 1e-9); q.wait(0.2); assert.equal(q.root.querySelector('button[data-id="timber"]').getAttribute('aria-disabled'), 'true');
  q.root.querySelector('button[data-id="bar"]').click(); assert.deepEqual(G.pack, { item: 'bar', n: 3 }); near(all(), before, 1e-9); q.screen.key('Digit0'); assert.deepEqual(G.pack, { item: null, n: 0 }); assert.equal(s.goods.bar, 3); near(all(), before, 1e-9); assert.match(q.text('aap-card'), /Your pack is empty/);
});
test('a button stays the same one while the numbers beside it change, so no click is lost', () => {
  const q = open('store'), g = q.game.G.stores[0].goods, all = () => q.root.querySelector('.aap-card').querySelectorAll('button'), was = all(); g.timber -= 3.3; g.charcoal += 1; q.wait(0.3); assert.deepEqual(all().map((b, i) => b === was[i]), was.map(() => true)); assert.match(q.text('aap-card'), /408\.7 kg timber/); was[1].focus(); g.wire = 5; q.wait(0.3); assert.equal(all().length, was.length + 1); assert.equal(document.activeElement, was[1]);
  q.screen.open('machine', 13); const m = all(); g.bloom = 7; q.wait(0.3); assert.deepEqual(all().map((b, i) => b === m[i]), m.map(() => true)); assert.match(q.text('aap-card'), /in the store: 7 iron blooms/);
});
test('the board: a strip for each machine, its numbers, the outdoors under them, and the nights before', () => {
  const q = open('board'), card = q.root.querySelector('.aap-card'); assert.match(card.textContent, /Judged every night, 17:30 to 07:30: iron being made for 97% of it, 3 frames made, and no machine with work below 80%\./); assert.match(card.textContent, /slowest machine \d+% · (no frame|\d+ frames?) made/); assert.match(card.textContent, /Night of day 2.*✓ Passed.*Iron all night/); assert.equal(card.querySelectorAll('.aap-strip').length, 5); assert.match(card.querySelectorAll('.aap-strip')[2].getAttribute('aria-label'), /^Press: 17:30 100%, 01:\d\d 86%, 02:\d\d 100%$/);
  assert.match(card.querySelector('.aap-curve').getAttribute('aria-label'), /^Outdoors: −\d+ °C at 17:30, lowest −19 °C at 02:\d\d/); card.querySelector('button[data-id="before"]').click(); assert.match(card.textContent, /Night of day 1.*✗ Not passed/); assert.match(card.textContent, /stood still at 02:10/); assert.equal(card.querySelectorAll('.aap-v-stop').length > 1, true); assert.equal(card.querySelector('button[data-id="before"]').getAttribute('aria-disabled'), 'true'); q.screen.key('ArrowRight'); assert.match(card.textContent, /Night of day 2/); q.screen.key('ArrowRight'); assert.match(card.textContent, /Night of day 2/); q.screen.key('ArrowLeft'); assert.match(card.textContent, /Night of day 1/);
  for (const s of card.querySelectorAll('.aap-strip')) near(s.children.reduce((a, r) => a + Number(/flex-grow:([\d.]+)/.exec(r.getAttribute('style'))[1]), 0), 560, 1e-6);
  const n = q.game.G.nights; n.push({ day: 3, from_t: q.game.G.t - 350, to_t: q.game.G.t + 1050, iron_s: 175, strips: { 11: { name: 'Bloomery', v: Array(140).fill(1) } }, result: null }); q.screen.open('board'); const live = q.root.querySelector('.aap-card'); assert.match(live.textContent, /Night of day 3.*Not over yet/); assert.match(live.textContent, /Iron 50%/); const later = live.querySelector('.aap-v-later'); near(Number(/flex-grow:([\d.]+)/.exec(later.getAttribute('style'))[1]), 420, 1);
  n.length = 0; q.wait(0.3); assert.match(q.text('aap-card'), /No night yet/); q.screen.key('Digit1'); assert.equal(q.screen.panel, 'orders'); q.screen.key('Digit2'); assert.equal(q.screen.panel, 'board'); q.screen.key('KeyO'); assert.equal(q.screen.panel, null);
  q.game.sim.emit('night', {}); q.wait(0.2); assert.match(q.text('aap-note'), /The night is on the board/); q.screen.key('KeyO'); assert.equal(q.screen.panel, 'board'); assert.equal(q.text('aap-note'), ''); q.screen.key('KeyO'); q.screen.key('KeyO'); assert.equal(q.screen.panel, 'orders');
});
test('keys inside a panel: letters work, Tab goes round, a button keeps its Enter, and the map takes the panel\'s place', () => {
  const q = open('keys'), key = (code, more = {}) => document.activeElement.fire('keydown', { code, ...more }); assert.match(q.text('aap-card'), /Getting about.*Building.*The rest/); assert.equal(document.activeElement.textContent, 'Play');
  let e = key('Tab'); assert.ok(e.stopped && e.prevented); assert.equal(document.activeElement.getAttribute('aria-label'), 'Close'); key('Tab', { shiftKey: true }); assert.equal(document.activeElement.textContent, 'Play'); e = key('Enter'); assert.ok(e.stopped && !e.prevented, 'the button does it');
  key('KeyO'); assert.equal(q.screen.panel, 'orders'); key('KeyO'); assert.equal(q.screen.panel, null); q.screen.open('keys'); e = key('KeyM'); assert.equal(q.screen.panel, null); assert.ok(!e.stopped, 'the walk hears M'); q.game.state.panel = 'map'; q.wait(0.2); assert.ok(!visible(q.root.querySelector('.aap-order')), 'the map covers all'); assert.equal(q.screen.key('KeyO'), false); assert.equal(q.screen.open('orders'), false); q.game.state.panel = null; q.wait(0.2); assert.ok(visible(q.root.querySelector('.aap-order')));
  q.screen.open('keys'); e = key('KeyW'); assert.equal(q.screen.panel, null, 'the first step closes the keys'); assert.ok(!e.stopped, 'and is a step');
  for (const t of ['pointerdown', 'click', 'wheel']) assert.ok(q.root.querySelector('.aap-order').fire(t).stopped, `${t} doesn't reach the walk`);
});
test('every button has a name, every panel closes, and nothing is left after dispose', () => {
  for (const s of STATES) { const q = open(s); q.wait(0.3); for (const b of q.root.querySelectorAll('button')) assert.ok((b.getAttribute('aria-label') ?? b.textContent).trim().length > 1, s); if (q.screen.panel) { q.root.querySelector('.aap-behind').click(); assert.equal(q.screen.panel, null); assert.equal(q.game.state.panel, null); } q.screen.dispose(); q.screen.update(1); assert.equal(q.screen.key('KeyO'), false); }
});
test('a new game begins with the keys; what is in the messages waits until they are closed', () => {
  const game = makeGame('first'), host = new El('div'); game.G.t = 0; const screen = S.createScreen(host, game), root = host.children[0]; screen.update(0.1); assert.equal(screen.panel, 'keys'); for (let i = 0; i < 600; i++) screen.update(0.1); const message = root.querySelector('.aap-message'); assert.ok(message, 'still there after a minute of reading keys');
  let locks = 0; game.ctx = { input: { lock: () => { locks++; } } }; document.activeElement.click(); assert.equal(screen.panel, null); assert.equal(locks, 1, 'the click gives the pointer back to the view'); for (let i = 0; i < 300; i++) screen.update(0.1); assert.equal(root.querySelector('.aap-message'), null); screen.dispose();
});
test('the visor\'s number is the colour of the picture: the surface on your side of a wall, a machine\'s skin', () => {
  const q = open('visor'), { sim, G, state } = q.game, H = N.HEAT, W = N.WALLS.timber; sim.room = (x) => x < 18 ? ROOM : null; sim.tempAt = (x) => x < 18 ? 40 : -20; q.game.look = { kind: 'piece', id: 22, x: 17.9, y: 8, z: 102, dist: 6 };
  const R = H.r_in + W.d / W.k + H.r_out; q.wait(0.2); assert.match(q.text('aap-look'), new RegExp(`^Wall\\${S.signed(40 - 60 * H.r_in / R, 1)}`)); state.x = 24; q.wait(0.2); assert.match(q.text('aap-look'), new RegExp(`^Wall${S.signed(-20 + 60 * H.r_out / R, 1)}`));
  state.x = 12; q.game.tool.on = true; q.wait(0.2); assert.match(q.text('aap-look'), /^Wall[+−][\d.]+ °C$/, 'the bar leaves the name and the number'); q.game.tool.on = false;
  q.game.looks = { plants: [{ q: G.machines[2], skin: 61.26 }] }; q.game.look = { kind: 'machine', id: 13, x: 17, y: 11, z: 101 }; q.wait(0.2); assert.match(q.text('aap-look'), /^Press\+61\.3 °C/);
});
test('every class the screen uses has a style, and every style is Play\'s own', async () => {
  const { readFileSync } = await import('node:fs'), read = (f) => readFileSync(new URL(`../src/play/${f}`, import.meta.url), 'utf8'), names = (t, re) => new Set([...t.matchAll(re)].map((m) => m[1])), css = read('play.css').replace(/\/\*.*?\*\//gs, '');
  const used = names(read('screen.js') + read('games.js'), /(aap-[a-z]+(?:-[a-z]+)*)/g), styled = names(css, /\.(aap-[a-z]+(?:-[a-z]+)*)/g), plain = new Set(['aap-css', 'aap-hud', 'aap-in', 'aap-games', 'aap-v', 'aap-in-orders', 'aap-in-keys']);
  for (const c of used) assert.ok(styled.has(c) || plain.has(c), `${c} has no style`); for (const c of names(css, /\.([a-zA-Z][\w-]*)/g)) assert.ok(c.startsWith('aap-') || ['aaw', 'toast', 'way', 'ride'].includes(c), c); for (const [b] of S.BANDS) assert.ok(styled.has(`aap-v-${b}`), b);
});

// ---- on the game's own parts: a workshop, a hole in it, a night ----
test('with the real sim, building and tool: closed, open, slow, stored, judged', async () => {
  const at = (f) => import(`../src/play/${f}.js`), [saves, sim, build, tool, rooms, heat] = await Promise.all(['saves', 'sim', 'build', 'tool', 'rooms', 'heat'].map(at)), { bus } = makeGame(), land = { height: () => 100, temperature: () => -24, slope: () => ({ tan: 0 }), ground: () => 0, water: () => null, inside: () => true };
  const G = saves.newGame(N, { station: { x: 0, y: 0, z: 100 }, seed: 1 }), state = { x: 0, y: 0, z: 100, yaw: 90, pitch: 0, eye: 1.7, panel: null }, game = { G, N, state, bus, land, look: null, visor: false, busy: 0 }; G.stores[0].goods.timber += 3000;
  game.build = build.createBuild(G, N, land, { pay: (...a) => game.sim.pay(...a), give: (...a) => game.sim.give(...a) }); game.sim = sim.createSim({ G, N, build: game.build, rooms, heat, outdoors: () => -24, land, deposits: [] }); game.tool = tool.createTool({ G, N, build: game.build, sim: game.sim, land });
  const host = new El('div'), screen = S.createScreen(host, game), root = host.children[0], text = (c) => root.querySelectorAll(`.${c}`).filter(visible).map((e) => e.textContent).join(' | '), run = (s) => { for (let i = 0; i < s * 10; i++) { game.sim.advance(0.1); screen.update(0.1); } };
  run(0.5); assert.equal(screen.panel, 'keys'); screen.key('KeyB'); run(0.2); assert.equal(root.querySelectorAll('.aap-slot').length, 10); assert.match(text('aap-slots'), /1Foundation16 kg timber2Wall3 kg timber a m²/); screen.key('Digit2'); assert.equal(game.tool.id, 'wall'); screen.key('Digit0'); run(0.2); assert.match(text('aap-slots'), /1Stove1 in a crate/); screen.key('KeyB'); run(0.2); assert.equal(text('aap-slots'), '');
  const s = G.stores[0], x = s.i + 5, y = s.j - 8, z = 100, must = (plan) => { assert.ok(plan.ok, plan.why); const ids = plan.machine ? game.sim.place(plan) : game.build.place(plan); assert.ok(ids.length); return ids; }, box = (h) => [{ x: x + 0.05, y: y + 0.05, z: h }, { x: x + 7.95, y: y + 7.95, z: h }]; must(game.build.plan('foundation', ...box(z), {})); const f = G.frames[0].z;
  const [press] = must(game.build.plan('press', { x: x + 2.5, y: y + 2.5, z: f }, null, { turn: 0 })); must(game.build.plan('wall', ...box(f), { mat: 'timber', height: 5 })); must(game.build.plan('roof', ...box(f + 5), { mat: 'timber' })); Object.assign(state, { x: x + 4, y: y + 4, z: f }); Object.assign(G.me, { x: state.x, y: state.y }); run(1); assert.match(text('aap-room'), /^Closed: 8 × 8 × 5 m · −\d+ °C$/);
  game.build.remove(G.pieces.find((p) => p.type === 'wall' && p.dir === 'x' && p.i === x && p.k === 0).id); run(0.6); assert.match(text('aap-room'), /^Not closed: a gap of 4 × 4 m in the west wall, behind you$/); assert.ok(visible(root.querySelector('.aap-mark'))); assert.match(game.build.undo(), /wall/i); run(0.6); assert.match(text('aap-room'), /^Closed/);
  G.stores[0].goods.bar = 6; run(1); game.look = { kind: 'machine', id: press, x: x + 2, y: y + 2, z: f + 1, dist: 3 }; run(3); assert.match(text('aap-look'), /^Press.*too cold, −2\d °C/); G.machines[0].recipe = null; game.sim.use(game.look); run(0.2); assert.equal(screen.panel, 'machine'); screen.key('Digit2'); assert.equal(G.machines[0].recipe, 'plates'); screen.key('Digit0'); assert.equal(G.machines[0].on, false); run(0.2); assert.match(text('aap-state'), /Switched off/); screen.key('Digit0'); screen.key('Escape');
  game.look = { kind: 'store', id: s.id, x: s.i, y: s.j, z: 101, dist: 3 }; game.sim.use(game.look); run(0.2); assert.equal(screen.panel, 'store'); screen.key('Digit1'); assert.equal(G.pack.item, 'timber'); assert.equal(G.pack.n, 100); run(0.2); assert.match(text('aap-pack'), /100 kg timber/); screen.key('Digit0'); assert.ok(!(G.pack.n > 0)); screen.key('Escape');
  G.rate = 8; for (let i = 0; i < 400 && !G.nights.some((n) => n.result); i++) { G.rate = 8; run(1); } run(0.3); assert.match(text('aap-note'), /The night is on the board/); screen.open('board'); assert.match(text('aap-card'), /Night of day 1.*✗ Not passed.*No iron all night/); assert.match(text('aap-card'), /Iron 0% of the night · slowest machine 0%/); assert.equal(root.querySelectorAll('.aap-strip').length, 1); const all = words(root).join('\n'); assert.doesNotMatch(all, /undefined|NaN|\[object|!/); screen.dispose();
});

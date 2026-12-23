// Era 1: the survey's orders, and the test every night is. What is said here is what happened, never what to do about it. Pure.
import { stock, put, gift, listed, degrees, called, amount } from './goods.js';
import { nameOf, percent } from './machines.js';

// ---- the clock: t is real seconds since the arrival, everything else follows from it ----
export const hourAt = (t, C) => (((C.start_hour + t * 24 / C.day_s) % 24) + 24) % 24;
export const dayAt = (t, C) => 1 + Math.floor((C.start_hour + t * 24 / C.day_s) / 24);
export const whenIs = (day, hour, C) => ((day - 1) * 24 + hour - C.start_hour) * C.day_s / 24;             // t of an hour on a day
export const hhmm = (t, C) => { const m = Math.round(hourAt(t, C) * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

// ---- messages: kept in the state, oldest first ----
export const KEEP_SAID = 60;
export function tell(G, C, text, from = 'survey') { const m = { t: G.t, day: dayAt(G.t, C), hour: hourAt(G.t, C), text, from }; G.said.push(m); if (G.said.length > KEEP_SAID) G.said.shift(); return m; }

// ---- orders ----
export const orderNow = (G, N) => { const o = N.ORDERS[G.orders.at]; return o && o.era <= G.era ? o : null; };
// How far it is. What stays with you counts as it's made; what goes off with the survey counts as it lies in the stores, for that is what they can take.
export function progress(G, N) {
  const o = orderNow(G, N); if (!o) return null; let all = true;
  for (const k in o.want) { if (!o.keep) G.orders.made[k] = Math.min(o.want[k], Math.floor(stock(G.stores, k) + 1e-6)); if ((G.orders.made[k] ?? 0) < o.want[k]) all = false; }
  return all;
}
export function made(G, N, recipe) { const o = orderNow(G, N), n = running(G); if (n) for (const k in N.RECIPES[recipe].out) n.made[k] = (n.made[k] ?? 0) + N.RECIPES[recipe].out[k]; if (o?.keep) for (const k in N.RECIPES[recipe].out) if (o.want[k]) G.orders.made[k] = (G.orders.made[k] ?? 0) + N.RECIPES[recipe].out[k]; }
// Its time is up: [evening or morning, so many days on], or { hours }: the first evening or morning at least so far away, so that it is as long for whoever begins late
function dueAt(by, t, C) {
  if (!by) return null; if (Array.isArray(by)) return whenIs(dayAt(t, C) + by[1], by[0] === 'evening' ? C.sunset : C.sunrise, C);
  const least = t + by.hours * C.day_s / 24; for (let d = dayAt(t, C); ; d++) for (const h of [C.sunrise, C.sunset]) { const w = whenIs(d, h, C); if (w >= least - 1e-6) return w; }
}
export function giveOrder(G, N, at) {                                // the next one: its text, or null when there is none
  const C = N.CLOCK, o = N.ORDERS[at]; G.orders.at = at; G.orders.made = {}; G.orders.since = G.t; G.orders.due = dueAt(o?.by, G.t, C);
  return o && o.era <= G.era ? o.text : null;
}
const THANKS = { iron: 'That is iron.', ten: 'Ten frames received.', twenty: 'Twenty more frames received.' }, REST = 'That is all the survey needs for now.';
const inCrates = (crates) => Object.entries(crates);
function thanks(g, N) {                                              // what came with it, in words
  const parts = []; if (g?.crates) for (const [k, n] of inCrates(g.crates)) parts.push(`${n === 1 ? `a ${N.MACHINES[k].name.toLowerCase()}` : `${n} ${N.MACHINES[k].name.toLowerCase()}s`} in ${n === 1 ? 'its crate' : 'their crates'}`); if (g?.store) parts.push(`${listed(g.store, N)} in the store`);
  return parts.length ? `Sent with thanks: ${parts.join(', ')}.` : '';
}
// The order is met: the survey takes what it asked for, sends its thanks, and asks for the next. -> the message
export function meetOrder(G, N) {
  const o = orderNow(G, N), C = N.CLOCK;
  if (!o.keep) for (const k in o.want) { let left = o.want[k]; for (const s of [...G.stores].sort((a, b) => (b.home ? 1 : 0) - (a.home ? 1 : 0) || a.id - b.id)) { const q = Math.min(left, s.goods[k] ?? 0); if (q > 0) { put(s.goods, k, -q); left -= q; G.spent_kg += q * N.ITEMS[k].kg; } } }
  if (o.gift?.store) gift(G, N, o.gift.store); for (const [k, n] of inCrates(o.gift?.crates ?? {})) G.crates[k] = (G.crates[k] ?? 0) + n;
  G.orders.done.push({ id: o.id, t: G.t, day: dayAt(G.t, C), met: true }); const next = giveOrder(G, N, G.orders.at + 1);
  return tell(G, C, [THANKS[o.id] ?? 'Received.', thanks(o.gift, N), next ?? REST].filter(Boolean).join(' '));
}
export function missOrder(G, N) {                                    // its time is up: what there is stays with you
  const o = orderNow(G, N), C = N.CLOCK, had = Object.keys(o.want).map((k) => `${G.orders.made[k] ?? 0} of ${o.want[k]} ${called(k, N)}s`).join(', '); G.orders.done.push({ id: o.id, t: G.t, day: dayAt(G.t, C), met: false });
  const next = giveOrder(G, N, G.orders.at + 1); return tell(G, C, [`The survey party has left. ${had} were ready.`, next ?? REST].join(' '));
}

// ---- the night: from TEST.from to TEST.to, judged by itself every morning. A strip for each machine, one value for each slot of 2.5 s ----
export const SLOT_S = 2.5, KEEP_STRIPS = 3, KEEP_NIGHTS = 40;         // 1.5 minutes of the game's clock; the older nights keep only their result
export const nightLength = (N) => (((N.TEST.to - N.TEST.from) % 24) + 24) % 24 * N.CLOCK.day_s / 24;
export const TEST_TEXT = (N) => `From ${hhmm(whenIs(1, N.TEST.from, N.CLOCK), N.CLOCK)} to ${hhmm(whenIs(1, N.TEST.to, N.CLOCK), N.CLOCK)}: iron the whole time, ${N.TEST.least ? `${leastOf(N)} made, ` : ''}and no machine in use below ${Math.round(N.TEST.speed * 100)}% speed.`;
// TEST.least: { frame: 3 }, if numbers.js has it: what the night must have made besides. Without it a workshop whose press stands idle passes in the open
const leastOf = (N) => listed(N.TEST.least, N);
export const running = (G) => { const n = G.nights[G.nights.length - 1]; return n && !n.result ? n : null; };
export function beginNight(G, N) {                                   // at the step that ends at TEST.from
  const n = { day: dayAt(G.t, N.CLOCK), from_t: G.t, to_t: G.t + nightLength(N), iron_s: 0, made: {}, strips: {}, gaps: [], result: null }; G.nights.push(n);
  G.nights.forEach((q, i) => { if (i < G.nights.length - KEEP_STRIPS && q.result) { q.strips = {}; q.gaps = []; } }); if (G.nights.length > KEEP_NIGHTS) G.nights.shift(); return n;
}
// One step of one machine. work: it had something to do; v: how fast it went
export function strip(night, m, work, dt, N) {
  const s = night.strips[m.id] ??= { name: nameOf(m, N), v: [], sum: 0, n: 0, low: null }; if (!work) return; s.sum += m.v * dt; s.n += dt;
}
export function endSlot(night, G, N) {                               // t is at the end of a slot: write its value down
  const i = Math.round((G.t - night.from_t) / SLOT_S) - 1; if (i < 0) return;
  for (const id in night.strips) {
    const s = night.strips[id]; while (s.v.length < i) s.v.push(null); const v = s.n > 0 ? Math.round(s.sum / s.n * 100) / 100 : null; s.v.push(v); s.sum = s.n = 0;
    if (v !== null && v < N.TEST.speed) { const m = G.machines.find((q) => q.id === +id), l = s.low ??= { v: 2, t: 0, why: null, temp: 0, from: G.t - SLOT_S, to: 0, n: 0 }; l.to = G.t; l.n++; if (v < l.v) { l.v = v; l.t = G.t - SLOT_S / 2; l.why = m?.why ?? null; l.temp = m?.temp ?? 0; } }
  }
}
// Was iron made in this step? why: what the bloomery was waiting for, if not
export function iron(night, G, on, why, dt) {
  if (on) { night.iron_s += dt; return; } const g = night.gaps[night.gaps.length - 1];
  if (g && g.to >= G.t - dt - 1e-6) g.to = G.t; else if (night.gaps.length < 50) night.gaps.push({ from: G.t - dt, to: G.t, why });
}
const TOO = { cold: 'too cold', hot: 'too hot' };
export function judge(night, N) {                                    // -> { pass, iron, slowest, why }
  const C = N.CLOCK, T = N.TEST, share = Math.min(1, night.iron_s / (night.to_t - night.from_t)), slow = []; let slowest = 1;
  for (const id in night.strips) { const s = night.strips[id]; for (const v of s.v) if (v !== null && v < slowest) slowest = v; if (s.low) slow.push(s); }
  const short = Object.keys(T.least ?? {}).filter((k) => !((night.made?.[k] ?? 0) >= T.least[k])), iron = share >= T.iron_share, pass = iron && slowest >= T.speed && !short.length, at = (t) => hhmm(t, C), out = [];
  if (!iron) {
    const G = night.gaps.filter((g) => g.to - g.from >= SLOT_S).sort((a, b) => (b.to - b.from) - (a.to - a.from)), g = G[0], of = g && g.from <= night.from_t + 1e-6 && g.to >= night.to_t - 1e-6 && share <= 0;
    if (of) out.push(`No iron all night${g.why ? `: ${g.why}` : ''}.`); else if (g) out.push(`No iron from ${at(g.from)} to ${at(g.to)}${g.why ? `: ${g.why}` : ''}.${G.length > 1 ? ` ${G.length - 1 === 1 ? 'One shorter gap' : `${G.length - 1} shorter gaps`} besides.` : ''}`); else out.push(`Iron for ${percent(share)} of the night.`);
  }
  slow.sort((a, b) => a.low.v - b.low.v || a.low.from - b.low.from);
  for (const s of slow.slice(0, 3)) { const l = s.low, why = TOO[l.why] ? `, ${TOO[l.why]} at ${degrees(l.temp)}` : ''; out.push(l.v <= 0 ? `${s.name}: stood still at ${at(l.t)}${why}. Slow from ${at(l.from)}.` : `${s.name}: down to ${percent(l.v)} at ${at(l.t)}${why}.`); }
  for (const k of short) out.push(`${amount(k, night.made?.[k] ?? 0, N)} made, of ${T.least[k]}.`);
  if (slow.length > 3) out.push(`${slow.length - 3} more ${slow.length === 4 ? 'was' : 'were'} slow.`);
  return { pass, iron: share, slowest, why: pass ? `Iron all night, and no machine below ${Math.round(T.speed * 100)}%.` : out.join(' ') };
}
// What the survey sends every morning, good night or bad. -> the message, or null
export function morning(G, N) { if (!N.MORNING) return null; gift(G, N, N.MORNING); return tell(G, N.CLOCK, `The morning sledge has left ${listed(N.MORNING, N)} at the station.`); }
// The morning after: the verdict into the state, and what is said about it. -> { night, text, era: the new one or null }
export function endNight(G, N) {
  const n = running(G), C = N.CLOCK; for (const id in n.strips) { delete n.strips[id].sum; delete n.strips[id].n; } n.result = judge(n, N);
  const era = n.result.pass && G.era < 2 ? 2 : null; if (era) G.era = era;
  return { night: n, era, text: `Night ${n.day}, ${hhmm(n.from_t, C)} to ${hhmm(n.to_t, C)}. ${n.result.why}${era ? ' That is the test of Era 1, and the workshop has passed it. This version ends here; the game goes on as long as you like.' : ''}` };
}

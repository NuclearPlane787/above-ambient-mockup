// A new game, a game as text, and a text as a game again: G is plain data. A bad or an old text gives null and never throws. Pure.
import * as NUMBERS from './numbers.js';
import { hourAt, dayAt } from './era1.js';

export const VERSION = 1;
const FAR = 8192, WIDE = 640;                                         // metres: from the station's store, across one building
// What stands by the station, in metres from the middle of its pad: a row across the way, facing the hut. The hut is 9 m west of the middle and
// more than 11 m from the nearest of them; east of the row 30 x 40 m of level ground are free, all of it within reach of the store.
export const YARD = { store: { i: 6, j: -2, w: 2, d: 2, h: 2, turn: 3 }, board: { i: 6, j: 3, w: 1, d: 3, h: 2.6, turn: 3 }, crates: { i: 6, j: -8, w: 2, d: 4, h: 2.2, turn: 3 }, free: { i: 9, j: -20, w: 30, d: 40 } };

const boxed = (q, x, y, z) => ({ i: x + q.i, j: y + q.j, z, turn: q.turn, w: q.w, d: q.d, h: q.h }), stands = (q, x, y, z) => ({ x: x + q.i + q.w / 2, y: y + q.j + q.d / 2, heading: q.turn * 90, ...boxed(q, x, y, z) });

// station: { x, y, z }, the middle of its pad
export function newGame(N = NUMBERS, { station, seed = 1, map = 'f', name = 'My game' } = {}) {
  const x = Math.floor(station.x), y = Math.floor(station.y), z = station.z, C = N.CLOCK, first = N.ORDERS[0];
  return {
    v: VERSION, name, map, seed, next: 2, t: 0, hour: hourAt(0, C), day: dayAt(0, C), era: 1, rate: 1,
    me: { x: station.x, y: station.y, yaw: 100, pitch: -3 },
    frames: [], pieces: [], machines: [], stores: [{ id: 1, ...boxed(YARD.store, x, y, z), home: true, name: 'Station store', goods: { ...N.START.store }, paid: null }], heaps: [], belts: [],
    crates: { ...N.START.crates }, pack: { item: null, n: 0 },
    board: stands(YARD.board, x, y, z), yard: stands(YARD.crates, x, y, z),            // where the board and the crates stand: the middle, the way they face, and the box in cells
    orders: { at: 0, made: {}, since: 0, due: null, done: [] },
    said: first ? [{ t: 0, day: 1, hour: hourAt(0, C), text: first.text, from: 'survey' }] : [], nights: [],
    heat: null, air_kg: 0, spent_kg: 0, dug_kg: 0,                   // dug: what came into the world, from a deposit or from the survey
    undo: [], gone: [],                                               // gone: what was taken down, in case it's put back
  };
}
export const save = (G, sim = null) => JSON.stringify({ ...G, heat: sim?.heat?.save?.() ?? G.heat ?? null });

// ---- reading one: every part is looked at before it's believed ----
const num = Number.isFinite, int = Number.isInteger, obj = (o) => !!o && typeof o === 'object' && !Array.isArray(o), own = Object.hasOwn, all = (a, f) => Array.isArray(a) && a.every(f), text = (s) => typeof s === 'string', box = (q) => [q.i, q.j, q.w, q.d].every(int) && q.w > 0 && q.d > 0 && num(q.z) && num(q.h) && q.h > 0;
const sound = (v) => (obj(v) ? Object.values(v).every(sound) : Array.isArray(v) ? v.every(sound) : typeof v === 'number' ? num(v) : v !== null);   // the warmth of walls and rooms: a gap in it would spread through everything
const whole = (p, N) => own(N.PIECES, p.type) && own(N.WALLS, p.mat) && /^[xyznesw]$/.test(p.dir) && [p.i, p.j, p.k, p.w, p.h].every(int) && p.w > 0 && p.h > 0 && p.w <= 64 && p.h <= 64;
export function load(raw, N = NUMBERS) { try { const G = JSON.parse(raw); return good(G, N) ? tidy(G, N) : null; } catch { return null; } }
function good(G, N) {
  const amounts = (o, of = N.ITEMS) => obj(o) && Object.keys(o).every((k) => own(of, k) && num(o[k]) && o[k] >= 0), paid = (o) => o === null || o === undefined || amounts(o), point = (p) => Array.isArray(p) && num(p[0]) && num(p[1]);
  if (!obj(G) || G.v !== VERSION || !num(G.t) || G.t < 0 || !int(G.next) || !int(G.era) || G.era < 1 || G.era > 8 || !obj(G.me) || !num(G.me.x) || !num(G.me.y)) return false;
  const frames = new Set(), ids = new Set(), fresh = (o) => obj(o) && int(o.id) && o.id < G.next && !ids.has(o.id) && !!ids.add(o.id);
  if (!all(G.frames, (f) => obj(f) && int(f.id) && num(f.z) && !!frames.add(f.id))) return false;
  if (!all(G.pieces, (p) => fresh(p) && frames.has(p.frame) && whole(p, N) && paid(p.paid)) || G.pieces.length > N.LIMIT.pieces) return false;
  if (!all(G.machines, (m) => fresh(m) && own(N.MACHINES, m.kind) && box(m) && num(m.left) && m.left >= 0 && paid(m.paid) && [m.recipe, m.doing].every((r) => r === null || (own(N.RECIPES, r) && N.RECIPES[r].at === m.kind))) || G.machines.length > N.LIMIT.machines) return false;
  if (!all(G.stores, (s) => fresh(s) && box(s) && amounts(s.goods) && paid(s.paid)) || !G.stores.length) return false;
  if (!all(G.heaps, (h) => fresh(h) && own(N.ITEMS, h.item) && num(h.x) && num(h.y) && num(h.n) && h.n >= 0)) return false;
  if (!all(G.belts, (b) => fresh(b) && obj(b.from) && own(N.ITEMS, b.from.item) && num(b.from.x) && num(b.from.y) && G.stores.some((s) => s.id === b.to) && all(b.line, point) && b.line.length > 1 && num(b.m) && paid(b.paid))) return false;
  if (!near(G)) return false;
  if (!amounts(G.crates, N.MACHINES) || !obj(G.pack) || !(G.pack.item === null || own(N.ITEMS, G.pack.item)) || !num(G.pack.n) || G.pack.n < 0) return false;
  if (!obj(G.orders) || !int(G.orders.at) || G.orders.at < 0 || !amounts(G.orders.made) || !(G.orders.due === null || num(G.orders.due)) || !Array.isArray(G.orders.done)) return false;
  if (!all(G.said, (m) => obj(m) && text(m.text) && num(m.t)) || ![G.air_kg, G.spent_kg, G.dug_kg].every((v) => num(v) && v >= 0)) return false;
  return all(G.nights, (n, i) => obj(n) && num(n.from_t) && num(n.to_t) && n.to_t > n.from_t && num(n.iron_s) && Array.isArray(n.gaps ?? []) && obj(n.strips) && Object.values(n.strips).every((s) => obj(s) && Array.isArray(s.v) && s.v.every((v) => v === null || num(v))) && (obj(n.result) || (n.result === null && i === G.nights.length - 1)));
}
// Everything where somebody could have built it: rooms are looked for in the whole box round a frame's pieces, and one of them a thousand
// kilometres off would take for ever
function near(G, pieces = G.pieces) {
  const h = G.stores[0], far = (q) => Math.abs(q.i - h.i) > FAR || Math.abs(q.j - h.j) > FAR, wide = new Map(); if ([...G.machines, ...G.stores].some((q) => far(q) || q.w > 64 || q.d > 64 || Math.abs(q.z) > FAR)) return false; if (G.frames.some((f) => Math.abs(f.z) > FAR)) return false;
  for (const p of pieces) {
    if (far(p) || Math.abs(p.k) > 128) return false; const b = wide.get(p.frame) ?? [Infinity, -Infinity, Infinity, -Infinity]; b[0] = Math.min(b[0], p.i); b[1] = Math.max(b[1], p.i); b[2] = Math.min(b[2], p.j); b[3] = Math.max(b[3], p.j); wide.set(p.frame, b); if (b[1] - b[0] > WIDE || b[3] - b[2] > WIDE) return false;
  }
  return true;
}
// Undo steps as build.js and tool.js write them. A bad one spoils the ones before it, so then they all go
function step(s, N) {
  const at = (p) => Array.isArray(p) && num(p[0]) && num(p[1]), t = obj(s) && s.thing; if (!obj(s)) return false; if (s.did === 'placed') return all(s.ids, int) && at(s.at); if (s.did === 'set') return int(s.id) && text(s.what);
  if (s.did === 'taken') return all(s.pieces, (p) => obj(p) && int(p.id) && whole(p, N) && (p.paid == null || (obj(p.paid) && Object.entries(p.paid).every(([k, n]) => own(N.ITEMS, k) && num(n) && n >= 0)))) && all(s.frames, (f) => obj(f) && int(f.id) && num(f.z)) && at(s.at);
  return s.did === 'lifted' && obj(t) && (s.what === 'belt' ? obj(t.from) && num(t.from.x) && num(t.from.y) && own(N.ITEMS, t.item ?? t.from.item) && num(t.m) && all(t.line, at) && t.line.length > 1 : box(t) && (s.what === 'store' || (s.what === 'machine' && own(N.MACHINES, t.kind))));
}
function tidy(G, N) {                                                // small things a wrong value of which does no harm: put right
  const C = N.CLOCK, yes = (v) => v === true; G.t = Math.round(G.t / C.step_s) * C.step_s; G.hour = hourAt(G.t, C); G.day = dayAt(G.t, C); G.rate = G.rate === C.fast ? C.fast : 1; G.name = text(G.name) ? G.name.slice(0, 60) : 'My game'; G.me.yaw = num(G.me.yaw) ? G.me.yaw : 0; G.me.pitch = num(G.me.pitch) ? G.me.pitch : 0;
  for (const m of G.machines) { m.on = m.on !== false; m.v = num(m.v) ? m.v : 0; m.temp = num(m.temp) ? m.temp : 0; m.burnt = num(m.burnt) ? m.burnt : 0; m.off = m.off === 'cold' || m.off === 'hot' || yes(m.off) ? m.off : false; m.slow = int(m.slow) ? m.slow : 0; m.no = int(m.no) ? m.no : 1; m.turn = int(m.turn) ? m.turn & 3 : 0; m.paid ??= null; m.why = text(m.why) ? m.why : null; }
  for (const n of G.nights) { n.gaps ??= []; if (!obj(n.made) || !Object.values(n.made).every(num)) n.made = {}; if (!n.result) for (const s of Object.values(n.strips)) { s.sum = num(s.sum) ? s.sum : 0; s.n = num(s.n) ? s.n : 0; s.low = obj(s.low) ? s.low : null; } }
  if (!G.stores.some((s) => s.home)) G.stores[0].home = true; const h = G.stores.find((s) => s.home);
  for (const [k, q] of [['board', YARD.board], ['yard', YARD.crates]]) if (!obj(G[k]) || !box(G[k]) || !num(G[k].x) || !num(G[k].y)) G[k] = stands(q, h.i - YARD.store.i, h.j - YARD.store.j, h.z); if (!all(G.undo, (s) => step(s, N)) || !near(G, [...G.pieces, ...G.undo.flatMap((s) => s.pieces ?? [])])) G.undo = []; G.gone = Array.isArray(G.gone) ? G.gone.filter((o) => obj(o) && text(o.spot) && int(o.id) && o.id < G.next && (o.recipe == null || own(N.RECIPES, o.recipe))) : []; if (!obj(G.heat) || !sound(G.heat)) G.heat = null; return G;
}

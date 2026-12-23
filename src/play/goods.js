// Goods are amounts, not things on a belt: { item: n } in each item's own units (kg, or pieces). They only ever move from one place to
// another, so the one sum at the end of this file, mass(G), stays the same for a whole game. Pure: no DOM, no three.js, no clock.
import * as NUMBERS from './numbers.js';

const NEAR0 = 1e-9;                                                  // less than this is a rounding error, not goods
export const weigh = (goods, N = NUMBERS) => { let kg = 0; for (const k in goods) kg += goods[k] * N.ITEMS[k].kg; return kg; };
export const has = (goods, need) => { for (const k in need) if ((goods[k] ?? 0) < need[k] - NEAR0) return false; return true; };
export const lacks = (goods, need) => { for (const k in need) if ((goods[k] ?? 0) < need[k] - NEAR0) return k; return null; };        // the first thing there isn't enough of
export const put = (goods, k, n) => { const v = (goods[k] ?? 0) + n; if (v > 0) goods[k] = v; else delete goods[k]; return goods; };
export const add = (goods, more, times = 1) => { for (const k in more) put(goods, k, more[k] * times); return goods; };
export const none = (goods) => { for (const k in goods) if (goods[k] > NEAR0) return false; return true; };

// ---- stores ----
export const midX = (o) => o.i + o.w / 2, midY = (o) => o.j + o.d / 2;
const gap = (s, x, y) => Math.hypot(midX(s) - x, midY(s) - y);
// The store a machine works from: the nearest one within reach, whatever is in it. Of two as near as each other, the older.
export function storeNear(stores, x, y, reach = Infinity, but = null) {
  let best = null, d = reach + NEAR0; for (const s of stores) { if (s === but) continue; const e = gap(s, x, y); if (e < d) { best = s; d = e; } }
  return best;
}
export const storesNear = (stores, x, y, reach) => stores.map((s) => [gap(s, x, y), s]).filter((q) => q[0] <= reach + NEAR0).sort((a, b) => a[0] - b[0] || a[1].id - b[1].id).map((q) => q[1]);
export const stock = (stores, item) => { let n = 0; for (const s of stores) n += s.goods[item] ?? 0; return n; };
// What a price still lacks in the stores near a place, or null when they have it all
export function missing(G, N, x, y, cost) {
  const S = storesNear(G.stores, x, y, N.STORE.reach_m); let out = null; for (const k in cost) { const n = stock(S, k); if (n < cost[k] - NEAR0) (out ??= {})[k] = { have: n, need: cost[k] }; }
  return out;
}
// All of it or nothing, from the nearest store first
export function pay(G, N, x, y, cost) {
  if (missing(G, N, x, y, cost)) return false; const S = storesNear(G.stores, x, y, N.STORE.reach_m);
  for (const k in cost) { let left = cost[k]; for (const s of S) { const q = Math.min(left, s.goods[k] ?? 0); if (q > 0) { put(s.goods, k, -q); left -= q; } if (left <= 0) break; } }
  return true;
}
// Back into the nearest store, however far: nothing is ever thrown away
export function give(G, x, y, goods, but = null) { const s = storeNear(G.stores, x, y, Infinity, but) ?? G.stores[0]; if (s) add(s.goods, goods); return s ?? null; }

// ---- digging: the only way anything new comes into the world, so it is counted ----
export function dig(G, N, item, n) { G.dug_kg += n * N.ITEMS[item].kg; return n; }
export const gift = (G, N, goods) => { G.dug_kg += weigh(goods, N); const s = G.stores.find((q) => q.home) ?? G.stores[0]; add(s.goods, goods); };   // what the survey sends comes from outside too
export function heapNear(G, item, x, y, reach, full = false) {        // full: one with something in it comes before a nearer empty one
  let best = null, d = Infinity; for (const h of G.heaps) { if (h.item !== item) continue; const e = Math.hypot(h.x - x, h.y - y); if (e > reach) continue; const k = full && !(h.n > 0) ? e + reach : e; if (k < d) { best = h; d = k; } }
  return best;
}

// ---- belts: from a heap to a store, so much a minute, until the heap is empty. -> kg moved in all ----
export function runBelts(G, N, dt, ran = null) {
  let all = 0;
  for (const b of G.belts) {
    const h = heapNear(G, b.from.item, b.from.x, b.from.y, N.BELT.ends_m, true), s = h && h.n > 0 ? G.stores.find((q) => q.id === b.to) : null; if (!s) { ran?.(b, h, 0); continue; }
    const q = Math.min(h.n, N.BELT.kg_min / 60 * dt / N.ITEMS[h.item].kg); h.n -= q; put(s.goods, h.item, q); all += q; ran?.(b, h, q);
  }
  return all;
}

// Every kilogram there is, less what was dug or sent: it never changes. A crate counts as nothing, and so does the machine out of it.
export function mass(G, N = NUMBERS) {
  let kg = G.air_kg + G.spent_kg - G.dug_kg; if (G.pack.item) kg += G.pack.n * N.ITEMS[G.pack.item].kg;
  for (const s of G.stores) kg += weigh(s.goods, N) + (s.paid ? weigh(s.paid, N) : 0); for (const h of G.heaps) kg += h.n * N.ITEMS[h.item].kg;
  for (const m of G.machines) kg += (m.paid ? weigh(m.paid, N) : 0) + (m.doing ? weigh(N.RECIPES[m.doing].in, N) : 0);
  for (const p of G.pieces) kg += p.paid ? weigh(p.paid, N) : 0; for (const b of G.belts) kg += b.paid ? weigh(b.paid, N) : 0;
  return kg;
}

// ---- words ----
const MINUS = '−';
export const degrees = (v, plus = false) => { const n = Math.round(v); return `${n < 0 ? MINUS : plus && n > 0 ? '+' : ''}${Math.abs(n)} °C`; };
const tidy = (v) => (Math.abs(v) >= 1000 ? String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ',') : String(v >= 10 || Number.isInteger(v) ? Math.round(v) : Math.round(v * 10) / 10));
export const called = (item, N = NUMBERS) => (N.ITEMS[item]?.name ?? item).toLowerCase();
// '240 kg timber', '3 iron bars'
export function amount(item, n, N = NUMBERS) { const I = N.ITEMS[item], name = called(item, N); if (!I?.count) return `${tidy(n)} kg ${name}`; const c = Math.floor(n + 1e-6); return `${tidy(c)} ${c === 1 || /(wire|copper)$/.test(name) ? name : `${name}s`}`; }
export const listed = (goods, N = NUMBERS, most = 99) => { const all = Object.keys(goods).filter((k) => goods[k] > 0.005).map((k) => amount(k, goods[k], N)); return all.length > most ? `${all.slice(0, most).join(', ')} and ${all.length - most} more` : all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`; };

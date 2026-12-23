// "Where am I?": a random place to be set down at, and how near the guess came, kept by region. No DOM: the same seed gives
// the same place in Node, so a set of fixed places can be tried again after the map has changed.
import { HALF_M } from '../constants.js';
import { dist, inPolygon, nearestOnLine, siteDistance } from '../geometry.js';
import { hash } from '../gen/noise.js';

export const CLOSE_M = 1000, KEEP_GUESSES = 600, FORMATIONS = 'formations';   // FORMATIONS: the mark (`set`) on results from v0.3.0 on, when the world had formations to steer by; v0.2.0's have none
const EDGE_M = 80, SITE_M = 30, ROOM_M = 10;                         // from the map's edge; from a site; ground to stand and turn on

function area(poly) { let s = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]; return Math.abs(s) / 2; }
const outlined = (L) => (L.regions ?? []).filter((r) => r.polygon?.length > 2);
// The region a place is in: the smallest that holds it (a tableland lies inside the country round it), else the nearest
export function regionAt(L, x, y) {
  let best = null, size = Infinity, near = Infinity;
  for (const r of outlined(L)) if (inPolygon(r.polygon, x, y)) { const a = area(r.polygon); if (a < size) { size = a; best = r; } }
  if (!best) for (const r of outlined(L)) { const d = nearestOnLine(r.polygon, x, y, true).d; if (d < near) { near = d; best = r; } }
  return best;
}
// Everywhere you can walk to from a place, by the planner's rule (land.ground) on its own 4 m squares, in small helpings:
// work(ms) returns true when it is done, has(x, y) finishes it if it has to.
export function reachFrom(land, x0, y0) {
  const step = land.step, n = land.n - 1, seen = new Uint8Array(n * n); let stack = new Int32Array(1 << 16), top = 0, done = false;   // seen: 1 yes, 2 no
  const cell = (v) => Math.min(n - 1, Math.max(0, Math.floor(v / step)));
  function look(c, r) {
    if (c < 0 || r < 0 || c >= n || r >= n) return; const i = r * n + c; if (seen[i]) return;
    if (land.ground((c + 0.5) * step - HALF_M, HALF_M - (r + 0.5) * step) !== 0) { seen[i] = 2; return; }
    seen[i] = 1; if (top === stack.length) { const s = new Int32Array(top * 2); s.set(stack); stack = s; } stack[top++] = i;
  }
  const c0 = cell(x0 + HALF_M), r0 = cell(HALF_M - y0);
  for (let k = 0; k < 40 && !top; k++) for (let a = -k; a <= k; a++) { look(c0 + a, r0 - k); look(c0 + a, r0 + k); look(c0 - k, r0 + a); look(c0 + k, r0 + a); }   // the nearest ground that will hold you
  function work(ms = Infinity) {
    if (done) return true; const until = ms === Infinity ? 0 : performance.now() + ms;
    for (let k = 0; top; k++) { if (until && !(k & 255) && performance.now() > until) return false; const i = stack[--top], c = i % n, r = (i - c) / n; look(c - 1, r); look(c + 1, r); look(c, r - 1); look(c, r + 1); }
    stack = null; return done = true;
  }
  return { work, get done() { return done; }, has(x, y) { work(); return Math.abs(x) < HALF_M && Math.abs(y) < HALF_M && seen[cell(HALF_M - y) * n + cell(x + HALF_M)] === 1; } };
}
// Dry ground that holds you, with room round it, not on a site
export function standable(land, x, y, reachable = null) {
  if (Math.abs(x) > HALF_M - EDGE_M || Math.abs(y) > HALF_M - EDGE_M || land.ground(x, y) !== 0 || land.water(x, y)) return false;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((a || b) && land.ground(x + a * ROOM_M, y + b * ROOM_M) !== 0) return false;
  for (const s of land.L.sites ?? []) if (siteDistance(s, x, y) < SITE_M) return false;
  return !reachable || !!reachable(x, y);
}
// The nearest ground to a point that can be walked on (a lake's shore, a summit's shoulder), or null within `far` metres
export function standNear(land, x, y, far = 1500, reachable = null) {
  const ok = (a, b) => land.ground(a, b) === 0 && (!reachable || reachable(a, b)); if (ok(x, y)) return { x, y };
  for (let r = 4; r <= far; r += r < 60 ? 4 : 12) {
    let best = null; const k = Math.ceil(2 * Math.PI * r / (r < 60 ? 5 : 14));
    for (let i = 0; i < k && !best; i++) { const a = i / k * 2 * Math.PI, X = x + Math.sin(a) * r, Y = y + Math.cos(a) * r; if (ok(X, Y)) best = { x: X, y: Y }; }
    if (best) return best;
  }
  return null;
}
// A random place for a seed: the regions seen least so far first, so they all get their turn. { x, y, yaw, region } or null
export function pickPlace(land, seed, { results = [], reachable = null } = {}) {
  let k = 0; const roll = () => hash(++k, seed | 0, 4177), seen = new Map(); for (const g of results) seen.set(g.region, (seen.get(g.region) ?? 0) + 1);
  const order = outlined(land.L).map((r) => ({ r, n: seen.get(r.id) ?? 0, d: roll() })).sort((a, b) => a.n - b.n || a.d - b.d);
  for (const { r } of order) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of r.polygon) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 = Math.max(x0, -HALF_M); y0 = Math.max(y0, -HALF_M); x1 = Math.min(x1, HALF_M); y1 = Math.min(y1, HALF_M);
    for (let i = 0; i < 500; i++) { const x = x0 + roll() * (x1 - x0), y = y0 + roll() * (y1 - y0); if (inPolygon(r.polygon, x, y) && regionAt(land.L, x, y) === r && standable(land, x, y, reachable)) return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, yaw: Math.floor(roll() * 360), region: r.id }; }
  }
  return null;
}
// A fixed set of places, spread over the regions: to try the same ones again after the map has changed
export function pickPlaces(land, count, seed = 1, reachable = null) { const out = []; for (let i = 0; i < count; i++) { const p = pickPlace(land, seed * 1000 + i, { results: out, reachable }); if (p) out.push(p); } return out; }
// One result. region: where you were set down (what the spread over the regions counts); x, y: where you stood when you pointed.
export const judge = (region, place, guess, seconds, when = Date.now()) => ({ region, x: Math.round(place.x), y: Math.round(place.y), gx: Math.round(guess.x), gy: Math.round(guess.y), m: Math.round(dist(place.x, place.y, guess.x, guess.y)), s: Math.round(seconds), when });
export function median(list) { if (!list.length) return null; const s = [...list].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; }
const sums = (list) => ({ n: list.length, median_m: median(list.map((g) => g.m)), close: list.length ? list.filter((g) => g.m <= CLOSE_M).length / list.length : null });
// How it went: { all, rows }, a row for each region with results: how many, the median error, the share within 1 km, and
// which other region it was most often taken for
export function byRegion(results, L) {
  const rows = [];
  for (const r of L.regions ?? []) {
    const mine = results.filter((g) => g.region === r.id); if (!mine.length) continue; const wrong = new Map();
    for (const g of mine) if (g.m > CLOSE_M) { const o = regionAt(L, g.gx, g.gy); if (o && o !== r) wrong.set(o, (wrong.get(o) ?? 0) + 1); }
    const top = [...wrong].sort((a, b) => b[1] - a[1])[0]; rows.push({ id: r.id, name: r.name ?? r.id, ...sums(mine), taken_for: top ? top[0].name ?? top[0].id : null });
  }
  return { all: sums(results), rows };
}
// v0.2.0's results beside those with the formations, so you see whether you got better: a row for each region with either, and one for all
export function sideBySide(results, L) {
  const [was, now] = [results.filter((g) => g.set !== FORMATIONS), results.filter((g) => g.set === FORMATIONS)].map((l) => byRegion(l, L)), of = (t, id) => t.rows.find((r) => r.id === id) ?? null;
  return { was: was.all, now: now.all, rows: (L.regions ?? []).map((r) => ({ id: r.id, name: r.name ?? r.id, was: of(was, r.id), now: of(now, r.id) })).filter((r) => r.was || r.now) };
}

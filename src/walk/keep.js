// What survives a reload: where you stood and looked, the hour and the weather ('walk'), and the trips, the guesses and the
// way so far ('walk-log'). Saved data can be old or broken: everything is read back piece by piece, and a bad piece is left out.
import * as files from '../ui/saves.js';
import { KEEP, thin } from './trips.js';
import { KEEP_GUESSES, FORMATIONS } from './guess.js';

export const WALK = 'walk', LOG = 'walk-log', EVERY_S = 3, LOG_S = 30, TRAIL_POINTS = 3000, OTHERS = 6;   // the last 30 km, a point every 10 m; what is kept for so many other maps
const num = Number.isFinite, obj = (o) => o && typeof o === 'object' && !Array.isArray(o) ? o : {}, list = (a) => Array.isArray(a) ? a : [], hundredth = (v) => Math.round(v * 100) / 100;
const turn = (deg) => ((deg % 360) + 360) % 360, text = (s, most = 80) => typeof s === 'string' && s ? s.slice(0, most) : null, least0 = (v) => num(v) && v > 0 ? v : 0;
const point = (p) => Array.isArray(p) && num(p[0]) && num(p[1]) ? [p[0], p[1]] : null;

// A place worth coming back to: on the map, and not under water
export const goodPlace = (land, p) => num(p?.x) && num(p?.y) && land.inside(p.x, p.y, 4) && land.ground(p.x, p.y) !== 3 && land.ground(p.x, p.y) !== 2;
// What was kept for other maps stays beside this one's, the latest last
function others(raw, map, id, pick) { const o = obj(raw), all = { ...obj(o.others) }; if (typeof map === 'string' && map !== id) { delete all[map]; all[map] = pick(o); } delete all[id]; return Object.fromEntries(Object.entries(all).slice(-OTHERS)); }
export function readWalk(raw, land) {
  const o = obj(raw), id = land.L.id ?? null, p = (o.map ?? null) === id ? o : obj(obj(o.others)[id]), here = goodPlace(land, p);
  return {
    place: here ? { x: p.x, y: p.y, yaw: num(p.yaw) ? turn(p.yaw) : 0, pitch: num(p.pitch) ? Math.max(-89, Math.min(89, p.pitch)) : 0 } : null,
    hour: num(o.hour) && o.hour >= 0 && o.hour <= 24 ? o.hour % 24 : null, days: Math.floor(least0(o.days)), weather: text(o.weather, 20), keys: o.keys === true, line: o.line === true,
  };
}
const spot = (o) => { const n = text(obj(o).name); return n && num(o.x) && num(o.y) ? { name: n, x: o.x, y: o.y } : null; };
export function readTrip(raw) {
  const o = obj(raw), from = spot(o.from), to = spot(o.to), p = obj(o.plan); if (!from || !to || !num(o.when) || !num(o.m) || !num(o.s)) return null;
  const out = { map: text(o.map), from, to, when: o.when, end: o.end === 'arrived' ? 'arrived' : 'given up', plan: num(p.m) && num(p.walk_s) && num(p.sprint_s) ? { m: p.m, walk_s: p.walk_s, sprint_s: p.sprint_s } : null, way: list(o.way).map(point) }, line = list(o.line).map(point).filter(Boolean); if (line.length > 1) out.line = line;
  for (const k of ['m', 's', 'still_s', 'sprint_m', 'up_m', 'ride_m', 'ride_s', 'rides', 'jumps', 'straight_m', 'left_m']) out[k] = least0(o[k]);
  return out;
}
// A trip that was still going when the page went away: the same fields, and where it had come to
export function readNow(raw) { const r = readTrip(raw), a = obj(obj(raw).at); return r && num(a.x) && num(a.y) && num(a.z) ? { ...r, end: null, line: null, at: { x: a.x, y: a.y, z: a.z, riding: false } } : null; }
export function readGuess(raw) { const o = obj(raw); return text(o.region) && [o.x, o.y, o.gx, o.gy, o.m, o.s].every(num) && o.m >= 0 ? { map: text(o.map), region: o.region, x: o.x, y: o.y, gx: o.gx, gy: o.gy, m: o.m, s: least0(o.s), when: least0(o.when), ...(o.set === FORMATIONS && { set: FORMATIONS }) } : null; }   // set: with the formations; v0.2.0's results have none and stay as they are
export function readLog(raw, id) {
  const o = obj(raw), t = obj(o.trail), same = (t.map ?? null) === (id ?? null), kept = obj(obj(o.others)[id]); let now = readNow(o.now); if (now?.map !== id) now = readNow(kept.now);
  return { now: now?.map === id ? now : null, trips: list(o.trips).map(readTrip).filter(Boolean).slice(0, KEEP), guesses: list(o.guesses).map(readGuess).filter(Boolean).slice(-KEEP_GUESSES), trail: list(same ? t.way : kept.way).map(point).slice(-TRAIL_POINTS) };
}

// store: { get(key), set(key, value) }, or null for the planner's own helper (the app's files, else this browser's storage)
export function createKeep(store, land) {
  const from = store ?? files, id = land.L.id ?? null, last = {};
  const get = (key) => { try { return from.get(key); } catch (e) { console.warn(`walk: reading ${key}: ${e.message}`); return null; } };
  function set(key, value) {                                         // nothing is written twice
    const now = JSON.stringify(value); if (last[key] === now) return true;
    try { if (from.set(key, value) === false) return false; last[key] = now; return true; } catch (e) { console.warn(`walk: saving ${key}: ${e.message}`); return false; }
  }
  const raw = [get(WALK), get(LOG)], walk = readWalk(raw[0], land), log = readLog(raw[1], id);
  const places = others(raw[0], obj(raw[0]).map, id, ({ x, y, yaw, pitch }) => ({ x, y, yaw, pitch })), ways = others(raw[1], obj(obj(raw[1]).trail).map, id, (o) => ({ now: o.now, way: thin(list(o.trail.way), 300) }));
  return {
    walk, log,
    stand(s) { if (goodPlace(land, s)) walk.place = { x: hundredth(s.x), y: hundredth(s.y), yaw: Math.round(turn(s.yaw) * 10) / 10, pitch: Math.round(s.pitch * 10) / 10 }; },   // otherwise the last good place stays
    saveWalk() { const { place, hour, days, weather, keys, line } = walk; return set(WALK, { v: 1, map: id, ...place, hour: num(hour) ? hundredth(hour) : undefined, days, weather, keys, line, others: places }); },
    saveLog() { const { line, record, asking, ...now } = log.now ?? {}; return set(LOG, { v: 1, now: log.now ? now : undefined, trips: log.trips, guesses: log.guesses, trail: { map: id, way: log.trail }, others: ways }); },
  };
}

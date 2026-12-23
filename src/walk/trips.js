// A trip: a walk to a place, measured while it is walked, to hold against what the planner said. Sums only: no DOM, no land.
import { SPEEDS_M_S } from '../constants.js';
import { dist } from '../geometry.js';

export const NEAR_M = 25, POINT_M = 10, KEEP = 40, WAY_POINTS = 120;  // arrived within; a point of the way every; trips in the log; points kept of each
const QUICK = (SPEEDS_M_S.walk + SPEEDS_M_S.sprint) / 2, tenth = (v) => Math.round(v * 10) / 10, num = Number.isFinite;
const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const bearing = (ax, ay, bx, by) => (Math.atan2(bx - ax, by - ay) * 180 / Math.PI + 360) % 360;   // compass degrees from a to b
export const compass = (deg) => WINDS[Math.round((((deg % 360) + 360) % 360) / 45) % 8], initials = (deg) => compass(deg).split('-').map((w) => w[0].toUpperCase()).join('');   // north-west; NW

// here: { x, y, z, riding }, z = the ground without its small bumps, as the planner measures it. The plan comes later: planOf().
export function startTrip(here, to, from = 'A place', when = Date.now()) {
  return { from: { name: from, x: here.x, y: here.y }, to: { name: to.name, x: to.x, y: to.y }, when, straight_m: dist(here.x, here.y, to.x, to.y), plan: null, end: null,
    way: [[Math.round(here.x), Math.round(here.y)]], m: 0, s: 0, still_s: 0, sprint_m: 0, up_m: 0, ride_m: 0, ride_s: 0, rides: here.riding ? 1 : 0, jumps: 0, at: { x: here.x, y: here.y, z: here.z, riding: !!here.riding } };
}
const put = (t, p) => { const a = t.at; a.x = p.x; a.y = p.y; a.z = p.z; a.riding = !!p.riding; };
// The place jumped (a teleport): marked, not walked. null in the way is a gap.
export function jumpTrip(t, p) { if (t.end) return; t.jumps++; t.way.push(null, [Math.round(p.x), Math.round(p.y)]); put(t, p); }
// One frame: p = { x, y, z, speed, riding, dt }. True when you have arrived. Rides are counted apart: they aren't walking.
export function stepTrip(t, p) {
  if (t.end) return false;
  const a = t.at, d = dist(a.x, a.y, p.x, p.y), riding = !!p.riding;
  if (riding || a.riding) { if (riding && !a.riding) t.rides++; t.ride_m += d; t.ride_s += p.dt; }
  else if (d > 3 + 25 * p.dt) { jumpTrip(t, p); return false; }                 // nobody walks that fast: it was a jump
  else {
    const up = p.z - a.z, m = Math.sqrt(d * d + up * up); t.m += m; t.s += p.dt; if (up > 0) t.up_m += up;
    if (p.speed > QUICK) t.sprint_m += m; else if (!(p.speed > 0.3)) t.still_s += p.dt;
  }
  put(t, p); const w = t.way[t.way.length - 1]; if (dist(w[0], w[1], p.x, p.y) >= POINT_M) t.way.push([Math.round(p.x), Math.round(p.y)]);
  return !riding && dist(p.x, p.y, t.to.x, t.to.y) <= NEAR_M;
}
// Fewer points of a way, its ends, its gaps and their edges kept
export function thin(way, most = WAY_POINTS) {
  if (way.length <= most) return way.slice(); const every = Math.ceil(way.length / most);
  return way.filter((p, i) => i % every === 0 || i === way.length - 1 || !p || !way[i - 1] || !way[i + 1]);
}
export function endTrip(t, end = 'arrived') {                       // what the log keeps
  t.end = end; const spot = (o) => ({ name: o.name, x: Math.round(o.x), y: Math.round(o.y) });
  return { from: spot(t.from), to: spot(t.to), when: t.when, end, straight_m: Math.round(t.straight_m), left_m: Math.round(dist(t.at.x, t.at.y, t.to.x, t.to.y)), plan: t.plan,
    m: tenth(t.m), s: tenth(t.s), still_s: tenth(t.still_s), sprint_m: tenth(t.sprint_m), up_m: tenth(t.up_m), ride_m: tenth(t.ride_m), ride_s: tenth(t.ride_s), rides: t.rides, jumps: t.jumps, way: thin(t.way) };
}
// The planner's answer to measure(), or null when there is no way on foot
export function planOf(a) {
  const m = a?.walk_m, walk = a?.transports?.walk?.time_s, sprint = a?.transports?.sprint?.time_s;
  return num(m) && m >= 0 && num(walk) ? { m: tenth(m), walk_s: tenth(walk), sprint_s: tenth(num(sprint) ? sprint : m / SPEEDS_M_S.sprint) } : null;
}
export const sprinted = (t) => t.m > 0 ? Math.min(1, t.sprint_m / t.m) : 0;     // the share of the walk that was run
// How long the planner's way takes with as much sprinting as you did: what your own time is fairly held against
export const plannedTime = (t) => { if (!t.plan) return null; const q = sprinted(t); return t.plan.walk_s * (1 - q) + t.plan.sprint_s * q; };
// Yours over the planner's, 1 = the same, as far as you went: you arrive 25 m early. Only for a trip all on foot; else null.
export function versus(t) {
  const part = t.plan?.m > 0 ? 1 - (t.left_m ?? 0) / t.plan.m : 0; if (part <= 0 || t.end !== 'arrived' || t.rides || t.jumps) return null;
  return { m: t.m / (t.plan.m * part), s: (t.s - t.still_s) / (plannedTime(t) * part) };
}
export const addTrip = (log, record) => [record, ...log].slice(0, KEEP);         // newest first

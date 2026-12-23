// The rides: where a cabin, a train and an aircraft go along the drawn routes, at their real speeds. Pure (no DOM, no
// three.js), so the tests ride exactly what the player rides, and blocks.js draws its tracks and ropes from the same lines.
//
// A ride: { id, name, kind, ends: [a, b], length_m, speed, time_s, at(s, back, out), pose(s, back, out), travelled(t) }.
// s is metres along the ride's own path in space, from the end it starts at; back = from ends[1] to ends[0].
// at() gives { x, y, z, heading, pitch, roll }: z the floor under the rider's feet, degrees, up and to the right positive.
// pose() is the same past both ends, for the rest of a train. An end: { x, y, z, name, board, stand: { x, y } }.
import { SPEEDS_M_S, HALF_M } from '../constants.js';
import { dist, nearestOnLine, siteFrame, siteDistance } from '../geometry.js';

export const RAIL = { gauge: 1.435, bed: 0.22, top: 0.44, floor: 1.0, lead: 18 };   // m above the profile's height: ballast, rail head; the car floor above the rail head; track past the ends
export const ROPE = { drop: 4, gap: 2.7, station: 8.8, clear: 22, sag: 1100, span: 190, tall: 56 };   // floor below the rope, rope to the middle line, rope over a station's ground, over open country, span * span / 8 / sag, longest span if the land allows, the tallest pylon that only shortens a span
export const AIR = { floor: 1.15, roll: 420, before: 1490, grade: 0.11, clear: 120, room: 160 };   // m: floor over the tyres; run on the ground, start before the runway's end; climb; least height over ground, height aimed for
const JOIN_M = 20, STEEL_M = 260, R2D = 180 / Math.PI;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, ease = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const surface = (land, x, y) => { const w = land.water(x, y); return w ? Math.max(w.level, land.base(x, y)) : land.base(x, y); };

// ---- what stands where ----
export const LARGE_M = 200;                                          // a site this large gets a hall and a chimney
// What a hall takes up, in its own metres, along it (u) and to its right (v): itself, its platform, the chimney with its duct; and what lies in its yard
export const HALL = [[-30.2, 30.2, -15.2, 15.2], [-16.6, 11.4, 15, 19.9], [-43.7, -30, -12.7, -7.3]], PATH_M = 3;
export const YARD = { u0: -52, u1: 45, v0: -24, v1: 34, things: [['tank', -41.4, -35.4, 0.6, 6.6, 7.4], ['planks', 15.5, 21.5, 17.4, 19.4, 1.5], ['pipes', -28, -21, 17.4, 19.6, 1.3], ['crates', 24.6, 28.8, 17.6, 20.6, 2.4], ['drums', 31.6, 33.4, -13.4, -10.2, 0.9], ['planks', 33.6, 35.4, 17, 23, 1.0], ['shed', -28.5, -23.5, -21.6, -18.2, 2.9]] };
// A place and a heading as a frame: from its own metres to the map's, and back
export const ownFrame = (p) => { const a = p.heading / R2D, s = Math.sin(a), c = Math.cos(a); return { to: (u, v) => [p.x + s * u + c * v, p.y + c * u - s * v], from: (x, y) => [(x - p.x) * s + (y - p.y) * c, (x - p.x) * c - (y - p.y) * s] }; };
// Metres from a line to the nearest of some boxes that belong to p, up to `most`
export function lineGap(line, p, boxes, most = 60) {
  const f = ownFrame(p); let best = most; if (nearestOnLine(line, p.x, p.y).d > most + 60) return best;
  for (let i = 0; i + 1 < line.length; i++) { const a = f.from(line[i][0], line[i][1]), b = f.from(line[i + 1][0], line[i + 1][1]), n = Math.max(1, Math.ceil(dist(...a, ...b))); if (Math.min(Math.abs(a[0]), Math.abs(b[0])) > most + 60 + n || Math.min(Math.abs(a[1]), Math.abs(b[1])) > most + 60 + n) continue; for (let k = 0; k <= n; k++) { const u = a[0] + (b[0] - a[0]) * k / n, v = a[1] + (b[1] - a[1]) * k / n; for (const [u0, u1, v0, v1] of boxes) { const du = Math.max(u0 - u, 0, u - u1), dv = Math.max(v0 - v, 0, v - v1), d = Math.sqrt(du * du + dv * dv); if (d < best) best = d; } } }
  return best;
}
const pathsOf = (land) => (land.L?.trails ?? []).map((t) => t.points).filter((l) => l?.length > 1);
// Where the trail from the station comes in at a site: back(d) is the place d metres before that, along the trail. A trail that cuts a corner of the
// site comes in where it first crosses the outline (on the airfield it runs along inside for a while: there its end counts). null where none does
const cameBy = new WeakMap();
export function arrivalOf(site, land) {
  let all = cameBy.get(land); if (!all) cameBy.set(land, all = new Map()); if (all.has(site.id)) return all.get(site.id);
  const T = (land.L?.trails ?? []).filter((t) => t.points?.length > 1 && siteDistance(site, ...t.points[t.points.length - 1]) < 20), t = T.find((q) => q.id === `to_${site.id}`) ?? T[0]; let out = null;
  if (t && site.id !== 'station') { const P = t.points, f = siteFrame(site), out_ = (i, u) => siteDistance(site, P[i - 1][0] + (P[i][0] - P[i - 1][0]) * u, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * u, f); let past = 0;
    if (site.id !== 'runway') for (let i = 1; i < P.length && !past; i++) { const n = Math.ceil(dist(...P[i], ...P[i - 1])); for (let k = 0; k <= n; k++) if (out_(i, k / n) === 0) { past = dist(...P[i], ...P[i - 1]) * (1 - k / n); for (let j = i + 1; j < P.length; j++) past += dist(...P[j], ...P[j - 1]); break; } } if (past < 40) past = 0;
    const back = (d) => { d += past; let i = P.length - 1; for (; i > 0; i--) { const l = dist(...P[i], ...P[i - 1]); if (d <= l) break; d -= l; } if (d < 0) d = 0; if (!i) return P[0].slice(0, 2); const l = dist(...P[i], ...P[i - 1]) || 1, u = d / l; return [0, 1].map((k) => P[i][k] + (P[i - 1][k] - P[i][k]) * u); }; out = { trail: t, width: t.width_m ?? 1, back }; }
  all.set(site.id, out); return out;
}
// A gate stands across that trail, a few steps before its end, so that no other path starts between its posts. It looks at whoever arrives.
// -> { x, y, heading (the way in), half (from the middle to the inner side of a post) }, or null
export const GATE = { half: 3.4, foot: 0.42, clear: 1.6, high: 5.3 };
export function gatePlace(site, land, routes) {
  const a = arrivalOf(site, land); if (!a) return null; const trails = (land.L.trails ?? []).filter((t) => t.points?.length > 1), lines = routes.filter((r) => r.kind !== 'air').map((r) => r.line); let best = null;
  for (const d of [3, 5, 7, 9, 12, 15]) {
    const [x, y] = a.back(d), p = a.back(d + 4), q = a.back(d - 3), way = Math.atan2(q[0] - p[0], q[1] - p[1]) * R2D, z = land.base(x, y);
    for (const turn of [0, 6, -6, 12, -12, 20, -20, 30, -30]) {
      const h = (way + turn + 360) % 360, c = Math.cos(h / R2D), s = Math.sin(h / R2D), v = GATE.half + GATE.foot, feet = [-1, 1].map((k) => [x + c * v * k, y - s * v * k]);
      const free = Math.min(...feet.flatMap((f) => trails.map((t) => nearestOnLine(t.points, ...f).d - (t.width_m ?? 1) / 2 - GATE.foot * 1.42))); if (free < GATE.clear) continue;
      if (feet.some((f) => Math.abs(land.base(...f) - z) > 0.9 || land.water(...f) || land.ground(...f) || lines.some((l) => nearestOnLine(l, ...f).d < 7))) continue;
      const cost = d + Math.abs(turn) * 0.4; if (!best || cost < best.cost) best = { cost, x, y, heading: h, half: GATE.half };
    }
  }
  return best;
}
// The side of its middle on which a site's hall stands, east and north in m: chosen by eye, so that whoever comes in by the gate and
// walks on has it in view all the way. A site that isn't here gets the side with the most room.
const HALL_AT = { steelworks: [0, -72], west_flat: [-72, 0], works_east: [72, 0], power_north: [0, 72], power_east: [72, 0], refinery: [0, 72] };
// Where a large site's hall goes: to one side of the middle, clear of every route and of the trodden paths. -> { x, y, heading } (heading: the hall's long side)
export function hallPlace(site, routes, land, paths = pathsOf(land)) {
  const f = siteFrame(site), h = Math.atan2(f.ux, f.uy) * R2D, strip = f.hl > 600, spots = [];   // on an airfield: beside the strip
  const lines = routes.filter((r) => r.kind !== 'air').map((r) => r.line), clear = (x, y) => Math.min(400, ...lines.map((l) => nearestOnLine(l, x, y).d));
  const add = (u, v, turn) => { const x = site.x + f.ux * u + f.vx * v, y = site.y + f.uy * u + f.vy * v; spots.push({ x, y, u, v, heading: (h + turn + 360) % 360, d: Math.min(clear(x, y), 90) - (Math.abs(land.base(x, y) - (site.z ?? land.base(site.x, site.y))) > 1 ? 500 : 0) }); };
  if (strip) { for (const u of [-250, 250, -600, 600]) for (const v of [1, -1]) add(u, v * (f.hw - 42), 0); }
  else { const k = Math.min(1, f.hw / 150), at = HALL_AT[site.id]; if (at && f.hw >= 150) { add(...at, at[0] ? 90 : 0); if (spots[0].d < 60) spots.length = 0; } if (!spots.length) for (const s of [1, -1]) { add(0, s * (f.hw - 22 - 18 * k), 0); add(s * (f.hl - 22 - 18 * k), 0, 90); } }
  for (const p of spots) { const a = p.heading / R2D; if ((site.x - p.x) * Math.cos(a) - (site.y - p.y) * Math.sin(a) < 0) p.heading = (p.heading + 180) % 360; }   // the platform looks at the site's middle
  const p = spots.sort((a, b) => b.d - a.d)[0], near = paths.filter((l) => nearestOnLine(l, site.x, site.y).d < f.hl + f.hw + 60), gap = (q) => Math.min(60, ...near.map((l) => lineGap(l, q, HALL))); if (gap(p) >= PATH_M) return p;
  // a path goes where it would stand: it moves aside, as little as will do, on the same level ground and no nearer to a railway
  const level = (q) => { const o = ownFrame(q); return HALL.every(([u0, u1, v0, v1]) => [[u0, v0], [u0, v1], [u1, v0], [u1, v1]].every(([u, v]) => siteDistance(site, ...o.to(u, v), f) <= 0)); }, room = Math.min(60, clear(p.x, p.y));
  for (let d = 4; d <= 140; d += 4) { let best = null, most = PATH_M; for (let k = 0; k < 24; k++) { const a = k * 15 / R2D, q = { ...p, x: p.x + Math.sin(a) * d, y: p.y + Math.cos(a) * d }; if (clear(q.x, q.y) < room || !level(q)) continue; const g = gap(q); if (g >= most) { most = g; best = q; } } if (best) return best; }
  return spots.find((q) => gap(q) >= PATH_M) ?? p;
}
// What lies in a hall's yard: everything that has room there, off the paths, the railways and the ropeways. -> [{ kind, u0, u1, v0, v1, h }]
export function yardThings(p, routes, land, paths = pathsOf(land)) {
  const f = ownFrame(p), z = land.base(p.x, p.y), lines = [...paths.map((l) => [l, 1.4]), ...routes.filter((r) => r.kind !== 'air').map((r) => [r.line, 7])];
  return YARD.things.map(([kind, u0, u1, v0, v1, h]) => ({ kind, u0, u1, v0, v1, h })).filter((q) => [[q.u0, q.v0], [q.u1, q.v0], [q.u0, q.v1], [q.u1, q.v1]].every(([u, v]) => { const [x, y] = f.to(u, v); return Math.abs(land.base(x, y) - z) < 0.3 && !land.water(x, y); }) && lines.every(([l, m]) => lineGap(l, p, [[q.u0, q.u1, q.v0, q.v1]]) > m));
}
// A drive to a gate: straight out from a, then in one bend into line with the gate
function bend(a, out, gate) {
  const g = [Math.sin(gate.heading / R2D), Math.cos(gate.heading / R2D)], b = [gate.x, gate.y], d = dist(...a, ...b), r = Math.min(60, d * 0.4), q = Math.min(45, d * 0.3), n = Math.max(6, Math.ceil(d / 2.5)), c = [a[0] + out[0] * r, a[1] + out[1] * r], e = [b[0] + g[0] * q, b[1] + g[1] * q], pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, s = 1 - t; pts.push([0, 1].map((k) => s * s * s * a[k] + 3 * s * s * t * c[k] + 3 * s * t * t * e[k] + t * t * t * b[k])); } return pts;
}
// The worn track from a hall to the site's gate (gate: gatePlace()), or else to the nearest path or railway: it leaves by the doors or from the platform,
// whichever looks that way. -> points, or null
export function yardTrack(p, routes, land, paths = pathsOf(land), gate = null) {
  if (gate) {                                                        // the drive: straight out of the door, and in line with the gate at the other end
    const f = ownFrame(p), b = [gate.x, gate.y]; let way = null;
    for (const [u, v, du, dv] of [[32, 0, 1, 0], [-3, 21, 0, 1], [14, 19, 0, 1]]) { const a = f.to(u, v), o = f.to(u + du, v + dv), out = [o[0] - a[0], o[1] - a[1]], d = dist(...a, ...b), cos = ((b[0] - a[0]) * out[0] + (b[1] - a[1]) * out[1]) / (d || 1), cost = d + 90 * (1 - cos); if (d > 20 && d < 420 && cos > -0.2 && (!way || cost < way.cost)) way = { cost, a, out, d }; }
    if (way) return bend(way.a, way.out, gate);
  }
  const f = ownFrame(p), ends = [...paths.map((l) => [l, 0]), ...routes.filter((r) => r.kind === 'rail').map((r) => [r.line, 5])]; let best = null;
  for (const [u, v, du, dv] of [[32, 0, 1, 0], [-3, 21, 0, 1], [14, 19, 0, 1]]) { const [x, y] = f.to(u, v), [ax, ay] = f.to(u + du, v + dv); for (const [l, off] of ends) { const q = nearestOnLine(l, x, y); if (q.d > 300) continue; const g = l[q.i], h = l[Math.min(l.length - 1, q.i + 1)]; for (const [tx, ty] of [[g[0] + (h[0] - g[0]) * q.t, g[1] + (h[1] - g[1]) * q.t], ...l]) { const d = dist(tx, ty, x, y); if (d > 300 || d < off + 6) continue; const k = 1 - off / d, cos = ((tx - x) * (ax - x) + (ty - y) * (ay - y)) / d, cost = d + 70 * (1 - cos); if (cos > -0.2 && (!best || cost < best.cost)) best = { cost, a: [x, y], b: [x + (tx - x) * k, y + (ty - y) * k], out: [ax - x, ay - y], d: d * k }; } } }
  if (!best) return null; const { a, b, out, d } = best, r = Math.min(60, d * 0.45), n = Math.max(6, Math.ceil(d / 2.5)), pts = [];   // out of the door straight ahead, then in a bend towards the end
  for (let i = 0; i <= n; i++) { const t = i / n, s = 1 - t, c = [a[0] + out[0] * r, a[1] + out[1] * r], e = [b[0] + (c[0] - b[0]) * 0.35, b[1] + (c[1] - b[1]) * 0.35]; pts.push([0, 1].map((k) => s * s * s * a[k] + 3 * s * s * t * c[k] + 3 * s * t * t * e[k] + t * t * t * b[k])); }
  return pts;
}
// A site's drive: from its hall to its gate. On the airfield the hall keeps to the path beside it, for there the gate leads to the runway
export const driveOf = (site, hall, routes, land, paths = pathsOf(land)) => yardTrack(hall, routes, land, paths, site.id === 'runway' ? null : gatePlace(site, land, routes));
// The small sites on the ice have no hall yet but a cabin on legs near their middle, its door towards the gate: 11 x 4 m, and the steps in front of it
export const CABIN = [[-5.6, 5.6, -2.1, 2.1], [-1.2, 1.2, 2.1, 4.4]];
export function cabinPlace(site, gate) { const h = Math.atan2(gate.x - site.x, gate.y - site.y) * R2D, a = h / R2D; return { x: site.x - Math.sin(a) * 16, y: site.y - Math.cos(a) * 16, heading: (h + 270) % 360 }; }   // a little beyond the middle, its long side across the way from the gate; the door is on its right-hand side
// Where the gate's drive goes on a site without a hall in its line: to the edge of the runway, in view of whoever comes in; or to the cabin's steps. -> points, or null
export const STRIP = { half: 22.5, marks: 26, every: 60, enter: -15, tower: [24, -52] };
export function entryOf(site, land, routes, gate = gatePlace(site, land, routes)) {
  if (!gate) return null;
  if (site.id === 'runway') { const f = siteFrame(site), side = (gate.x - site.x) * f.vx + (gate.y - site.y) * f.vy < 0 ? -1 : 1, v = side * (STRIP.half + 1); return bend([site.x + f.ux * STRIP.enter + f.vx * v, site.y + f.uy * STRIP.enter + f.vy * v], [f.vx * side, f.vy * side], gate); }
  if (Math.min(...site.flat_m) >= LARGE_M || site.id === 'station') return null; const c = cabinPlace(site, gate), o = ownFrame(c), a = o.to(0, 4.6), q = o.to(0, 5.6); return bend(a, [q[0] - a[0], q[1] - a[1]], gate);
}
// The field station's hut: 6 x 6 m, 4 m to the ridge, a door of 1 x 2 m, and a mast. On the side of the nearest water.
export function hutPlace(site, land) {
  let best = null; for (let d = 20; d <= 500 && !best; d += 15) for (let a = 0; a < 360; a += 10) { const w = land.water(site.x + Math.sin(a / R2D) * d, site.y + Math.cos(a / R2D) * d); if (w?.kind === 1) { best = a; break; } }
  const a = best ?? 310, r = 10; return { x: site.x + Math.sin(a / R2D) * r, y: site.y + Math.cos(a / R2D) * r, heading: (a + 180) % 360 };   // it looks at the site's middle
}
// Where a railway simply ends, the track goes on RAIL.lead metres to its buffers. Beside that piece stands a platform with a shelter, on the side where a
// ride sets you down but further along, so you never stand in it. -> [{ id, k, x, y, heading (on past the end), side (1 right, -1 left, 0 no room for one) }]
export const STOP = { u0: 4, u1: 17.4, v0: 1.96, v1: 4.9, high: 1.05, buffer: [17.4, 21, -1.7, 1.7] };
const stopsOf = new WeakMap();
export function railStops(routes, land) {
  const old = stopsOf.get(land); if (old) return old; const steel = (land.L?.sites ?? []).find((q) => q.id === 'steelworks'), rails = routes.filter((r) => r.kind === 'rail' && r.line?.length > 1), out = [], paths = pathsOf(land);
  for (const r of rails) for (const k of [0, 1]) {
    const P = k ? r.line : r.line.slice().reverse(), [x, y] = P[P.length - 1]; if (rails.some((q) => q !== r && nearestOnLine(q.line, x, y).d <= JOIN_M) && !(steel && !k && dist(x, y, steel.x, steel.y) <= STEEL_M)) continue;
    const heading = lineHeading(P, P.length - 1), p = { x, y, heading }, f = ownFrame(p), at = standBeside(land, x, y, surface(land, x, y), k ? heading : heading + 180, 4.2), [us, vs] = f.from(at.x, at.y), g = land.base(x, y); let side = 0;
    for (const s of vs < 0 ? [-1, 1] : [1, -1]) {
      const v0 = s > 0 ? STOP.v0 : -STOP.v1 - 0.3, v1 = s > 0 ? STOP.v1 + 0.3 : -STOP.v0, box = [[STOP.u0 - 1.7, STOP.u1, v0, v1]], du = Math.max(box[0][0] - us, 0, us - STOP.u1), dv = Math.max(v0 - vs, 0, vs - v1); if (Math.hypot(du, dv) < 1.3) continue;
      if (paths.some((l) => lineGap(l, p, box) < 1.5) || rails.some((q) => q !== r && lineGap(q.line, p, box) < 3)) continue; if ([[STOP.u0, v0], [STOP.u1, v0], [STOP.u0, v1], [STOP.u1, v1]].some(([u, v]) => Math.abs(land.base(...f.to(u, v)) - g) > 2.5)) continue; side = s; break;
    }
    out.push({ id: r.id, k, x, y, heading, side });
  }
  stopsOf.set(land, out); return out;
}
// For whoever plants the land: metres from a point to the nearest thing standing on it (hut, hall, platform, chimney, a gate's posts,
// a ropeway's station, the runway's paving). 0 inside, Infinity from 30 m on.
// Where a gully's head runs into the level strip a railway lies on, a culvert lets its water through. -> [{ x, y (the middle of its mouth), z (its floor), heading (out of the mouth) }]
const flowBy = new WeakMap();
export function culverts(routes, land) {
  if (flowBy.has(land)) return flowBy.get(land); const out = []; flowBy.set(land, out); for (const r of routes) { if (r.kind !== 'rail') continue; const L = r.line, run = [0]; for (let i = 1; i < L.length; i++) run.push(run[i - 1] + dist(...L[i], ...L[i - 1])); const all = run[run.length - 1], at = (d) => { let i = 1; while (i < L.length - 1 && run[i] < d) i++; const u = (d - run[i - 1]) / (run[i] - run[i - 1] || 1); return [0, 1].map((k) => L[i - 1][k] + (L[i][k] - L[i - 1][k]) * u); };
    for (const s of [-1, 1]) { let best = null; const low = (d, far) => { const p = at(d), a = at(d - 4), c = at(d + 4), l = dist(...a, ...c) || 1, x = p[0] + (c[1] - a[1]) / l * s * far, y = p[1] - (c[0] - a[0]) / l * s * far; return { x, y, z: land.base(x, y), over: land.base(...p), heading: (Math.atan2((c[1] - a[1]) * s, -(c[0] - a[0]) * s) * R2D + 360) % 360 }; };
      for (let d = 60; d < all - 60; d += 4) { const m = low(d, 35), side = Math.min(low(d - 9, 35).z, low(d + 9, 35).z); if (m.over - m.z < 13 || side - m.z < 3 || low(d, 60).z > m.z || land.water(m.x, m.y)) continue; if (!best || m.z < best.z) best = m; } if (best) out.push(best); } }
  return out;
}
export function builtGround(land) {
  const { L, W } = land, routes = (W.geometry?.routes ?? []).filter((r) => r.line?.length > 1), list = [];
  const put = (x, y, heading, ...boxes) => { const a = heading / R2D, s = Math.sin(a), c = Math.cos(a); for (const [u0, u1, v0, v1] of boxes) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2, hu = (u1 - u0) / 2, hv = (v1 - v0) / 2; list.push([x + s * u + c * v, y + c * u - s * v, s, c, hu, hv, (Math.sqrt(hu * hu + hv * hv) + 30) ** 2]); } };
  const along = (t) => { for (let i = 0; t && i + 1 < t.length; i += 4) { const a = t[i], b = t[Math.min(t.length - 1, i + 4)], l = dist(...a, ...b) / 2; put((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1]) * R2D, [-l, l, -1.5, 1.5]); } };
  for (const s of (L.sites ?? []).filter((q) => q.flat_m?.length === 2)) {
    if (s.id === 'station') { const h = hutPlace(s, land); put(h.x, h.y, h.heading, [-3.2, 3.2, -3.2, 3.2], [3, 4.8, -0.8, 0.8], [-2.1, 0.5, -4.1, -3.4], [-2.5, -1.2, 3.6, 4.3], [-6.8, -6.2, 4.7, 5.3]); }
    else if (Math.min(...s.flat_m) >= LARGE_M) { const h = hallPlace(s, routes, land); put(h.x, h.y, h.heading, ...HALL, [-46, 38, -17, 24], ...yardThings(h, routes, land).map((q) => [q.u0, q.u1, q.v0, q.v1])); along(driveOf(s, h, routes, land)); }
    const g = gatePlace(s, land, routes); if (g) { const v = GATE.half + GATE.foot; put(g.x, g.y, g.heading, ...[-v, v].map((c) => [-0.6, 0.6, c - 0.6, c + 0.6])); }
    along(entryOf(s, land, routes, g)); if (Math.min(...s.flat_m) < LARGE_M && g) { const c = cabinPlace(s, g); put(c.x, c.y, c.heading, ...CABIN); }
    if (s.id === 'runway') { const f = siteFrame(s); put(s.x, s.y, Math.atan2(f.ux, f.uy) * R2D, [6 - f.hl, f.hl - 6, -28, 28], [STRIP.enter + 12.8, STRIP.enter + 15.2, -STRIP.half - 15.2, -STRIP.half - 12.8], [STRIP.tower[0] - 3, STRIP.tower[0] + 3, STRIP.tower[1] - 3, STRIP.tower[1] + 3]); }
  }
  for (const q of culverts(routes, land)) put(q.x, q.y, q.heading, [-9, 4.2, -4.9, 4.9]);
  for (const q of railStops(routes, land)) put(q.x, q.y, q.heading, STOP.buffer, ...(q.side ? [[STOP.u0 - 2, STOP.u1 + 0.3, ...(q.side > 0 ? [STOP.v0 - 0.1, STOP.v1 + 0.3] : [-STOP.v1 - 0.3, 0.1 - STOP.v0])]] : []));
  for (const q of routes) if (q.kind === 'ropeway') { const a = ropeLine(q, routes); for (const l of [a, a.slice().reverse()]) put(l[0][0], l[0][1], lineHeading(l, 0), [-6.5, 4, -4.6, 6]); }
  const C = 64, cells = new Map(); for (const q of list) { const r = Math.sqrt(q[6]); for (let i = Math.floor((q[0] - r) / C); i <= Math.floor((q[0] + r) / C); i++) for (let j = Math.floor((q[1] - r) / C); j <= Math.floor((q[1] + r) / C); j++) { const k = i * 4096 + j; (cells.get(k) ?? cells.set(k, []).get(k)).push(q); } }   // most of the country has nothing near it, and is told so at once
  return (x, y) => { const list = cells.get(Math.floor(x / C) * 4096 + Math.floor(y / C)); if (!list) return Infinity; let best = 900; for (let i = 0; i < list.length; i++) { const q = list[i], dx = x - q[0], dy = y - q[1]; if (dx * dx + dy * dy > q[6]) continue; const u = Math.max(0, Math.abs(dx * q[2] + dy * q[3]) - q[4]), v = Math.max(0, Math.abs(dx * q[3] - dy * q[2]) - q[5]), d = u * u + v * v; if (d < best) best = d; } return best < 900 ? Math.sqrt(best) : Infinity; };
}

// ---- lines ----
// Evenly spaced points along a line, both ends kept; every column is carried along. In space when the points have a height.
function even(line, step) {
  const c = [0]; for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], h = dist(a[0], a[1], b[0], b[1]), v = (b[2] ?? 0) - (a[2] ?? 0); c.push(c[i - 1] + Math.sqrt(h * h + v * v)); }
  const L = c[c.length - 1], n = Math.max(2, Math.round(L / step)), pts = [];
  for (let i = 0, k = 0; i <= n; i++) { const s = L * i / n; while (k < line.length - 2 && c[k + 1] < s) k++; const t = clamp((s - c[k]) / ((c[k + 1] - c[k]) || 1), 0, 1); pts.push(line[k].map((v, j) => v + (line[k + 1][j] - v) * t)); }
  return { pts, gap: L / n, length: L };
}
// Rounds of (1 2 1) / 4 over some columns; the ends stay where they are. Spreads a corner over about step * sqrt(rounds / 2) m.
function soften(pts, cols, rounds) {
  for (const c of cols) { let a = pts.map((p) => p[c]); for (let r = 0; r < rounds; r++) { const b = a.slice(); for (let i = 1; i < a.length - 1; i++) b[i] = (a[i - 1] + 2 * a[i] + a[i + 1]) / 4; a = b; } pts.forEach((p, i) => { p[c] = a[i]; }); }
  return pts;
}
// Heights that keep to `want` where they can and clear `low` everywhere, never steeper than `grade` on the way up to it.
function clearing(want, low, gap, grade, rounds) {
  const n = want.length, aim = low.slice(); let z = [];
  for (let k = 0; k < 12; k++) {
    const e = aim.slice(); for (let i = 1; i < n; i++) e[i] = Math.max(e[i], e[i - 1] - grade * gap); for (let i = n - 2; i >= 0; i--) e[i] = Math.max(e[i], e[i + 1] - grade * gap);
    z = soften(want.map((v, i) => [Math.max(v, e[i])]), [0], rounds).map((p) => p[0]); let worst = 0; for (let i = 0; i < n; i++) { const d = low[i] - z[i]; if (d > 0) { aim[i] += d * 1.2; if (d > worst) worst = d; } } if (worst < 0.005) break;
  }
  return z;
}
export function lineHeading(pts, i) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; return Math.atan2(b[0] - a[0], b[1] - a[1]) * R2D; }

// A railway as laid: the drawn line with its corners eased, at the height the checks worked out (profile), or on the land
// without one. Where the checks would cut into the ground the track rides over it: nobody digs the ground away here.
export function layTrack(line, profile, land) {
  const { pts, gap, length } = even(line.map((p) => [p[0], p[1]]), 4), n = pts.length, S = profile?.s?.length > 1 && profile.z?.length === profile.s.length ? profile.s : null; soften(pts, [0, 1], 8);
  const low = [], want = [], ground = [], wet = []; let k = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = dist(a[0], a[1], b[0], b[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, [x, y] = pts[i]; let g = -Infinity;
    for (const o of [-1.6, 0, 1.6]) g = Math.max(g, land.base(x + nx * o, y + ny * o)); const w = land.water(x, y); ground.push(land.base(x, y)); wet.push(w ? w.level : null); low.push(Math.max(g + 0.04, w ? w.level + 1 : -Infinity));
    let z = low[i]; if (S) { const s = i * gap / length * S[S.length - 1]; while (k < S.length - 2 && S[k + 1] < s) k++; z = profile.z[k] + (profile.z[k + 1] - profile.z[k]) * clamp((s - S[k]) / ((S[k + 1] - S[k]) || 1), 0, 1); }
    want.push(z);
  }
  const z = clearing(S ? want : soften(want.map((v) => [v]), [0], 120).map((v) => v[0]), low, gap, S ? 0.032 : 0.05, 10); pts.forEach((p, i) => p.push(z[i]));
  return { pts, gap, ground, wet, low, profile: !!S };
}

// The track goes on a little past a line's end (k 1) or before its start (k 0), so a whole train has room at a stop.
export function leadOf(pts, k) {
  const a = pts[k ? pts.length - 1 : 0], b = pts[k ? pts.length - 3 : 2], l = dist(a[0], a[1], b[0], b[1]) || 1, q = [];
  for (let d = 4; d <= RAIL.lead + 2; d += 4) q.push([a[0] + (a[0] - b[0]) / l * d, a[1] + (a[1] - b[1]) / l * d, a[2] + (a[2] - b[2]) / l * d]); return k ? q : q.reverse();
}

// Ropeways are drawn from the middle of a railway. Their stations stand beside it: the rope starts where the building
// (its roof and stairs, and 3 m for the trains) is clear of every track.
export function ropeLine(route, routes) {
  let line = route.line.map((p) => [p[0], p[1]]); const rails = routes.filter((r) => r.kind === 'rail').map((r) => r.line);
  const trim = (l, d) => { let i = 0, g = dist(l[0][0], l[0][1], l[1][0], l[1][1]); while (i < l.length - 2 && d > g) { d -= g; i++; g = dist(l[i][0], l[i][1], l[i + 1][0], l[i + 1][1]); } const t = Math.min(0.9, d / (g || 1)), a = l[i], b = l[i + 1]; return [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], ...l.slice(i + 1)]; };
  for (let end = 0; end < 2; end++) {
    const [x, y] = line[0], near = []; for (const l of rails) for (let i = 0; i + 1 < l.length; i++) { const a = l[i], b = l[i + 1], g = dist(a[0], a[1], b[0], b[1]), n = Math.ceil(g); for (let j = 0; j <= n; j++) { const q = [a[0] + (b[0] - a[0]) * j / (n || 1), a[1] + (b[1] - a[1]) * j / (n || 1)]; if (Math.abs(q[0] - x) < 90 && Math.abs(q[1] - y) < 90) near.push(q); } }
    for (let d = 0; d <= 60; d++) { const l = trim(line, d), h = lineHeading(l, 0) / R2D, s = Math.sin(h), c = Math.cos(h), [px, py] = l[0]; if (near.some(([qx, qy]) => { const u = (qx - px) * s + (qy - py) * c, v = (qx - px) * c - (qy - py) * s; return u > -10.2 && u < 9.2 && v > -8.4 && v < 9.4; })) continue; line = l; break; }
    line.reverse();
  }
  return line;
}
// A ropeway: the rope is a string pulled tight over the land (its upper hull), held up by towers at the hull's corners and
// between them, sagging a little from tower to tower. pts are the middle line at the rope's height.
export function hangRope(line, land) {
  const { pts, gap } = even(line.map((p) => [p[0], p[1]]), 4), n = pts.length, m = n - 1; soften(pts, [0, 1], 8);
  const ground = pts.map(([x, y], i) => { const a = lineHeading(pts, i) / R2D, nx = Math.cos(a), ny = -Math.sin(a); return Math.max(surface(land, x, y), surface(land, x + nx * 3, y + ny * 3), surface(land, x - nx * 3, y - ny * 3)); });
  const low = ground.map((g, i) => g + ROPE.station - 0.4 + (ROPE.clear - ROPE.station) * ease((Math.min(i, m - i) * gap - 6) / 90)), ends = [ground[0] + ROPE.station, ground[m] + ROPE.station];
  const hull = [0]; const H = (i) => i === 0 ? ends[0] : i === m ? ends[1] : low[i];
  for (let i = 1; i < n; i++) { while (hull.length > 1) { const a = hull[hull.length - 2], b = hull[hull.length - 1]; if ((H(b) - H(a)) * (i - a) > (H(i) - H(a)) * (b - a)) break; hull.pop(); } hull.push(i); }
  const tight = (i) => { let k = 0; while (k < hull.length - 2 && hull[k + 1] < i) k++; const a = hull[k], b = hull[k + 1]; return H(a) + (H(b) - H(a)) * (i - a) / (b - a); };
  // towers: the corners, not closer than 45 m, then more in between where one of a sensible height reaches the string
  const at = [0]; for (const i of hull.slice(1, -1)) if ((i - at[at.length - 1]) * gap > 45 && (m - i) * gap > 30) at.push(i); at.push(m);
  for (let k = 0; k + 1 < at.length; k++) {
    const a = at[k], b = at[k + 1], more = Math.ceil((b - a) * gap / ROPE.span) - 1; if (more < 1) continue; const add = [];
    for (let j = 1; j <= more; j++) { const mid = Math.round(a + (b - a) * j / (more + 1)); let best = -1, h = 46; for (let i = mid - 6; i <= mid + 6; i++) { const t = tight(i) - ground[i]; if (t < h) { h = t; best = i; } } if (best > 0) add.push(best); }
    if (!add.length) for (const s of [1, -1]) { let i = s > 0 ? a : b; while (i + s > a && i + s < b && tight(i + s) - ground[i + s] < ROPE.tall) i += s; if (Math.abs(i - (s > 0 ? a : b)) * gap > 40 && (s > 0 ? b - i : i - a) * gap > 60) { add.push(i); break; } }   // too high over a cliff's foot for one in the middle: as far along as one reaches
    at.splice(k + 1, 0, ...add); k += add.length;
  }
  const top = at.map(tight), z = new Float64Array(n);
  for (let round = 0; round < 80; round++) {
    for (let k = 0; k + 1 < at.length; k++) { const a = at[k], b = at[k + 1], l = (b - a) * gap, f = l * l / 8 / ROPE.sag; for (let i = a; i <= b; i++) { const u = (i - a) / (b - a); z[i] = top[k] + (top[k + 1] - top[k]) * u - 4 * f * u * (1 - u); } }
    pts.forEach((p, i) => { p[2] = z[i]; }); soften(pts, [2], 5); let worst = 0;                          // the rope bends over its rollers, not at a point
    for (let k = 0; k + 1 < at.length; k++) { let up = 0, down = 0; for (let i = at[k]; i <= at[k + 1]; i++) { const d = low[i] - pts[i][2], u = (i - at[k]) / (at[k + 1] - at[k]); if (d > worst) worst = d; if (d > 0) { up = Math.max(up, d * (1 - u)); down = Math.max(down, d * u); } } if (k > 0) top[k] += up * 1.1; if (k + 2 < at.length) top[k + 1] += down * 1.1; }
    if (worst < 0.02) break;
  }
  return { pts, gap, ground, towers: at.slice(1, -1).map((i) => ({ i, x: pts[i][0], y: pts[i][1], ground: land.base(pts[i][0], pts[i][1]), z: pts[i][2], heading: lineHeading(pts, i) })) };
}

// Everything the routes become, once per world: tracks and ropes by route id, and which line starts on which.
const made = new WeakMap();
export function linesOf(layout, world, profiles, land) {
  const old = made.get(world); if (old && old.land === land && old.profiles === profiles) return old;
  const routes = (world.geometry?.routes ?? []).filter((r) => r.line?.length > 1), rails = routes.filter((r) => r.kind === 'rail'), tracks = new Map(), ropes = new Map(), joins = new Map(), steel = layout.sites?.find((s) => s.id === 'steelworks');
  for (const r of rails) tracks.set(r.id, layTrack(r.line, profiles?.find((p) => p.id === r.id), land));
  for (const r of routes) if (r.kind === 'ropeway') ropes.set(r.id, hangRope(ropeLine(r, routes), land));
  const root = (r) => steel && dist(r.line[0][0], r.line[0][1], steel.x, steel.y) <= STEEL_M;
  for (const r of rails) if (!root(r)) {
    let hit = null; const [x, y] = r.line[0];
    for (const p of rails) if (p !== r && joins.get(p.id)?.parent !== r.id) { const t = tracks.get(p.id), q = nearestOnLine(t.pts, x, y); if (q.d <= JOIN_M && (!hit || q.d < hit.d)) hit = { d: q.d, parent: p.id, s: (q.i + q.t) * t.gap, i: q.i + q.t }; }
    if (hit) joins.set(r.id, hit);
  }
  const deep = (id, k = 0) => joins.has(id) && k < 20 ? deep(joins.get(id).parent, k + 1) : k;
  for (const id of [...joins.keys()].sort((a, b) => deep(a) - deep(b))) {   // a branch leaves at the height of the line it leaves, parents first
    const j = joins.get(id), p = tracks.get(j.parent).pts, t = tracks.get(id), a = p[Math.floor(j.i)], b = p[Math.min(p.length - 1, Math.floor(j.i) + 1)], dz = a[2] + (b[2] - a[2]) * (j.i % 1) - t.pts[0][2]; t.pts.forEach((q, i) => { const k = 1 - ease(i * t.gap / 100); if (k > 0) q[2] = Math.max(q[2] + dz * k, i ? t.low[i] : -Infinity); });
  }
  const out = { land, profiles, routes, tracks, ropes, joins, root: (id) => { const r = rails.find((q) => q.id === id); return !!r && !!root(r); } }; made.set(world, out); return out;
}

// ---- paths ----
// P: points in space, evenly spaced. The ride runs from metre `from` to metre `to`; what lies outside is only there for the rest of the train.
function pathOf(P, from, to, bank = 0) {
  const n = P.length, C = new Float64Array(n), head = [], tilt = [], roll = [];
  for (let i = 1; i < n; i++) C[i] = C[i - 1] + Math.sqrt((P[i][0] - P[i - 1][0]) ** 2 + (P[i][1] - P[i - 1][1]) ** 2 + (P[i][2] - P[i - 1][2]) ** 2);
  for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; let h = Math.atan2(b[0] - a[0], b[1] - a[1]) * R2D; if (i) while (h - head[i - 1] > 180) h -= 360; if (i) while (h - head[i - 1] < -180) h += 360; head.push(h); tilt.push(Math.atan2(b[2] - a[2], dist(a[0], a[1], b[0], b[1])) * R2D); }
  if (bank) { for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); roll.push([clamp(Math.atan((head[b] - head[a]) / R2D / (C[b] - C[a]) * bank * bank / 9.81) * R2D, -50, 50)]); } soften(roll, [0], 24); roll[0][0] = roll[n - 1][0] = 0; }
  const pose = (s, back, o = {}) => {                                // s may run past both ends
    const q = clamp(back ? to - s : from + s, 0, C[n - 1]); let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (C[m] <= q) a = m; else b = m; }
    const t = (q - C[a]) / ((C[b] - C[a]) || 1), t2 = t * t, t3 = t2 * t, p0 = P[Math.max(0, a - 1)], p1 = P[a], p2 = P[b], p3 = P[Math.min(n - 1, b + 1)], w0 = -0.5 * t3 + t2 - 0.5 * t, w1 = 1.5 * t3 - 2.5 * t2 + 1, w2 = -1.5 * t3 + 2 * t2 + 0.5 * t, w3 = 0.5 * t3 - 0.5 * t2, k = back ? -1 : 1;
    o.x = p0[0] * w0 + p1[0] * w1 + p2[0] * w2 + p3[0] * w3; o.y = p0[1] * w0 + p1[1] * w1 + p2[1] * w2 + p3[1] * w3; o.z = p0[2] * w0 + p1[2] * w1 + p2[2] * w2 + p3[2] * w3;
    const h = head[a] + (head[b] - head[a]) * t + (back ? 180 : 0); o.heading = ((h % 360) + 360) % 360; o.pitch = k * (tilt[a] + (tilt[b] - tilt[a]) * t); o.roll = bank ? k * (roll[a][0] + (roll[b][0] - roll[a][0]) * t) : 0; return o;
  };
  const length_m = to - from; return { length_m, pose, at: (s, back, o) => pose(clamp(s, 0, length_m), back, o) };
}
const lengthOf = (P) => { let s = 0; for (let i = 1; i < P.length; i++) s += Math.sqrt((P[i][0] - P[i - 1][0]) ** 2 + (P[i][1] - P[i - 1][1]) ** 2 + (P[i][2] - P[i - 1][2]) ** 2); return s; };
// Full speed all the way but for a short start and stop, which together cost 1.5% of the time (5 s at most).
function timing(length_m, speed) {
  const e = Math.min(5, 0.015 * length_m / speed), T = length_m / speed + e, ramp = (t) => { const u = t / e; return speed * e * (u * u * u - u * u * u * u / 2); };
  return { speed, time_s: T, travelled: (t) => t <= 0 ? 0 : t >= T ? length_m : t < e ? ramp(t) : t > T - e ? length_m - ramp(T - t) : speed * (t - e / 2) };
}

// ---- names ----
const NOUNS = /\b(station|works|site|flat|runway|cleanroom|line|ropeway|route|junction|field|airfield|plant|refinery|mill|halt|head|yard|hall|mine|train|shelf|terrace|bench)$/i;
export const the = (name) => /^(the|a|an) /i.test(name) ? name : NOUNS.test(name) ? `the ${name}` : name;
export const timeText = (s) => { const t = Math.round(s); return t < 60 ? `${t} s` : `${Math.floor(t / 60)} min${t % 60 ? ` ${t % 60} s` : ''}`; };
function placeName(layout, routes, x, y, self) {
  const near = (layout.sites ?? []).map((s) => ({ s, d: siteDistance(s, x, y) })).sort((a, b) => a.d - b.d)[0]; if (near && near.d <= 260) return near.s.name || near.s.id;
  const r = routes.filter((q) => q.kind === 'rail' && q.id !== self).map((q) => ({ q, d: nearestOnLine(q.line, x, y).d })).sort((a, b) => a.d - b.d)[0]; if (r && r.d <= 130) return `${r.q.name || r.q.id} halt`;
  return layout.regions?.find((g) => g.polygon && g.id)?.name ? `${(layout.regions.map((g) => ({ g, d: nearestOnLine(g.polygon, x, y, true).d })).sort((a, b) => a.d - b.d)[0]).g.name} halt` : 'end of the line';
}
// Where to set somebody down beside a vehicle: walkable all round, near its height, never on the track.
export function standBeside(land, x, y, z, heading, out = 4) {
  const a = heading / R2D, rx = Math.cos(a), ry = -Math.sin(a), fx = Math.sin(a), fy = Math.cos(a), ok = (X, Y) => land.ground(X, Y) === 0 && land.ground(X + 1.2, Y) === 0 && land.ground(X - 1.2, Y) === 0 && land.ground(X, Y + 1.2) === 0 && land.ground(X, Y - 1.2) === 0;
  for (let d = out; d < 60; d += 2) for (const f of [0, -4, 4, -9, 9, -16, 16]) for (const side of [1, -1]) { const X = x + rx * d * side + fx * f, Y = y + ry * d * side + fy * f; if (ok(X, Y) && Math.abs(land.base(X, Y) - z) < 4 + d / 4) return { x: X, y: Y }; }
  return { x, y };
}

// ---- the aircraft ----
const TURN_M = 750;                                                   // the tightest circle it flies: 5 degrees a second
// The shortest way from one place and heading to another with circles of TURN_M (Dubins): turn, straight, turn. Points about 20 m apart.
function turnTo(p, h0, q, h1) {                                       // h: radians, anticlockwise from east
  const R = TURN_M, full = 2 * Math.PI, mod = (v) => { const m = ((v % full) + full) % full; return m > full - 1e-6 ? 0 : m; }; let best = null;
  for (const a of [1, -1]) for (const b of [1, -1]) {
    const cx = p[0] - a * R * Math.sin(h0), cy = p[1] + a * R * Math.cos(h0), ex = q[0] - b * R * Math.sin(h1), ey = q[1] + b * R * Math.cos(h1), D = dist(cx, cy, ex, ey); if (a !== b && D < 2 * R) continue;
    const h = Math.atan2(ey - cy, ex - cx) + (a === b ? 0 : a * Math.asin(2 * R / D)), t0 = D < 1e-6 ? mod(a * (h1 - h0)) : mod(a * (h - h0)), t1 = D < 1e-6 ? 0 : mod(b * (h1 - h)), len = R * (t0 + t1) + (a === b ? D : Math.sqrt(D * D - 4 * R * R));
    if (!best || len < best.len) best = { len, a, b, cx, cy, ex, ey, h: D < 1e-6 ? h1 : h, t0, t1 };
  }
  const { a, b, cx, cy, ex, ey, h, t0, t1 } = best, out = [], arc = (x, y, k, from, turn) => { const n = Math.max(1, Math.ceil(turn * R / 20)); for (let i = 0; i <= n; i++) { const g = from + k * turn * i / n; out.push([x + k * R * Math.sin(g), y - k * R * Math.cos(g)]); } };
  arc(cx, cy, a, h0, t0); arc(ex, ey, b, h, t1); return { len: best.len, pts: out };
}
// Along the runway, off the ground, straight out, then along the drawn route. A route that ends where it began (on the runway)
// comes in along the runway again and stops where it started; one that leaves the map ends there. Climbs are gentle.
function flight(route, runway, land) {
  const f = siteFrame(runway), on = (d) => [runway.x + f.ux * d, runway.y + f.uy * d], P = route.line, last = P[P.length - 1], out = (p) => siteDistance(runway, p[0], p[1], f);
  const home = P.length > 2 && out(last) < 150, way = P.slice(1).filter((p) => out(p) > 300).map((p) => [p[0], p[1]]), before = Math.min(AIR.before, f.hl * 1.6), east = Math.atan2(f.uy, f.ux);
  // a, b (1 or -1): the runway's end it leaves by and the one it comes in over. The shortest of all ways wins.
  const fly = (a, b) => {
    const W = [[on(a * (f.hl + 700)), east + (a > 0 ? 0 : Math.PI)], ...way.map((p) => [p, null]), ...(home ? [[on(b * (f.hl + 1500)), east + (b > 0 ? Math.PI : 0)]] : [])];
    W.forEach((w, i) => { if (w[1] === null) { const p = W[i - 1][0], q = (W[i + 1] ?? w)[0]; w[1] = Math.atan2(q[1] - p[1], q[0] - p[0]); } }); let len = 0; const pts = [on(a * (f.hl - before)), on(a * (f.hl + 690))];
    for (let i = 1; i < W.length; i++) { const t = turnTo(...W[i - 1], ...W[i]); len += t.len; for (const p of t.pts) { const q = pts[pts.length - 1]; if (dist(p[0], p[1], q[0], q[1]) > 1) pts.push(p); } }
    if (home) pts.push(on(a * (f.hl - before))); return { len, pts };
  };
  const e = even((home ? [[1, 1], [1, -1], [-1, 1], [-1, -1]] : [[1, 0], [-1, 0]]).map(([a, b]) => fly(a, b)).sort((p, q) => p.len - q.len)[0].pts, 20), pts = e.pts, n = pts.length, s = (i) => i * e.gap, L = e.length; soften(pts, [0, 1], 24);
  // heights: up at one steady grade (steeper only if a hill needs it), AIR.room over everything below, and down to the runway again
  const floor = pts.map(([x, y]) => surface(land, x, y)), need = pts.map(([x, y], i) => { const h = lineHeading(pts, i) / R2D; return AIR.room + Math.max(floor[i], ...[-60, 60].map((o) => surface(land, x + Math.cos(h) * o, y - Math.sin(h) * o))); });
  const r0 = Math.round(AIR.roll / e.gap), r1 = n - 1 - r0; let up = AIR.grade;
  for (let i = r0; i < (home ? r1 : n); i++) { if (s(i) > 2000 && (!home || L - s(i) > 2000)) up = Math.max(up, (need[i] - floor[r0]) / (s(i - r0) - 100), home ? (need[i] - floor[r1]) / (s(r1 - i) - 100) : 0); } up = Math.min(up, 0.36);
  const over = need.map((v) => Math.max(v, floor[r0] + 260)); for (let i = 1; i < n; i++) over[i] = Math.max(over[i], over[i - 1] - 0.09 * e.gap); for (let i = n - 2; i >= 0; i--) over[i] = Math.max(over[i], over[i + 1] - 0.09 * e.gap);
  const raw = pts.map((_, i) => i <= r0 || (home && i >= r1) ? floor[i] : home ? Math.min(floor[r0] + up * s(i - r0), floor[r1] + up * s(r1 - i), over[i]) : floor[r0] + up * s(i - r0));
  pts.forEach((p, i) => { p[2] = raw[i]; }); soften(pts, [2], 60);
  pts.forEach((p, i) => { const k = (home ? Math.min(i, n - 1 - i) : i) - r0 + 8; p[2] = raw[i] + (p[2] - raw[i]) * ease(k / 14); }); soften(pts, [2], 6);   // wheels on the ground until it lifts
  let c0 = 0, c1 = n - 1; while (c0 < n && pts[c0][2] - floor[c0] < AIR.clear + 5) c0++; if (home) while (c1 > c0 && pts[c1][2] - floor[c1] < AIR.clear + 5) c1--;
  for (const p of pts) p[2] += AIR.floor;
  return { pts, home, climb_m: s(c0), land_m: home ? L - s(c1) : 0 };   // between these two it keeps AIR.clear over the ground
}

// ---- the list ----
export function createRides(layout, world, profiles, land) {
  const lines = linesOf(layout, world, profiles, land), { routes, tracks, ropes, joins } = lines, list = [], name = (x, y, self) => placeName(layout, routes, x, y, self);
  const add = (r, path, ends, more = {}) => { const ride = { id: r.id, name: r.name || r.id, kind: r.kind, ends, ...timing(path.length_m, SPEEDS_M_S[r.kind === 'rail' ? 'train' : r.kind === 'air' ? 'aircraft' : r.kind]), length_m: path.length_m, at: path.at, pose: path.pose, ...more }; list.push(ride); return ride; };
  const end = (path, s, title, out, more) => { const p = path.at(s, false), g = surface(land, p.x, p.y); return { x: p.x, y: p.y, z: p.z, name: title, board: true, stand: standBeside(land, p.x, p.y, g, p.heading, out), ...more }; };

  for (const r of routes) if (r.kind === 'ropeway') {
    const rope = ropes.get(r.id), P = rope.pts, n = P.length, L = (n - 1) * rope.gap;   // each way has its own rope, to the right; the cabins cross over inside the stations
    const lane = (k) => P.map((p, i) => { const a = lineHeading(P, i) / R2D, o = k * ROPE.gap * ease(i * rope.gap / 24) * ease((L - i * rope.gap) / 24); return [p[0] + Math.cos(a) * o, p[1] - Math.sin(a) * o, p[2] - ROPE.drop]; });
    const [go, come] = [1, -1].map((k) => { const q = lane(k); return pathOf(q, 0, lengthOf(q)); }), path = { length_m: go.length_m, at: (s, back, o) => (back ? come : go).at(back ? s * come.length_m / go.length_m : s, back, o), pose: (s, back, o) => (back ? come : go).pose(back ? s * come.length_m / go.length_m : s, back, o) };
    add(r, path, [end(path, 0, name(P[0][0], P[0][1], r.id), 7), end(path, path.length_m, name(P[n - 1][0], P[n - 1][1], r.id), 7)], { rope });
  }
  // trains: a line's own points, a little further at both ends: straight on, or back along the line it starts on
  const FLOOR = RAIL.top + RAIL.floor, lifted = (p) => [p[0], p[1], p[2] + FLOOR];
  const upTo = (id, i) => tracks.get(id).pts.slice(0, Math.max(1, Math.ceil(i - 0.25)));
  const wayIn = (id, depth = 0) => { const j = joins.get(id); return !j || depth > 9 ? [] : [...wayIn(j.parent, depth + 1), ...upTo(j.parent, j.i)]; };
  const joinName = (id) => { const j = joins.get(id), p = j && routes.find((q) => q.id === j.parent); return p ? `${p.name || p.id} junction` : null; };
  const rail = (r, before, own, titles, more) => {
    const head = before.length ? before.slice(-7) : leadOf(own, 0), tail = leadOf(own, 1), P = even([...head, ...own, ...tail].map(lifted), 4).pts; soften(P, [0, 1, 2], 2);
    const a = lengthOf([...head, own[0]].map(lifted)), b = lengthOf(tail.length ? [own[own.length - 1], ...tail].map(lifted) : []), whole = lengthOf(P), path = pathOf(P, a, whole - b);
    return add(r, path, [end(path, 0, titles[0], 4.2), end(path, path.length_m, titles[1], 4.2)], more);
  };
  for (const r of routes) if (r.kind === 'rail') { const t = tracks.get(r.id).pts, z = t[t.length - 1]; rail(r, joins.has(r.id) ? wayIn(r.id) : [], t, [joinName(r.id) ?? name(t[0][0], t[0][1], r.id), name(z[0], z[1], r.id)], {}); }
  for (const r of routes) if (r.kind === 'rail' && joins.has(r.id)) {   // the whole way from the steelworks without a change
    const before = wayIn(r.id), own = tracks.get(r.id).pts, z = own[own.length - 1]; let first = r.id; while (joins.has(first)) first = joins.get(first).parent;
    if (lines.root(first)) rail({ ...r, id: `through_${r.id}`, name: 'Through train' }, [], [...before, ...own], [name(before[0][0], before[0][1], first), name(z[0], z[1], r.id)], { through: true, of: r.id });
  }
  const runway = layout.sites?.find((s) => s.id === 'runway');
  if (runway) for (const r of routes) if (r.kind === 'air') {
    const f = flight(r, runway, land), path = pathOf(f.pts, 0, lengthOf(f.pts), SPEEDS_M_S.aircraft), at0 = end(path, 0, runway.name || 'Runway', 9), p = path.at(path.length_m, false);
    const far = f.home ? end(path, path.length_m, runway.name || 'Runway', 9) : { x: p.x, y: p.y, z: p.z, name: Math.max(Math.abs(p.x), Math.abs(p.y)) > HALF_M - 400 ? 'the edge of the map' : name(p.x, p.y, r.id), board: false, stand: at0.stand };
    add(r, path, [at0, { ...far, board: false }], { home: f.home, climb_m: f.climb_m, land_m: f.land_m });
  }
  return list;
}

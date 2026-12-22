// node tools/findrail.mjs <layout> --from x,y[,z] --to x,y [--step 16] [--grade 0.022] [--radius 220] [--cut 4.5] [--cell 48]
//   [--heading deg]   compass heading to leave in (a branch leaving its trunk)
// Finds a railway that can be built on the generated ground: a search over a grid of cells and 16 headings that carries, for
// each way in, the range of heights the track can have there. The result is thinned to a few corner points for
// geometry.track(points, radius) and checked again on the full 4 m ground. Prints the points as JSON. Exit 1 = no line.
import { performance } from 'node:perf_hooks';
import { LIMITS } from '../src/constants.js';
import { dist, track } from '../src/geometry.js';
import { groundAt, railProfile, tightestCurve } from '../src/checks.js';
import { loadLayout, makeWorld, option } from './check.mjs';

const args = process.argv.slice(2), num = (name, other) => +option(args, name, other), point = (name) => option(args, name, '').split(',').map(Number);
const name = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')), from = point('from'), to = point('to');
if (!name || from.length < 2 || to.length < 2 || [...from, ...to].some((v) => !Number.isFinite(v))) { console.error('usage: node tools/findrail.mjs <layout> --from x,y[,z] --to x,y [--step 16] [--grade 0.022] [--radius 220] [--cut 4.5] [--cell 48] [--heading deg]'); process.exit(2); }
const step = num('step', 16), GRADE = num('grade', 0.022), RADIUS = num('radius', 220), CUT = num('cut', 4.5), CELL = num('cell', 48), heading = option(args, 'heading');
const BRIDGE_COST = 3, TURN_COST = 12, SAMPLE_M = 8, END_LEG_M = 90;
const T0 = performance.now(), secs = () => (performance.now() - T0) / 1000, DEADLINE_S = 14;
const p2 = (x, y) => `(${Math.round(x)}, ${Math.round(y)})`;

const HEADINGS = []; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (Math.abs(x) === 1 || Math.abs(y) === 1) HEADINGS.push([x, y]);
HEADINGS.sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));

function search(w, { grade, cut, cell, deadline }) {
  // legs long enough for a full-radius curve at both ends
  const moves = HEADINGS.map(([x, y]) => { const l = Math.sqrt(x * x + y * y) * cell, k = Math.ceil(0.4 * RADIUS / l); return { x: x * k, y: y * k, len: l * k, ux: x * cell / l, uy: y * cell / l }; });
  const H = (w.n - 1) * w.step / 2, reach = Math.ceil(2 * H / cell), N = 2 * reach + 1; // the grid is centred on the start
  let cap = 1 << 18; const col = {}; for (const c of ['g', 'lo', 'hi', 'f']) col[c] = new Float64Array(cap); for (const c of ['state', 'parent', 'next']) col[c] = new Int32Array(cap);
  let count = 0; const head = new Int32Array(N * N * 16).fill(-1), dead = [];
  const add = (state, g, lo, hi, f, parent) => {
    let held = 0; // drop it when a cheaper way in already allows the same heights
    for (let l = head[state]; l >= 0; l = col.next[l]) { if (col.g[l] <= g + 1 && col.lo[l] <= lo + 0.3 && col.hi[l] >= hi - 0.3) return; held++; }
    if (held >= 10) return;
    if (count === cap) { cap *= 2; for (const c in col) { const b = new col[c].constructor(cap); b.set(col[c]); col[c] = b; } }
    const l = count++; col.state[l] = state; col.g[l] = g; col.lo[l] = lo; col.hi[l] = hi; col.f[l] = f; col.parent[l] = parent; col.next[l] = head[state]; head[state] = l;
    heap.push(l); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (col.f[heap[p]] <= f) break; heap[i] = heap[p]; i = p; } heap[i] = l;
  };
  const heap = [], pop = () => {
    const top = heap[0], l = heap.pop(), n = heap.length; if (n) { const f = col.f[l]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && col.f[heap[c + 1]] < col.f[heap[c]]) c++; if (col.f[heap[c]] >= f) break; heap[i] = heap[c]; i = c; } heap[i] = l; } return top;
  };
  // Carry the range of possible heights along a straight leg. Null when it closes: no track within grade and cut/fill.
  const leg = (x, y, ux, uy, len, lo, hi) => {
    const q = Math.ceil(len / SAMPLE_M), d = len / q, r = grade * d; let wet = 0;
    for (let s = 1; s <= q; s++) {
      const px = x + ux * d * s, py = y + uy * d * s; if (Math.abs(px) > H - 20 || Math.abs(py) > H - 20) return null;
      const i = Math.round((H - py) / w.step) * w.n + Math.round((px + H) / w.step); lo -= r; hi += r;
      if (w.waterKind[i]) { wet += d; lo = Math.max(lo, w.waterLevel[i] + 1); if (lo > hi) { fail(px, py, lo - hi, `water at ${w.waterLevel[i].toFixed(1)} m, highest possible track ${hi.toFixed(1)} m`); return null; } continue; }
      const g = groundAt(w, px, py), a = lo, b = hi; lo = Math.max(lo, g - cut); hi = Math.min(hi, g + cut);
      if (lo > hi) { fail(px, py, lo - hi, g > b ? `ground ${g.toFixed(1)} m, highest possible track ${b.toFixed(1)} m` : `ground ${g.toFixed(1)} m, lowest possible track ${a.toFixed(1)} m`); return null; }
    }
    return { lo, hi, wet };
  };
  const fail = (x, y, over, text) => dead.push({ x, y, over, text, d: dist(x, y, to[0], to[1]) }); // sorted out at the end
  const goalZ = groundAt(w, to[0], to[1]), z0 = groundAt(w, from[0], from[1]), i0 = Math.round((H - from[1]) / w.step) * w.n + Math.round((from[0] + H) / w.step);
  const guess = (x, y, lo, hi) => Math.max(dist(x, y, to[0], to[1]), (lo - goalZ - cut) / grade, (goalZ - cut - hi) / grade);
  const lo0 = from.length > 2 ? from[2] - 0.2 : w.waterKind[i0] ? w.waterLevel[i0] + 1 : z0 - cut, hi0 = from.length > 2 ? from[2] + 0.2 : w.waterKind[i0] ? w.waterLevel[i0] + 1 + cut : z0 + cut;
  const hx = heading === undefined ? null : [Math.sin(+heading * Math.PI / 180), Math.cos(+heading * Math.PI / 180)];
  moves.forEach((m, k) => { if (!hx || hx[0] * m.ux + hx[1] * m.uy > 0.9) add((reach * N + reach) * 16 + k, 0, lo0, hi0, guess(from[0], from[1], lo0, hi0), -1); });
  let near = { d: Infinity }, found = null, pops = 0, late = false;
  const place = (l) => { const c = Math.floor(col.state[l] / 16), gy = Math.floor(c / N); return [from[0] + (c - gy * N - reach) * cell, from[1] + (gy - reach) * cell]; };
  while (heap.length) {
    if ((++pops & 1023) === 0 && secs() > deadline) { late = true; break; }
    const l = pop(), st = col.state[l], h = st % 16, [x, y] = place(l), g = col.g[l], lo = col.lo[l], hi = col.hi[l];
    if (found && col.f[l] >= found.g) break;
    const d = dist(x, y, to[0], to[1]); if (d < near.d) near = { d, x, y, lo, hi, l };
    if (dead.length > 40000) { dead.sort((a, b) => a.d - b.d); dead.length = 5000; }
    if (d < 420 && d >= Math.min(END_LEG_M, 1) ) { // run straight in when the turn is gentle enough
      const ux = (to[0] - x) / d, uy = (to[1] - y) / d;
      if (g === 0 || ux * moves[h].ux + uy * moves[h].uy > 0.88 && d >= END_LEG_M) { const e = leg(x, y, ux, uy, d, lo, hi); if (e && (!found || g + d + e.wet * BRIDGE_COST < found.g)) found = { g: g + d + e.wet * BRIDGE_COST, l }; }
    }
    for (let t = -1; t <= 1; t++) {
      if (g === 0 && t) continue; const k = (h + t + 16) % 16, m = moves[k], c = Math.floor(st / 16), gx = c % N + m.x, gy = Math.floor(c / N) + m.y;
      if (gx < 0 || gy < 0 || gx >= N || gy >= N) continue;
      const e = leg(x, y, m.ux, m.uy, m.len, lo, hi); if (!e) continue;
      const g2 = g + m.len + e.wet * BRIDGE_COST + (t ? TURN_COST : 0), nx = x + m.ux * m.len, ny = y + m.uy * m.len;
      add((gy * N + gx) * 16 + k, g2, e.lo, e.hi, g2 + guess(nx, ny, e.lo, e.hi), l);
    }
  }
  const back = (l) => { const pts = []; for (; l >= 0; l = col.parent[l]) pts.push(place(l)); return pts.reverse(); };
  if (found) return { points: thin([...back(found.l), [to[0], to[1]]]), pops, cell };
  dead.sort((a, b) => a.d - b.d); const stops = []; for (const s of dead) if (stops.length < 4 && stops.every((o) => dist(o.x, o.y, s.x, s.y) > 200)) stops.push(s);
  return { points: null, near, nearPath: near.l === undefined ? [] : thin(back(near.l)), stops, pops, late, cell };
}
// Drop the points that lie on a straight.
const thin = (p) => p.filter((b, i) => { if (!i || i === p.length - 1) return true; const a = p[i - 1], c = p[i + 1]; return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1; });

const judge = (w, pts, grade, cut) => { const line = track(pts, RADIUS), p = railProfile(w, line, { grade, cut, start_z: from[2] }), c = tightestCurve(line); return { p, c, line }; };
const offHeading = ([a, b]) => heading !== undefined && ((b[0] - a[0]) * Math.sin(+heading * Math.PI / 180) + (b[1] - a[1]) * Math.cos(+heading * Math.PI / 180)) / dist(a[0], a[1], b[0], b[1]) < 0.88;
// Fewer corners, then corners nudged to where the ground suits the track, on the full ground.
function refine(w, pts, grade, cut, until) {
  const minR = LIMITS.rail_min_radius_m * 1.04, cost = (q) => { const { p, c } = judge(w, q, grade, cut); return (p.off_map || offHeading(q) ? 1e7 : 0) + Math.max(0, p.need_m - cut) * 2000 + Math.max(0, minR - c.radius) * 500 + p.length_m + p.bridge_m * BRIDGE_COST + q.length * 25; };
  let cur = pts.map((p) => [Math.round(p[0]), Math.round(p[1])]), best = cost(cur); cur[0] = pts[0]; cur[cur.length - 1] = pts[pts.length - 1];
  const take = (q) => { const c = cost(q); if (c < best - 0.01) { best = c; cur = q; return true; } return false; };
  for (let r = 0; r < 6; r++) {
    const was = best;
    for (let i = 1; i < cur.length - 1;) if (!take(cur.filter((_, j) => j !== i))) i++;
    for (let i = 1; i < cur.length - 2; i++) take([...cur.slice(0, i), [Math.round((cur[i][0] + cur[i + 1][0]) / 2), Math.round((cur[i][1] + cur[i + 1][1]) / 2)], ...cur.slice(i + 2)]);
    for (const s of [64, 32, 16, 8, 4]) for (let i = 1; i < cur.length - 1; i++) for (const [dx, dy] of HEADINGS) {
      if (secs() > until) return cur;
      const l = Math.sqrt(dx * dx + dy * dy); take(cur.map((p, j) => (j === i ? [p[0] + Math.round(dx / l * s), p[1] + Math.round(dy / l * s)] : p)));
    }
    if (was - best < 1) break;
  }
  return cur;
}
function describe(w, pts) {
  const { p, c } = judge(w, pts, LIMITS.rail_max_grade, LIMITS.rail_cut_fill_m), m = judge(w, pts, GRADE, CUT).p, lim = LIMITS.rail_min_radius_m * 0.98, ok = p.ok && c.radius >= lim;
  console.log(`${ok ? 'OK' : 'NOT OK'} at the limits (${LIMITS.rail_max_grade * 100}%, ${LIMITS.rail_cut_fill_m} m): ${Math.round(p.length_m)} m long, least cut/fill ${p.need_m.toFixed(1)} m, tightest curve ${Math.round(c.radius)} m${c.radius < lim ? ` at ${p2(c.x, c.y)}` : ''}, bridges ${Math.round(p.bridge_m)} m, track from ${p.z[0].toFixed(1)} to ${p.z[p.z.length - 1].toFixed(1)} m`);
  console.log(`   with margin (${(GRADE * 100).toFixed(1)}%, ${CUT} m): needs ${m.need_m.toFixed(1)} m${m.ok ? ', fits' : ''}`);
  if (!p.ok && p.worst) { const { high: a, low: b } = p.worst; console.log(`   worst: ground ${a.ground.toFixed(1)} m at ${p2(a.x, a.y)}, s ${Math.round(a.s)}, and ${b.ground.toFixed(1)} m at ${p2(b.x, b.y)}, s ${Math.round(b.s)}`); }
  return ok;
}

const layout = loadLayout(name), coarse = await makeWorld(layout, step), full = step === 4 ? coarse : await makeWorld(layout, 4);
const H = (coarse.n - 1) * coarse.step / 2; for (const p of [from, to]) if (Math.abs(p[0]) > H || Math.abs(p[1]) > H) { console.error(`${p2(p[0], p[1])} is off the map`); process.exit(2); }
console.log(`${layout.id ?? name}: ${p2(...from)} ground ${groundAt(full, from[0], from[1]).toFixed(1)} m to ${p2(...to)} ground ${groundAt(full, to[0], to[1]).toFixed(1)} m, ${Math.round(dist(from[0], from[1], to[0], to[1]))} m apart; ground ready in ${secs().toFixed(1)} s`);
let done = false, first = null;
for (const o of [{ grade: GRADE, cut: CUT, cell: CELL }, { grade: GRADE, cut: CUT, cell: Math.round(CELL * 2 / 3) }, { grade: LIMITS.rail_max_grade * 0.98, cut: LIMITS.rail_cut_fill_m * 0.95, cell: Math.round(CELL * 2 / 3) }]) {
  const r = search(coarse, { ...o, deadline: Math.min(DEADLINE_S, secs() + 5) });
  if (!r.points) { first ??= r; console.log(`   no line at ${(o.grade * 100).toFixed(1)}%, ${o.cut.toFixed(1)} m, cells ${o.cell} m: ${r.late ? 'out of time' : 'every way tried'} (${r.pops} steps, ${secs().toFixed(1)} s)`); continue; }
  const pts = refine(full, r.points, GRADE, CUT, secs() + 3.5);
  done = describe(full, pts); console.log(JSON.stringify(pts.map((p) => p.slice(0, 2)))); if (done) break;
}
if (!done && first?.near) {
  const n = first.near;
  console.log(`NO LINE. Nearest it got: ${p2(n.x, n.y)}, ${Math.round(n.d)} m short, track there between ${n.lo?.toFixed(1)} and ${n.hi?.toFixed(1)} m. Way there: ${JSON.stringify(first.nearPath)}`);
  for (const s of first.stops) console.log(`   stopped at ${p2(s.x, s.y)}, ${Math.round(s.d)} m from the goal: ${s.text} (${s.over.toFixed(1)} m beyond the ${CUT} m cut/fill)`);
  // what cut/fill would do it: shows which ground to reshape
  for (const cut of [10, 16, 25, 40]) {
    if (secs() > DEADLINE_S) break; const r = search(coarse, { grade: GRADE, cut, cell: CELL, deadline: DEADLINE_S }); if (!r.points) continue;
    console.log(`A line does exist with ${cut} m of cut/fill. Reshape the ground along it:`); const pts = refine(full, r.points, GRADE, CUT, Math.min(18, secs() + 3)); describe(full, pts); console.log(JSON.stringify(pts.map((p) => p.slice(0, 2)))); break;
  }
}
console.log(`${secs().toFixed(1)} s. The route needs "radius": ${RADIUS} in the layout to get these curves`);
process.exitCode = done ? 0 : 1;

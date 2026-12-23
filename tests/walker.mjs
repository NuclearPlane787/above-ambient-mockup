// The scripted walker: does the player's own body get from the field station to every main site, and as fast as the planner says?
// node tests/walker.mjs [--layout f] [--site refinery] [--slow] [--trunks]
// It takes the planner's walk (walkField, pathTo) and follows that line with the real body: keys and a heading, 60 steps a second,
// nothing else. It looks at one point AHEAD_M further along the line, holds W and turns towards it, as a player with a map would.
// Exit code 1 when a site isn't reached or the time differs by more than 5% from the planner's length at walking speed.
// --trunks puts the trees, boulders and other things in the way, as in the walk itself. --slow lists the places where it made less than half its pace for two seconds or more.
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { buildCover } from '../src/walk/cover.js';
import { createLand } from '../src/walk/land.js';
import { createBody } from '../src/walk/body.js';
import { walkField, pathTo } from '../src/checks.js';
import { REQUIRED_SITES, SPEEDS_M_S } from '../src/constants.js';
import { trunksNear } from '../src/walk/trunks.js';

const AHEAD_M = 3, FRAME_S = 1 / 60, ARRIVED_M = 1, MOST = 0.05;
const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? null : args[i + 1]; };
const read = (f) => JSON.parse(readFileSync(new URL(`../world/layouts/${f}`, import.meta.url), 'utf8')), index = read('index.json');
const entry = opt('layout') ? index.find((e) => e.id === opt('layout')) ?? { file: `${opt('layout')}.json`, name: opt('layout') } : index.find((e) => e.chosen) ?? index[0];

// Everything that can stand in the way, as in the walk
const inTheWay = async (land) => { const scatter = (await import('../src/walk/scatter.js')).createScatter(land); return [scatter, (await import('../src/walk/clutter.js')).createClutter(land, scatter), { solids: (await import('../src/walk/water.js')).waterSolids(land, land.W.geometry, land.L.trails ?? []) }]; };
// A player sees what stands in the way and walks round it. How far to turn (degrees) so that the next SEE_M metres are clear of the body's boxes: seen along
// the heading, boxes too close together to pass between count as one, and the shorter way round is taken. keep: the side taken last (-1 or 1), kept unless the other is much shorter.
const SEE_M = 9, SIDE_M = 0.55;
export function roundThings(body, yaw, keep = 0) {
  const s = Math.sin(yaw * Math.PI / 180), c = Math.cos(yaw * Math.PI / 180), seen = [];
  for (const b of body.solids) {
    if (b.z1 < body.z + 0.35 || b.z0 > body.z + 1.7) continue; const a = (b.heading ?? 0) * Math.PI / 180, sa = Math.sin(a), ca = Math.cos(a); let near = 1e9, far = -1e9, lo = 1e9, hi = -1e9;
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const dx = b.x + i * b.hx * sa + j * b.hy * ca - body.x, dy = b.y + i * b.hx * ca - j * b.hy * sa - body.y, f = dx * s + dy * c, l = dx * c - dy * s; near = Math.min(near, f); far = Math.max(far, f); lo = Math.min(lo, l); hi = Math.max(hi, l); }
    if (far > 0 && near < SEE_M) seen.push({ near: Math.max(0.5, near), lo: lo - SIDE_M, hi: hi + SIDE_M });
  }
  let lo = 0, hi = 0, near = 1e9; for (let more = true; more;) { more = false; for (const o of seen) if (!o.in && o.lo < hi + 1e-6 && o.hi > lo - 1e-6) { o.in = more = true; lo = Math.min(lo, o.lo); hi = Math.max(hi, o.hi); near = Math.min(near, o.near); } }
  if (near > 1e8) return 0; const left = -lo * (keep < 0 ? 0.4 : 1) < hi * (keep > 0 ? 0.4 : 1); return Math.max(-80, Math.min(80, Math.atan2(left ? lo : hi, near) * 180 / Math.PI));
}
// Follow a line; -> { arrived, time_s, far_m: how far it ever strayed, slow: [[x, y, seconds], ...] }
export function follow(land, line, { most_s = Infinity, watch = null, trunks = null } = {}) {
  const body = createBody(land, { x: line[0][0], y: line[0][1] }), go = { fwd: 1, side: 0, sprint: false, jump: false, yaw: 0 };
  const cum = [0]; for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const L = cum[cum.length - 1], end = line[line.length - 1], slow = []; let s = 0, i = 0, t = 0, far = 0, s0 = 0, t0 = 0, steps = 0; const near = trunks && trunksNear(body, ...trunks); let held = 0, aside = 0, side = 1, tries = 0, stuckAt = -99, steps_aside = 0, keep = 0, keptAt = -99, got = 0, gotAt = 0;
  while (t < most_s) {
    // how far along are we? the nearest place on the line, from here to a little further on
    let best = Infinity, bs = s;
    for (let k = i; k + 1 < line.length && cum[k] < s + 6; k++) {
      const a = line[k], b = line[k + 1], l = cum[k + 1] - cum[k]; if (!l) continue;
      const u = Math.max(0, Math.min(1, ((body.x - a[0]) * (b[0] - a[0]) + (body.y - a[1]) * (b[1] - a[1])) / (l * l))), d = Math.hypot(a[0] + (b[0] - a[0]) * u - body.x, a[1] + (b[1] - a[1]) * u - body.y);
      if (cum[k] + u * l >= s - 1e-9 && d < best) { best = d; bs = cum[k] + u * l; }
    }
    if (best < Infinity) { s = bs; far = Math.max(far, best); } while (i + 2 < line.length && cum[i + 1] <= s) i++;
    if (Math.hypot(end[0] - body.x, end[1] - body.y) < ARRIVED_M) return { arrived: true, time_s: t, far_m: far, slow, body, aside: steps_aside };
    let k = i; const at = Math.min(L, s + AHEAD_M); while (k + 2 < line.length && cum[k + 1] < at) k++;
    const a = line[k], b = line[k + 1], u = (at - cum[k]) / (cum[k + 1] - cum[k] || 1), tx = a[0] + (b[0] - a[0]) * u, ty = a[1] + (b[1] - a[1]) * u;
    go.yaw = Math.atan2(tx - body.x, ty - body.y) * 180 / Math.PI;
    if (near && !aside) { const by = roundThings(body, go.yaw, keep); if (by) { keep = Math.sign(by); keptAt = t; go.yaw += by; } else if (t - keptAt > 1) keep = 0; }
    // still held up by a boulder or a trunk, or sliding to and fro before it without getting on: a step to one side, then to the other, for longer each time, as anybody would
    if (near) { if (s > got + 1) { got = s; gotAt = t; } if (body.speed < 1.2 || t - gotAt > 2.5) held += FRAME_S; else if (!aside) held = 0; if (aside > 0) { aside -= FRAME_S; go.yaw += side * 75; if (aside <= 0) { aside = 0; held = 0; } } else if (held > 0.35) { tries = t - stuckAt < 12 ? tries + 1 : 1; stuckAt = t; side = tries % 2 ? 1 : -1; aside = 0.5 + 0.35 * tries; steps_aside++; } }
    near?.(body.x, body.y); body.step(FRAME_S, go); t += FRAME_S; watch?.(body, go, t);
    if (++steps % 120 === 0) { if (s - s0 < SPEEDS_M_S.walk) { const p = slow[slow.length - 1]; if (p && p.t === t0) { p.t = t; p.s += 2; } else slow.push({ x: body.x, y: body.y, s: 2, t, mode: body.mode }); } s0 = s; t0 = t; }
  }
  return { arrived: false, time_s: t, far_m: far, left_m: L - s, slow, body };
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const layout = read(entry.file), world = generate(layout, { step: 4 }), land = createLand(layout, world, buildCover(layout, world)), trunks = args.includes('--trunks') ? await inTheWay(land) : null, field = walkField(world, layout.start.x, layout.start.y);
  const main = Object.keys(REQUIRED_SITES), sites = [...main.map((id) => layout.sites.find((s) => s.id === id) ?? { id }), ...layout.sites.filter((s) => !main.includes(s.id))].filter((s) => s.id !== 'station' && (!opt('site') || s.id === opt('site')));
  console.log(`${entry.name}: from the field station (${layout.start.x}, ${layout.start.y}) at ${SPEEDS_M_S.walk} m/s, ${1 / FRAME_S} steps a second\n`);
  console.log('site                       planner m   on map m   planner s   walker s   differs   strayed'); let bad = 0;
  for (const s of sites) {
    const p = s.x === undefined ? null : pathTo(field, s.x, s.y), name = `${s.id}${main.includes(s.id) ? ' *' : ''}`.padEnd(24); if (!p) { console.log(`${name} the planner knows no walk there`); bad++; continue; }
    const plan = p.length_m / SPEEDS_M_S.walk, r = follow(land, p.line, { most_s: plan * 2 + 30, trunks }), d = r.time_s / plan - 1, ok = r.arrived && Math.abs(d) <= MOST; if (!ok) bad++;
    console.log(`${name} ${p.length_m.toFixed(0).padStart(11)} ${p.plan_m.toFixed(0).padStart(10)} ${plan.toFixed(1).padStart(11)} ${r.time_s.toFixed(1).padStart(10)} ${`${d >= 0 ? '+' : ''}${(d * 100).toFixed(2)}%`.padStart(9)} ${`${r.far_m.toFixed(1)} m`.padStart(9)}${r.aside ? `   ${r.aside} steps aside` : ''}${r.arrived ? '' : `   NOT ARRIVED: ${r.left_m.toFixed(0)} m short, at (${r.body.x.toFixed(1)}, ${r.body.y.toFixed(1)}), ${r.body.mode}`}${r.arrived && !ok ? '   TOO FAR OFF' : ''}`);
    if (args.includes('--slow')) for (const q of r.slow) console.log(`    slow for ${q.s} s at (${q.x.toFixed(1)}, ${q.y.toFixed(1)}), ${q.mode}`);
  }
  console.log(`\n* a main site. ${bad ? `${bad} of ${sites.length} FAILED` : `All ${sites.length} reached within ${MOST * 100}% of the planner's time.`}`);
  process.exit(bad ? 1 : 0);
}

// What is a walk like, minute by minute? For each way from the field station to a site: how long it takes, how often the country changes,
// how long you go without anything new, how much of the way you see a landmark, and how long before you arrive you see where you're going.
// node tools/pace.mjs [--layout f] [--gaps 60]      --gaps: also lists where you go that many seconds or more without anything new
// Something new: another kind of country (for 40 m or more), a waymark within 90 m, a site, a river, a railway, a trail, or a landmark that comes into view.
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { buildCover } from '../src/walk/cover.js';
import { createLand } from '../src/walk/land.js';
import { walkField, pathTo, lineOfSight } from '../src/checks.js';
import { SPEEDS_M_S, REQUIRED_SITES } from '../src/constants.js';

const STEP = 9, NEAR = 90, KIND_M = 40, args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? null : args[i + 1]; };
const read = (f) => JSON.parse(readFileSync(new URL(`../world/layouts/${f}`, import.meta.url), 'utf8')), index = read('index.json');
const entry = opt('layout') ? index.find((e) => e.id === opt('layout')) ?? { file: `${opt('layout')}.json` } : index.find((e) => e.chosen) ?? index[0];
const layout = read(entry.file), world = generate(layout, { step: 4 }), land = createLand(layout, world, buildCover(layout, world)), field = walkField(world, layout.start.x, layout.start.y);
const lands = (layout.regions ?? []).filter((r) => r.landmark).map((r) => r.landmark), lines = [...(layout.rivers ?? []).map((r) => ({ id: r.id, p: r.points })), ...(layout.routes ?? []).filter((r) => r.kind === 'rail').map((r) => ({ id: r.id, p: r.points })), ...(layout.trails ?? []).map((r) => ({ id: r.id, p: r.points }))].filter((l) => l.p?.length > 1);
const off = (p, x, y) => { let best = 1e9; for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], dx = p[i][0] - ax, dy = p[i][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y)); } return best; };
const main = Object.keys(REQUIRED_SITES), sites = [...main.map((id) => layout.sites.find((s) => s.id === id)), ...layout.sites.filter((s) => !main.includes(s.id))].filter((s) => s && s.id !== 'station'), mins = (m) => (m / SPEEDS_M_S.walk / 60).toFixed(1);

console.log(`${layout.name}: ways from the field station at ${SPEEDS_M_S.walk} m/s (sprint ${SPEEDS_M_S.sprint})\n\nsite                  km   walk min  sprint min  kinds  longest in one kind  new things  one every  longest without  a landmark in view  sees where it goes`);
const all = { m: 0, news: 0, gap: 0, view: 0, n: 0 };
for (const s of sites) {
  const p = pathTo(field, s.x, s.y); if (!p) { console.log(`${s.id}: no way there`); continue; }
  const pts = []; let left = 0; for (let i = 1; i < p.line.length; i++) { const [ax, ay] = p.line[i - 1], [bx, by] = p.line[i], l = Math.hypot(bx - ax, by - ay); while (left < l) { pts.push([ax + (bx - ax) * left / l, ay + (by - ay) * left / l]); left += STEP; } left -= l; }
  const scale = p.length_m / (pts.length * STEP), kinds = pts.map(([x, y]) => land.kind(x, y)), id = (k) => k?.id ?? k, news = new Set([0]), seen = new Set(), met = new Set(), used = new Set([id(kinds[0])]); let run = 0, longest = 0, kind = id(kinds[0]), view = 0, goal = pts.length;
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i], k = id(kinds[i]); run++;
    if (k !== kind) { let same = 0; while (i + same < pts.length && id(kinds[i + same]) === k && same * STEP < KIND_M) same++; if (same * STEP >= KIND_M) { longest = Math.max(longest, run); run = 0; kind = k; used.add(k); news.add(i); } }
    for (const m of layout.marks ?? []) if (!met.has(m) && Math.hypot(m.x - x, m.y - y) < NEAR) { met.add(m); news.add(i); }
    for (const l of lines) if (!met.has(l.id) && off(l.p, x, y) < 12) { met.add(l.id); news.add(i); } else if (met.has(l.id) && off(l.p, x, y) > 150) met.delete(l.id);
    for (const o of layout.sites) if (!met.has(o) && Math.hypot(o.x - x, o.y - y) < Math.max(...o.flat_m) / 2 + 20) { met.add(o); news.add(i); }
    if (i % 5 === 0) { let any = false; for (const m of lands) if (lineOfSight(world, x, y, 1.7, m.x, m.y, 4).visible) { any = true; if (!seen.has(m)) { seen.add(m); news.add(i); } } if (any) view++; if (goal === pts.length && lineOfSight(world, x, y, 1.7, s.x, s.y, Math.max(...s.flat_m) > 120 ? 40 : 6).visible) goal = i; else if (goal < pts.length && !lineOfSight(world, x, y, 1.7, s.x, s.y, Math.max(...s.flat_m) > 120 ? 40 : 6).visible) goal = pts.length; }
  }
  longest = Math.max(longest, run); const at = [...news].sort((a, b) => a - b), gaps = at.map((v, i) => (at[i + 1] ?? pts.length) - v), gap = Math.max(...gaps), M = STEP * scale; all.m += p.length_m; all.news += at.length; all.gap = Math.max(all.gap, gap * M); all.view += view; all.n += Math.floor((pts.length - 1) / 5);
  console.log(`${`${s.id}${main.includes(s.id) ? ' *' : ''}`.padEnd(20)}${(p.length_m / 1000).toFixed(1).padStart(4)} ${mins(p.length_m).padStart(9)} ${(p.length_m / SPEEDS_M_S.sprint / 60).toFixed(1).padStart(11)} ${String(used.size).padStart(6)} ${`${mins(longest * M)} min`.padStart(20)} ${String(at.length).padStart(11)} ${`${Math.round(p.length_m / at.length / SPEEDS_M_S.walk)} s`.padStart(10)} ${`${Math.round(gap * M / SPEEDS_M_S.walk)} s (${Math.round(gap * M)} m)`.padStart(16)} ${`${Math.round(view / Math.floor((pts.length - 1) / 5) * 100)}% of the way`.padStart(19)} ${`${mins((pts.length - goal) * M)} min before`.padStart(19)}`);
  if (opt('gaps')) at.forEach((v, i) => { const t = gaps[i] * M / SPEEDS_M_S.walk; if (t >= +opt('gaps')) console.log(`    ${Math.round(t)} s from (${pts[v].map(Math.round)}) to (${pts[Math.min(pts.length - 1, v + gaps[i])].map(Math.round)}), ${id(kinds[v])}`); });
}
console.log(`\n* a main site. All ways together: something new every ${Math.round(all.m / all.news / SPEEDS_M_S.walk)} s, never more than ${Math.round(all.gap / SPEEDS_M_S.walk)} s without; a landmark in view on ${Math.round(all.view / all.n * 100)}% of the way. Trees are left out of what can be seen.`);

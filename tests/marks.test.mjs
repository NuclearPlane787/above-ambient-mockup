// The things to steer by on the chosen map: known kinds and true sizes, standing where they can stand, and never far apart on
// the way from the station to any site. AA_SAY=1 prints the numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { measure } from '../src/checks.js';
import { nearestOnLine, resample, siteDistance, siteFrame } from '../src/geometry.js';
import { MARKS, reachOf, seedOf, markGap } from '../src/marks.js';
import { climateField } from '../src/climate.js';

const L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url), 'utf8')), W = generate(L, { step: 4 }), { n, h, waterKind } = W, H = 4032, say = (...a) => process.env.AA_SAY && console.log(...a);
const idx = (x, y) => Math.max(0, Math.min(n - 1, Math.round((H - y) / 4))) * n + Math.max(0, Math.min(n - 1, Math.round((x + H) / 4))), z = (x, y) => h[idx(x, y)], sites = L.sites.map((s) => [s, siteFrame(s)]), rivers = W.geometry.rivers.map((r) => r.points ?? r.line).filter(Boolean);

test('every mark has its own id, a known kind, a size that kind can have, and a place on the map', () => {
  assert.ok(L.marks.length >= 100, `${L.marks.length} marks`); assert.equal(new Set(L.marks.map((m) => m.id)).size, L.marks.length); assert.equal(new Set(L.marks.map(seedOf)).size, L.marks.length);
  for (const m of L.marks) { const k = MARKS[m.kind]; assert.ok(k, m.id); assert.ok(m.size_m >= k.size[0] && m.size_m <= k.size[1], `${m.id}: ${m.size_m} m, a ${k.name} is ${k.size.join(' to ')} m`); assert.ok(Math.abs(m.x) < H - 40 && Math.abs(m.y) < H - 40, m.id); assert.ok(m.yaw_deg >= 0 && m.yaw_deg <= 360, m.id); }
});
test('marks stand on dry ground, off the tracks, the sites and each other', () => {
  const rails = W.geometry.routes.filter((r) => r.kind === 'rail').map((r) => r.line), wrong = [];
  for (const m of L.marks) {
    const R = reachOf(m); if (waterKind[idx(m.x, m.y)]) wrong.push(`${m.id} stands in water`); if (Math.hypot(z(m.x + 6, m.y) - z(m.x - 6, m.y), z(m.x, m.y + 6) - z(m.x, m.y - 6)) / 12 > 0.6) wrong.push(`${m.id} stands on a wall`);
    for (const l of rails) if (nearestOnLine(l, m.x, m.y).d < R + 4) wrong.push(`${m.id} is on a railway`); for (const [s, f] of sites) if (siteDistance(s, m.x, m.y, f) < R) wrong.push(`${m.id} is on ${s.name}`);
    for (const o of L.marks) if (o !== m && Math.hypot(o.x - m.x, o.y - m.y) < R + reachOf(o)) wrong.push(`${m.id} touches ${o.id}`);
  }
  assert.deepEqual(wrong, []); const gap = markGap(L.marks); assert.ok(gap(L.marks[0].x, L.marks[0].y) < 0); assert.equal(gap(5000, 5000), Infinity);
});
test('each region has kinds of its own, so a mark also says where you are', () => {
  const F = climateField(L), home = (x, y) => { const m = F.sample(x, y); let k = 0; for (let i = 1; i < m.w.length; i++) if (m.w[i] > m.w[k]) k = i; return F.regions[k].id; }, by = {};
  const named = L.marks.filter((m) => m.name); assert.equal(new Set(named.map((m) => m.name)).size, named.length, 'no two of the same name'); assert.ok(named.length <= 12, 'a name is for the few');   // a thing with a name of its own (The Eye, The Doorway, The Keyhole) says where you are by itself
  for (const m of L.marks) if (!['cairn', 'pole'].includes(m.kind) && !m.name) { const r = home(m.x, m.y); ((by[m.kind] ??= {})[r] ??= 0); by[m.kind][r]++; } say(JSON.stringify(by));
  for (const [kind, r] of Object.entries(by)) { const all = Object.values(r).reduce((a, b) => a + b, 0), top = Object.values(r).sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0); assert.ok(top / all >= 0.8, `${kind} is spread over ${Object.keys(r).join(', ')}`); }
  const seen = new Set(Object.values(by).flatMap((r) => Object.keys(r))); assert.deepEqual(L.regions.map((r) => r.id).filter((id) => !seen.has(id)), []);
});
test('on every way from the station, something to steer by at least every 300 m', () => {
  for (const s of L.sites) if (s.id !== 'station') {
    const line = resample(measure(L, W, [L.start.x, L.start.y], [s.x, s.y]).walk_line, 10); let last = 0, worst = 0, at = null;
    line.forEach(([x, y], i) => { const near = L.marks.some((m) => Math.hypot(m.x - x, m.y - y) < 130) || L.sites.some((q) => Math.hypot(q.x - x, q.y - y) < 200) || L.regions.some((r) => Math.hypot(r.landmark.x - x, r.landmark.y - y) < 200) || rivers.some((l) => nearestOnLine(l, x, y).d < 25); if (near) last = i; else if ((i - last) * 10 > worst) { worst = (i - last) * 10; at = [Math.round(x), Math.round(y)]; } });
    say(`${s.name}: ${(line.length / 100).toFixed(1)} km, at most ${worst} m with nothing near${at ? `, up to ${at}` : ''}`); assert.ok(worst <= 300, `${s.name}: ${worst} m, up to ${at}`);
  }
});

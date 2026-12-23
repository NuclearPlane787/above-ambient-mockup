// The same pictures every time: each region at eye level at three hours, and every border between two regions from both sides.
// node tools/lookbook.mjs regions <views.json> [09,13,17.1]    then tools/walkshots.mjs takes them. Names: basin-1-0900
// node tools/lookbook.mjs air <views.json> [hour]              the same from above: air-basin (220 m up), air-basin-lava (170 m up, across the border)
// node tools/lookbook.mjs borders <views.json> [hour]          names: basin-lava-a (from the first, looking across), basin-lava-b (from the other side, looking back)
// node tools/lookbook.mjs ways <views.json> [metres]           what a walker sees on the way from the station to every site, looking ahead, every 150 m; a stretch two ways share comes once: refinery-1650
import { readFileSync, writeFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { neighbours } from '../src/checks-world.js';
import { walkField, pathTo } from '../src/checks.js';
import { inPolygon } from '../src/geometry.js';
import { REGION_MAIN_SITE } from '../src/constants.js';
const [what, file, extra] = process.argv.slice(2), L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url), 'utf8')), deg = (a, b) => Math.round((Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360);
// Two or three places in each region where a player is bound to come by: [x, y, yaw]
export const SPOTS = {
  valley: [[-2740, 2280, 150], [-2930, 1180, 60], [-1800, 640, 175]], basin: [[-2200, -500, 100], [-2720, -128, 250], [-1250, -250, 60]], lava: [[-2170, -1290, 218], [-3471, -1488, 130], [-2550, -2960, 20]],
  knuckles: [[-180, -300, 60], [120, -930, 325], [-544, 63, 160]], coast: [[-559, -1504, 165], [-1000, -1780, 110], [330, -2050, 235]], lakeland: [[1600, 640, 250], [1924, 226, 62], [3150, -120, 200]],
  north: [[-330, 2500, 60], [-560, 2330, 20], [-760, 1300, 45]], glacier: [[560, 1500, 45], [3060, 1090, 330], [250, 1500, 70]], plateau: [[1850, -900, 60], [2330, -760, 185], [2879, -1488, 290]], airfield: [[2100, -2700, 350], [1600, -3170, 100], [650, -2300, 120]],
};
if (what === 'regions') {
  const hours = (extra ?? '9,13,17.1').split(',').map(Number), name = (h) => `${String(Math.floor(h)).padStart(2, '0')}${String(Math.round(h % 1 * 60)).padStart(2, '0')}`;
  writeFileSync(file, JSON.stringify(Object.entries(SPOTS).flatMap(([id, list]) => list.flatMap(([x, y, yaw], i) => hours.map((hour) => ({ name: `${id}-${i + 1}-${name(hour)}`, x, y, yaw, pitch: 1, hour }))))));
} else if (what === 'ways') {
  const W = generate(L, { step: 4 }), field = walkField(W, L.start.x, L.start.y), every = Number(extra ?? 150), main = Object.values(REGION_MAIN_SITE), views = [], sites = L.sites.filter((s) => Math.hypot(s.x - L.start.x, s.y - L.start.y) > 50).sort((a, b) => a.era - b.era || main.includes(b.id) - main.includes(a.id));
  for (const s of sites) {
    const line = pathTo(field, s.x, s.y)?.line; if (!line) { console.log(`${s.id}: no way there`); continue; } const at = (m) => { let left = m; for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i], l = Math.hypot(bx - ax, by - ay); if (left <= l || i === line.length - 1) { const t = Math.min(1, left / (l || 1)); return [ax + (bx - ax) * t, ay + (by - ay) * t]; } left -= l; } }; const long = line.slice(1).reduce((q, v, i) => q + Math.hypot(v[0] - line[i][0], v[1] - line[i][1]), 0);
    for (let m = every / 2; m < long - 30; m += every) { const a = at(m), b = at(Math.min(long, m + 70)); if (views.some((v) => Math.hypot(v.x - a[0], v.y - a[1]) < every * 0.6)) continue; views.push({ name: `${s.id}-${String(Math.round(m)).padStart(4, '0')}`, x: Math.round(a[0]), y: Math.round(a[1]), yaw: deg(a, b), pitch: 1, hour: 9 + 4 * m / long }); }
  }
  writeFileSync(file, JSON.stringify(views)); console.log(`${views.length} views: ${sites.map((s) => `${s.id} ${views.filter((v) => v.name.startsWith(`${s.id}-`)).length}`).join(', ')}`);
} else if (what === 'borders' || what === 'air') {
  const W = generate(L, { step: 4 }), { n, h, waterKind, ice } = W, H = 4032, idx = (x, y) => Math.max(1, Math.min(n - 2, Math.round((H - y) / 4))) * n + Math.max(1, Math.min(n - 2, Math.round((x + H) / 4))), tan = (x, y) => { const i = idx(x, y); return Math.hypot(h[i + 1] - h[i - 1], h[i + n] - h[i - n]) / 8; }, views = [], sites = new Map([...[...L.sites].reverse().map((s) => [s.region, s]), ...Object.entries(REGION_MAIN_SITE).map(([r, id]) => [r, L.sites.find((s) => s.id === id)]).filter(([, s]) => s)]);     // a region's main site, or else its first one
  const good = (x, y) => Math.abs(x) < 3950 && Math.abs(y) < 3950 && !waterKind[idx(x, y)] && !ice[idx(x, y)] && tan(x, y) < 0.5;
  for (const { a, b } of neighbours(L.regions)) {                     // along the shared outline: the spot with the gentlest ground on both sides, nearest to the line between the two main sites
    const sa = sites.get(a.id) ?? a.landmark, sb = sites.get(b.id) ?? b.landmark, mid = [(sa.x + sb.x) / 2, (sa.y + sb.y) / 2]; let best = null;
    for (let i = 0; i < a.polygon.length; i++) {
      const p = a.polygon[i], q = a.polygon[(i + 1) % a.polygon.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < 1) continue; let nx = (q[1] - p[1]) / len, ny = -(q[0] - p[0]) / len;
      for (let s = 10; s < len; s += 25) {
        const x = p[0] + (q[0] - p[0]) * s / len, y = p[1] + (q[1] - p[1]) * s / len; let sign = 0; for (const d of [40, 120, 200, 300, 420]) for (const k of [1, -1]) if (!sign && inPolygon(b.polygon, x + nx * d * k, y + ny * d * k)) sign = k; if (!sign) continue; const ux = nx * sign, uy = ny * sign; let bad = 0, steep = 0;
        for (let d = -170; d <= 170; d += 17) { const X = x + ux * d, Y = y + uy * d; if (!good(X, Y)) bad++; steep = Math.max(steep, tan(X, Y)); } const v = bad * 900 + steep * 700 + Math.hypot(x - mid[0], y - mid[1]); if (!best || v < best.v) best = { v, x, y, ux, uy };
      }
    }
    if (!best) { console.log(`${a.id} and ${b.id}: no shared border found`); continue; } const { x, y, ux, uy } = best, A = [x - ux * 130, y - uy * 130], B = [x + ux * 130, y + uy * 130], r = Math.round;
    if (what === 'air') { const far = [x - ux * 480, y - uy * 480]; views.push({ name: `air-${a.id}-${b.id}`, x: r(far[0]), y: r(far[1]), yaw: deg(far, B), pitch: -17, up: 170, hour: Number(extra ?? 13) }); continue; }
    for (const [k, from, to] of [['a', A, B], ['b', B, A]]) views.push({ name: `${a.id}-${b.id}-${k}`, x: r(from[0]), y: r(from[1]), yaw: deg(from, to), pitch: 1, hour: Number(extra ?? 13) }); console.log(`${a.name} to ${b.name}: ${r(x)}, ${r(y)}`);
  }
  if (what === 'air') for (const [id, [[x, y, yaw]]] of Object.entries(SPOTS)) views.push({ name: `air-${id}`, x, y, yaw, pitch: -15, up: 220, hour: Number(extra ?? 13) });
  writeFileSync(file, JSON.stringify(views)); console.log(`${views.length} views`);
}

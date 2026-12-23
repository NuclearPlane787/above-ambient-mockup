// "Where am I?" with a reader in place of a player: thirty fixed places, four pictures of each (north, east, south, west), a guess, a score.
// node tools/whereami.mjs places <places.json>                     thirty places, spread over the regions, for world F (they are kept in tests/places-30.json)
// node tools/whereami.mjs views <places.json> <views.json> [hour]   the views for tools/walkshots.mjs, named p01-1n, p01-2e, p01-3s, p01-4w
// node tools/whereami.mjs score <places.json> <answers.json>        answers: [{ "place": "p01", "x": 100, "y": -200 }, ...], more than one for a place is fine
import { readFileSync, writeFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { buildCover } from '../src/walk/cover.js';
import { createLand } from '../src/walk/land.js';
import { pickPlaces, reachFrom, judge, byRegion, median, regionAt } from '../src/walk/guess.js';
const [what, file, other, extra] = process.argv.slice(2), read = (f) => JSON.parse(readFileSync(f, 'utf8')), L = read(new URL('../world/layouts/f.json', import.meta.url)), SEED = 23;

if (what === 'places') {
  const W = generate(L, { step: 4 }), land = createLand(L, W, buildCover(L, W)), list = pickPlaces(land, 30, SEED, reachFrom(land, L.start.x, L.start.y).has).map((p, i) => ({ id: `p${String(i + 1).padStart(2, '0')}`, x: p.x, y: p.y, region: p.region }));
  writeFileSync(file, `[\n${list.map((p) => ` ${JSON.stringify(p)}`).join(',\n')}\n]\n`); console.log(`${list.length} places`);
} else if (what === 'views') {
  writeFileSync(other, JSON.stringify(read(file).flatMap((p) => [['1n', 0], ['2e', 90], ['3s', 180], ['4w', 270]].map(([k, yaw]) => ({ name: `${p.id}-${k}`, x: p.x, y: p.y, yaw, pitch: 1, hour: Number(extra ?? 11) })))));
} else if (what === 'score') {
  const places = new Map(read(file).map((p) => [p.id, p])), all = read(other).filter((a) => places.has(a.place)).map((a) => ({ ...judge(places.get(a.place).region, places.get(a.place), a, 0, 0), place: a.place })), { all: sum, rows } = byRegion(all, L), pad = (t, n) => String(t).padEnd(n);
  console.log(`${pad('Region', 20)}${pad('guesses', 9)}${pad('median', 10)}${pad('within 1 km', 13)}most often taken for`); for (const r of [...rows, { name: 'All', ...sum }]) console.log(`${pad(r.name, 20)}${pad(r.n, 9)}${pad(`${Math.round(r.median_m)} m`, 10)}${pad(`${Math.round(r.close * 100)}%`, 13)}${r.taken_for ?? ''}`);
  const by = [...places.values()].map((p) => ({ p, m: median(all.filter((a) => a.place === p.id).map((a) => a.m)), to: all.filter((a) => a.place === p.id).map((a) => `${a.m} m (${regionAt(L, a.gx, a.gy)?.name})`) })).filter((q) => q.m !== null).sort((a, b) => b.m - a.m);
  console.log('\nWorst first:'); for (const q of by) if (q.m > 600) console.log(`${q.p.id} (${q.p.x}, ${q.p.y}) ${regionAt(L, q.p.x, q.p.y)?.name}: ${q.to.join(', ')}`); console.log(`\n${by.filter((q) => q.m <= 1000).length} of ${by.length} places within 1 km (median guess)`);
} else console.log('places, views or score');

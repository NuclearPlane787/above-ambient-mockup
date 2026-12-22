// node --test tests/world.test.mjs: what every shipped layout must generate, and what a broken one must survive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { climateAt } from '../src/climate.js';
import { worldJson } from '../src/export.js';
import { RESOURCES, REQUIRED_SITES, REGION_MAIN_SITE } from '../src/constants.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../world/layouts/${f}`, import.meta.url), 'utf8')), index = read('index.json');
const sha = (a) => createHash('sha256').update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)).digest('hex');
const prints = (w) => ['h', 'waterKind', 'waterLevel', 'frozen', 'ice'].map((k) => `${k} ${sha(w[k])}`);
// v0.1.0 brief: region: [mean, swing]
const CLIMATE = { valley: [-12, 8], basin: [12, 9], coast: [6, 4], airfield: [6, 5], glacier: [-22, 5], plateau: [-8, 9] };

for (const entry of index) {
  const layout = read(entry.file), asRead = structuredClone(layout), step = entry.chosen ? 4 : 8, world = generate(layout, { step }), { n, h, waterKind, waterLevel, geometry } = world, name = `${entry.id}, ${step} m`;
  const cell = (x, y) => Math.round((4032 - y) / step) * n + Math.round((x + 4032) / step);

  test(`${name}: two generations are byte-identical, and the layout is left as it was`, () => {
    assert.deepEqual(prints(generate(layout, { step })), prints(world)); assert.deepEqual(layout, asRead); assert.equal(n, 8064 / step + 1);
  });
  test(`${name}: heights inside -60 to 1440 m, on height.png's steps`, () => {
    let bad = 0; for (const v of h) if (!(v >= -60 && v <= 1440) || Math.fround(Math.round((v + 60) / 1500 * 65535) / 65535 * 1500 - 60) !== v) bad++;
    assert.equal(bad, 0);
  });
  test(`${name}: lakes and sea level, their beds below them`, () => {
    const levels = new Set(geometry.lakes.map((l) => Math.fround(l.surface))), found = new Set(); let sea = 0, above = 0, dry = 0;
    for (let i = 0; i < h.length; i++) {
      if (waterKind[i] === 1) found.add(waterLevel[i]); if (waterKind[i] === 3 && waterLevel[i] !== 0) sea++;
      if (waterKind[i] && h[i] >= waterLevel[i]) above++; if (!waterKind[i] && waterLevel[i]) dry++;
    }
    assert.deepEqual([...found].sort(), [...levels].sort()); assert.deepEqual({ sea, above, dry }, { sea: 0, above: 0, dry: 0 });
  });
  test(`${name}: river surfaces never rise`, () => {
    assert.ok(geometry.rivers.length);
    for (const r of geometry.rivers) r.points.forEach((p, i) => assert.ok(!i || p[2] <= r.points[i - 1][2], `${r.id} at point ${i}`));
  });
  test(`${name}: every site dry and exactly flat at its height`, () => {
    for (const id in REQUIRED_SITES) {
      const s = layout.sites.find((q) => q.id === id), a = (s.heading_deg ?? 90) * Math.PI / 180, seen = new Set(); let wet = 0;
      for (let i = 0; i < h.length; i++) {
        const dx = (i % n) * step - 4032 - s.x, dy = 4032 - Math.floor(i / n) * step - s.y;
        if (Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) > s.flat_m[0] / 2 || Math.abs(dy * Math.sin(a) - dx * Math.cos(a)) > s.flat_m[1] / 2) continue;
        seen.add(h[i]); if (waterKind[i]) wet++;
      }
      assert.equal(seen.size, 1, `${id}: ${seen.size} different heights`); assert.ok(Math.abs([...seen][0] - s.z) < 0.012, id); assert.equal(wet, 0, `${id} is wet`);
    }
  });
  test(`${name}: the brief's climate`, () => {
    for (const [region, [mean, swing]] of Object.entries(CLIMATE)) {
      const s = layout.sites.find((q) => q.id === REGION_MAIN_SITE[region]), z = h[cell(s.x, s.y)], cold = climateAt(layout, s.x, s.y, z, 5), warm = climateAt(layout, s.x, s.y, z, 14);
      if (region === 'valley') { assert.ok(Math.abs(cold + 20) <= 0.1, `station ${cold} at 05:00`); assert.ok(Math.abs(warm + 4) <= 0.1, `station ${warm} at 14:00`); }
      assert.ok(Math.abs((cold + warm) / 2 - mean) <= 0.3, `${region}: mean ${(cold + warm) / 2}, ${mean} wanted`); assert.ok(Math.abs((warm - cold) / 2 - swing) <= 0.3, `${region}: swing ${(warm - cold) / 2}, ${swing} wanted`);
    }
    for (const w of worldJson(layout, world).water) if (w.kind !== 'glacier') assert.ok(w.deep_water_c >= -1 && w.deep_water_c <= 4, `${w.id}: deep water at ${w.deep_water_c}`);
  });
  test(`${name}: every resource, region and site there, every id used once`, () => {
    for (const r in RESOURCES) assert.ok(layout.deposits.some((d) => d.resource === r), r);
    for (const r in REGION_MAIN_SITE) assert.ok(layout.regions.some((q) => q.id === r), r);
    for (const [k, list] of Object.entries(layout)) if (Array.isArray(list) && list[0]?.id !== undefined) {
      const ids = list.map((o) => o.id); assert.ok(ids.every(Boolean), `${k} without an id`); assert.deepEqual(ids.filter((v, i) => ids.indexOf(v) !== i), [], k);
    }
  });
}

test('a junk or half-drawn layout still generates', async (t) => {
  const sq = [[-500, -500], [500, -500], [500, 500], [-500, 500]], line = [[-900, 0, 50], [900, 0, 20]], full = read(index[0].file);
  const LISTS = ['areas', 'ridges', 'rivers', 'valleys', 'cliffs', 'lakes', 'sea', 'glaciers', 'features', 'geology', 'regions', 'deposits', 'sites', 'routes'];
  const cases = {
    empty: {}, 'only a seed': { seed: 5 }, 'empty lists': Object.fromEntries(LISTS.map((k) => [k, []])), 'null lists': Object.fromEntries(LISTS.map((k) => [k, null])),
    'one-point lines': { ridges: [{ id: 'r', points: [[0, 0, 100]] }], rivers: [{ id: 'v', points: [[0, 0, 10]], width: 10, depth: 1 }], valleys: [{ id: 'w', points: [[0, 0, 10]] }], cliffs: [{ id: 'c', points: [[0, 0, 50, 10]] }], routes: [{ id: 't', kind: 'rail', points: [[0, 0]] }] },
    'lines without points': Object.fromEntries(['ridges', 'rivers', 'valleys', 'cliffs', 'routes'].map((k) => [k, [{ id: k }]])),
    'empty polygons': Object.fromEntries(['areas', 'lakes', 'sea', 'glaciers'].map((k) => [k, [{ id: k, polygon: [], points: [] }]])),
    'no polygons': Object.fromEntries(['areas', 'lakes', 'sea', 'glaciers'].map((k) => [k, [{ id: k }]])),
    'two-point polygons': Object.fromEntries(['areas', 'lakes', 'sea', 'glaciers'].map((k) => [k, [{ id: k, polygon: sq.slice(0, 2), points: line }]])),
    'a point drawn twice': { ridges: [{ id: 'r', points: [[0, 0, 100], [0, 0, 100]] }], rivers: [{ id: 'v', points: [[5, 5, 10], [5, 5, 10], [5, 5, 9]], width: 10 }], routes: [{ id: 't', kind: 'rail', points: [[0, 0], [0, 0], [300, 0]] }] },
    'a glacier without a middle line': { glaciers: [{ id: 'g', polygon: sq }] },
    'a lake with only an outline': { lakes: [{ id: 'l', polygon: sq }] }, 'a river with only a line': { rivers: [{ id: 'v', points: line }] },
    'a site without a height': { sites: [{ id: 's', x: 0, y: 0, flat_m: [100, 100] }] }, 'a site without a size': { sites: [{ id: 's', x: 0, y: 0, z: 50 }] },
    'a feature with only a place': { features: [{ id: 'f', kind: 'cone', x: 0, y: 0 }] }, 'a cliff following nothing': { cliffs: [{ id: 'c', follow: 'gone', points: [[0, 0, 50, 10], [200, 0, 50, 10]] }] },
    'off the map': { ridges: [{ id: 'r', points: [[9000, 9000, 100], [9900, 9000, 100]] }], features: [{ id: 'f', kind: 'mesa', x: 9000, y: 0, r: 100, height: 50 }], sites: [{ id: 's', x: 9000, y: 0, z: 50, flat_m: [100, 100] }] },
    ...Object.fromEntries(LISTS.map((k) => [`the shipped one without ${k}`, { ...full, [k]: undefined }])),
  };
  for (const [what, layout] of Object.entries(cases)) await t.test(what, () => {
    const w = generate(layout, { step: 32 }); let bad = 0; for (const v of w.h) if (!Number.isFinite(v)) bad++;
    assert.equal(bad, 0, `${bad} heights are not numbers`);
  });
});

// node --test tests/verify-export.test.mjs
// Does the second checker catch what v0.2.0's rules forbid? A small made-up world passes everything, then one thing at a
// time is broken in it. Nothing here comes from src/, not even the PNG writer: the files are made by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateSync } from 'node:zlib';
import { readGrey, verify } from './verify-export.mjs';

// A grey PNG of 8 or 16 bits. Row y is packed with filter y % 5, so a reader has to know them all.
function png(w, h, bits, v) {
  const n = bits / 8, L = w * n, raw = Buffer.alloc((L + 1) * h); let up = new Uint8Array(L);
  for (let y = 0; y < h; y++) {
    const row = new Uint8Array(L), f = y % 5, o = y * (L + 1); raw[o] = f;
    for (let x = 0; x < w; x++) if (n === 2) { row[2 * x] = v[y * w + x] >> 8; row[2 * x + 1] = v[y * w + x] & 255; } else row[x] = v[y * w + x];
    for (let i = 0; i < L; i++) {
      const a = i < n ? 0 : row[i - n], b = up[i], c = i < n ? 0 : up[i - n], p = a + b - c, [pa, pb, pc] = [a, b, c].map((q) => Math.abs(p - q));
      raw[o + 1 + i] = row[i] - [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
    }
    up = row;
  }
  const part = (name, data) => { const body = Buffer.concat([Buffer.from(name, 'latin1'), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = bits;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}

// ---- the world: a plain 20 m up, 64 m a sample. Cold in the north-west, warm in the north-east, a tableland behind a
// cliff in the south-east with a ramp up its west and its north side, a sea along the south, and a lake with an island by
// the first chemical works. ----
const N = 127, S = 64, HALF = 4032, box = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]], within = (x, y, a, b, c, d) => x >= a && x <= c && y >= b && y <= d;
const X = (i) => i % N * S - HALF, Y = (i) => HALF - Math.floor(i / N) * S;
const LAKE = [300, 1000, 1200, 1900], ISLE = [650, 1350, 850, 1550], SEA = [-4040, -4040, 4040, -3300], CLIFF = 1500;   // the tableland: x > 1500 and y < -300
const rise = (x, y) => within(x, y, 850, -3230, CLIFF, -2790) ? (x - 850) / 650 : within(x, y, 3170, -300, 3610, 350) ? (350 - y) / 650 : 0;   // 17 degrees
const NAMES = ['timber clay limestone copper rubiginite coal sand helkite mauvelite dolomite xanthelite', 'oil gas salt cyanopyrite alumbrite fluorite', 'nixite wichtite borax pure_quartz kelainite'].map((s) => s.split(' '));
const REGIONS = [['valley', [1, 2, 3], [-4032, 0, -500, 4032], -8, 'station'], ['basin', [4], [-500, 0, 4032, 4032], 8, 'refinery'], ['coast', [5], [-4032, -4032, 1500, 0], 3, 'power'], ['table', [6, 7, 8], [1500, -4032, 4032, 0], -9, 'icehead']];
const mean = (x, y) => {                                 // each region's own temperature, melting into the next over 1,600 m; the tableland stops at its cliff
  let sum = 0, all = 0;
  for (const [id, , b, t] of REGIONS) {
    if ((id === 'table') !== within(x, y, 1500, -4040, 4040, -300)) continue;
    const d = Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])), w = Math.max(0, 1 - d / 800) ** 2 + 1e-9; sum += w * t; all += w;
  }
  return sum / all;
};
const KINDS = [['cold', -Infinity, -4], ['mild', -4, 5], ['warm', 5, Infinity]];

function world() {
  const h = new Float64Array(N * N), kind = new Uint8Array(N * N), heat = new Float64Array(505 * 505);
  const dry = (x, y) => !within(x, y, ...SEA) && !(within(x, y, ...LAKE) && !within(x, y, ...ISLE));
  for (let i = 0; i < h.length; i++) h[i] = dry(X(i), Y(i)) ? within(X(i), Y(i), CLIFF, -4040, 4040, -300) ? 220 : 20 + 200 * rise(X(i), Y(i)) : -20;
  for (let i = 0; i < heat.length; i++) heat[i] = mean(i % 505 * 16 - HALF, HALF - Math.floor(i / 505) * 16);
  const count = [0, 0, 0], sum = [0, 0, 0]; let land = 0;
  for (let i = 0; i < kind.length; i++) { const t = mean(X(i), Y(i)), k = KINDS.findIndex(([, a, b]) => t >= a && t < b); kind[i] = k; if (dry(X(i), Y(i))) { land++; count[k]++; sum[k] += t; } }
  // A blade of ice on the border between two kinds: half and half there, whole elsewhere.
  const masks = KINDS.map((_, k) => Uint8Array.from(kind, (v, i) => { const next = i % N < N - 1 ? kind[i + 1] : v; return v === next ? (v === k) * 255 : (v === k) * 128 + (next === k) * 127; }));
  // Deposits on a loose grid, each resource's copies far apart: 11 x 4 + 6 x 3 + 5 x 2.
  const list = NAMES.flatMap((r, g) => r.flatMap((resource) => Array.from({ length: 4 - g }, () => resource))), spots = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) { const x = -3700 + c * 920, y = 3700 - r * 850; if (dry(x, y) && !within(x, y, CLIFF - 200, -4040, CLIFF + 100, 0)) spots.push([x, y]); }
  const deposits = list.map((resource, i) => { const [x, y] = spots[i * 23 % spots.length]; return { id: `${resource}${i}`, resource, x: x + i % 3, y, z: 0, radius_m: 80, depth_m: 5, grade: 0.5, kind: 'rich', region: 'valley' }; });
  const site = (id, era, x, y, w, l = w) => ({ id, era, x, y, flat_m: [w, l], heading_deg: 90, region: REGIONS.find((r) => within(x, y, ...r[2]))[0] });
  const json = {
    version: 1, units: 'm', size_m: 8064, sea_level_m: 0, start: { x: -2200, y: 2000 },
    height: { file: 'height.png', samples: N, spacing_m: S, min_m: -60, max_m: 1440 },
    regions: REGIONS.map(([id, eras, b, t, main_site]) => ({ id, name: id, eras, polygon: box(...b), climate: { mean_c: t, swing_c: 5, wind_from_deg: 0, wind_m_s: 3 }, landmark: 'a stone', why: 'test', main_site })),
    water: [
      { id: 'mere', kind: 'lake', surface_m: 19, deep_water_c: 2, frozen: false, polygon: box(...LAKE) },
      { id: 'beck', kind: 'river', surface_m: 0, deep_water_c: 2, frozen: false, width_m: 6, flow_m3_s: 1.5, sink_mw: 31.5, line: [[-1000, -2800, 19.9, 3], [-1000, -3320, 0, 6]], polygon: box(-1003, -3320, -997, -2800) },
      { id: 'sea', kind: 'sea', surface_m: 0, deep_water_c: 2, frozen: false, sink_mw: null, polygon: box(...SEA) },
      { id: 'ice', kind: 'glacier', surface_m: 220, deep_water_c: null, frozen: true, sink_mw: 9, polygon: box(3300, -2000, 4000, -1200) },
    ],
    deposits, routes: [], geology: [], cliffs: [{ id: 'edge', line: [[4032, -300, 220, 20], [CLIFF, -300, 220, 20], [CLIFF, -4000, 220, 20]] }],
    sites: [site('station', 1, -2200, 2000, 60), site('refinery', 4, 1700, 1400, 400), site('works', 4, 700, 600, 400), site('power', 5, -2000, -2700, 300), site('power_2', 5, 600, -2700, 300), site('icehead', 6, 1900, -2550, 100), site('ice_2', 6, 2600, 3000, 100)],
    climate: { file: 'climate.png', samples: 505, spacing_m: 16, min_c: -40, max_c: 40 },
    biomes: KINDS.map(([id], k) => ({ index: k, id, name: id, mean_c: sum[k] / count[k], wetness: 0.5, share: count[k] / land, layer: `layers/${id}.png` })),
  };
  // The lake's water: what its outline holds, less the island, as the grid has them.
  let all = 0, wet = 0; for (let i = 0; i < h.length; i++) if (within(X(i), Y(i), ...LAKE)) { all++; if (h[i] < 19) wet++; }
  json.water[0].sink_mw = Math.round(900 * 900 * wet / all * 200 / 1e5) / 10;
  return { json, h, kind, heat, masks, drop: new Set() };
}
// Break something, write the files, run the wanted checks. -> { failed: ids, why: text, res }
function run(only, change = () => {}, options = {}) {
  const w = world(); change(w.json, w);
  const files = new Map([['climate.png', png(505, 505, 16, w.heat.map((t) => Math.round((t + 40) / 80 * 65535)))], ['biomes.png', png(N, N, 8, w.kind)], ...KINDS.map(([id], k) => [`layers/${id}.png`, png(N, N, 8, w.masks[k])])].filter(([name]) => !w.drop.has(name)));
  if (w.extra) files.set(w.extra, files.get('biomes.png'));
  const res = verify(w.json, png(N, N, 16, w.h.map((v) => Math.round((v + 60) / 1500 * 65535))), {
    anySize: true, only, ...options, files: { read: (f) => files.get(f) ?? null, list: (dir) => [...files.keys()].filter((f) => f.startsWith(`${dir}/`)).map((f) => f.slice(dir.length + 1)) },
  });
  return { res, failed: res.checks.filter((c) => !c.ok).map((c) => c.id), why: res.checks.flatMap((c) => c.items.filter((i) => !i.ok).map((i) => `${c.id}: ${i.text}`)).join('\n') };
}
const caught = (id, words, change, options) => { const r = run([id], change, options); assert.deepEqual(r.failed, [id], r.why || 'nothing was caught'); assert.match(r.why, words); };
const passes = (id, change, options) => { const r = run([id], change, options); assert.deepEqual(r.failed, [], r.why); return r; };
const move = (json, resource, k, x, y) => Object.assign(json.deposits.filter((d) => d.resource === resource)[k], { x, y });
const flip = (v, w) => v.map((_, i) => v[(w - 1 - Math.floor(i / w)) * w + i % w]);
// Temperatures jump by `by` east of x, fading out again over the next 1,200 m.
const jump = (w, x, by) => w.heat.forEach((t, i) => { const d = i % 505 * 16 - HALF - x; if (d >= 0) w.heat[i] = t + by * Math.max(0, 1 - d / 1200); });

test('8-bit and 16-bit grey, with every row filter', () => {
  let s = 5; const v = Array.from({ length: 41 * 23 }, () => (s = s * 48271 % 2147483647) & 65535);
  assert.deepEqual([...readGrey(png(41, 23, 16, v), 16, 'a').values], v);
  assert.deepEqual([...readGrey(png(41, 23, 8, v.map((q) => q & 255)), 8, 'a').values], v.map((q) => q & 255));
  assert.throws(() => readGrey(png(41, 23, 8, v), 16, 'height.png'), /height.png is 8-bit/);
});
test('the good world passes all eight, and without the files only the first eleven run', () => {
  const r = run(null, () => {}, { only: ['places', 'empty', 'hub', 'choice', 'sinks', 'borders', 'biomes', 'layers'] });
  assert.deepEqual(r.failed, [], r.why); assert.equal(r.res.checks.length, 9); assert.ok(r.res.checks.every((c) => !c.missing));
  const w = world(); assert.equal(verify(w.json, png(N, N, 16, w.h.map((v) => Math.round((v + 60) / 1500 * 65535))), { anySize: true }).checks.length, 11);
});

test('places: moved away onto another one, a chain of three, 250 m exactly, and one nobody can walk to', () => {
  caught('places', /oil: 2 separate places \(2 within 250 m.*count as one\), 3 wanted/, (j) => { const a = j.deposits.find((d) => d.resource === 'oil'); move(j, 'oil', 1, a.x + 240, a.y); });
  caught('places', /oil: 1 separate place /, (j) => { const a = j.deposits.find((d) => d.resource === 'oil'); move(j, 'oil', 1, a.x + 200, a.y); move(j, 'oil', 2, a.x + 400, a.y); });
  passes('places', (j) => { const a = j.deposits.find((d) => d.resource === 'oil'); move(j, 'oil', 1, a.x + 250, a.y); });
  caught('places', /salt: 2 separate places/, (j) => move(j, 'salt', 0, 750, -3700));                       // out in the deep sea
  caught('places', /borax: 0 separate places/, (j) => { j.deposits = j.deposits.filter((d) => d.resource !== 'borax'); });
});
test('empty land: too much of it, and too far on the whole', () => {
  caught('empty', /[2-4]\d\.\d % of the dry land is more than 1000 m/, (j) => { j.deposits = j.deposits.filter((d) => d.x < 300); });
  caught('empty', /half of the dry land is within \d+ m of a deposit \(under 500/, (j) => { j.deposits = j.deposits.filter((d) => d.x < -800); });
});
test('no hub: a wall with one gate makes one, a wall with five does not', () => {
  const wall = (gates) => (j, w) => { for (let i = 0; i < w.h.length; i++) if (Math.abs(X(i) + 700) < 40 && !gates.some((y) => Math.abs(Y(i) - y) < 150)) w.h[i] = 900; };
  caught('hub', /[4-6]\d\.\d % of 11,175 walks pass the busiest 400 m square, about \(-\d+, [4-9]\d\d\)/, wall([700]));
  const open = passes('hub', wall([3500, 2100, 700, -900, -2500])).res.checks[1].items.filter((i) => i.value); assert.equal(open.length, 3);
});
test('choice: one site too few, too small, too far, or the same one twice', () => {
  caught('choice', /Era 5: 1 site of/, (j) => { j.sites = j.sites.filter((s) => s.id !== 'power_2'); });
  caught('choice', /Era 4: 1 site of.*works .*only 300 x 400 m/, (j) => { j.sites.find((s) => s.id === 'works').flat_m = [300, 400]; });
  caught('choice', /Era 6: 1 site of.*ice_2 \d{4,5} m/, (j) => { j.start = { x: -3900, y: -2500 }; Object.assign(j.sites.find((s) => s.id === 'ice_2'), { x: 3300, y: 3500 }); });
  caught('choice', /power and power_2 are 200 m apart, so they're one site/, (j) => { const [a, b] = j.sites.filter((s) => s.era === 5); Object.assign(b, { x: a.x + 200, y: a.y }); });
});
test('sinks: a lake too small, frozen, too far; and sums that differ from ours', () => {
  const only = (j, x, y) => { j.sites = j.sites.filter((s) => s.era !== 4 || s.id === 'refinery'); if (x) Object.assign(j.sites.find((s) => s.id === 'refinery'), { x, y }); };
  caught('sinks', /refinery, 40 MW.*no open water within 1500 m takes that much: mere \d+ MW/, (j) => { only(j); j.water[0].polygon = box(800, 1400, 1200, 1900); j.water[0].sink_mw = 40; });
  caught('sinks', /refinery.*none there at all/, (j) => { only(j); j.water[0].frozen = true; });
  caught('sinks', /refinery.*none there at all/, (j) => only(j, 3200, 2500));
  caught('sinks', /mere \(lake\): 7\d\.\d ha of water \(its outline holds 81.0 ha, \d\.\d of them dry\).*world.json says 162/, (j) => { j.water[0].sink_mw = 162; });   // the island counted as water
  caught('sinks', /beck \(river\): 1.5 m3 a second take 31.5 MW; world.json says 33/, (j) => { j.water[1].sink_mw = 33; });
  passes('sinks', (j) => { j.water[1].sink_mw = 32.2; });                                                      // 2 %
  caught('sinks', /power_2, 200 MW.*no open water/, (j) => { j.water[2].sink_mw = 150; });
});
test('borders: a sudden step, a cliff that excuses it, and a cliff that is not there', () => {
  caught('borders', /valley to basin.*at most \d+\.\d C in 100 m at \(-?\d+, 1\d\d\d\)/, (j, w) => jump(w, -1500, 6));
  passes('borders', (j, w) => jump(w, -1500, 2));
  caught('borders', /coast to table \(power to icehead\).*at most 1\d\.\d C/, (j) => { j.cliffs = []; });       // the tableland's own edge, unless the file has its cliff
  assert.match(passes('borders').res.checks[1].items.map((i) => i.text).join('\n'), /1\d\.\d C across cliff edge/);
  caught('borders', /cliff painted is there, but the ground can be walked/, (j, w) => { jump(w, -1500, 6); j.cliffs.push({ id: 'painted', line: [[-1500, 4000, 90, 20], [-1500, 0, 90, 20]] }); });
  passes('borders', (j, w) => { jump(w, -1500, 6); j.water[3].polygon = box(-1500, -4000, -1400, 4000); });        // a glacier's own edge
  caught('borders', /climate.png seems to be north and south swapped/, (j, w) => { w.heat = flip(w.heat, 505); });
  caught('borders', /climate.png is 505 x 505; world.json says 253 samples/, (j) => { j.climate.samples = 253; });
});
test('biomes: an unknown index, a share that is off, a picture upside down', () => {
  caught('biomes', /index 9, 1 samples, first at \(-?\d+, -?\d+\)/, (j, w) => { w.kind[700] = 9; });
  caught('biomes', /the shares add up to 1.0100/, (j) => { j.biomes[0].share += 0.01; });
  caught('biomes', /the farthest off is/, (j) => { j.biomes[0].share += 0.0015; j.biomes[1].share -= 0.0015; });
  passes('biomes', (j) => { j.biomes[0].share += 0.0008; j.biomes[1].share -= 0.0008; });
  caught('biomes', /biomes.png seems to be/, (j, w) => { w.kind = flip(w.kind, N); });
  caught('biomes', /named twice: 1/, (j) => { j.biomes[2].index = 1; });
});
test('layers: one off at one point, two swapped, one missing, one too many', () => {
  caught('layers', /1 points don't add up to 255, the first at \(-?\d+, -?\d+\) with 254/, (j, w) => { const i = w.masks[1].indexOf(255, 5000); w.masks[1][i]--; });
  caught('layers', /1 points don't add up to 255.*with 256/, (j, w) => { const i = w.masks[1].indexOf(0, 5000); w.masks[1][i]++; });
  caught('layers', /where biomes.png says cold, warm is the stronger layer/, (j) => { [j.biomes[0].layer, j.biomes[2].layer] = [j.biomes[2].layer, j.biomes[0].layer]; });
  caught('layers', /mild: layers\/mild.png isn't there/, (j, w) => w.drop.add('layers/mild.png'));
  caught('layers', /in the folder, but no kind's: old.png/, (j, w) => { w.extra = 'layers/old.png'; });
});
test('what is not exported yet fails, or is only said with allowMissing', () => {
  const none = (j, w) => { delete j.climate; delete j.cliffs; delete j.biomes; for (const q of j.water) { delete q.sink_mw; delete q.flow_m3_s; } for (const f of ['climate.png', 'biomes.png', ...KINDS.map(([id]) => `layers/${id}.png`)]) w.drop.add(f); };
  const only = ['sinks', 'borders', 'biomes', 'layers'], strict = run(only, none), kind = run(only, none, { allowMissing: true });
  assert.deepEqual(strict.failed, only, strict.why); assert.match(strict.why, /borders: not exported yet: "climate"/); assert.match(strict.why, /sinks: not exported yet: flow_m3_s of rivers/);
  assert.deepEqual(kind.failed, [], kind.why); assert.ok(kind.res.checks.slice(1).every((c) => c.missing));
});

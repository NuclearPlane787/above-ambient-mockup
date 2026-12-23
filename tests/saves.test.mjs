// The saves module on both of its stores, and the import check. node --test tests/saves.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { get, set, remove, saveKey, saveNamed, listNamed, parseLayout, reshape, FEATURES } from '../src/ui/saves.js';
import { KINDS } from '../src/ui/editor.js';
import { generate } from '../src/gen/generate.js';
import { heatSinks } from '../src/checks-world.js';

class Storage {                                          // Object.keys(localStorage) lists the keys, as in a browser
  getItem(k) { return Object.hasOwn(this, k) ? this[k] : null; }
  setItem(k, v) { this[k] = String(v); }
  removeItem(k) { delete this[k]; }
}
const bridge = () => { const m = new Map(); return { getSync: (id, k) => m.get(`${id}/${k}`) ?? null, setSync: (id, k, v) => { if (!/^[a-z0-9._\-/]+$/.test(k)) return false; m.set(`${id}/${k}`, structuredClone(v)); return true; }, removeSync: (id, k) => m.delete(`${id}/${k}`), keysSync: (id) => [...m.keys()].filter((k) => k.startsWith(`${id}/`)).map((k) => k.slice(id.length + 1)) }; };
const layout = { format: 1, start: { x: 0, y: 0 }, ridges: [{ id: 'r', points: [[0, 0, 5], [9, 9, 5]] }] };
const tri = [[0, 0], [9, 0], [9, 9]], shipped = JSON.parse(readFileSync(new URL('../world/layouts/b.json', import.meta.url)));

for (const [name, setup] of [['localStorage', () => { globalThis.localStorage = new Storage(); delete globalThis.GameDumpSaves; }], ['GameDumpSaves', () => { globalThis.localStorage = new Storage(); globalThis.GameDumpSaves = bridge(); }]]) {
  test(`named saves and the working copy: ${name}`, () => {
    setup();
    assert.equal(get('autosave'), null); assert.deepEqual(listNamed(), []);
    assert.ok(set('autosave', { base: 'a', layout })); assert.deepEqual(get('autosave').layout, layout);
    for (const n of ['Low pass', 'low-pass', '얼음 계곡', '<b>x</b>', '../..']) assert.ok(saveNamed(n, 'a', layout), n);
    assert.deepEqual(new Set(listNamed().map((s) => s.name)), new Set(['Low pass', 'low-pass', '얼음 계곡', '<b>x</b>', '../..']));
    saveNamed('Low pass', 'b', layout); assert.equal(listNamed().length, 5); assert.equal(get(saveKey('Low pass')).base, 'b');
    assert.ok(remove(saveKey('Low pass'))); assert.equal(listNamed().length, 4);
    if (name === 'GameDumpSaves') assert.equal(Object.keys(localStorage).length, 0); else assert.ok(Object.keys(localStorage).every((k) => k.startsWith('gamedump:above-ambient:')));
  });
}
test('a full or blocked store says so', () => {
  delete globalThis.GameDumpSaves; globalThis.localStorage = { getItem() { throw new Error(); }, setItem() { throw new Error(); } };
  assert.equal(set('autosave', 1), false); assert.equal(get('autosave'), null);
});
test('import: good layouts pass, broken ones say why', () => {
  const l = parseLayout(JSON.stringify(layout)); assert.deepEqual(l.ridges, layout.ridges); assert.deepEqual(l.deposits, []);
  for (const [bad, why] of [['{', /not JSON/], ['null', /format/], ['{"format":2}', /format/], ['{"format":1}', /start/],
    [{ ...layout, lakes: {} }, /lakes/], [{ ...layout, lakes: [{ id: 'l', polygon: [[0, 0], [1, 1]] }] }, /"lakes" item 1 \(l\) needs a "polygon"/], [{ ...layout, sites: [{ id: 's', x: 'a', y: 1 }] }, /"sites" item 1 \(s\) needs numbers for x and y/],
    [{ ...layout, ridges: [{ id: 'r', points: [[0, 0], [9, 9]] }] }, /x, y, z\]/], [{ ...layout, rivers: [{ id: 'r', width: 9, points: [[0, 0, null], [9, 9, 1]] }] }, /surface z/], [{ ...layout, rivers: [{ id: 'r', points: [[0, 0, 2], [9, 9, 1]] }] }, /"width"/],
    [{ ...layout, valleys: [{ id: 'v', along: 'rail', points: [[0, 0], [9, 9]] }] }, /"valleys"/], [{ ...layout, glaciers: [{ id: 'g', polygon: tri }] }, /"glaciers"/], [{ ...layout, cliffs: [{ id: 'c', points: [[0, 0, 9], [9, 9, 9]] }] }, /z foot/],
    [{ ...layout, lakes: [{ id: 'l', polygon: tri }] }, /"surface"/], [{ ...layout, sites: [{ id: 's', x: 0, y: 1, flat_m: 60 }] }, /flat_m/], [{ ...layout, sites: [{ x: 0, y: 1, flat_m: [6, 6] }] }, /"id"/],
    [{ ...layout, regions: [{ id: 'g', polygon: tri, eras: [1], landmark: { x: 0, y: 0 } }] }, /climate/], [{ ...layout, regions: [{ id: 'g', polygon: tri, eras: [1], climate: { mean_c: 1, swing_c: 2 } }] }, /landmark/],
    [{ ...layout, areas: [{ id: 'a', polygon: tri, soft: 'wide' }] }, /"soft" that is not a number/], [{ ...layout, erosion: { k: 'x' } }, /erosion/], [{ ...layout, ridges: [null] }, /list of items/]])
    assert.throws(() => parseLayout(typeof bad === 'string' ? bad : JSON.stringify(bad)), why);
  assert.doesNotThrow(() => parseLayout(JSON.stringify({ ...layout, cliffs: [{ id: 'c', follow: 'lake', points: [[0, 0, 9], [9, 9, 9]] }] })));
  for (const id of ['b', 'd', 'e', 'f']) assert.doesNotThrow(() => parseLayout(readFileSync(new URL(`../world/layouts/${id}.json`, import.meta.url), 'utf8')), id);
  assert.ok(shipped.valleys.some((v) => v.along) && shipped.cliffs.some((c) => c.follow), 'b has a valley along a railway and a cliff that follows a shore');
});
test('any kind chosen for a new feature draws at once, can be read again, and can be changed to any other', () => {
  const f = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url), 'utf8')), x = -1000, y = -600, bare = generate(f, { step: 32 }).h;
  for (const kind of FEATURES) {
    const o = reshape({ id: 'feature_1', x, y, ...KINDS.features.make() }, kind, 60), l = { ...f, features: [...f.features, o] }, w = generate(l, { step: 32 }); assert.ok(w.h.every(Number.isFinite), kind); assert.ok(w.h.some((v, i) => Math.abs(v - bare[i]) > 2), `${kind} shows`); assert.doesNotThrow(() => parseLayout(JSON.stringify(l)), kind);
    for (const next of FEATURES) { const q = reshape(structuredClone(o), next, 60); assert.equal(q.kind, next); assert.doesNotThrow(() => parseLayout(JSON.stringify({ ...f, features: [q] })), `${kind} to ${next}`); assert.ok(q.points ? Math.hypot(q.points[0][0] - x, q.points[0][1] - y) < 200 : q.x !== undefined && Math.hypot(q.x - x, q.y - y) < 200, `${kind} to ${next} stays where it was`); }
  }
});
test('a new river brings a flow, so the Sinks check can work it out', () => {
  const f = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url), 'utf8')); f.rivers.push({ id: 'river_1', ...KINDS.rivers.make(), points: [[-1200, -500, 60], [-900, -900, 40]] });
  const k = heatSinks(f, generate(f, { step: 32 })).find((q) => q.id === 'river_1'); assert.ok(k.mw > 0, k.why);
});

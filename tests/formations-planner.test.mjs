// The planner's side of the formations: the files, the bake's helpers, the symbols, the sixteenth check, the exports, the layer. node --test tests/formations-planner.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { buildShape, block, ball, union, cut, limb, ROCK } from '../src/formations/kit.js';
import { writeGlb, readGlb } from '../src/formations/glb.js';
import { all, toMap, groundAt, heightOf, footOf, hasMesh, SYMBOLS } from '../src/formations/list.js';
import { WISHES, TAKEN } from '../src/formations/symbols.js';
import { weld, symbolOf, measure, MOST_BYTES, MOST_TOGETHER, MOST_POINTS } from '../tools/formations.mjs';
import { PINPOINT, WORLD_CHECKS, oneOfAKind, pinpoint } from '../src/checks-world.js';
import { WALK_TOOLS, walkField } from '../src/checks.js';
import { worldJson, heightPng } from '../src/export.js';
import { verify } from './verify-export.mjs';
import { parseLayout } from '../src/ui/saves.js';
import { createEditor, itemOf, KINDS } from '../src/ui/editor.js';
import { LAYERS, leftPanel, rightPanel } from '../src/ui/panels.js';
import { drawMap } from '../src/ui/draw.js';

const F = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url), 'utf8')), folder = new URL('../world/export/formations/', import.meta.url);
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not within ${tol} of ${b}`);
const shape = (f, box, more) => ({ look: 'granite', colour: ROCK.granite, size: [20, 20, 20], cell: 0.8, tris: 1500, make: () => ({ f, box, paint: () => [0.2, 0.1, 0.05, 2, 0.5] }), ...more });
const arch = () => buildShape('test_arch', shape(cut(block([0, 8, 0], [12, 8, 4]), block([0, 3, 0], [6, 7, 9])), [-14, 0, -6, 14, 18, 6]));

test('a file is glTF as the standard says, and reads back as the same mesh', () => {
  const m = arch(), b = writeGlb(m, { name: 'arch', extras: { title: 'The Arch' } }), dv = new DataView(b.buffer), jl = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + jl)));
  assert.equal(dv.getUint32(0, true), 0x46546c67); assert.equal(dv.getUint32(4, true), 2); assert.equal(dv.getUint32(8, true), b.length); assert.equal(jl % 4, 0); assert.equal(dv.getUint32(20 + jl, true) % 4, 0); assert.equal(b.length, 28 + jl + dv.getUint32(20 + jl, true));
  assert.equal(j.asset.version, '2.0'); const { attributes: A, indices, mode } = j.meshes[0].primitives[0], acc = j.accessors; assert.equal(mode, 4); assert.deepEqual([acc[A.POSITION], acc[A.NORMAL]].map((a) => a.componentType), [5126, 5126]); assert.ok(acc[A.COLOR_0].normalized && acc[A.COLOR_0].type === 'VEC4');
  for (const v of j.bufferViews) assert.equal(v.byteOffset % 4, 0); for (let k = 0; k < 3; k++) { const p = [...m.position].filter((_, i) => i % 3 === k); assert.equal(acc[A.POSITION].min[k], Math.min(...p)); assert.equal(acc[A.POSITION].max[k], Math.max(...p)); }
  assert.ok(b.length <= 36 * m.position.length / 3 + 4 * m.index.length + 2000, 'at most 36 bytes a corner'); assert.equal(acc[indices].count, m.index.length);
  const r = readGlb(b); assert.equal(r.name, 'arch'); assert.equal(r.extras.title, 'The Arch'); assert.deepEqual(r.position, m.position); assert.deepEqual(r.normal, m.normal); assert.deepEqual([...r.index], [...m.index]);
  for (let i = 0; i < m.color.length; i++) near(r.color[i], m.color[i], 1e-5); for (let i = 0; i < m.more.length; i++) near(r.more[i], m.more[i], i % 4 === 3 ? 0.051 : 0.003, `more ${i % 4}`);
  assert.deepEqual(writeGlb(r, { name: 'arch', extras: { title: 'The Arch' } }), b); assert.deepEqual(readGlb(b.buffer).position, m.position);                 // the walk hands it an ArrayBuffer
  const shifted = new Uint8Array(b.length + 1); shifted.set(b, 1); assert.deepEqual(readGlb(shifted.subarray(1)).position, m.position); assert.throws(() => readGlb(b.subarray(0, 40)), /GLB/); assert.throws(() => writeGlb({ ...m, index: [] }), /no triangles/);
});
test('welding takes corners away, not triangles and not edges', () => {
  // two triangles over one edge, each with its own corners, their light `deg` apart
  const pair = (deg, look = 2) => { const a = deg * Math.PI / 180, N = [0, 1, 0], M = [Math.sin(a), Math.cos(a), 0]; return { position: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 1]), normal: Float32Array.from([...N, ...N, ...N, ...M, ...M, ...M]), color: new Float32Array(18).fill(0.3), more: Float32Array.from([2, 1, 0.5, 0, 2, 1, 0.5, 0, 2, 1, 0.5, 0, look, 1, 0.5, 0, look, 1, 0.5, 0, look, 1, 0.5, 0]), index: Uint32Array.from([0, 1, 2, 3, 5, 4]) }; };
  assert.equal(weld(pair(10)).position.length / 3, 4); assert.equal(weld(pair(30)).position.length / 3, 6, 'an edge stays an edge'); assert.equal(weld(pair(0, 3)).position.length / 3, 6, 'two kinds of rock stay two');
  for (const m of [arch(), pair(10)]) { const w = weld(m), P = (q, i) => [0, 1, 2].map((k) => q.position[q.index[i] * 3 + k]); assert.equal(w.index.length, m.index.length); for (let i = 0; i < m.index.length; i++) { assert.deepEqual(P(w, i), P(m, i)); const a = m.index[i] * 3, b = w.index[i] * 3; assert.ok(m.normal[a] * w.normal[b] + m.normal[a + 1] * w.normal[b + 1] + m.normal[a + 2] * w.normal[b + 2] > 0.94, "a corner's light turned too far"); } }
});
test('the axes: the front looks where yaw_deg says, and the land lies as the shape will find it', () => {
  const f = { x: 100, y: 50, yaw_deg: 90 }, to = toMap(f), at = (u, v) => to(u, v).map((q) => Math.round(q * 1e6) / 1e6 + 0); assert.deepEqual(at(0, -10), [110, 50]); assert.deepEqual(at(10, 0), [100, 40]); assert.deepEqual(toMap({ x: 0, y: 0 })(0, -10).map(Math.round), [-0, 10].map((v) => v + 0));
  const slope = (x) => 20 + x * 0.1, g = groundAt((x) => slope(x), f); near(g(0, 0), 0, 1e-9); near(g(0, -10), 1, 1e-9); assert.equal(footOf(() => -7, f), 0);                      // in the sea it stands on the water's edge
  const n = 5, w = { n, step: 10, h: Float32Array.from({ length: 25 }, (_, i) => (i % 5) * 2) }, h = heightOf(w); near(h(-20, 0), 0, 1e-3); near(h(5, 3), 5, 1e-3); near(h(900, 0), 8, 0.01);
});
const points = (d) => (d.match(/[ML]/g) ?? []).length, loops = (d) => d.split('Z').filter(Boolean).map((l) => [...l.matchAll(/-?\d*\.?\d+/g)].map(Number).reduce((a, v, i) => (i % 2 ? a.at(-1).push(v) : a.push([v]), a), [])), area = (l) => l.reduce((s, [x, y], i) => { const [a, b] = l[(i + 1) % l.length]; return s + x * b - a * y; }, 0) / 2;
test('a symbol is the outline from the front: holes stay holes, left stays left, it stands on 6', () => {
  const ring = buildShape('test_ring', shape(cut(block([0, 9, 0], [9, 9, 3]), limb([0, 10, -9], [0, 10, 9], 4)), [-11, 0, -5, 11, 20, 5])), d = symbolOf(ring), L = loops(d); assert.equal(L.length, 2); assert.ok(points(d) <= MOST_POINTS); const [a, b] = L.map(area).sort((x, y) => Math.abs(y) - Math.abs(x)); assert.ok(a * b < 0, 'the hole runs the other way round'); near(Math.abs(b) / Math.abs(a), Math.PI * 16 / 324, 0.05);
  const xs = L.flat().map((p) => p[0]), ys = L.flat().map((p) => p[1]); assert.ok(Math.min(...xs) >= -8 && Math.max(...xs) <= 8 && Math.min(...ys) >= -8); assert.equal(Math.max(...ys), 6);
  const horn = buildShape('test_horn', shape(union(limb([-6, 0, 0], [-6, 6, 0], 3), limb([6, 0, 0], [6, 17, 0], 3)), [-11, 0, -5, 11, 22, 5])), tall = loops(symbolOf(horn)).flat().reduce((m, p) => (p[1] < m[1] ? p : m)); assert.ok(tall[0] < 0, 'who looks at its front has its right on his left');
  const s = measure(horn, () => 0); near(s.w, 18, 0.8); near(s.h, 20, 0.6); const hill = symbolOf(buildShape('test_ball', shape(ball([0, 6, 0], 7), [-9, 0, -9, 9, 15, 9])), () => 4); assert.ok(hill, 'what lies in the ground is not drawn');
});
test('every formation has a symbol of its own, and the layout, the wishes and the files agree', () => {
  const list = all(F), seen = new Map(); assert.equal(list.length, 51); assert.equal(new Set(list.map((f) => f.name)).size, 51);
  for (const f of list) { const d = SYMBOLS[f.id]; assert.ok(d, `${f.id} has no symbol`); assert.match(d, /^(M-?[\d.]+[- ][\d.]+(L-?[\d.]+[- ][\d.]+)+Z)+$/); assert.ok(points(d) <= MOST_POINTS && points(d) >= 3, f.id); assert.ok(!seen.has(d), `${f.id} looks like ${seen.get(d)}`); seen.set(d, f.id); for (const [x, y] of loops(d).flat()) assert.ok(Math.abs(x) <= 8 && y >= -8 && y <= 6, f.id); assert.equal(Math.max(...loops(d).flat().map((p) => p[1])), 6, f.id); }
  for (const id of [...Object.keys(WISHES), ...Object.keys(TAKEN)]) assert.ok(list.some((f) => f.id === id), id); for (const f of all({ formations: [{ id: 'x', x: 1, y: 2, name: 'X' }] })) assert.deepEqual(f, { id: 'x', x: 1, y: 2, name: 'X', yaw_deg: 0 }); assert.deepEqual(all({}), []);
});
test('the baked files: all there, small enough, sound', { skip: !existsSync(folder) }, () => {
  let sum = 0; const files = readdirSync(folder).filter((f) => f.endsWith('.glb')); assert.deepEqual(files.map((f) => f.slice(0, -4)).sort(), all(F).filter(hasMesh).map((f) => f.id).sort());
  for (const f of files) { const b = readFileSync(new URL(f, folder)), m = readGlb(b); sum += b.length; assert.ok(b.length <= MOST_BYTES, `${f} has ${b.length} bytes`); assert.ok(m.index.length / 3 <= 9000, f); assert.equal(m.name, f.slice(0, -4)); assert.ok(m.index.every((i) => i < m.position.length / 3)); assert.ok(m.more.every((v, i) => i % 4 || v <= 8), f); }
  assert.ok(sum <= MOST_TOGETHER, `${sum} bytes together`);
});

// ---- the sixteenth check ----
function plain(size, step, height = () => 10) { const n = size / step + 1, h = new Float32Array(n * n); for (let i = 0; i < n * n; i++) h[i] = height((i % n) * step - size / 2, size / 2 - Math.floor(i / n) * step); return { n, step, h, waterKind: new Uint8Array(n * n), waterLevel: new Float32Array(n * n), frozen: new Uint8Array(n * n), ice: new Uint8Array(n * n), geometry: { rivers: [], lakes: [], sea: [], glaciers: [], routes: [], cliffs: [] } }; }
const run = (L, w) => WORLD_CHECKS.find((c) => c[0] === 'pinpoint')[2](L, w, { ...WALK_TOOLS });
const stone = (id, x, y, height_m = 40, more) => ({ id, name: `The ${id}`, x, y, yaw_deg: 0, height_m, width_m: 20, made: 'mesh', what: '', ...more });
test('Pinpoint: one near and a second anywhere; a wall between hides them; two of a kind are none', () => {
  const w = plain(2048, 8), L = { start: { x: 0, y: 0 }, regions: [], formations: [stone('One', 0, 300), stone('Two', 0, -300)] }, on = (x, y, W = w, l = L) => { const q = pinpoint(l, W, walkField(W, 0, 0)); return q.says[Math.floor((1024 - y) / 32) * q.n + Math.floor((x + 1024) / 32)]; };
  assert.equal(on(16, 16), 2); assert.equal(on(16, 1000), 0); assert.equal(on(16, -1000), 0);                                                              // 700 m from the nearest
  assert.equal(on(16, 16, w, { ...L, formations: [L.formations[0]] }), 1); assert.equal(on(16, 16, w, { ...L, formations: [stone('One', 0, 300, 9), L.formations[1]] }), 1);   // 9 m at 300 m is 1.7 degrees
  const wall = plain(2048, 8, (x, y) => (Math.abs(y - 150) < 9 && Math.abs(x) < 700 ? 60 : 10)); assert.equal(on(16, 16, wall), 1); assert.equal(on(16, 240, wall), 1);                // each side sees its own
  const items = run(L, w); assert.equal(items[0].ok, false); assert.match(items[0].text, /^Everywhere: \d+\.\d% of the 4\.2 km²/); for (const i of items) { assert.ok(Number.isFinite(i.x), i.text); assert.doesNotMatch(i.text, /NaN|undefined|Infinity/); }
  const marks = [{ id: 'a', kind: 'arch', name: 'The Eye', x: 0, y: 0, size_m: 20 }, { id: 'b', kind: 'arch', name: 'The Door', x: 90, y: 0, size_m: 20 }, { id: 'c', kind: 'snag', name: 'The Old One', x: 50, y: 0, size_m: 12 }, { id: 'd', kind: 'cairn', x: 9, y: 9, size_m: 2 }];
  assert.deepEqual(oneOfAKind({ marks }, w).map((t) => t.name), ['The Old One']); assert.match(run({ ...L, marks }, w).at(-1).text, /Not counted.*The Eye, The Door/);
});
test('Pinpoint: a formation on a railway, a site or in the approach fails it', () => {
  const w = plain(8064, 64), L = { start: { x: 0, y: 0 }, regions: [], sites: [{ id: 'runway', name: 'Runway', x: 0, y: -2000, heading_deg: 90, flat_m: [3000, 300] }, { id: 'works', name: 'Works', x: 1000, y: 1000, flat_m: [100, 100] }] }, why = (f) => run({ ...L, formations: [f] }, w).filter((i) => /stands|None of/.test(i.text) && !/^For/.test(i.text)).map((i) => i.text).join('; '); w.geometry.routes = [{ id: 'r', name: 'West line', kind: 'rail', line: [[-3000, 500], [3000, 500]] }];
  assert.match(why(stone('One', 0, 3000)), /^None of the 1 formation /); assert.match(why(stone('One', 0, 510)), /stands on the railway West line/); assert.match(why(stone('One', 1050, 1000)), /stands on the site Works/); assert.match(why(stone('One', 2000, -2000)), /stands 25 m into the runway's approach/); assert.match(why(stone('One', 3800, -2000)), /^None/);
});

// ---- the second pair of eyes: tests/verify-export.mjs on small worlds, whole and broken ----
const STONE = shape(block([0, 8, 0], [10, 12, 6]), [-12, -5, -8, 12, 22, 8]), stoneFile = (def = STONE) => writeGlb(buildShape('test_stone', def), { name: 'a' });
const quiet = [stone('Alpha', 0, 3000, 20, { id: 'a' }), stone('Beta', 900, 3000, 20, { id: 'b', yaw_deg: 90 })];
async function second(only, change = () => {}, formations = quiet, height) {
  const w = plain(8064, 32, height), json = JSON.parse(JSON.stringify(worldJson({ ...F, marks: [], places: [], formations }, w))), files = new Map(formations.map((f) => [`formations/${f.id}.glb`, Buffer.from(stoneFile())])); json.routes = []; json.sites = []; change(json, files);
  const res = verify(json, Buffer.from(await heightPng(w)), { anySize: true, only: [only], files: { read: (f) => files.get(f) ?? null, list: (dir) => [...files.keys()].filter((f) => f.startsWith(`${dir}/`)).map((f) => f.slice(dir.length + 1)) } }), c = res.checks.find((q) => q.id === only); return { ok: c.ok, why: c.items.filter((i) => !i.ok && !i.note).map((i) => i.text).join(' | ') };
}
test('the verifier passes sound formations and names what is broken in others', async () => {
  const good = await second('formations'); assert.ok(good.ok, good.why); const set = (b) => (_, files) => files.set('formations/a.glb', Buffer.from(b)), whole = stoneFile(), bent = Uint8Array.from(whole), at = new TextDecoder('latin1').decode(whole).search(/"max":\[/) + 7; bent[at] = bent[at] === 57 ? 56 : bent[at] + 1;
  for (const [words, change] of [
    [/formations\/a\.glb isn't there/, (_, files) => files.delete('formations/a.glb')], [/a\.glb: says \d+ bytes and has/, set(whole.subarray(0, whole.length - 8))], [/POSITION's box is off along x/, set(bent)],
    [/in the folder, but no formation's: old\.glb/, (_, files) => files.set('formations/old.glb', Buffer.from(whole))], [/The Alpha says its foot is at 12 m, the land there is at 10\.0/, (j) => { j.formations[0].z = 12; }],
    [/The Alpha doesn't reach into the ground/, set(stoneFile(shape(block([0, 14, 0], [10, 10, 6]), [-12, 2, -8, 12, 26, 8])))], [/The Alpha is 20 m wide and 20 m tall, the file says 40 and 20/, (j) => { j.formations[0].width_m = 40; }],
    [/two things are called The Alpha/, (j) => { j.formations[1].name = 'The Alpha'; }], [/missing or wrong: b\.what/, (j) => { delete j.formations[1].what; }], [/The Beta is \d+ m from the railway r/, (j) => { j.routes = [{ id: 'r', kind: 'rail', points: [[-3000, 3012, 10], [3000, 3012, 10]] }]; }],
  ]) { const r = await second('formations', change); assert.equal(r.ok, false, `not caught: ${words}`); assert.match(r.why, words); }
});
test('the verifier’s Pinpoint: stones all over the land pass; half of them, low ones or walls between them fail', async () => {
  const level = (j) => j.regions.forEach((r) => { r.landmark_at.top_m = 10; }), all = Array.from({ length: 100 }, (_, i) => stone(`S${i}`, (i % 10) * 800 - 3600, Math.floor(i / 10) * 800 - 3600, 60, { id: `s${i}`, made: 'land' })), good = await second('pinpoint', level, all); assert.ok(good.ok, good.why);
  const half = await second('pinpoint', level, all.filter((f) => f.x < 0)); assert.equal(half.ok, false); assert.match(half.why, /^everywhere: [56]\d/);
  const low = await second('pinpoint', level, all.map((f) => ({ ...f, height_m: 8 }))); assert.equal(low.ok, false, '8 m high is too little to see from 400 m');
  const mid = (v) => Math.abs(((v + 4000) % 800 + 400) % 800 - 400), walls = (tall) => (x, y) => 10 + (Math.min(mid(x), mid(y)) < 40 ? tall : 0), shut = await second('pinpoint', level, all, walls(80));      // walls halfway between the stones, one round each
  assert.equal(shut.ok, false); assert.match(shut.why, /no second one from [89]\d/); const banks = await second('pinpoint', level, all, walls(6)); assert.ok(banks.ok, banks.why);
});

// ---- exports, saves, the layer ----
test('world.json holds every formation, and which file is its mesh', () => {
  const w = plain(8064, 32, (x) => 50 + x * 0.01), L = { ...F, id: 'f' }, j = worldJson(L, w), list = all(F); assert.deepEqual(j.formations.map((f) => f.id), list.map((f) => f.id));
  j.formations.forEach((f, i) => { for (const k of ['id', 'name', 'x', 'y', 'z', 'yaw_deg', 'height_m', 'width_m', 'made', 'what', 'region']) assert.notEqual(f[k], undefined, `${f.id}.${k}`); assert.equal(f.file, hasMesh(list[i]) ? `formations/${f.id}.glb` : undefined); near(f.z, 50 + f.x * 0.01, 1.5, f.id); });
  assert.ok(worldJson(L, w, { layers: false }).formations.every((f) => f.file === undefined)); assert.deepEqual(worldJson({ ...L, formations: undefined }, w).formations, []);
});
test('a layout with formations opens; a broken one is named', () => {
  const L = (o) => JSON.stringify({ format: 1, start: { x: 0, y: 0 }, formations: [{ ...stone('One', 5, 6), ...o }] }); assert.equal(parseLayout(L({})).formations[0].name, 'The One'); assert.deepEqual(parseLayout(JSON.stringify({ format: 1, start: { x: 0, y: 0 } })).formations, []); assert.equal(parseLayout(JSON.stringify(F)).formations.length, 51);
  assert.throws(() => parseLayout(L({ x: 'far' })), /formations/); assert.throws(() => parseLayout(L({ height_m: undefined })), /height_m/); assert.throws(() => parseLayout(L({ name: 7 })), /name/); assert.throws(() => parseLayout(L({ yaw_deg: 'north' })), /yaw_deg/);
});
test('in the planner a formation can be dragged and put back, not added', () => {
  let L = structuredClone({ ...F, marks: [] }), told = 0; const i = L.formations.findIndex((f) => f.id === 'anvil'), { x, y } = L.formations[i], v = { cx: x, cy: y, s: 1, w: 800, h: 600, k: 1 }, ed = createEditor({ layout: () => L, snapshot: () => JSON.stringify(L), view: () => v, height: () => 0, changed: (live) => { told += live ? 0 : 1; }, selected() {} });
  assert.ok(ed.down(400, 300, x, y)); assert.equal(itemOf(L, ed.sel).id, 'anvil'); ed.move(x + 30, y - 12); ed.up(); assert.deepEqual([L.formations[i].x, L.formations[i].y], [x + 30, y - 12]); assert.equal(told, 1); L = ed.step(ed.undo, ed.redo); assert.deepEqual([L.formations[i].x, L.formations[i].y], [x, y]);
  ed.add('formations'); assert.equal(ed.adding, null); assert.ok(KINDS.formations.fixed); assert.ok(LAYERS.some(([id]) => id === 'formations'));
});
// Just enough of a page for the panels: nodes with attributes, children and their words
class Node { constructor(tag) { this.tag = tag; this.kids = []; this.at = {}; this.style = {}; this.hidden = false; } setAttribute(k, v) { this.at[k] = String(v); if (k === 'hidden') this.hidden = true; if (k === 'disabled') this.disabled = true; } removeAttribute(k) { delete this.at[k]; } append(...k) { this.kids.push(...k); } replaceChildren(...k) { this.kids = k.filter((q) => q !== ''); } get all() { return this.kids.flatMap((k) => (k instanceof Node ? [k, ...k.all] : [])); } get words() { return this.kids.map((k) => (k instanceof Node ? k.words : String(k))).join(' ') + (this.textContent ?? ''); } querySelector(q) { return this.all.find((n) => `#${n.at.id}` === q) ?? null; } querySelectorAll() { return []; } }
test('the panels: the switch, a formation’s own form, nothing to add, the limits and the check', () => {
  const was = globalThis.document; globalThis.document = { createElement: (t) => new Node(t) };
  try {
    const L = structuredClone(F), i = L.formations.findIndex((f) => f.id === 'anvil'), set = [], told = [], S = { layers: Object.fromEntries(LAYERS.map(([id]) => [id, true])), era: 8, hour: 9, tool: 'edit', layoutId: 'f' };
    const app = { S, layout: L, index: [{ id: 'f', name: 'F' }], brush: { mode: 'raise', radius: 100, strength: 20 }, saves: () => [], setLayer: (...a) => set.push(a), changed: () => told.push(1), sightText: () => '', heightAt: () => 0 }; const ed = app.editor = createEditor({ layout: () => L, snapshot: () => '', view: () => ({ cx: 0, cy: 0, s: 1, w: 1, h: 1, k: 1 }), height: () => 0, changed() {}, selected() {} });
    const left = new Node('div'), right = new Node('div'), A = leftPanel(left, app), B = rightPanel(right, app); ed.kind = 'formations'; ed.sel = { kind: 'formations', i }; A.layout(); A.controls(); A.files(); A.edit(); B.item();
    const box = left.querySelector('#layer-formations'); assert.ok(box.checked); box.onchange({ target: { checked: false } }); assert.deepEqual(set, [['formations', false]]); assert.equal(left.querySelector('#add').disabled, true); assert.match(left.querySelector('#edit-item').words, /51 to choose from.*The Anvil/);
    const form = Object.fromEntries(right.all.filter((n) => n.at['data-field']).map((n) => [n.at['data-field'], n])); for (const k of ['id', 'name', 'region', 'x', 'y', 'yaw_deg', 'height_m', 'width_m', 'made', 'what']) assert.ok(form[k], `no field ${k}`); assert.equal(form.name.value, 'The Anvil'); assert.equal(form.made.tag, 'span', 'how it is made is only shown'); assert.equal(form.region.tag, 'select');
    form.yaw_deg.onchange({ target: { valueAsNumber: 45 } }); assert.equal(L.formations[i].yaw_deg, 45); assert.equal(told.length, 1); assert.match(right.words, /at least 80%, 85% round the start/); assert.doesNotMatch(right.words, /undefined|NaN/);
    S.checks = { checks: [{ id: 'pinpoint', title: 'Pinpoint', ok: true, items: run({ start: { x: 0, y: 0 }, regions: [], formations: [stone('One', 0, 90), stone('Two', 0, -90)] }, plain(1024, 16)) }] }; B.checks();
    const mid = Array.from({ length: 32 }, (_, k) => k * 32 - 496), squares = mid.flatMap((x) => mid.map((y) => Math.min(Math.hypot(x, y - 90), Math.hypot(x, y + 90)) < 600)), share = (100 * squares.filter(Boolean).length / squares.length).toFixed(1);      // only the corners lie farther off than 600 m
    assert.match(right.words, new RegExp(`All 1 checks pass.*Everywhere: ${share.replace('.', '\\.')}%`));
  } finally { if (was) globalThis.document = was; else delete globalThis.document; }
});
test('the layer draws every formation with its own outline, and its name where there is room', () => {
  const was = [globalThis.document, globalThis.Path2D], drawn = [], words = [], blank = () => ({ width: 0, height: 0, getContext: () => pen }), pen = new Proxy({ font: '' }, { get: (o, k) => k === 'measureText' ? (s) => ({ width: String(s).length * 6 }) : k === 'fillText' ? (t) => words.push(t) : k === 'fill' ? (p) => { if (p) drawn.push(p.d); } : k in o ? o[k] : k.startsWith('create') ? () => ({ data: [], addColorStop() {} }) : () => {}, set: (o, k, v) => { o[k] = v; return true; } });
  globalThis.document = { createElement: blank }; globalThis.Path2D = class { constructor(d) { this.d = d; } };
  try {
    const w = plain(8064, 64), draw = (s, on) => { drawn.length = words.length = 0; drawMap(pen, { cx: 0, cy: 0, s, w: 1400, h: 900, k: 1 }, { layout: F, world: w, img: null }, { layers: { labels: true, formations: on }, hour: 12, era: 8 }); };
    draw(0.1, true); assert.deepEqual([...drawn].sort(), Object.values(SYMBOLS).sort()); const named = F.formations.filter((f) => words.includes(f.name)).length; assert.ok(named > 25, `${named} names at the first zoom`); draw(0.1, false); assert.equal(drawn.length, 0);
  } finally { [globalThis.document, globalThis.Path2D] = was; if (!was[0]) delete globalThis.document; if (!was[1]) delete globalThis.Path2D; }
});

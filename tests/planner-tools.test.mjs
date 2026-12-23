// The brush layer, the viewshed and the cross-section's numbers. node --test tests/planner-tools.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CELL, NODES, decodeSculpt, encodeSculpt, sculptAt, applySculpt, sculptProblem, dab } from '../src/gen/sculpt.js';
import { generate } from '../src/gen/generate.js';
import { viewshed } from '../src/sight.js';
import { lineOfSight } from '../src/checks.js';
import { sampleLine, stretches } from '../src/ui/profile.js';
import { layoutText, parseLayout } from '../src/ui/saves.js';
import { drawMap } from '../src/ui/draw.js';

const layout = JSON.parse(readFileSync(new URL('../world/layouts/b.json', import.meta.url)));
const X = (c) => c * CELL - 4032, Y = (r) => 4032 - r * CELL, empty = () => new Float32Array(NODES * NODES);
const flat = (z = 100) => { const n = 253, h = new Float32Array(n * n).fill(z); return { n, step: 32, h, waterKind: new Uint8Array(n * n), waterLevel: new Float32Array(n * n), frozen: new Uint8Array(n * n), ice: new Uint8Array(n * n) }; };

test('the layer packs and unpacks to the same decimetres, runs and gaps included', () => {
  const g = empty(); for (const [r, c, v] of [[0, 0, 5], [0, 252, -7], [118, 40, 12], [118, 41, 13], [118, 44, -9], [118, 60, 1], [252, 252, 3]]) g[r * NODES + c] = v;
  const s = encodeSculpt(g); assert.deepEqual(decodeSculpt(JSON.parse(JSON.stringify(s))), g); assert.deepEqual(s.rows[118], [[40, 12, 13, 0, 0, -9], [60, 1]]);
  assert.equal(encodeSculpt(empty()), null); assert.equal(decodeSculpt(undefined), null);
});
test('bad layers are named, good ones pass', () => {
  assert.equal(sculptProblem(undefined), null); assert.equal(sculptProblem({ cell: 32, rows: { 3: [[1, 20]] } }), null);
  for (const s of [null, { cell: 16, rows: {} }, { cell: 32, rows: { 999: [[1, 2]] } }, { cell: 32, rows: { x: [] } }, { cell: 32, rows: { 3: [[1, 'a']] } }, { cell: 32, rows: { 3: [1, 2] } }]) assert.ok(sculptProblem(s), JSON.stringify(s));
  assert.throws(() => parseLayout(JSON.stringify({ format: 1, start: { x: 0, y: 0 }, sculpt: { cell: 1 } })), /sculpt/);
});
test('exact at the nodes, the same at every grid size, untouched elsewhere', () => {
  const g = empty(); g[100 * NODES + 100] = 80; g[100 * NODES + 101] = 40; assert.equal(sculptAt(g, X(100), Y(100)), 8); assert.equal(sculptAt(g, X(101), Y(100)), 4);
  const L = { sculpt: encodeSculpt(g) }, a = new Float32Array(253 * 253), b = new Float32Array(2017 * 2017); applySculpt(a, 253, 32, L); applySculpt(b, 2017, 4, L);
  for (let r = 0; r < 253; r++) for (let c = 0; c < 253; c++) assert.equal(a[r * 253 + c], b[r * 8 * 2017 + c * 8]);
  assert.ok(b.every((v, i) => v === 0 || (Math.abs((i % 2017) - 804) <= 24 && Math.abs(Math.floor(i / 2017) - 800) <= 24)));
});
test('the brush: raise and lower undo each other, flatten closes in, smooth calms, all inside the ring', () => {
  const g = empty(), at = { x: 0, y: 0, radius: 300 }; dab(g, { ...at, mode: 'raise', amount: 0.5 }); assert.equal(g[126 * NODES + 126], 150);
  assert.ok(g.every((v, i) => !v || Math.hypot(X(i % NODES), Y(Math.floor(i / NODES))) < 300)); dab(g, { ...at, mode: 'lower', amount: 0.5 }); assert.ok(g.every((v) => Math.abs(v) < 1e-3));
  const bumpy = (x, y) => 100 + 10 * ((Math.round(x / 32) + Math.round(y / 32)) & 1), f = empty(), ground = (x, y) => bumpy(x, y) + sculptAt(f, x, y);
  const rough = () => { let s = 0; for (let x = -96; x <= 96; x += 32) s += Math.abs(ground(x, 0) - ground(x + 32, 0)); return s; }, r0 = rough();
  for (let i = 0; i < 20; i++) dab(f, { ...at, mode: 'smooth', amount: 0.1, ground }); assert.ok(rough() < r0 * 0.3, `${r0} -> ${rough()}`);
  for (let i = 0; i < 60; i++) dab(f, { ...at, mode: 'flatten', amount: 0.2, level: 150, ground }); assert.ok(Math.abs(ground(0, 0) - 150) < 0.5);
});
test('the generator: an empty layer changes no byte, a raised patch rises, water and sites stay', () => {
  const { sculpt, ...bare } = layout, a = generate(bare, { step: 16 }), b = generate({ ...bare, sculpt: { cell: 32, rows: {} } }, { step: 16 }); assert.deepEqual(a.h, b.h);
  const g = empty(); for (let r = 0; r < NODES; r++) for (let c = 0; c < NODES; c++) g[r * NODES + c] = 200; const c = generate({ ...bare, sculpt: encodeSculpt(g) }, { step: 16 }), again = generate({ ...bare, sculpt: encodeSculpt(g) }, { step: 16 });
  assert.deepEqual(c.h, again.h); assert.ok(c.waterKind.every((k, i) => k === a.waterKind[i] || (!k && a.waterKind[i] !== 2)), 'rivers stay; a lake or the sea only loses what rose out of it'); let up = 0; for (let i = 0; i < a.h.length; i++) if (Math.abs(c.h[i] - a.h[i] - 20) < 0.1) up++; assert.ok(up > a.h.length * 0.4, `${up / a.h.length}`);
  for (const s of bare.sites) { const i = Math.round((4032 - s.y) / 16) * a.n + Math.round((s.x + 4032) / 16); assert.equal(a.h[i], c.h[i], s.id); }
});
test('the viewshed: a wall hides what is behind it, and it agrees with the checks’ line of sight', () => {
  const w = flat(); assert.ok(viewshed(w, 0, 0).every((v) => v)); for (let r = 0; r < 253; r++) w.h[r * 253 + 140] = 140;
  const s = viewshed(w, 0, 0); assert.equal(s[126 * 253 + 139], 1); assert.equal(s[126 * 253 + 140], 1); assert.equal(s[126 * 253 + 150], 0); assert.equal(s[126 * 253 + 100], 1);
  const real = generate(layout, { step: 16 }), { x, y } = layout.start, seen = viewshed(real, x, y); let same = 0, all = 0;
  for (let r = 5; r < real.n; r += 17) for (let c = 5; c < real.n; c += 17) { all++; if (lineOfSight(real, x, y, 1.7, c * 16 - 4032, 4032 - r * 16, 0).visible === !!seen[r * real.n + c]) same++; }
  assert.ok(same / all > 0.95, `${same} of ${all}`);
});
test('the cross-section: heights, length and stretches', () => {
  const w = flat(); for (let r = 0; r < 253; r++) for (let c = 0; c < 253; c++) w.h[r * 253 + c] = 100 + Math.max(0, X(c)) * 0.02;
  const p = sampleLine(w, [[-1000, 10], [0, 10], [1000, 10]]); assert.equal(p.length_m, 2000); assert.equal(p.s.at(-1), 2000); assert.deepEqual(p.pts.at(-1), [1000, 10]); assert.ok(Math.abs(p.ground.at(-1) - 120) < 1e-3); assert.ok(p.water.every((v) => v === null));
  const q = stretches(p.s, p.ground); assert.equal(q.length, 2); assert.ok(Math.abs(q[0].grade) < 0.001 && Math.abs(q[1].grade - 0.02) < 0.001);
  assert.ok(stretches(p.s, p.s.map((s) => 30 * Math.sin(s / 20)), 0.1).length <= 14); assert.deepEqual(stretches([0], [1]), []);
});
test('a layout file reads back the same, with number lists on one line', () => { const L = { ...layout, sculpt: { cell: 32, rows: { 118: [[4, -10, 20]] } }, note: 'a [1,\n 2] b' }, t = layoutText(L); assert.deepEqual(JSON.parse(t), L); assert.match(t, /\[4, -10, 20\]/); });
// A canvas that only writes down which words were drawn where
const canvas = (words) => { const pen = { font: '', letterSpacing: '0px' }; return new Proxy(pen, { get: (o, k) => k === 'measureText' ? (s) => ({ width: String(s).length * 0.62 * parseFloat(/([\d.]+)px/.exec(o.font)?.[1] ?? 11) }) : k === 'fillText' ? (t, x, y) => { words.push([t, x, y]); } : k in o ? o[k] : k.startsWith('create') ? () => ({ addColorStop() {} }) : () => {}, set: (o, k, v) => { o[k] = v; return true; } }); };
test('the map draws at every zoom, quickly, and a region you are in the middle of keeps its name', () => {
  const was = [globalThis.document, globalThis.OffscreenCanvas], blank = () => ({ width: 0, height: 0, getContext: () => canvas([]) }); globalThis.document = { createElement: blank }; globalThis.OffscreenCanvas = class { constructor() { Object.assign(this, blank()); } };
  try {
    const L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url))), W = generate(L, { step: 16 }), k = 2, w = 1400 * k, h = 900 * k, slow = [], lost = [];
    for (const css of [0.108, 0.3, 0.6, 1, 1.5, 2.5, 4, 6]) for (const r of L.regions) {
      const words = [], c = r.polygon.reduce((a, p) => [a[0] + p[0] / r.polygon.length, a[1] + p[1] / r.polygon.length], [0, 0]), t = performance.now();
      drawMap(canvas(words), { cx: css < 0.2 ? 0 : c[0], cy: css < 0.2 ? 0 : c[1], s: css * k, w, h, k }, { layout: L, world: W, img: null, contours: null }, { layers: { labels: true, regions: true }, hour: 9, era: 8, moving: false, now: 0 });
      if (performance.now() - t > 400) slow.push(`${r.id} at ${css}: ${(performance.now() - t).toFixed(0)} ms`); const at = words.find(([s]) => s === r.name.toUpperCase()); if (!at || at[1] < 0 || at[1] > w || at[2] < 0 || at[2] > h) lost.push(`${r.id} at ${css} pixels a metre`);
    }
    assert.deepEqual(slow, []); assert.deepEqual(lost, []);
  } finally { [globalThis.document, globalThis.OffscreenCanvas] = was; if (!was[0]) delete globalThis.document; if (!was[1]) delete globalThis.OffscreenCanvas; }
});

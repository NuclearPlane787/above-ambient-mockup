// The kinds of country: what the table promises, whether the ground is a thermometer, whether every open border crosses an
// in-between kind, and the numbers and masks that go to other programs. node --test tests/biomes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { BIOMES, TREES, GEOLOGY, groundSampler } from '../src/colour.js';
import { KINDS, biomeMap } from '../src/biomes.js';
import { neighbours } from '../src/checks-world.js';
import { nearestOnLine, resample } from '../src/geometry.js';
import { PLANTS } from '../src/walk/scatter.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../world/layouts/${f}`, import.meta.url), 'utf8')), index = read('index.json'), L = read(index.find((e) => e.chosen).file);
const W = generate(L, { step: 8 }), { n, step, h, waterKind, ice } = W, at = groundSampler(L), idx = (x, y) => Math.round((4032 - y) / step) * n + Math.round((x + 4032) / step);
const look = (x, y) => {                                  // the kind at a place, and whether the line there is a cliff, ice or water
  const i = idx(x, y), gx = (h[i + 1] - h[i - 1]) / (2 * step), gy = (h[i - n] - h[i + n]) / (2 * step), slope = Math.hypot(gx, gy), o = at(x, y, h[i], slope); return { id: o.biome, mean: o.mean, cut: slope > 0.9 || !!ice[i] || !!waterKind[i] };
};

test('the table: about 8 full sets, and every other kind says what it borrows and what is its own', () => {
  const full = KINDS.filter((id) => BIOMES[id].full); assert.ok(full.length >= 7 && full.length <= 9, String(full.length));
  for (const id of KINDS) {
    const q = BIOMES[id]; assert.ok(q.name && q.own && /^#[0-9a-f]{6}$/.test(q.map), id); if (q.tree) assert.ok(TREES[q.tree], id); if (q.geo) assert.ok(q.geo.every((k) => GEOLOGY[k]), id);
    if (!q.full) { assert.equal(q.from?.length, 2, `${id} borrows from two kinds`); assert.ok(q.from.every((k) => BIOMES[k]), id); }
    assert.ok(PLANTS[id]?.length >= 2, `${id} has plants of its own in the walk`);
  }
  for (const key of ['name', 'map', 'own']) assert.equal(new Set(KINDS.map((id) => BIOMES[id][key])).size, KINDS.length, `no two kinds share a ${key}`);
  assert.equal(new Set(KINDS.map((id) => JSON.stringify(PLANTS[id]))).size, KINDS.length, 'no two kinds grow the same plants');
  for (const r of L.regions) assert.ok(BIOMES[r.biome]?.full, `${r.name} is built on a full set`);
});
test('the ground is a thermometer: each kind stays near its own temperature', () => {
  const t = Object.fromEntries(KINDS.map((id) => [id, []])); let land = 0;
  for (let y = -4000; y <= 4000; y += 32) for (let x = -4000; x <= 4000; x += 32) { if (waterKind[idx(x, y)]) continue; land++; const o = look(x, y); t[o.id].push(o.mean); }
  for (const id of KINDS) {
    const v = t[id].sort((a, b) => a - b); if (v.length < land * 0.003) continue; const p = (f) => v[Math.floor((v.length - 1) * f)];
    assert.ok(Math.abs(p(0.5) - BIOMES[id].t) <= 2, `${id}: half of it is colder than ${p(0.5).toFixed(1)} °C, the table says ${BIOMES[id].t}`);
    assert.ok(p(0.9) - p(0.1) <= 6.5, `${id}: from ${p(0.1).toFixed(1)} to ${p(0.9).toFixed(1)} °C`);
  }
});
test('every open border crosses an in-between kind', () => {
  const R = new Map(L.regions.map((r) => [r.id, r])), out = [];
  for (const pair of neighbours(L.regions)) {
    const a = R.get(pair.a?.id ?? pair.a ?? pair[0]?.id ?? pair[0]), b = R.get(pair.b?.id ?? pair.b ?? pair[1]?.id ?? pair[1]); if (!a || !b || a.biome === b.biome) continue;
    let lines = 0, good = 0; const A = resample(a.polygon, 100, true);
    for (let i = 0; i < A.length; i++) {
      const p = A[i], q = nearestOnLine(b.polygon, p[0], p[1], true); if (q.d > 150) continue;
      const u = A[(i + 1) % A.length], v = A[(i - 1 + A.length) % A.length], l = Math.hypot(u[0] - v[0], u[1] - v[1]) || 1, nx = -(u[1] - v[1]) / l, ny = (u[0] - v[0]) / l, seen = new Set(); let near = 0;
      for (const dir of [1, -1]) for (let s = 0; s <= 700; s += 15) { const x = p[0] + nx * s * dir, y = p[1] + ny * s * dir; if (Math.abs(x) > 4000 || Math.abs(y) > 4000) break; const o = look(x, y); if (o.cut) break; seen.add(o.id); if (s >= 250) { near++; break; } }
      if (near < 2 || seen.size < 2) continue; lines++; if ([...seen].some((id) => !BIOMES[id].full)) good++;
    }
    if (lines) out.push([`${a.name} to ${b.name}`, good, lines]);
  }
  if (process.env.AA_SAY) console.log(out.map((o) => `${o[0]}: ${o[1]} of ${o[2]}`).join('\n'));
  assert.ok(out.length >= 5, 'open borders were found'); for (const [name, good, lines] of out) assert.ok(good >= lines * 0.9, `${name}: ${good} of ${lines} lines across it meet an in-between kind`);
});
test('over the whole map, two full sets of art hardly ever touch on open ground', () => {
  const K = biomeMap(L, W).kind, full = KINDS.map((id) => !!BIOMES[id].full), slope = (i) => Math.hypot(h[i + 1] - h[i - 1], h[i - n] - h[i + n]) / (2 * step); let all = 0, bare = 0;
  const near = (r, c, reach, by, f) => { for (let b = -reach; b <= reach; b += by) for (let a = -reach; a <= reach; a += by) if (f((r + b) * n + c + a)) return true; return false; };
  for (let r = 14; r < n - 14; r++) for (let c = 14; c < n - 14; c++) {
    const i = r * n + c; if (waterKind[i]) continue;
    for (const j of [i + 1, i + n]) { if (waterKind[j] || K[i] === K[j]) continue; all++; if (full[K[i]] && full[K[j]] && !near(r, c, 12, 3, (q) => ice[q] === 1) && !near(r, c, 4, 1, (q) => slope(q) > 0.85)) bare++; }
  }
  if (process.env.AA_SAY) console.log(`borders between kinds: ${(all * step / 1000).toFixed(0)} km, of which two full sets touching: ${(bare * step / 1000).toFixed(2)} km`);
  assert.ok(bare <= all * 0.01, `${bare} of ${all}`);
});
test('the map of kinds and its masks: one number a sample, and the masks add up to 255 everywhere', () => {
  const w = generate(L, { step: 16 }), B = biomeMap(L, w, { masks: true }), N = w.n * w.n; assert.equal(B.kind.length, N); assert.equal(B.masks.length, KINDS.length);
  for (let i = 0; i < N; i++) { let s = 0, top = 0; for (const m of B.masks) { s += m[i]; if (m[i] > top) top = m[i]; } if (s !== 255 || B.masks[B.kind[i]][i] !== top) assert.fail(`sample ${i}: sum ${s}, its own kind ${B.masks[B.kind[i]][i]}, the strongest ${top}`); }
  assert.ok(Math.abs(B.list.reduce((s, q) => s + q.share, 0) - 1) < 1e-3); assert.deepEqual(B.list.map((q) => q.index), KINDS.map((_, i) => i)); assert.deepEqual(biomeMap(L, w).kind, B.kind);
});

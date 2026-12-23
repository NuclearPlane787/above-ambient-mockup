// The look-alike test: the outlines of every one-of-a-kind thing, black on white, numbered but not named, from three sides. The grey bar
// under each is 20 m long, or 200 m where it's striped: a player sees how big a thing is, so a reader may too.
// node tools/outlines.mjs [<folder>]: writes sheet-1.png ... for fresh readers, and key.json (number → name), which they don't get.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { encodePng } from '../src/export.js';
import { buildShape } from '../src/formations/kit.js';
import { hash } from '../src/gen/noise.js';
import { landAt, groundAt, render, sizeOf } from './shape.mjs';

const out = process.argv[2] ?? '/tmp/above-ambient/outlines', root = new URL('../', import.meta.url), W = 380, H = 300, COLS = 2, ROWS = 6, PAD = 14, CW = 230, CH = 182, VIEWS = [180, 90, 45];
const FONT = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
// A bar of 20 m, or a striped one of 200 m, at the picture's lower left
function mark(px, s) { const far = 20 * s < 8, n = Math.round((far ? 200 : 20) * s); for (let y = H - 9; y < H - 3; y++) for (let x = 6; x < Math.min(W - 6, 6 + n); x++) if (!far || Math.floor(x / 5) % 2) px.fill(120, (y * W + x) * 3, (y * W + x) * 3 + 3); return px; }
const L = JSON.parse(readFileSync(new URL('world/layouts/f.json', root))), h = await landAt(), things = [], shapes = {};
for (const f of ['shapes-hollow', 'shapes-ice', 'shapes-east', 'shapes-west', 'shapes-middle', 'shapes-south', 'land']) try { const m = await import(`../src/formations/${f}.js`); Object.assign(shapes, m.SHAPES); if (m.landMesh) for (const id of Object.keys(m.LAND)) shapes[id] ??= { mesh: () => m.landMesh(id) }; } catch (e) { console.warn(`${f}: ${e.message}`); }
for (const f of L.formations ?? []) { const def = shapes[f.id]; if (!def) { console.warn(`${f.id}: no shape`); continue; } const p = { ...f, ...def.place }; const m = def.mesh ? def.mesh() : buildShape(f.id, def, groundAt(h, p)); things.push({ name: f.name, px: VIEWS.map((yaw) => { const z = sizeOf(m, () => 0), s = Math.min(W * 0.9 / Math.max(z.w, z.d), H * 0.86 / Math.max(10, z.h)); return mark(render(m, () => -500, 10, { yaw, scale: s, mid: 0, foot: 0.94 }, true), s); }) }); }
// The landmarks are the land itself: the skyline of what stands within reach of each, over the lowest quarter of the land round it
const REACH = { 'Rust Hill': 420, 'The Sail': 170, 'Cinder Head': 1500, 'Candle Rock': 70, 'The Knuckles': 560, 'The Whale': 380, 'The Blue Stair': 420, 'The Gateposts': 190, 'The Thorn': 320, 'The White Tooth': 220 };
const MIDDLE = { 'The Gateposts': [1350, -3645], 'The Knuckles': [-370, -290] };   // two stacks, and four humps: all of them belong to the outline, not only the one the name is written at
for (const r of L.regions) if (r.landmark) { const { name } = r.landmark, [x, y] = MIDDLE[name] ?? [r.landmark.x, r.landmark.y], R = REACH[name] ?? 200; const ring = []; for (let k = 0; k < 48; k++) ring.push(Math.max(0, h(x + Math.cos(k * Math.PI / 24) * R, y + Math.sin(k * Math.PI / 24) * R))); ring.sort((a, b) => a - b); const base = ring[16];
  things.push({ name, px: VIEWS.map((yaw) => { const a = yaw * Math.PI / 180, px = new Uint8Array(W * H * 3).fill(255), line = []; for (let i = 0; i < W; i++) { const u = (i / W * 2 - 1) * R; let top = 0; for (let v = -R; v <= R; v += Math.max(3, R / 60)) if (Math.hypot(u, v) < R) top = Math.max(top, h(x + u * Math.cos(a) + v * Math.sin(a), y - u * Math.sin(a) + v * Math.cos(a)) - base); line.push(top); } const s = Math.min(W / (2 * R), H * 0.86 / Math.max(10, ...line)); line.forEach((t, i) => { for (let j = 0; j < t * s; j++) { const q = Math.round(H * 0.94) - j; if (q >= 0) px.fill(0, (q * W + i) * 3, (q * W + i) * 3 + 3); } }); return mark(px, s); }) }); }
const order = things.map((_, i) => i).sort((a, b) => hash(a, 3, 91) - hash(b, 3, 91)), key = {}; mkdirSync(out, { recursive: true });
const per = COLS * ROWS, SW = COLS * (3 * CW + PAD * 2 + 60), SH = ROWS * (CH + PAD);
for (let s = 0; s * per < order.length; s++) {
  const sheet = new Uint8Array(SW * SH * 4).fill(255);
  order.slice(s * per, s * per + per).forEach((t, k) => {
    const n = s * per + k + 1, ox = (k % COLS) * (3 * CW + PAD * 2 + 60), oy = Math.floor(k / COLS) * (CH + PAD); key[n] = things[t].name;
    String(n).split('').forEach((d, i) => { for (let y = 0; y < 25; y++) for (let x = 0; x < 15; x++) if (FONT[d][Math.floor(y / 5) * 3 + Math.floor(x / 5)] === '1') { const o = ((oy + 10 + y) * SW + ox + 8 + i * 20 + x) * 4; sheet[o] = 190; sheet[o + 1] = 60; sheet[o + 2] = 20; } });
    things[t].px.forEach((px, v) => { for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { let sum = 0; for (let q = 0; q < 4; q++) sum += px[(Math.min(H - 1, Math.floor((y + (q >> 1) * 0.5) * H / CH)) * W + Math.min(W - 1, Math.floor((x + (q & 1) * 0.5) * W / CW))) * 3]; const o = ((oy + y) * SW + ox + 56 + v * CW + x) * 4; sheet[o] = sheet[o + 1] = sheet[o + 2] = sum / 4; } });
    for (let x = 0; x < 3 * CW + 50; x++) { const o = ((oy + CH + 4) * SW + ox + x) * 4; if (o < sheet.length) sheet[o] = sheet[o + 1] = sheet[o + 2] = 215; }
  });
  writeFileSync(`${out}/sheet-${s + 1}.png`, await encodePng({ width: SW, height: SH, data: sheet }));
}
writeFileSync(`${out}/key.json`, JSON.stringify(key, null, 1)); console.log(`${things.length} things on ${Math.ceil(order.length / per)} sheets in ${out}`);

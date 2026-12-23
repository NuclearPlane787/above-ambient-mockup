// The tile on Game Dump's shelf, drawn from the real land: node tools/thumb.mjs [thumb.svg]
// The world seen from the south, cut into strips like paper, each a line of true heights (twice as high as they are) in the ground's own colours.
import { readFileSync, writeFileSync } from 'node:fs';
import { generate } from '../src/gen/generate.js';
import { paint } from '../src/colour.js';
const L = JSON.parse(readFileSync(new URL('../world/layouts/f.json', import.meta.url), 'utf8')), W = generate(L, { step: 16 }), { n, h, waterKind, waterLevel } = W, px = paint(L, W), H = 4032, ROWS = 40, COLS = 72, STOPS = 18;
const at = (x, y) => Math.max(0, Math.min(n - 1, Math.round((H - y) / W.step))) * n + Math.max(0, Math.min(n - 1, Math.round((x + H) / W.step))), top = (i) => waterKind[i] ? waterLevel[i] : h[i], r1 = (v) => Math.round(v * 10) / 10, hex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const out = [], defs = [];
for (let r = 0; r < ROWS; r++) {
  const f = r / (ROWS - 1), y0 = 3700 - f * 7500, band = 7500 / (ROWS - 1), wide = 0.082 + 0.03 * f, base = 176 + 232 * f ** 1.12, up = 0.105 + 0.045 * f, X = (x) => 320 + x * wide, pts = [];
  for (let c = 0; c <= COLS; c++) { const x = -H + 2 * H * c / COLS; let z = -1e9; for (let k = 0; k < 4; k++) z = Math.max(z, top(at(x, y0 - band * k / 4))); pts.push([X(x), base - Math.max(0, z) * up]); }
  let d = `M${r1(pts[0][0])} 420V${r1(pts[0][1])}`, [a, b] = pts[0]; for (const [x, y] of pts.slice(1)) { d += `l${r1(x - a)} ${r1(y - b)}`; a = r1(a + r1(x - a)); b = r1(b + r1(y - b)); } d += 'V420z';
  const stops = []; for (let s = 0; s <= STOPS; s++) { const x = -H + 2 * H * s / STOPS, c = [0, 0, 0]; let m = 0; for (let i = -2; i <= 2; i++) for (let k = 0; k < 4; k++) { const q = at(x + i * 60, y0 - band * k / 4) * 4; for (let j = 0; j < 3; j++) c[j] += px[q + j]; m++; } const far = 0.34 * (1 - f) ** 1.6; stops.push(hex(c.map((v, j) => (v / m) * (1 - far) + [170, 192, 208][j] * far))); }
  const keep = stops.map((c, i) => [c, i]).filter(([c, i]) => !i || i === STOPS || c !== stops[i - 1]);
  defs.push(`<linearGradient id="g${r}">${keep.map(([c, i]) => `<stop offset="${r1(100 * i / STOPS)}%" stop-color="${c}"/>`).join('')}</linearGradient>`); out.push(`<path d="${d}" fill="url(#g${r})"/>`);
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" role="img" aria-label="A cold world seen from the south: an ice mountain, a volcano and a tableland, with low country and sea between them">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5f84ad"/><stop offset=".55" stop-color="#c3d2dc"/></linearGradient>${defs.join('')}</defs>
<rect width="640" height="400" fill="url(#s)"/><g stroke="#10202c" stroke-opacity=".28" stroke-width=".8">
${out.join('\n')}
</g></svg>
`;
writeFileSync(process.argv[2] ?? new URL('../thumb.svg', import.meta.url), svg); console.log(`${(svg.length / 1024).toFixed(1)} kB`);

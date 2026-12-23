// The bake of the formations: node tools/formations.mjs [id ...] [--adopt] [--out <folder>] [--layout <file>]
// Makes the world as tools/export.mjs does, builds every formation's mesh on the real land and writes world/export/formations/<id>.glb
// (metres, y up, the foot at the origin, not turned), then each one's symbol for the maps into src/formations/symbols.js and the table
// of them in world/WORLD.md. The same bytes twice.
// ids: only these; the others' files and symbols stay as they are. --adopt: writes the places the shapes asked for, and how big the meshes
// really came out, into the layout; from then on the layout has the last word. --out: write everything into another folder, for a try.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildShape } from '../src/formations/kit.js';
import { writeGlb } from '../src/formations/glb.js';
import { load, groundAt, heightOf, PLACE, FOLDER } from '../src/formations/list.js';
import { SYMBOLS, TAKEN } from '../src/formations/symbols.js';

const root = new URL('../', import.meta.url);
export const MOST_BYTES = 400e3, MOST_TOGETHER = 12e6, MOST_POINTS = 40;

// Corners in the same place whose light differs by less than `deg` become one: buildShape() makes a corner for every face's own mean, and most of those are the same to the eye
export function weld({ position: P, normal: N, color: C, more: M, index: I }, deg = 15) {
  const n = P.length / 3, least = Math.cos(deg * Math.PI / 180), at = new Map(), to = new Int32Array(n), S = [];
  for (let i = 0; i < n; i++) {
    const key = `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]},${M[i * 4]}`; let l = at.get(key), hit = -1, best = least; if (!l) at.set(key, l = []);
    for (const k of l) { const s = S[k], d = (s[1] * N[i * 3] + s[2] * N[i * 3 + 1] + s[3] * N[i * 3 + 2]) / (Math.sqrt(s[1] * s[1] + s[2] * s[2] + s[3] * s[3]) || 1); if (d > best) { best = d; hit = k; } }
    if (hit < 0) { hit = S.length; l.push(hit); S.push([i, 0, 0, 0, 0, 0, 0, 0, 0, 0]); } const s = S[hit]; for (let a = 0; a < 3; a++) { s[1 + a] += N[i * 3 + a]; s[4 + a] += C[i * 3 + a]; } s[7] += M[i * 4 + 1]; s[8] += M[i * 4 + 2]; s[9]++; to[i] = hit;
  }
  const m = S.length, out = { position: new Float32Array(m * 3), normal: new Float32Array(m * 3), color: new Float32Array(m * 3), more: new Float32Array(m * 4), index: Uint32Array.from(I, (i) => to[i]) };
  S.forEach((s, k) => { const i = s[0], l = Math.sqrt(s[1] * s[1] + s[2] * s[2] + s[3] * s[3]) || 1; for (let a = 0; a < 3; a++) { out.position[k * 3 + a] = P[i * 3 + a]; out.normal[k * 3 + a] = s[1 + a] / l; out.color[k * 3 + a] = s[4 + a] / s[9]; } out.more.set([M[i * 4], s[7] / s[9], s[8] / s[9], M[i * 4 + 3]], k * 4); });
  return out;
}

// ---- a symbol from a mesh -------------------------------------------------------------------------------------------------
const FINE = 10, WIDE = 16, TALL = 14;                               // dots for one unit of the symbol, and the symbol's box in units
// What stands clear of the land, seen from the front (from -z, so x runs to the left): a grid of dots, one row and column of sky round it.
// On a slope it reaches on down below its foot: that much of it as a tenth of its height, no more
export function frontOf({ position: P, index: I }, land) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, tall = 0; for (let i = 1; i < P.length; i += 3) tall = Math.max(tall, P[i]); const ground = (x, z) => Math.max(-tall / 10, land(x, z));
  for (let i = 0; i < P.length; i += 3) { if (P[i + 1] < ground(P[i], P[i + 2])) continue; x0 = Math.min(x0, -P[i]); x1 = Math.max(x1, -P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); }
  if (!(x1 > x0 && y1 > y0)) return null;
  const unit = Math.max((x1 - x0) / WIDE, (y1 - y0) / TALL), k = FINE / unit, w = Math.ceil((x1 - x0) * k) + 2, h = Math.ceil((y1 - y0) * k) + 2, on = new Uint8Array(w * h), X = (i) => (-P[i * 3] - x0) * k + 1, Y = (i) => (y1 - P[i * 3 + 1]) * k + 1;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]], ax = X(a), ay = Y(a), bx = X(b), by = Y(b), cx = X(c), cy = Y(c), D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(D) < 1e-9) continue;
    for (let y = Math.max(1, Math.floor(Math.min(ay, by, cy))); y <= Math.min(h - 2, Math.ceil(Math.max(ay, by, cy))); y++) for (let x = Math.max(1, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(w - 2, Math.ceil(Math.max(ax, bx, cx))); x++) {
      if (on[y * w + x]) continue; const p = x + 0.5, q = y + 0.5, e = ((bx - p) * (cy - q) - (cx - p) * (by - q)) / D, f = ((cx - p) * (ay - q) - (ax - p) * (cy - q)) / D, g = 1 - e - f; if (e < -0.02 || f < -0.02 || g < -0.02) continue;
      const u = e * P[a * 3] + f * P[b * 3] + g * P[c * 3], v = e * P[a * 3 + 1] + f * P[b * 3 + 1] + g * P[c * 3 + 1], s = e * P[a * 3 + 2] + f * P[b * 3 + 2] + g * P[c * 3 + 2]; if (v >= ground(u, s) - 0.05) on[y * w + x] = 1;
    }
  }
  return { on, w, h };
}
// Patches of one kind smaller than `least` dots go over to the other: splinters and pinholes nobody could see at this size. The sky round the edge stays
function tidy({ on, w, h }, kind, least) {
  const seen = new Uint8Array(w * h); for (let s = 0; s < w * h; s++) {
    if (seen[s] || on[s] !== kind) continue; const q = [s]; seen[s] = 1; let edge = false;
    for (let i = 0; i < q.length; i++) { const x = q[i] % w, y = (q[i] / w) | 0; if (!x || !y || x === w - 1 || y === h - 1) edge = true; for (const j of [x && q[i] - 1, x < w - 1 && q[i] + 1, y && q[i] - w, y < h - 1 && q[i] + w]) if (j !== false && j >= 0 && !seen[j] && on[j] === kind) { seen[j] = 1; q.push(j); } }
    if (!edge && q.length < least) for (const i of q) on[i] = 1 - kind;
  }
}
// The edges between stone and sky as closed lines, through the middle of each dot's side; stone on the right, so holes run the other way round
function loopsOf({ on, w, h }) {
  const next = new Map(), at = (x, y) => y * (w + 1) + x, add = (a, b) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!on[y * w + x]) continue; if (!on[(y - 1) * w + x]) add(at(x, y), at(x + 1, y)); if (!on[y * w + x + 1]) add(at(x + 1, y), at(x + 1, y + 1)); if (!on[(y + 1) * w + x]) add(at(x + 1, y + 1), at(x, y + 1)); if (!on[y * w + x - 1]) add(at(x, y + 1), at(x, y)); }
  const loops = [], xy = (v) => [v % (w + 1), (v / (w + 1)) | 0];
  for (const [first] of next) while (next.get(first)?.length) {
    const loop = []; let v = first, from = null;
    for (;;) { const l = next.get(v), [x, y] = xy(v); let k = 0; if (l.length > 1 && from) { const [px, py] = xy(from), turn = (u) => { const [a, b] = xy(u); return (x - px) * (b - y) - (y - py) * (a - x); }; k = turn(l[0]) > turn(l[1]) ? 0 : 1; } const u = l.splice(k, 1)[0], [a, b] = xy(u); loop.push([(x + a) / 2, (y + b) / 2]); if (!l.length) next.delete(v); from = v; v = u; if (v === first) break; }
    loops.push(loop);
  }
  return loops;
}
// Fewer points: again and again the one whose corner covers least goes, whichever line it is on
export function fewer(loops, most) {
  loops = loops.map((l) => [...l]); const size = (l, i) => { const a = l[(i || l.length) - 1], b = l[i], c = l[(i + 1) % l.length]; return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; };
  for (;;) {
    let left = 0, best = Infinity, L = null, at = 0; for (const l of loops) { left += l.length; for (let i = 0; i < l.length; i++) { l.sizes ??= []; const s = l.sizes[i] ??= size(l, i); if (s < best) { best = s; L = l; at = i; } } }
    if (!L || (left <= most && best > 6)) return loops;               // 6 dots: nothing anybody would miss
    if (L.length <= 3) { loops.splice(loops.indexOf(L), 1); continue; }
    L.splice(at, 1); L.sizes.splice(at, 1); const n = L.length; L.sizes[at % n] = undefined; L.sizes[(at || n) - 1] = undefined;
  }
}
const short = (v) => { const t = String(Math.round(v * 10) / 10 + 0); return t.replace(/^(-?)0\./, '$1.'); };
export function symbolOf(mesh, ground = () => 0) {
  const front = frontOf(mesh, ground); if (!front) return null; tidy(front, 1, FINE * FINE * 0.5); tidy(front, 0, FINE * FINE * 0.7);
  const mid = front.w / 2, loops = fewer(loopsOf(front), MOST_POINTS); if (!loops.length) return null; const low = Math.max(...loops.flat().map((p) => p[1]));      // the lowest point that's left stands on 6
  return loops.map((l) => { let prev = '', d = ''; for (const [x, y] of l) { const p = [short(Math.min(8, Math.max(-8, (x - mid) / FINE))), short(Math.min(6, Math.max(-8, 6 - (low - y) / FINE)))], t = `${p[0]}${p[1][0] === '-' ? '' : ' '}${p[1]}`; if (t !== prev) d += (d ? 'L' : 'M') + t; prev = t; } return d + 'Z'; }).join('');
}

// ---- how big a mesh really is, above the land -----------------------------------------------------------------------------
export function measure({ position: P }, ground) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y1 = -Infinity; for (let i = 0; i < P.length; i += 3) { if (P[i + 1] < ground(P[i], P[i + 2])) continue; x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); y1 = Math.max(y1, P[i + 1]); } return { w: x1 - x0, d: z1 - z0, h: y1 }; }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const wishOf = (def) => { const p = def?.place, out = {}; for (const k of PLACE) if (p?.[k] !== undefined) out[k] = p[k]; return out; };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.splice(2), { layoutText } = await import('./fmt.mjs');       // fmt.mjs, run by itself, rewrites the file named by the first argument: so there is none left when it loads
  const take = (k) => { const i = args.indexOf(k); if (i < 0) return null; if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${k} needs a path`); return args.splice(i, 2)[1]; }, away = take('--out'), file = take('--layout'), ai = args.indexOf('--adopt'), adopt = ai >= 0 && !!args.splice(ai, 1);
  const strange = args.find((a) => a.startsWith('--')); if (strange) throw new Error(`unknown option ${strange}`);
  const out = away ? pathToFileURL(resolve(away) + '/') : new URL(FOLDER, root), where = file ? pathToFileURL(resolve(file)) : new URL(`world/layouts/${JSON.parse(readFileSync(new URL('world/layouts/index.json', root))).find((e) => e.chosen).file}`, root), data = away ? new URL('symbols.js', out) : new URL('src/formations/symbols.js', root);
  const layout = JSON.parse(readFileSync(where, 'utf8')), { SHAPES, LAND, landMesh, missing, trouble } = await load(), t0 = performance.now();
  if (!layout.formations?.length) throw new Error('this layout has no formations');
  // what the shapes ask for and nobody has written into the layout yet; and how each is really made, which only the files know
  const wishes = {}, taken = {}, madeOf = (id) => (SHAPES[id] ? (LAND[id] ? 'land and mesh' : 'mesh') : LAND[id] ? 'land' : null);
  for (const f of layout.formations) { const w = wishOf({ place: { ...LAND[f.id]?.place, ...SHAPES[f.id]?.place } }), made = madeOf(f.id), asked = Object.keys(w).length > 0; if (asked && same(w, TAKEN[f.id])) taken[f.id] = w; else if (asked) wishes[f.id] = w; if (made && made !== f.made) wishes[f.id] = { ...wishes[f.id], made }; }
  const merged = { ...layout, formations: layout.formations.map((f) => ({ ...f, ...wishes[f.id] })) }, ids = args.length ? args : merged.formations.map((f) => f.id); for (const id of ids) if (!merged.formations.some((f) => f.id === id)) throw new Error(`no formation "${id}" in the layout`);
  const { generate } = await import('../src/gen/generate.js'), world = await generate(merged, { step: 4 }), height = heightOf(world); console.log(`the world with ${merged.formations.length} formations: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  mkdirSync(out, { recursive: true });
  const symbols = { ...SYMBOLS }, sizes = {}, built = new Map(), none = []; let worst = 0;
  // One file of at most `most` bytes: when it's too big with fewer triangles, and from the third try on with softer edges, which need fewer corners
  const make = (f, def, ground, most) => {
    let tris = Math.min(def.tris ?? 6000, 9000), mesh = weld(buildShape(f.id, def, ground));
    for (let k = 1; ; k++) {
      const m = measure(mesh, ground), glb = writeGlb(mesh, { name: f.id, extras: { title: f.name, height_m: Math.round(m.h), width_m: Math.round(m.w) } });      // as it came out, which is also what --adopt writes: the same bytes before and after
      if (glb.length <= most) return { f, def, ground, mesh, glb, held: k > 1 }; if (k > 8) throw new Error(`it stays at ${Math.round(glb.length / 1000)} KB`);
      tris = Math.floor(Math.min(tris, mesh.index.length / 3) * Math.min(0.95, most / glb.length)); mesh = weld(buildShape(f.id, { ...def, tris, crease: (def.crease ?? 38) + Math.max(0, k - 2) * 6 }, ground));
    }
  };
  for (const f of merged.formations) {
    if (!ids.includes(f.id)) continue; const def = SHAPES[f.id], ground = groundAt(height, f); let b = null;
    if (def) try {
      const t1 = performance.now(); b = make(f, def, ground, MOST_BYTES); const ms = performance.now() - t1, m = sizes[f.id] = measure(b.mesh, ground); worst = Math.max(worst, ms); built.set(f.id, b);
      console.log(`${f.id.padEnd(13)} ${Math.round(m.w)} x ${Math.round(m.d)} m, ${Math.round(m.h)} m tall (asked: ${f.width_m} wide, ${f.height_m} tall), ${b.mesh.index.length / 3} triangles, ${Math.round(b.glb.length / 1000)} KB, ${Math.round(ms)} ms${b.held ? ', fewer triangles than asked, for its size' : ''}`);
    } catch (e) { trouble.push(`${f.id} can't be built: ${e.message}`); }
    let s = null; try { const m = b?.mesh ?? landMesh?.(f.id); s = m && symbolOf(m, b ? ground : () => 0.5); } catch (e) { trouble.push(`${f.id} has no symbol: ${e.message}`); } if (s) symbols[f.id] = s; else none.push(f.id);
  }
  // all of them together: the biggest give way until the sum fits
  const others = args.length ? readdirSync(out).filter((q) => q.endsWith('.glb') && !built.has(q.slice(0, -4))).reduce((n, q) => n + readFileSync(new URL(q, out)).length, 0) : 0, sum = () => [...built.values()].reduce((n, b) => n + b.glb.length, others);
  for (let turn = 0; sum() > MOST_TOGETHER && turn < 4; turn++) { const over = sum() - MOST_TOGETHER * 0.995, L = [...built.values()].map((b) => b.glb.length).sort((a, b) => b - a); let most = L[0]; while (L.reduce((n, v) => n + Math.max(0, v - most), 0) < over && most > 50e3) most -= 1e3; for (const [id, b] of built) if (b.glb.length > most) try { built.set(id, make(b.f, b.def, b.ground, most)); } catch { /* it stays as it is */ } console.log(`together more than ${MOST_TOGETHER / 1e6} MB: the biggest held to ${Math.round(most / 1e3)} KB`); }
  for (const [id, b] of built) writeFileSync(new URL(`${id}.glb`, out), b.glb);
  if (!args.length) for (const f of readdirSync(out)) if (f.endsWith('.glb') && !merged.formations.some((q) => `${q.id}.glb` === f && SHAPES[q.id])) unlinkSync(new URL(f, out));     // one that no longer exists
  const files = readdirSync(out).filter((f) => f.endsWith('.glb')), total = files.reduce((n, f) => n + readFileSync(new URL(f, out)).length, 0);
  if (adopt) {                                                         // read again: somebody may have moved one while this ran
    const L = JSON.parse(readFileSync(where, 'utf8')); let n = 0;
    for (const f of L.formations) { const old = JSON.stringify(f), m = sizes[f.id], { made, ...w } = wishes[f.id] ?? {}; Object.assign(f, w, made && { made }); if (m) { f.height_m = Math.round(m.h); f.width_m = Math.round(m.w); } if (Object.keys(w).length) taken[f.id] = w; delete wishes[f.id]; if (JSON.stringify(f) !== old) n++; }
    writeFileSync(where, layoutText(L)); console.log(`${n} formations changed in the layout: places as the shapes asked, sizes as they came out`);
  }
  const lines = (o) => { const e = merged.formations.filter((f) => o[f.id]).map((f) => `  ${f.id}: ${typeof o[f.id] === 'string' ? `'${o[f.id]}'` : JSON.stringify(o[f.id])},`); return e.length ? `{\n${e.join('\n')}\n}` : '{}'; };
  writeFileSync(data, `// Written by tools/formations.mjs: don't edit by hand.
// SYMBOLS: each formation's outline from its front, for the maps: SVG path data in a box from -8 to 8, y down, standing on y = 6, like MARKS' in src/marks.js.
export const SYMBOLS = ${lines(symbols)};
// Where shapes asked for another place than the layout gives them. WISHES: not in the layout yet (all() in list.js adds them); TAKEN: written into it by --adopt, so the layout has the last word.
export const WISHES = ${lines(wishes)};
export const TAKEN = ${lines(taken)};
`);
  // the table in WORLD.md: the lines under its head are this list's
  const doc = new URL('world/WORLD.md', root), text = away || file ? '' : readFileSync(doc, 'utf8'), head = '| Formation | Region | Tall | What you see |\n|---|---|---|---|\n', cell = (t) => String(t ?? '').replace(/\|/g, '/');
  if (text.includes(head)) { const from = text.indexOf(head) + head.length, rest = text.slice(from).replace(/^(\|.*\n)*/, ''), rows = merged.formations.map((f) => `| ${cell(f.name)} | ${cell(layout.regions.find((r) => r.id === f.region)?.name ?? 'Between regions')} | ${Math.round(sizes[f.id]?.h ?? f.height_m)} m | ${cell(f.what)} |\n`), next = text.slice(0, from) + rows.join('') + rest; if (next !== text) writeFileSync(doc, next); }
  const open = merged.formations.filter((f) => !SHAPES[f.id] && !LAND[f.id]).map((f) => f.id);
  console.log(`${files.length} files, ${(total / 1e6).toFixed(2)} MB; the slowest shape took ${Math.round(worst)} ms; ${Object.keys(symbols).length} of ${merged.formations.length} symbols; ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  if (total > MOST_TOGETHER) trouble.push(`together the files have ${(total / 1e6).toFixed(1)} MB, more than ${MOST_TOGETHER / 1e6}`);
  if (Object.keys(wishes).length) console.log(`not in the layout yet, so run it with --adopt once the shapes are done: ${Object.keys(wishes).join(', ')}`);
  if (missing.length) console.log(`not there yet: ${missing.join(', ')}`); if (open.length) console.log(`no shape yet: ${open.join(', ')}`); if (none.length) console.log(`no symbol: ${none.join(', ')}`);
  for (const t of trouble) console.error(`TROUBLE ${t}`); process.exitCode = trouble.length ? 1 : 0;
}

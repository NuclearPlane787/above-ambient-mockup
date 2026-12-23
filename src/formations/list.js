// Every formation: what the layout says about it, what its shape asked for, how it stands on the land. Pure: no DOM, no three.js.
import { SYMBOLS, WISHES } from './symbols.js';
export { SYMBOLS };

export const PLACE = ['name', 'x', 'y', 'yaw_deg', 'height_m', 'width_m', 'what'];                 // what a shape may ask for (def.place)
export const FOLDER = 'world/export/formations/', hasMesh = (f) => /mesh/.test(f.made ?? 'mesh');
// The layout's formations as they stand. A shape's wish counts until tools/formations.mjs --adopt has written it into the layout; from then on the layout is the truth
export const all = (layout) => (layout?.formations ?? []).map((f) => ({ ...f, yaw_deg: f.yaw_deg ?? 0, ...WISHES[f.id] }));

// How high its foot stands above the sea. height(x, y): the land in metres, the bed under water; in the sea it stands on the water's edge
export const footOf = (height, f) => Math.max(0, height(f.x, f.y));
// From the shape's own axes (u to its right, v behind it) to the map's x, y: its front looks to yaw_deg on the compass
export const toMap = ({ x, y, yaw_deg = 0 }) => { const a = yaw_deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return (u, v) => [x + u * c - v * s, y - u * s - v * c]; };
// The land round it in those axes, against its foot: what buildShape() in kit.js wants
export const groundAt = (height, f) => { const to = toMap(f), z0 = footOf(height, f); return (u, v) => { const [x, y] = to(u, v); return Math.max(0, height(x, y)) - z0; }; };
// height(x, y) from a generated world, between its samples
export const heightOf = ({ n, step, h }) => { const half = (n - 1) * step / 2, top = n - 1.001; return (x, y) => { const c = Math.min(top, Math.max(0, (x + half) / step)), r = Math.min(top, Math.max(0, (half - y) / step)), i = c | 0, j = r | 0, u = c - i, v = r - j, k = j * n + i; return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + n] * (1 - u) + h[k + n + 1] * u) * v; }; };

// Only for the bake: the shapes themselves, from the files they are written in. A file that isn't there is left out; one that doesn't load is named
export const FILES = ['shapes-hollow.js', 'shapes-ice.js', 'shapes-east.js', 'shapes-west.js', 'shapes-middle.js', 'shapes-south.js', 'land.js'];
export async function load() {
  const out = { SHAPES: {}, LAND: {}, landMesh: null, from: {}, missing: [], trouble: [] };
  for (const file of FILES) {
    let m; try { m = await import(`./${file}`); } catch (e) { if (e.code === 'ERR_MODULE_NOT_FOUND' && e.message.split("'")[1]?.endsWith(file)) out.missing.push(file); else out.trouble.push(`${file} doesn't load: ${e.message.split('\n')[0]}`); continue; }
    for (const [id, def] of Object.entries(m.SHAPES ?? {})) { if (out.SHAPES[id]) out.trouble.push(`${id} is made in ${out.from[id]} and in ${file}: the second one is left out`); else { out.SHAPES[id] = def; out.from[id] = file; } }
    if (m.LAND) Object.assign(out.LAND, m.LAND); out.landMesh ??= m.landMesh;
  }
  return out;
}

import { sculptProblem } from '../gen/sculpt.js';
import { MARKS } from '../marks.js';
// Saves: real files through the Game Dump app when it is there, else localStorage. Everything is small JSON.
const ID = 'above-ambient', PRE = `gamedump:${ID}:`;
const bridge = () => globalThis.GameDumpSaves;
export const get = (key) => {
  if (bridge()) return bridge().getSync(ID, key);
  try { return JSON.parse(localStorage.getItem(PRE + key)); } catch { return null; }
};
export const set = (key, value) => {
  if (bridge()) return bridge().setSync(ID, key, value);
  try { localStorage.setItem(PRE + key, JSON.stringify(value)); return true; } catch { return false; } // full or blocked
};
export const remove = (key) => {
  if (bridge()) return bridge().removeSync(ID, key);
  try { localStorage.removeItem(PRE + key); return true; } catch { return false; }
};
const keys = () => {
  if (bridge()) return bridge().keysSync(ID);
  try { return Object.keys(localStorage).filter((k) => k.startsWith(PRE)).map((k) => k.slice(PRE.length)); } catch { return []; }
};
// A save's key: readable letters plus a hash, so any name works and two names never share a file.
export function saveKey(name) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619) >>> 0;
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
  return `saves/${slug || 'save'}-${h.toString(36)}`;
}
export const named = (name) => get(saveKey(name));
export const saveNamed = (name, base, layout) => set(saveKey(name), { name, base, saved: Date.now(), layout });
export const listNamed = () => keys().filter((k) => k.startsWith('saves/')).map((key) => ({ key, ...get(key) }))
  .filter((s) => s.layout && s.name).sort((a, b) => b.saved - a.saved);

// What a file must have so the generator, the checks and the exports can all work with it.
const num = Number.isFinite, obj = (o) => o && typeof o === 'object' && !Array.isArray(o);
const nums = (a, n) => Array.isArray(a) && a.length >= n && a.every(num), rows = (a, least, cols) => Array.isArray(a) && a.length >= least && a.every((p) => nums(p, cols));
const outline = (o) => !rows(o.polygon, 3, 2) && 'needs a "polygon" of at least 3 points, each [x, y]', spot = (o) => !(num(o.x) && num(o.y)) && 'needs numbers for x and y';
const line = (cols) => (o) => !rows(o.points, 2, cols.length) && `needs at least 2 "points", each [${cols.join(', ')}]`, needs = (...keys) => (o) => { const k = keys.find((q) => !num(o[q])); return k && `needs a number for "${k}"`; };
// Shapes that need more than a place, a radius and a height
const SHAPES = {
  crater: [spot, needs('r', 'depth')], gullies: [spot, needs('r', 'depth')], whale: [spot, needs('r', 'w', 'height'), (o) => !nums(o.dir, 2) && 'needs a "dir", two numbers east and north'],
  horn: [spot, needs('r', 'top'), (o) => !rows(o.faces, 2, 3) && 'needs at least 2 "faces", each [east, north, steepness]'], stack: [spot, needs('r', 'height')],
  flow: [line(['x', 'y', 'half width', 'thickness'])], fin: [line(['x', 'y', 'crest'])],
}, TEXTURES = ['dunes', 'ridges', 'hummocks', 'channels', 'terraces'];
// What a feature of each kind starts with. The form fills it in when a kind is chosen, so that the feature draws and can be read again at once.
const LINED = { flow: ([x, y]) => [[x, y, 40, 8], [x + 160, y - 60, 60, 8]], fin: ([x, y]) => [[x - 90, y, 40], [x + 90, y, 40]] };
const SPOTS = {
  crater: () => ({ depth: 60 }), gullies: () => ({ depth: 12 }), whale: (o) => ({ w: Math.round(o.r / 2), dir: [1, 0] }),
  horn: (o, ground) => ({ top: Math.round(ground + o.height), faces: [[0, 1, 1.3], [0.87, -0.5, 1.3], [-0.87, -0.5, 1.3]] }),
};
export const FEATURES = ['cone', 'mesa', 'spire', 'dome', 'pit', 'crater', 'gullies', 'flow', 'whale', 'horn', 'fin', 'stack'];
export function reshape(o, kind, ground = 0) {
  const at = [o.x ?? o.points?.[0]?.[0] ?? 0, o.y ?? o.points?.[0]?.[1] ?? 0]; o.kind = kind;
  if (LINED[kind]) { o.points = LINED[kind](at); for (const k of ['x', 'y', 'r', 'height', 'faces', 'dir', 'top', 'w']) delete o[k]; return o; }
  delete o.points; o.x = at[0]; o.y = at[1]; o.r ??= 150; o.height ??= 120; if (!SPOTS[kind]?.({ ...o }, ground)?.faces) { delete o.faces; delete o.top; } if (kind !== 'whale') { delete o.dir; delete o.w; }
  for (const [k, v] of Object.entries(SPOTS[kind]?.(o, ground) ?? {})) o[k] ??= v; return o;
}
const texture = (o) => o.texture != null && !(Array.isArray(o.texture) && o.texture.every((t) => obj(t) && TEXTURES.includes(t.kind) && num(t.h) && num(t.l) && (t.dir == null || nums(t.dir, 2)))) && `has a "texture" that is not a list of { kind: ${TEXTURES.join(' or ')}, h, l }`;
const RULES = {
  areas: [outline, texture], ridges: [line(['x', 'y', 'z'])], rivers: [line(['x', 'y', 'surface z']), needs('width')],
  valleys: [line(['x', 'y', 'z'])],                        // with `along` too: the railway gives the way, the points its heights
  cliffs: [(o) => line(o.follow ? ['x', 'y', 'z top'] : ['x', 'y', 'z top', 'z foot'])(o), (o) => o.wall != null && !(obj(o.wall) && Object.values(o.wall).every(num)) && 'has a "wall" that does not hold only numbers'],   // following a shore, the foot may be left at 0
  lakes: [outline, needs('surface')], sea: [outline], glaciers: [outline, line(['x', 'y', 'z'])], features: [(o) => (SHAPES[o.kind] ?? [spot, needs('r', 'height')]).map((f) => f(o)).find(Boolean)], geology: [outline],
  regions: [outline, (o) => !nums(o.eras, 1) && 'needs "eras", a list of numbers', (o) => !(obj(o.climate) && num(o.climate.mean_c) && num(o.climate.swing_c)) && 'needs a "climate" with numbers for mean_c and swing_c',
    (o) => !(obj(o.landmark) && !spot(o.landmark)) && 'needs a "landmark" with numbers for x and y', (o) => o.view != null && !(nums(o.view.from, 2) && nums(o.view.to, 2)) && 'has a "view" without "from" and "to" points'],
  deposits: [spot], sites: [spot, (o) => !nums(o.flat_m, 2) && 'needs "flat_m", two lengths in metres'], routes: [line(['x', 'y'])], later_starts: [spot], clearings: [outline], marks: [spot, needs('size_m'), (o) => !Object.hasOwn(MARKS, o.kind) && 'has a "kind" that is not in src/marks.js'], places: [spot, (o) => typeof o.name !== 'string' && 'needs a "name"'], formations: [spot, needs('height_m', 'width_m'), (o) => typeof o.name !== 'string' && 'needs a "name"'], trails: [line(['x', 'y']), needs('width_m')],
};
// Fields that may be left out, but must be numbers when they are there
const NUMBERS = ['h', 'soft', 'rough', 'carve', 'strata', 'scree', 'stand', 'jag', 'wander', 'crag', 'width', 'depth', 'floor', 'bank', 'front', 'crown', 'crevasse', 'base', 'stretch', 'wobble', 'crater', 'crater_depth', 'edge', 'radius', 'radius_m', 'depth_m', 'grade', 'z', 'era', 'heading_deg', 'feather', 'margin', 'ref_m', 'mean_c', 'swing_c', 'wind_from_deg', 'wind_m_s', 'top_m', 'spring', 'flow_m3_s', 'blend_m', 'snout', 'moraine', 'lift', 'fall', 'face', 'dip', 'w', 'top', 'bumps', 'wet', 'yaw_deg', 'size_m'];
const badNumber = (o) => { const k = NUMBERS.find((q) => o[q] !== undefined && !num(o[q]) && !(o[q] === null && ['h', 'z', 'ref_m'].includes(q))); return k && `has a "${k}" that is not a number`; };
export function parseLayout(text) {
  let l; try { l = JSON.parse(text); } catch { throw new Error('That file is not JSON.'); }
  if (!obj(l) || l.format !== 1) throw new Error('That file is not a planner layout (it needs "format": 1).');
  if (!obj(l.start) || spot(l.start)) throw new Error('The layout has no start point.');
  if (l.early_access != null && (!obj(l.early_access) || spot(l.early_access))) throw new Error('"early_access" needs numbers for x and y.');
  if (l.seed != null && !num(l.seed)) throw new Error('"seed" should be a number.');
  if (l.erosion != null && (!obj(l.erosion) || !Object.values(l.erosion).every((v) => num(v) || typeof v === 'boolean'))) throw new Error('"erosion" should hold only numbers.');
  if (l.beyond != null && !(obj(l.beyond) && Object.values(l.beyond).every((o) => obj(o) && Object.values(o).every((v) => num(v) || typeof v === 'boolean')))) throw new Error('"beyond" should hold a set of numbers for each side.');
  for (const [k, rules] of Object.entries(RULES)) {
    if (l[k] === undefined) { l[k] = []; continue; }
    if (!Array.isArray(l[k]) || !l[k].every(obj)) throw new Error(`"${k}" should be a list of items.`);
    l[k].forEach((o, i) => {
      const why = (!['later_starts', 'places'].includes(k) && typeof o.id !== 'string' && 'needs an "id" in quotes') || rules.map((f) => f(o)).find(Boolean) || badNumber(o) || badNumber(o.climate ?? {}) || badNumber(o.landmark ?? {}) || (o.tilt != null && !nums(o.tilt, 2) && 'needs two numbers in "tilt"');
      if (why) throw new Error(`"${k}" item ${i + 1}${o.id || o.name ? ` (${o.name || o.id})` : ''} ${why}.`);
    });
  }
  const bad = sculptProblem(l.sculpt); if (bad) throw new Error(bad);
  return l;
}
// A layout as a file: one property a line, but points and number lists on one line each.
export const layoutText = (l) => JSON.stringify(l, null, 1).replace(/\[\n\s*(-?[\d.eE+-]+(?:,\n\s*-?[\d.eE+-]+)*)\n\s*\]/g, (_, q) => `[${q.replace(/\s+/g, ' ')}]`) + '\n';

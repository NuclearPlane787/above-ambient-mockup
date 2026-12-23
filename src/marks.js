// Things to steer by: one table for the planner's map, the walk and the export. Pure: no DOM, no three.js.
// A place in the layout: { id, kind, x, y, yaw_deg, size_m }: size_m is the height above the ground, yaw_deg the compass bearing its front faces.
import { hashText } from './gen/noise.js';

// name: what people call it. size: least and most height in m. radius: how far it reaches from its middle, in metres for each metre of height.
// symbol: its outline for a map: SVG path data in a box from -8 to 8, y down, standing on y = 6: g.fill(new Path2D(symbol)).
// look: what the walk's shader draws on it up close: granite, bedded, dark (lava, basalt), ice, quartz, wood, plain, leaf.
// ground: 0..1, how much of the colour of the bedrock below it takes (shapes made of the local rock); 0: its own colours.
// floats: it lies on the water, not on the bed. bare: snow never settles on it.
export const MARKS = {
  erratic:       { name: 'Lone boulder', size: [3, 9], radius: 0.75, look: 'granite', ground: 0.3, symbol: 'M-7 6L-7-1L-4-6L2-7L7-3L6 4L3 6Z' },
  split_rock:    { name: 'Split rock', size: [5, 9], radius: 0.85, look: 'granite', ground: 0.6, symbol: 'M-8 6L-7-2L-4-6L-1.4-7L-1 6ZM1 6L1.6-6L4-5L7-1L8 6Z' },
  tor:           { name: 'Tor', size: [7, 14], radius: 0.62, look: 'granite', ground: 0.75, symbol: 'M-6 6L-6 3L6 3L6 6ZM-5 2L-5-1L4-1L4 2ZM-3-2L-3-5L3-5L3-2ZM-4-6L-3-8L3-8L4-6Z' },
  hoodoo:        { name: 'Hoodoo', size: [7, 16], radius: 0.42, look: 'bedded', ground: 0.4, symbol: 'M-5-5L-3-8L4-8L5-5L1.6-4L2 1L3.4 6L-3.4 6L-2 1L-1.6-4Z' },
  arch:          { name: 'Rock arch', size: [12, 22], radius: 0.8, look: 'bedded', ground: 0.7, symbol: 'M-8 6L-7-3L-3-7L4-7L7-3L8 6L4 6L3.4 0L0-3L-3 0L-3.4 6Z' },
  basalt:        { name: 'Basalt columns', size: [6, 12], radius: 0.7, look: 'dark', ground: 0.15, symbol: 'M-7 6L-7 0L-4.4 0L-4.4 6ZM-4 6L-4-5L-1.4-5L-1.4 6ZM-1 6L-1-8L1.6-8L1.6 6ZM2 6L2-3L4.6-3L4.6 6ZM5 6L5 2L7.6 2L7.6 6Z' },
  fins:          { name: 'Limestone fins', size: [5, 9], radius: 0.95, look: 'bedded', ground: 0.6, symbol: 'M-8 6L-6.5-3L-4.6 6ZM-4 6L-1.5-8L.6 6ZM1 6L3.4-6L5 6ZM5.4 6L6.8-1L8 6Z' },
  glacier_table: { name: 'Glacier table', size: [2.5, 4], radius: 0.85, look: 'granite', ground: 0.4, symbol: 'M-8-3L-7-6L7-7L8-4L2-3L1.5 1L3 6L-3 6L-1.5 1L-2-2Z' },
  lava_bomb:     { name: 'Lava bomb', size: [3, 5], radius: 0.8, look: 'dark', ground: 0.1, symbol: 'M-8 6L-5 0L-1-4L7-8L5-2L2 3L3 6Z' },
  quartz:        { name: 'Quartz rib', size: [4, 9], radius: 1.05, look: 'quartz', ground: 0.06, symbol: 'M-8 6L-6 1L-5 3L-3-5L-1-1L1-8L3 0L5-4L6 3L8 6Z' },
  // the living and the frozen (shapes: src/walk/marks-living.js)
  cairn:         { name: 'Cairn', size: [1.6, 3], radius: 0.6, look: 'granite', ground: 0, symbol: 'M-5 6L-4 2L4 2L5 6ZM-3 1L-2.4-3L2.4-3L3 1ZM-1.6-4L-1-8L1-8L1.6-4Z' },
  pole:          { name: 'Marker pole', size: [4, 7], radius: 0.35, look: 'wood', ground: 0, symbol: 'M-1 6L-1-8L1-8L1-7L7-5L1-3L1 6Z' },
  snag:          { name: 'Dead tree', size: [8, 15], radius: 0.35, look: 'wood', ground: 0, symbol: 'M-1.4 6L-1 0L-6-4L-5.4-5L-1-2L-.6-8L.6-8L1-1L5-6L6-5L1 2L1.6 6Z' },
  great_tree:    { name: 'Great tree', size: [16, 28], radius: 0.72, look: 'leaf', ground: 0, symbol: 'M-1.2 6L-1.2 2L-6 2L-8-2L-5-7L0-8L5-7L8-2L6 2L1.2 2L1.2 6Z' },
  great_larch:   { name: 'Great larch', size: [22, 34], radius: 0.3, look: 'leaf', ground: 0, symbol: 'M-1 6L-1 4L-6 4L-2-1L-4-1L0-8L4-1L2-1L6 4L1 4L1 6Z' },
  whale_ribs:    { name: 'Whale ribs', size: [3, 5], radius: 1.8, look: 'plain', ground: 0, symbol: 'M-8 6C-8-2-6-6-3-7C-5-3-6 1-6 6ZM-3 6C-3-3-1-7 2-8C0-3-1 1-1 6ZM2 6C2-2 4-6 7-7C5-3 4 1 4 6Z' },
  root_plate:    { name: 'Fallen tree', size: [3, 5.5], radius: 1.7, look: 'wood', ground: 0, symbol: 'M-7 6L-8 0L-6-5L-3-7L-2-2L8 2L8 5L-2 4L-3 6Z' },
  serac:         { name: 'Ice tower', size: [5, 14], radius: 0.55, look: 'ice', ground: 0, symbol: 'M-6 6L-5-2L-2-3L-1-8L2-6L3 0L6 1L7 6Z' },
  floe:          { name: 'Stranded ice', size: [2, 5], radius: 1.6, look: 'ice', ground: 0, floats: true, symbol: 'M-8 5L-6-2L-1-6L4-3L8 3L6 6L-6 6Z' },
  steam:         { name: 'Steam vent', size: [6, 36], radius: 0.1, look: 'plain', ground: 0, bare: true, symbol: 'M-5 6L-2 3L2 3L5 6ZM-2 2C-6-2 1-4-2-8C5-5-1-2 2 2Z' },
  salt_cone:     { name: 'Salt cone', size: [2, 6], radius: 1.05, look: 'plain', ground: 0, bare: true, symbol: 'M-8 6L-3-3L-1-6L1-6L3-3L8 6Z' },
};
export const seedOf = (mark) => hashText(`mark ${mark.id}`);         // the same id gives the same shape, wherever it is moved to
export const reachOf = (mark) => Math.max(2, (MARKS[mark.kind]?.radius ?? 0.8) * (mark.size_m ?? 5));   // how far it reaches from its middle, in m

// How far a place is from the nearest mark's edge in m (negative: under it), or Infinity past `most`: to keep trees, stones and sites off them
export function markGap(list, most = 48) {
  const cells = new Map(), S = 64, key = (i, j) => i * 4096 + j;
  for (const m of list ?? []) { if (!(Number.isFinite(m.x) && Number.isFinite(m.y))) continue; const r = reachOf(m), R = r + most; for (let i = Math.floor((m.x - R) / S); i <= Math.floor((m.x + R) / S); i++) for (let j = Math.floor((m.y - R) / S); j <= Math.floor((m.y + R) / S); j++) { const k = key(i, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([m.x, m.y, r]); } }
  return (x, y) => { let d = Infinity; for (const [a, b, r] of cells.get(key(Math.floor(x / S), Math.floor(y / S))) ?? []) d = Math.min(d, Math.hypot(x - a, y - b) - r); return d > most ? Infinity : d; };
}

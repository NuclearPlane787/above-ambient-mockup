// map.png: the whole world at 2,640 px square with a title and a legend, drawn by the same code as the screen, in 256 colours.
import { HALF_M, RESOURCES, ERA_NAMES } from '../constants.js';
import { drawMap, furniture, depositDot, eras, GEOLOGY, words, KINDS, markSign, formationSign } from './draw.js';
import { MARKS } from '../marks.js';
import { BIOMES } from '../colour.js';
import { smallPng } from './palette.js';
import { inPolygon } from '../geometry.js';
import { clock } from './dom.js';

const SIDE = 2640, HEAD = 150, KEY = 640, EDGE = 50, K = 2;
const FONT = 'system-ui, sans-serif', INK = '#161c20', DIM = '#55626a';
export const PNG_LAYERS = { regions: true, deposits: true, water: true, routes: true, sites: true, landmarks: true, formations: true, marks: true, trails: true, labels: true, contours: true, grid: true, early: true };

// The mean colour of each region's ground as painted
function regionColours(D) {
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(D.img, 0, 0, n, n);
  const p = g.getImageData(0, 0, n, n).data;
  return (r) => { const s = [0, 0, 0]; let m = 0; for (let i = 0; i < n * n; i++) if (inPolygon(r.polygon, ((i % n) + 0.5) / n * 2 * HALF_M - HALF_M, HALF_M - (Math.floor(i / n) + 0.5) / n * 2 * HALF_M)) { m++; for (let k = 0; k < 3; k++) s[k] += p[i * 4 + k]; } return m ? `rgb(${s.map((v) => Math.round(v / m))})` : '#eef1ed'; };
}
export function mapPng(D, S, opts = {}) { return smallPng(mapCanvas(D, S, opts)); }
function mapCanvas(D, S, opts) {
  const base = opts.temperature ?? opts.base === 'temperature', hour = opts.hour ?? S.hour;
  const layers = { ...PNG_LAYERS, ...(base ? { temperature: true } : {}), ...(opts.base === 'biomes' ? { biomes: true, deposits: false, routes: false, early: false } : {}), ...opts.layers };
  const state = { layers, hour, era: opts.era ?? 8, moving: false, now: 0 };
  const map = document.createElement('canvas'); map.width = map.height = SIDE;
  const v = { cx: 0, cy: 0, s: SIDE / (2 * HALF_M), w: SIDE, h: SIDE, k: K };
  const mg = map.getContext('2d'); drawMap(mg, v, D, state); mg.setTransform(1, 0, 0, 1, 0, 0);
  const c = document.createElement('canvas'); c.width = EDGE * 3 + SIDE + KEY; c.height = HEAD + SIDE + EDGE;
  const g = c.getContext('2d'); g.fillStyle = '#eef1ed'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(map, EDGE, HEAD); g.fillStyle = INK; g.textBaseline = 'alphabetic';
  for (let km = -4; km <= 4; km++) {                                   // metres east and north of the centre, along the bottom and the left
    const q = SIDE / 2 + km * 1000 * v.s, t = (km < 0 ? '−' : '') + (km ? `${Math.abs(km)},000` : '0'); g.font = `22px ${FONT}`; g.fillStyle = DIM; g.textAlign = 'center';
    g.fillText(t, EDGE + Math.max(30, Math.min(SIDE - 30, q)), HEAD + SIDE + 32); g.save(); g.translate(EDGE - 12, HEAD + SIDE - Math.max(30, Math.min(SIDE - 30, q))); g.rotate(-Math.PI / 2); g.fillText(t, 0, 0); g.restore();
  }
  g.textAlign = 'left'; g.fillStyle = INK;
  const text = (t, x, y, size, weight = 400, colour = INK) => { g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = colour; g.fillText(t, x, y); };
  text(D.layout.name ?? 'World map', EDGE, 86, 60, 650);
  text(`Above Ambient world map. 8,064 m square, north up, contours every 100 m${v.s > 0.13 * K ** 0.5 ? ' (light: 20 m)' : ''}${layers.temperature ? `. Temperature at ${clock(hour)}` : layers.biomes ? '. Kinds of country' : ''}`, EDGE, 128, 28, 400, DIM);

  // legend
  const x = EDGE * 2 + SIDE; let y = HEAD + 26;
  const head = (t) => { y += 18; text(t, x, y, 28, 650); y += 40; };
  const row = (paint, label, note = '', h = 36) => { g.save(); paint(x + 22, y - 9); g.restore(); text(label, x + 58, y, 25); if (note) { g.textAlign = 'right'; text(note, x + KEY, y, 23, 400, DIM); g.textAlign = 'left'; } y += h; };
  const stroke = (colour, w, dash = []) => (px, py) => { g.strokeStyle = colour; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); g.moveTo(px - 22, py); g.lineTo(px + 22, py); g.stroke(); g.setLineDash([]); };
  const ground = regionColours(D);
  head('Regions'); for (const r of D.layout.regions ?? []) row((px, py) => { g.fillStyle = ground(r); g.fillRect(px - 16, py - 10, 32, 20); g.strokeStyle = '#32424a'; g.lineWidth = 3; g.strokeRect(px - 16, py - 10, 32, 20); }, r.name ?? r.id, `Era ${eras(r.eras)}`);
  if (layers.biomes && D.kinds) {
    const count = new Float64Array(KINDS.length); let land = 0; for (let i = 0; i < D.kinds.length; i++) if (!D.world.waterKind[i]) { count[D.kinds[i]]++; land++; }
    head('Kinds of country'); KINDS.forEach((id, i) => row((px, py) => { g.fillStyle = BIOMES[id].map; g.fillRect(px - 16, py - 10, 32, 20); g.strokeStyle = '#32424a'; g.lineWidth = 2; g.strokeRect(px - 16, py - 10, 32, 20); }, BIOMES[id].name, `${(100 * count[i] / land).toFixed(1)}% of the land`));
  }
  if (layers.deposits) {
    head('Deposits');
    const have = new Set((D.layout.deposits ?? []).map((d) => d.resource));
    for (const [id, r] of Object.entries(RESOURCES)) if (have.has(id)) row((px, py) => depositDot(g, px, py, 10, { resource: id }, 2), r.name, `Era ${r.era}`, 34);
    row((px, py) => depositDot(g, px, py, 8, { resource: 'gas', kind: 'deep' }, 2), 'Double ring: deep deposit');
  }
  head('Places and routes');
  row((px, py) => { g.fillStyle = '#c8641e'; g.beginPath(); g.moveTo(px, py - 14); g.lineTo(px + 14, py + 11); g.lineTo(px - 14, py + 11); g.closePath(); g.fill(); }, 'Landmark');
  if (layers.formations && D.layout.formations?.length) row((px, py) => D.layout.formations.slice(0, 1).forEach((f) => formationSign(g, f.id, px, py, 1.9)), 'Formation: drawn as it looks', 'one of a kind');
  row((px, py) => { g.fillStyle = '#fff'; g.fillRect(px - 9, py - 9, 18, 18); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(px - 9, py - 9, 18, 18); }, 'Site, with its era');
  const kinds = new Set((D.layout.routes ?? []).map((r) => r.kind));
  if (kinds.has('rail')) row((px, py) => { stroke(INK, 8)(px, py); stroke('#fff', 4, [10, 10])(px, py); }, 'Railway');
  if (kinds.has('ropeway')) row((px, py) => { stroke('#c8641e', 3)(px, py); g.lineCap = 'round'; stroke('#c8641e', 9, [0.1, 15])(px, py); }, 'Ropeway');
  if (kinds.has('air')) row(stroke('#4a4f86', 4, [14, 9]), 'Air route');
  if (kinds.has('belt')) row(stroke('#6b4a2a', 4), 'Belt');
  if (layers.trails && D.layout.trails?.length) row((px, py) => { stroke('#f4efe2', 7)(px, py); stroke('#6a5230', 3, [8, 6])(px, py); }, 'Trail');
  row(stroke('#c8641e', 4, [18, 8]), 'Early Access square');
  if (layers.geology) { head('Ground'); for (const kind of new Set((D.layout.geology ?? []).map((o) => o.kind))) row((px, py) => { g.fillStyle = GEOLOGY[kind] ?? '#888'; g.fillRect(px - 16, py - 10, 32, 20); }, words(kind), '', 32); }
  head('Eras'); for (let e = 1; e <= 8; e++) row((px) => { text(String(e), px - 8, y, 25, 650); }, ERA_NAMES[e], '', 33);
  if (layers.marks && D.layout.marks?.length) {        // two columns: only the kinds this map has
    head('Waymarks'); const have = Object.keys(MARKS).filter((id) => D.layout.marks.some((m) => m.kind === id)), half = Math.ceil(have.length / 2), top = y;
    have.forEach((id, i) => { const px = x + (i < half ? 0 : KEY / 2), py = top + (i % half) * 34; markSign(g, id, px + 20, py - 9, 1.5); text(MARKS[id].name, px + 46, py, 23); }); y = top + half * 34;
  }
  if (y > HEAD + SIDE - 190) console.warn(`map.png: the legend is ${Math.round(y - HEAD - SIDE + 190)} px too long`);
  g.save(); g.translate(x + 12, HEAD + SIDE - 14); furniture(g, { ...v, k: K }, { layers }, 0, 0, KEY - 120); g.restore();
  return c;
}

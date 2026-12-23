// Editing the layout's shapes: hit tests, handles, drags, adding, deleting, and undo by snapshots.
import { inPolygon, nearestOnLine } from '../geometry.js';
import { RESOURCES } from '../constants.js';
import { MARKS } from '../marks.js';
import { X, Y, trace, words } from './draw.js';

// A new item's fields by kind. shape: line = points, area = polygon, spot = x and y.
export const KINDS = {
  regions: { shape: 'area', colour: '#e7edf0', make: () => ({ name: 'New region', eras: [4], biome: '', climate: { mean_c: 0, swing_c: 6, wind_from_deg: 270, wind_m_s: 4 }, why: '', landmark: { name: 'New landmark', x: 0, y: 0, what: '', top_m: 0 } }) },
  ridges: { shape: 'line', cols: ['x', 'y', 'z'], colour: '#ff9d5c', make: () => ({ jag: 20, wander: 20 }), z: 150 },
  rivers: { shape: 'line', cols: ['x', 'y', 'surface z'], colour: '#5cc4ff', make: () => ({ name: 'New river', width: 12, depth: 2, floor: 60, wander: 10, flow_m3_s: 1 }), z: 0, falls: 4 },
  valleys: { shape: 'line', cols: ['x', 'y', 'z'], colour: '#9be08a', make: () => ({ floor: 80 }), z: 0 },
  cliffs: { shape: 'line', cols: ['x', 'y', 'z top', 'z foot'], colour: '#ff6f7d', make: () => ({}), z: 60 },
  lakes: { shape: 'area', colour: '#5c9dff', make: (z) => ({ name: 'New lake', surface: Math.round(z), depth: 12, frozen: false, wander: 10 }) },
  sea: { shape: 'area', colour: '#4f7fd0', make: () => ({ depth: 40, wander: 20 }) },
  glaciers: { shape: 'area', colour: '#a8ecff', make: () => ({ name: 'New glacier', points: [], front: 30 }) },
  areas: { shape: 'area', colour: '#d6c78a', make: (z) => ({ h: Math.round(z), soft: 200, rough: 0.3 }) },
  features: { shape: 'spot', colour: '#ffcf5c', make: () => ({ kind: 'cone', r: 150, height: 120 }) },
  geology: { shape: 'area', colour: '#c6a2ff', make: () => ({ kind: 'granite' }) },
  deposits: { shape: 'spot', colour: '#ffffff', make: () => ({ resource: 'timber', radius_m: 40, depth_m: 5, grade: 0.6, kind: 'rich', region: '' }) },
  sites: { shape: 'spot', colour: '#ffffff', make: (z) => ({ name: 'New site', era: 1, z: Math.round(z), flat_m: [100, 100], heading_deg: 90, region: '' }) },
  routes: { shape: 'line', cols: ['x', 'y'], colour: '#ffd9b0', make: () => ({ name: 'New route', kind: 'rail', era: 4, serves: '', radius: 200 }) },
  clearings: { shape: 'area', colour: '#d9e8b0', make: () => ({}) },
  places: { shape: 'spot', colour: '#e7edf0', make: () => ({ name: 'New place' }) },
  marks: { shape: 'spot', colour: '#f6d9a8', make: () => ({ kind: 'cairn', yaw_deg: 0, size_m: 3 }) },
  // fixed: its shape is made in src/formations/, so one can be moved, turned or taken away here, not added
  formations: { shape: 'spot', colour: '#ffe0a0', fixed: true, make: () => ({ name: '', region: '', yaw_deg: 0, height_m: 30, width_m: 40, made: 'mesh', what: '' }) },
  later_starts: { shape: 'spot', colour: '#ffcf5c', make: () => ({ name: 'New start', why: '' }) },
};
const SINGLE = { start: '#ffcf5c', early_access: '#e39a52' };   // one of each: can be moved, not added or deleted
export const itemOf = (L, sel) => !sel ? null : sel.kind in SINGLE ? L[sel.kind] : L[sel.kind]?.[sel.i] ?? null;
export const itemName = (kind, o, i) => kind === 'deposits' ? RESOURCES[o.resource]?.name ?? o.resource ?? 'Deposit' : kind === 'marks' ? `${o.name || MARKS[o.kind]?.name || o.kind} (${o.id})` : o.name || o.id || `${words(kind)} ${i + 1}`;
// The point lists of an item: a glacier has both an outline and a flow line.
const parts = (o) => [o.polygon && { key: 'polygon', pts: o.polygon, closed: true }, o.points && { key: 'points', pts: o.points, closed: false }].filter(Boolean);
const clamp = (v) => Math.round(Math.max(-4032, Math.min(4032, v)));

export function createEditor({ layout, snapshot, view, height, changed, selected }) {
  const ed = { sel: null, kind: 'all', adding: null, undo: [], redo: [] };
  let drag = null;
  const R = () => 9 * view().k, visible = (kind) => ed.kind === 'all' ? !['areas', 'geology', 'clearings', 'marks'].includes(kind) || ed.sel?.kind === kind : ed.kind === kind;
  const all = () => [...Object.keys(KINDS).filter(visible).flatMap((kind) => (layout()[kind] ?? []).map((o, i) => ({ kind, i, o }))),
    ...(ed.kind === 'all' ? Object.keys(SINGLE).filter((k) => layout()[k]).map((kind) => ({ kind, i: 0, o: layout()[kind] })) : [])];
  // Before a change: remember the layout as it was, with where it came from (snapshot() is main.js's). The same tag twice in a row (typing in one field) is one step.
  let lastTag = null;
  ed.keep = (tag = null, text = snapshot()) => { if (tag && tag === lastTag) return; lastTag = tag; ed.undo.push(text); if (ed.undo.length > 120) ed.undo.shift(); ed.redo.length = 0; };
  ed.step = (from, to) => { if (!from.length) return null; to.push(snapshot()); lastTag = null; return JSON.parse(from.pop()); };
  ed.select = (sel) => { ed.sel = sel; ed.adding = null; selected(); };

  function vertexAt(o, sx, sy) {
    const v = view(); let best = null, d = R();
    for (const p of parts(o)) p.pts.forEach((q, i) => { const e = Math.hypot(X(v, q[0]) - sx, Y(v, q[1]) - sy); if (e < d) { d = e; best = { part: p.key, v: i }; } });
    return best;
  }
  function hit(sx, sy, x, y) {
    const v = view(), cur = itemOf(layout(), ed.sel);
    if (cur?.landmark && ed.sel.part === 'landmark' && Math.hypot(X(v, cur.landmark.x) - sx, Y(v, cur.landmark.y) - sy) < R()) return ed.sel;
    if (cur && visible(ed.sel.kind)) { const q = vertexAt(cur, sx, sy); if (q) return { kind: ed.sel.kind, i: ed.sel.i, ...q }; }
    let best = null, score = R();
    for (const { kind, i, o } of all()) {
      if (o.landmark) { const d = Math.hypot(X(v, o.landmark.x) - sx, Y(v, o.landmark.y) - sy) - 3 * v.k; if (d < score) { score = d; best = { kind, i, part: 'landmark' }; } }
      if (o.x !== undefined) { const d = Math.hypot(X(v, o.x) - sx, Y(v, o.y) - sy) - 3 * v.k; if (d < score) { score = d; best = { kind, i }; } }
      for (const p of parts(o)) if (p.pts.length > 1) { const d = nearestOnLine(p.pts, x, y, p.closed).d * v.s; if (d < score) { score = d; best = { kind, i, ...vertexAt(o, sx, sy) }; } }
    }
    if (best) return best;
    if (cur?.polygon && inPolygon(cur.polygon, x, y)) return { kind: ed.sel.kind, i: ed.sel.i, inside: true };
    return null;
  }
  ed.down = (sx, sy, x, y) => {                          // true when the editor takes the drag
    if (ed.adding) return addPoint(x, y);
    const h = hit(sx, sy, x, y), mark = h?.part === 'landmark'; if (!h) { if (ed.sel) ed.select(null); return false; }
    const same = ed.sel && ed.sel.kind === h.kind && ed.sel.i === h.i;
    ed.sel = h; selected();
    const o = itemOf(layout(), h);
    if (same || mark || o.x !== undefined) drag = { x, y, before: snapshot(), item: structuredClone(o), moved: false };  // first click selects a line, the next drags it
    return true;
  };
  ed.move = (x, y) => {
    if (!drag) return;
    const dx = x - drag.x, dy = y - drag.y, o = itemOf(layout(), ed.sel);
    if (!drag.moved) { if (Math.hypot(dx, dy) * view().s < 3 * view().k) return; drag.moved = true; ed.keep(null, drag.before); }
    if (ed.sel.part === 'landmark') { o.landmark.x = clamp(drag.item.landmark.x + dx); o.landmark.y = clamp(drag.item.landmark.y + dy); }
    else if (o.x !== undefined) { o.x = clamp(drag.item.x + dx); o.y = clamp(drag.item.y + dy); }
    else for (const p of parts(o)) p.pts.forEach((q, i) => {
      if (ed.sel.v !== undefined && (ed.sel.part !== p.key || ed.sel.v !== i)) return;
      const from = drag.item[p.key][i]; q[0] = clamp(from[0] + dx); q[1] = clamp(from[1] + dy);
    });
    changed(true);
  };
  ed.up = () => { const moved = drag?.moved; drag = null; if (moved) changed(false); };
  ed.double = (sx, sy, x, y) => {
    if (ed.adding) return finish();
    const o = itemOf(layout(), ed.sel); if (!o || ed.sel.v !== undefined && vertexAt(o, sx, sy)) return;
    let best = null;
    for (const p of parts(o)) if (p.pts.length > 1) { const n = nearestOnLine(p.pts, x, y, p.closed); if (n.d * view().s < R() && (!best || n.d < best.n.d)) best = { p, n }; }
    if (!best) return;
    const { p, n } = best, a = p.pts[n.i], b = p.pts[(n.i + 1) % p.pts.length];
    ed.keep(); p.pts.splice(n.i + 1, 0, a.map((q, c) => Math.round(c === 0 ? x : c === 1 ? y : q + (b[c] - q) * n.t)));
    ed.sel = { kind: ed.sel.kind, i: ed.sel.i, part: p.key, v: n.i + 1 }; changed(false); selected();
  };
  ed.remove = (whole = false) => {                       // the chosen point, else the item
    const { sel } = ed, o = itemOf(layout(), sel); if (!o || sel.kind in SINGLE || (sel.part === 'landmark' && !whole)) return;   // a region always has its landmark
    ed.keep();
    const p = sel.v !== undefined && !whole && parts(o).find((q) => q.key === sel.part);
    if (p && p.pts.length > (p.closed ? 3 : 2)) { p.pts.splice(sel.v, 1); ed.sel = { kind: sel.kind, i: sel.i }; }
    else { layout()[sel.kind].splice(sel.i, 1); ed.sel = null; }
    changed(false); selected();
  };
  ed.add = (kind) => { if (KINDS[kind].fixed) return; ed.sel = null; ed.adding = { kind, pts: [] }; selected(); };
  function addPoint(x, y) {
    const { kind, pts } = ed.adding; pts.push([clamp(x), clamp(y)]);
    if (KINDS[kind].shape === 'spot') finish(); else selected();
    return true;
  }
  function finish() {
    const { kind, pts } = ed.adding, K = KINDS[kind];
    const p = pts.filter((q, i) => !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 5);   // a double click adds its spot twice
    if (p.length < { spot: 1, line: 2, area: 3 }[K.shape]) return;
    const L = layout(), used = new Set((L[kind] ?? []).map((o) => o.id)); let n = 1; while (used.has(`${kind.replace(/s$/, '')}_${n}`)) n++;
    const o = { id: `${kind.replace(/s$/, '')}_${n}`, ...K.make(height(p[0][0], p[0][1])) };
    if (kind === 'later_starts') delete o.id;
    if (K.shape === 'spot') { o.x = p[0][0]; o.y = p[0][1]; const r = (L.regions ?? []).find((q) => inPolygon(q.polygon, o.x, o.y)); if ('region' in o) o.region = r?.id ?? ''; }
    else if (K.shape === 'area') { o.polygon = p; if (kind === 'regions') { o.landmark.x = p[0][0]; o.landmark.y = p[0][1]; } if (o.points) o.points = [[...p[0], Math.round(height(...p[0])) + 40], [...p[Math.floor(p.length / 2)], Math.round(height(...p[Math.floor(p.length / 2)])) + 10]]; }
    else {
      o.points = p.map((q) => K.cols.length < 3 ? q : [...q, Math.round(height(...q) + K.z), ...(K.cols.length > 3 ? [Math.round(height(...q))] : [])]);
      if (K.falls) for (let i = 1; i < o.points.length; i++) o.points[i][2] = Math.min(o.points[i][2], o.points[i - 1][2]);  // rivers run downhill
    }
    ed.keep(); (L[kind] ??= []).push(o); ed.adding = null; ed.sel = { kind, i: L[kind].length - 1 }; changed(false); selected();
  }
  ed.finish = () => { if (ed.adding) finish(); };
  ed.cancel = () => { if (ed.adding) { ed.adding = null; selected(); } else if (ed.sel) ed.select(null); };

  ed.draw = (g, v) => {
    const { k } = v; g.lineJoin = g.lineCap = 'round';
    const shape = (o, colour, on) => { for (const p of parts(o)) { trace(g, v, p.pts, p.closed); g.strokeStyle = 'rgba(16,21,25,0.75)'; g.lineWidth = (on ? 5 : 3.4) * k; g.stroke(); g.strokeStyle = colour; g.lineWidth = (on ? 2.6 : 1.4) * k; g.stroke(); } };
    const dot = (x, y, r, fill) => { g.beginPath(); g.arc(X(v, x), Y(v, y), r * k, 0, 7); g.fillStyle = fill; g.fill(); g.strokeStyle = '#14191c'; g.lineWidth = 1.4 * k; g.stroke(); };
    for (const { kind, o } of all()) { const c = KINDS[kind]?.colour ?? SINGLE[kind]; shape(o, c, false); if (o.x !== undefined && !['deposits', 'sites'].includes(kind)) dot(o.x, o.y, 4, c); if (o.landmark) dot(o.landmark.x, o.landmark.y, 4, '#e39a52'); }
    const o = itemOf(layout(), ed.sel);
    if (o) {
      const c = KINDS[ed.sel.kind]?.colour ?? SINGLE[ed.sel.kind]; shape(o, c, true);
      const m = ed.sel.part === 'landmark' ? o.landmark : o;
      if (m.x !== undefined) { g.beginPath(); g.arc(X(v, m.x), Y(v, m.y), 12 * k, 0, 7); g.strokeStyle = '#14191c'; g.lineWidth = 4 * k; g.stroke(); g.strokeStyle = '#e39a52'; g.lineWidth = 2 * k; g.stroke(); }
      for (const p of parts(o)) p.pts.forEach((q, i) => dot(q[0], q[1], ed.sel.part === p.key && ed.sel.v === i ? 6 : 4, ed.sel.part === p.key && ed.sel.v === i ? '#e39a52' : '#fff'));
    }
    if (ed.adding?.pts.length) { shape({ points: ed.adding.pts }, KINDS[ed.adding.kind].colour, true); for (const q of ed.adding.pts) dot(q[0], q[1], 4, '#fff'); }
  };
  return ed;
}

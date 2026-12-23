// The planner's state and wiring. Drawing is in ui/draw.js, the workers in ui/engine.js, panels in ui/panels.js.
import { LIMITS, MAP_VERSION } from './constants.js';
import { climateAt } from './climate.js';
import { inPolygon } from './geometry.js';
import { $, el, fmt, clock, download } from './ui/dom.js';
import { createEngine } from './ui/engine.js';
import { createMap } from './ui/map.js';
import { createBrush } from './ui/brush.js';
import { createSection } from './ui/section.js';
import { drawMap, furniture, heightAt, sightImage, trace, X, Y, KINDS } from './ui/draw.js';
import { BIOMES } from './colour.js';
import { createEditor, itemOf } from './ui/editor.js';
import { leftPanel, rightPanel, distanceRows, LAYERS } from './ui/panels.js';
import { mapPng } from './ui/mappng.js';
import { createWalking } from './ui/walking.js';
import * as saves from './ui/saves.js';

const query = new URLSearchParams(location.search);
const S = { layoutId: null, saveName: null, edited: false, tool: 'pan', era: 8, hour: 12, moving: false, now: 0, mark: null, spot: null, measure: null, checks: null, checksStep: 0, checksStale: false,
  layers: { regions: true, biomes: false, geology: false, deposits: true, water: true, sites: true, routes: true, landmarks: true, formations: true, marks: true, trails: true, labels: true, contours: true, grid: false, early: true, wind: false, temperature: false, slope: false, sight: false } };
const TOOLS = ['pan', 'edit', 'brush', 'measure', 'section'];
const D = { layout: null, world: null, img: null, kinds: null, contours: null, temp: null, reach: null, sight: null };
const app = { S, index: [], get layout() { return D.layout; } };
const LATER = 'They run on the full map, in a few seconds.';
const status = (text, busy = false) => { $('status').textContent = text; $('status').className = busy ? 'busy' : ''; };

// ---- "ready": the full world and its checks for whatever layout is current
let ready, isReady;
const waitAgain = () => { if (!ready || isReady.done) { let yes, no; ready = new Promise((r, n) => { yes = r; no = n; }); ready.catch(() => {}); isReady = { yes, no, done: false }; } };
waitAgain();

const engine = createEngine({
  busy: (t) => status(t, true),
  error: (t) => { status(`Something went wrong: ${t}`); if (inside() && !isReady.done) { isReady.no(new Error(t)); ready = null; waitAgain(); } },   // the walk waits for the full map: it hears that none is coming
  world(m, current) {
    D.world = m.world; D.img?.close?.(); D.img = m.img; D.kinds = m.kinds; D.temp = m.temp; three.stale = true;
    if (!S.layers.water) repaintBase();
    if (three.on) three.update();
    section.refresh(); askSight(); map.draw(); hover();
    if (current && m.world.step === 4 && (!S.edited || walking.walk || playing.walk)) engine.lay(D.layout, D.world);
  },
  contours(c) { D.contours = c; map.draw(); },
  checks(m, current) {
    const rough = m.step > 4 && !S.edited;                              // nobody has changed this layout: what the rough first map says about it would only be wrong
    S.checks = rough ? null : m.result; S.checksStep = m.step; S.checksStale = !current; S.checksNote = rough ? LATER : m.result ? '' : 'The checks are not available.'; S.mark = null; right.checks(); section.refresh(); if (S.era < 8) { veil(); if (current) askReach(); map.draw(); }
    if (!current) return;
    if (m.step > 4) { status('Coarse map; the full map follows', true); return; }
    status('Full map');
    isReady.done = true; isReady.yes();
  },
});

// ---- the map
const editor = createEditor({ layout: () => D.layout, snapshot: () => pack(), view: () => map.view, height: (x, y) => D.world ? heightAt(D.world, x, y) : 0, changed, selected: () => { left?.edit(); right?.item(); map.draw(); } });
app.editor = editor;
const brush = app.brush = createBrush({ D, view: () => map.view, begin: () => { editor.keep(); engine.hold(); waitAgain(); }, commit: () => changed(false, true) });
const map = createMap($('map'), {
  moving: () => (S.moving && S.layers.wind && !three.on && !inside()) || brush.active,
  paint(g, v, now) {
    S.now = now; if (three.on || inside()) return; brush.tick(now); const { k, w } = v, h = v.h - section.height * k; S.reserved = [[0, h - (S.layers.temperature || S.layers.slope ? 100 : 50) * k, 235 * k, h], [w - 60 * k, h - 115 * k, w, h], [0, h, w, v.h]]; drawMap(g, v, D, S); if (!D.world) return;
    if (S.tool === 'edit' || editor.sel) { if (S.tool === 'edit') editor.draw(g, v); else { const o = itemOf(D.layout, editor.sel); ring(g, v, editor.sel.part === 'landmark' ? o.landmark : o); } }
    drawMeasure(g, v); drawMark(g, v); if (S.tool === 'section') section.drawOn(g, v); if (S.tool === 'brush') brush.drawOn(g); furniture(g, v, S, 14 * k, h - 14 * k);
  },
  hover: (x, y) => { cursor = x === null ? null : [x, y]; hover(); if (S.tool !== 'brush') return false; brush.at = cursor; return true; },
  down: (sx, sy, x, y) => !D.layout ? false : S.tool === 'edit' ? editor.down(sx, sy, x, y) : S.tool === 'brush' ? brush.down(x, y) : false,
  move: (x, y) => S.tool === 'brush' ? brush.move(x, y) : editor.move(x, y), up: () => S.tool === 'brush' ? brush.up() : editor.up(),
  click(sx, sy, x, y) {
    if (S.tool === 'measure') return measureClick(x, y);
    if (S.tool === 'section') return section.click(sx, sy, x, y);
    if (S.tool !== 'pan' || !D.layout) return;
    let best = null, d = 12 * map.view.k;                 // Look: click a deposit or a site for its numbers
    for (const kind of ['deposits', 'sites', 'formations']) (S.layers[kind] ? D.layout[kind] ?? [] : []).forEach((o, i) => { const e = Math.hypot(X(map.view, o.x) - sx, Y(map.view, o.y) - sy); if (e < d) { d = e; best = { kind, i }; } });
    if (S.layers.landmarks) (D.layout.regions ?? []).forEach((o, i) => { const e = o.landmark ? Math.hypot(X(map.view, o.landmark.x) - sx, Y(map.view, o.landmark.y) - sy) : d; if (e < d) { d = e; best = { kind: 'regions', i, part: 'landmark' }; } });
    editor.select(best); const o = best && itemOf(D.layout, best); app.setSpot(o ? (best.part === 'landmark' ? o.landmark : o) : { x, y });
  },
  double: (sx, sy, x, y) => { if (S.tool === 'edit') editor.double(sx, sy, x, y); else if (S.tool === 'section') section.finish(); else if (S.tool === 'pan') map.zoom(2, sx, sy); },
});
function ring(g, v, o, r = 13) {
  if (!o || o.x === undefined) return;
  g.beginPath(); g.arc(X(v, o.x), Y(v, o.y), r * v.k, 0, 7); g.strokeStyle = '#14191c'; g.lineWidth = 4.5 * v.k; g.stroke(); g.strokeStyle = '#ffb066'; g.lineWidth = 2.2 * v.k; g.stroke();
}
const path = (g, v, line) => { trace(g, v, line); g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#14191c'; g.lineWidth = 6 * v.k; g.stroke(); g.strokeStyle = '#ffb066'; g.lineWidth = 3 * v.k; g.stroke(); };
function drawMark(g, v) {
  if (S.mark) { if (S.mark.line?.length > 1) path(g, v, S.mark.line); for (const p of S.mark.points ?? []) ring(g, v, { x: p[0], y: p[1] }, 10); ring(g, v, S.mark, 16); }
  if (S.spot) ring(g, v, S.spot, 6);
}
function drawMeasure(g, v) {
  const m = S.measure; if (S.tool !== 'measure' || !m?.a) return;
  if (m.b) { trace(g, v, [m.a, m.b]); g.setLineDash([5 * v.k, 5 * v.k]); g.strokeStyle = '#14191c'; g.lineWidth = 1.5 * v.k; g.stroke(); g.setLineDash([]); }
  if (m.line?.length > 1) path(g, v, m.line);
  for (const p of [m.a, m.b]) if (p) ring(g, v, { x: p[0], y: p[1] }, 6);
}

const section = createSection($('stage'), { D, S, view: () => map.view, redraw: () => map.draw() });

// ---- readout under the map
let cursor = null;
const out = Object.fromEntries(['pos', 'height', 'slope', 'temp', 'place'].map((k) => [k, el('b')]));
$('readout').append(el('span', {}, 'x, y ', out.pos), el('span', {}, 'Height ', out.height), el('span', {}, 'Slope ', out.slope), el('span', {}, 'Temperature ', out.temp), el('span', {}, out.place));
out.pos.style.minWidth = '88px'; out.height.style.minWidth = '118px'; out.slope.style.minWidth = '34px'; out.temp.style.minWidth = '104px';
function hover() {
  const { world: W, layout: L } = D, [x, y] = cursor ?? [];
  if (!W || !cursor || Math.abs(x) > 4032 || Math.abs(y) > 4032) { for (const k in out) out[k].textContent = '–'; out.place.textContent = ''; legend(null); return; }
  const h = heightAt(W, x, y), d = W.step, gx = (heightAt(W, x + d, y) - heightAt(W, x - d, y)) / (2 * d), gy = (heightAt(W, x, y + d) - heightAt(W, x, y - d)) / (2 * d);
  const i = Math.round((4032 - y) / d) * W.n + Math.round((x + 4032) / d), wet = W.waterKind[i], top = wet ? W.waterLevel[i] : h;
  out.pos.textContent = `${fmt(x)}, ${fmt(y)}`; out.height.textContent = wet ? `${fmt(top)} m, ${fmt(top - h)} m deep` : `${fmt(h)} m`; out.slope.textContent = `${fmt(Math.atan(Math.hypot(gx, gy)) * 57.29578)}°`;
  const r = (L.regions ?? []).find((q) => inPolygon(q.polygon, x, y));
  out.temp.textContent = L.regions?.length ? `${fmt(climateAt(L, x, y, top, S.hour), 1)} °C at ${clock(S.hour)}` : '–';
  out.place.textContent = [wet ? (W.frozen[i] ? 'Frozen water' : ['', 'Lake', 'River', 'Sea'][wet]) : W.ice[i] ? 'Glacier ice' : '', wet || !D.kinds ? '' : BIOMES[KINDS[D.kinds[i]]]?.name, r ? r.name ?? r.id : 'Between regions'].filter(Boolean).join('. '); legend(wet ? null : D.kinds?.[i]);
}

// The key to the Biomes layer; the kind under the cursor stands out
function legend(kind) {
  const box = $('legend'), on = S.layers.biomes && !three.on; box.hidden = !on; if (!on) return;
  if (!box.childElementCount) box.append(...KINDS.map((id) => el('span', {}, el('i', { style: `background:${BIOMES[id].map}` }), BIOMES[id].name)));
  for (let i = 0; i < KINDS.length; i++) box.children[i].toggleAttribute('data-here', i === kind);
}

// ---- controls (also window.AA's)
app.setLayer = (name, on) => {
  if (!(name in S.layers)) return;
  S.layers[name] = !!on;
  const grounds = ['temperature', 'slope', 'biomes']; if (on && grounds.includes(name)) for (const q of grounds) if (q !== name) S.layers[q] = false;   // one ground colouring at a time
  if (name === 'water') repaintBase(); if (name === 'sight' && on) askSight();
  left.controls(); legend(null); map.draw();
};
app.setMoving = (on) => { S.moving = on; if (on) S.layers.wind = true; left.controls(); map.draw(); };
app.setHour = (h) => { S.hour = ((+h % 24) + 24) % 24; left.controls(); hover(); three.view?.setHour(S.hour); map.draw(); };
app.setEra = (n) => { S.era = Math.min(8, Math.max(1, Math.round(n))); S.reachNote = ''; veil(); left.controls(); map.draw(); clearTimeout(app.reachTimer); if (S.era < 8) app.reachTimer = setTimeout(askReach, 150); };
async function repaintBase() {
  const world = D.world; if (!world) return;
  try { const img = await engine.ask('paint', { water: S.layers.water }); if (img && D.world === world) { D.img = img; map.draw(); } } catch { /* a newer map is on its way, painted afresh */ }
}
// What the era's places are, and (Eras 1 to 3) a veil over the ground beyond that era's walk from the start.
async function askReach() {
  const era = S.era, world = D.world; let r = null;
  try { r = await engine.ask('reachByEra', era); } catch { return; }
  if (era !== S.era || world !== D.world || !r) return;
  const far = [...r.deposits, ...r.sites].filter((o) => !o.in_reach).map((o) => o.name);
  const count = (l, word) => `${l.length} ${word}${l.length === 1 ? '' : 's'}`;
  S.reachNote = `In use: ${count(r.deposits, 'deposit')}, ${count(r.sites, 'site')}, ${count(r.routes, 'route')}. ${far.length ? `Outside the walking distances: ${[...new Set(far)].join(', ')}.` : 'All within the walking distances.'}`;
  veil(); left.controls(); map.draw();
}
function veil() {
  const c = S.checks, n = c?.reach_n; D.reach = null; if (S.era > 3 || !c?.reach || n * n !== c.reach.length) return;
  const max = LIMITS.reach_m[S.era][1], cv = el('canvas'), g = cv.getContext('2d'); cv.width = cv.height = n; const im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) if (!(c.reach[i] <= max)) im.data.set([16, 21, 25, 158], i * 4);
  g.putImageData(im, 0, 0); D.reach = cv;
}
// ---- what the field station sees: the landmarks always, the ground when its layer is on
async function askSight() {
  const world = D.world, mask = S.layers.sight; if (!world || !D.layout.start) return; let r = null;
  try { r = await engine.ask('sight', mask); } catch { return; }
  if (world !== D.world || (!mask && S.layers.sight)) return;
  D.sight = { landmarks: r.landmarks, img: r.seen && sightImage(r.seen, r.n), share: r.seen && r.seen.reduce((s, v) => s + v, 0) / r.seen.length }; right.sight(); map.draw();
}
app.sightText = (id) => { const q = D.sight?.landmarks.find((o) => o.id === id); return !q ? 'Landmark: sight from the field station not worked out yet.' : q.visible ? `Landmark: visible from the field station, ${fmt(q.distance_m)} m away.` : `Landmark: hidden from the field station. The line to its top runs ${fmt(Math.max(1, -q.clearance_m))} m under the ground at ${fmt(q.x)}, ${fmt(q.y)}.`; };
app.setTool = (tool) => {
  if (S.tool === tool) return; S.tool = tool; if (tool !== 'pan') app.setSpot(null); if (tool !== 'edit') editor.adding = null; if (tool === 'measure') S.measure = {};
  for (const t of TOOLS) $(`tool-${t}`).setAttribute('aria-pressed', String(t === tool));
  $('map').style.cursor = ['measure', 'section'].includes(tool) ? 'crosshair' : ''; section.open(tool === 'section'); left.edit(); right.distance(); map.draw();
};
app.showMark = (i) => {
  S.mark = { ...i, item: i }; if (three.on) app.view3d(false); const { view: v } = map;
  if (i.x !== undefined) map.goTo(i.x, i.y, Math.max(v.s, 0.28 * v.k));
  else if (i.line?.length) { const xs = i.line.map((p) => p[0]), ys = i.line.map((p) => p[1]), [a, b, c, d] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; S.mark.x = undefined; map.goTo((a + b) / 2, (c + d) / 2, Math.min(v.w / (b - a + 200), v.h / (d - c + 200)) * 0.85); }
  map.draw();
};
app.heightAt = (x, y) => D.world ? heightAt(D.world, x, y) : 0;
app.showItem = () => { const o = itemOf(D.layout, editor.sel); if (!o) return; const p = o.x !== undefined ? [[o.x, o.y]] : o.polygon ?? o.points, x = p.map((q) => q[0]), y = p.map((q) => q[1]); map.goTo((Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2); };

// ---- distance tool
let measures = 0;
async function measureClick(x, y) {
  if (Math.abs(x) > 4032 || Math.abs(y) > 4032) return;
  if (!S.measure?.a || S.measure.b) { S.measure = { a: [x, y] }; right.distance(); map.draw(); return; }
  const m = S.measure, id = ++measures; m.b = [x, y]; right.distance(); map.draw();
  try {
    const approx = !engine.isFull, r = await engine.ask('measure', m.a, m.b); if (id !== measures) return;
    if (!r) m.error = 'The distances are not available.';
    else { m.rows = distanceRows(r); m.line = r.walk_line; m.approx = approx; m.note = m.line ? 'Belt, ropeway and aircraft go straight. The train runs between the nearest points of the railway.' : 'There is no way to walk there.'; }
  } catch (e) { m.error = `${e.message} Click again.`; }
  right.distance(); map.draw();
}

// ---- the walk, only loaded when asked for
const full = async () => { if (!isReady.done) { engine.fullNow(D.layout); await ready; } };
const playing = createWalking({ D, S, engine, full, play: true, left: () => { status('Your game is kept. Play goes on from there.'); map.draw(); } }), inside = () => walking.on || playing.on;
app.play = async (game = null, at = null) => { if (!D.layout || walking.on) return null; if (three.on) app.view3d(false); walking.drop(); if (game) playing.drop(); try { return await playing.open(at, undefined, game); } catch (e) { status(`The game could not start: ${e.message}`); return null; } };   // game: { state: a save's text } or { fresh: true }
const walking = createWalking({ D, S, engine, full, left: (s) => { if (s) { S.mark = { x: s.x, y: s.y }; status('You were here. Walk goes on from this place.'); } map.draw(); } });
app.walk = async (at, hour) => { if (!D.layout || playing.on) return null; playing.drop(); if (three.on) app.view3d(false); try { return await walking.open(at, hour); } catch (e) { status(`The walk could not start: ${e.message}`); return null; } };
// A clicked place: what it is like, and the way into it
app.setSpot = (p) => { S.spot = p && Math.abs(p.x) <= 4032 && Math.abs(p.y) <= 4032 ? { x: Math.round(p.x), y: Math.round(p.y) } : null; right.spot(); map.draw(); };
app.spotText = () => {
  const { x, y } = S.spot, W = D.world; if (!W) return ''; const i = Math.round((4032 - y) / W.step) * W.n + Math.round((x + 4032) / W.step), wet = W.waterKind[i], z = wet ? W.waterLevel[i] : W.h[i];
  return `${fmt(x)}, ${fmt(y)}. ${fmt(z)} m, ${fmt(climateAt(D.layout, x, y, z, S.hour), 1)} °C at ${clock(S.hour)}. ${wet ? 'Water' : W.ice[i] ? 'Glacier ice' : BIOMES[KINDS[D.kinds?.[i]]]?.name ?? ''}`;
};

// ---- 3D, only loaded when asked for
const three = { on: false, view: null, stale: true, job: null, ms: null };
const note = (text) => { $('note').hidden = !text; $('note').textContent = text ?? ''; };
// The worker does the heavy part; here the arrays only go to the GPU, a few tiles a frame. A newer map starts over.
three.update = () => three.job ??= (async () => {
  try {
    while (three.on && three.stale && D.world) {
      const world = D.world, layout = D.layout, t = performance.now(); three.stale = false; note('Building the 3D view…');
      let built; try { built = await engine.ask('build3D'); } catch { three.stale = true; await new Promise((r) => setTimeout(r, 200)); continue; }   // the map changed meanwhile
      if (world !== D.world || built.step !== world.step) { three.stale = true; await new Promise((r) => setTimeout(r, 100)); continue; }
      const t1 = performance.now(), done = three.view.setWorld(layout, world, built); three.view.setHour(S.hour); if (three.first) { three.view.lookAt(three.first); three.first = null; }
      await done; three.ms = { worker: Math.round(t1 - t), gpu: Math.round(performance.now() - t1), step: built.step };
    }
  } finally { note(); three.job = null; }
})();
app.view3d = async (preset) => {
  const on = preset !== false, id = typeof preset === 'string' ? preset : 'overview'; clearTimeout(three.gone); note();
  if (on && !three.view) {
    note('Building the 3D view…');
    try { const m = await import('./view3d.js'); $('view3d').hidden = false; three.view = await m.create3D($('view3d')); }
    catch (e) { console.warn(e.message); $('view3d').hidden = true; note('The 3D view is not available.'); three.gone = setTimeout(note, 5000); return false; }
  }
  three.on = on; legend(null); $('view3d').hidden = !on; $('presets').hidden = !on; $('tool-3d').setAttribute('aria-pressed', String(on)); document.querySelector('.zoom').hidden = on;
  if (S.tool === 'section') section.open(!on);
  if (!on) { three.view?.show(false); map.draw(); return false; }
  $('presets').replaceChildren(...[['overview', 'Overview'], ...(D.layout?.regions ?? []).map((r) => [r.id, r.landmark?.name ?? r.name])].map(([q, name]) => el('button', { onclick: () => three.view.lookAt(q) }, name)));
  three.view.show(true); three.first = id; if (!three.stale) three.view.lookAt(id);
  await three.update(); return three.on;
};

// ---- the layout: loading, changes, undo, saves
let saveTimer = 0;
const autosave = () => { clearTimeout(saveTimer); saveTimer = 0; if (!saves.set('autosave', S.edited ? { base: S.layoutId, name: S.saveName, layout: D.layout, made: MAP_VERSION } : { base: S.layoutId })) status('The working copy could not be saved: the storage is full or blocked.'); };
const autosaveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(autosave, 400); };
addEventListener('pagehide', () => { if (saveTimer) autosave(); });
let liveAt = 0;
function changed(live, held = false) {               // held: the map on screen shows it already (the brush)
  waitAgain(); S.measure = S.measure && {}; S.checksStale = true; S.mark = null;
  if (live) { const now = performance.now(); if (now - liveAt > 60) { liveAt = now; engine.update(D.layout, { live: true }); } map.draw(); return; }
  S.edited = true; engine.update(D.layout, { held }); autosaveSoon(); refresh();
}
app.changed = changed;
app.clearSculpt = () => { if (!D.layout.sculpt) return; editor.keep(); delete D.layout.sculpt; changed(false); };
function refresh() { left.layout(); left.edit(); right.distance(); right.checks(); undoButtons(); map.draw(); if (three.on) left.controls(); }
const undoButtons = () => { $('undo').disabled = !editor.undo.length; $('redo').disabled = !editor.redo.length; };
function show(layout, { id = S.layoutId, name = null, edited = false, now = true, notice = null } = {}) {
  if (!edited && id !== S.layoutId) Object.assign(S, { checks: null, checksNote: LATER });
  D.layout = layout; Object.assign(S, { layoutId: id, saveName: name, edited, notice, mark: null, checksStale: true }); editor.sel = null; editor.adding = null; S.measure = S.measure && {};
  S.spot = null; waitAgain(); engine.update(layout, { now }); refresh(); right.item(); right.spot(); left.files(); left.controls();
}
// Undo covers whole loads too, so picking another layout never loses work. A snapshot carries its origin.
const pack = (layout = D.layout, from = { id: S.layoutId, name: S.saveName, edited: S.edited }) => JSON.stringify({ layout, from });
app.undo = (redo = false) => {
  const old = redo ? editor.step(editor.redo, editor.undo) : editor.step(editor.undo, editor.redo); if (!old) return;
  const { sel } = editor; show(old.layout, { ...old.from, now: false });
  if (sel && itemOf(old.layout, sel)) { editor.sel = { kind: sel.kind, i: sel.i }; right.item(); left.edit(); }
  autosave();
};
const shipped = async (id) => { const e = app.index.find((l) => l.id === id) ?? app.index[0]; const r = await fetch(new URL(`../world/layouts/${e.file}`, import.meta.url), { cache: 'no-cache' }); if (!r.ok) throw new Error(`The layout "${e.name}" could not be read.`); return [saves.parseLayout(await r.text()), e.id]; };
app.loadLayout = async (id) => {
  try { const [l, real] = await shipped(id); if (D.layout) editor.keep(); show(l, { id: real }); autosave(); return ready; }
  catch (e) { status(e.message); left.layout(); throw e; }
};
app.saves = saves.listNamed;
app.save = (name) => {
  name = String(name).trim().slice(0, 60); if (!name) { status('Give the save a name first.'); $('save-name').focus(); return false; }
  const old = saves.named(name), kept = old && JSON.stringify(old.layout) !== JSON.stringify(D.layout) ? { ...old, key: saves.saveKey(name), replaced: true } : null;   // the one it replaces can be put back
  const ok = saves.saveNamed(name, S.layoutId, D.layout); if (ok) { S.saveName = name; S.deleted = kept; autosave(); } status(ok ? kept ? `Saved ${name}. Put back returns the one it replaced.` : `Saved ${name}` : 'The save could not be written: the storage is full or blocked.'); left.files(); left.layout(); return ok;
};
app.loadSave = (s) => { try { const l = saves.parseLayout(JSON.stringify(s.layout)); editor.keep(); show(l, { id: s.base, name: s.name, edited: true }); autosave(); } catch (e) { status(e.message); } };
app.deleteSave = (s) => { if (saves.remove(s.key)) { S.deleted = s; left.files(); } };
app.restoreSave = () => { const s = S.deleted; if (s && saves.set(s.key, { name: s.name, base: s.base, saved: s.saved, layout: s.layout })) { S.deleted = null; left.files(); } };
app.exportLayout = () => download(`${D.layout.id || 'layout'}.json`, saves.layoutText(D.layout), 'application/json');
app.importText = (text, name = 'import') => { try { const l = saves.parseLayout(text); editor.keep(); show(l, { edited: true, name: null }); autosave(); status(`Imported ${name}`, true); return true; } catch (e) { status(e.message); return false; } };
app.exportFile = async (file) => {
  if (!isReady.done) { status(`${file} follows once the full map is ready`, true); engine.fullNow(D.layout); await ready; }
  status(`Writing ${file}`, true);
  try {
    if (file === 'world.json') download(file, JSON.stringify(await engine.ask('worldJson'), null, 1), 'application/json');
    else if (file === 'height.png') download(file, await engine.ask('heightPng'), 'image/png');
    else if (file === 'climate.png') download(file, await engine.ask('climatePng'), 'image/png');
    else if (file === 'biomes.png') download(file, await engine.ask('biomesPng'), 'image/png');
    else download(file, await AA.mapPng());
    status(`${file} is written`);
  } catch (e) { status(`${file} could not be written: ${e.message}`); }
};

// ---- panels, buttons, keys
const left = leftPanel($('left'), app), right = rightPanel($('right'), app);
left.controls(); left.files(); right.checks();
$('undo').onclick = () => app.undo(); $('redo').onclick = () => app.undo(true);
for (const t of TOOLS) $(`tool-${t}`).onclick = () => { if (three.on) app.view3d(false); app.setTool(t); };
$('tool-3d').onclick = () => app.view3d(three.on ? false : 'overview'); $('walk-open').onclick = () => app.walk(); $('play-open').onclick = () => app.play();
$('zoom-in').onclick = () => map.zoom(1.5); $('zoom-out').onclick = () => map.zoom(1 / 1.5); $('zoom-fit').onclick = map.fit;
addEventListener('keydown', (e) => {
  if (inside()) return;                               // the keys are the walk's, or the game's
  const typing = e.target.matches?.('input:not([type=checkbox]):not([type=range]), select, textarea');
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { if (typing && e.target.type !== 'number') return; e.preventDefault(); if (typing) e.target.blur(); app.undo(e.shiftKey); return; }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') { editor.cancel(); S.mark = null; app.setSpot(null); if (S.tool === 'section') section.clear(); if (S.measure) S.measure = {}; right.distance(); map.draw(); }
  else if (e.key === 'Enter' && S.tool === 'section' && e.target === $('map')) section.finish();
  else if (S.tool === 'brush' && (e.key === '[' || e.key === ']')) { brush.radius = Math.max(60, Math.min(1000, Math.round(brush.radius * (e.key === ']' ? 1.2 : 1 / 1.2) / 10) * 10)); left.edit(); map.draw(); }
  else if (e.key === 'Enter' && editor.adding && e.target === $('map')) editor.finish();
  else if ((e.key === 'Delete' || e.key === 'Backspace') && S.tool === 'edit' && editor.sel) { e.preventDefault(); editor.remove(); }
  else if (e.key === 'v') $('tool-pan').click(); else if (e.key === 'e') $('tool-edit').click(); else if (e.key === 'm') $('tool-measure').click(); else if (e.key === 'b') $('tool-brush').click(); else if (e.key === 's') $('tool-section').click(); else if (e.key === '3') $('tool-3d').click(); else if (e.key === 'w') { e.preventDefault(); app.walk(); } else if (e.key === 'p') { e.preventDefault(); app.play(); }
});

const AA = window.AA = {
  get ready() { return ready; }, get checks() { return S.checks; }, state: S, app, map, D, section, get three() { return three; },
  walking, playing, walk: app.walk, play: app.play, setLayer: app.setLayer, setHour: app.setHour, setEra: app.setEra, loadLayout: app.loadLayout, view3d: app.view3d,
  mapPng: async (opts) => { if (!isReady.done) { engine.fullNow(D.layout); await ready; } return mapPng(D, S, opts); },
};

// ---- start: ?layout=… opens that one; otherwise the working copy, else the chosen layout
try {
  const r = await fetch(new URL('../world/layouts/index.json', import.meta.url), { cache: 'no-cache' }); if (!r.ok) throw new Error('No layouts are here yet (world/layouts/index.json).');
  app.index = await r.json();
  const want = query.get('layout'), auto = saves.get('autosave'), known = (id) => app.index.some((l) => l.id === id);
  let work = null, lost = null; if (auto?.layout) try { work = saves.parseLayout(JSON.stringify(auto.layout)); } catch (e) { lost = `Your last changes could not be opened: ${e.message} They are kept in this browser's storage as "autosave-unread".`; saves.set('autosave-unread', auto); console.warn(lost); }
  if (work && !want) show(work, { id: auto.base, name: auto.name, edited: true, notice: auto.made === MAP_VERSION ? null : `This is your changed copy of an older map, from before v${MAP_VERSION}. ${known(auto.base) ? 'Back to shipped shows' : 'The list above has'} the new world.` });
  else {
    const [l, id] = await shipped(known(want) ? want : (app.index.find((q) => q.chosen) ?? app.index[0])?.id);
    if (work) editor.undo.push(pack(work, { id: auto.base, name: auto.name, edited: true }));   // still one Undo away
    show(l, { id, notice: lost });
  }
  if (query.get('export') === 'map') app.exportFile('map.png');
  if (query.get('play')) app.play(query.get('play') === 'new' ? { fresh: true } : null);                 // ?play=1 goes on with your game, ?play=new begins one
  else if (query.get('walk')) {                             // ?walk=1, and for tests also x, y, yaw, pitch and hour
    const q = (k) => query.has(k) ? Number(query.get(k)) : undefined; app.walk(Number.isFinite(q('x')) && Number.isFinite(q('y')) ? { x: q('x'), y: q('y'), yaw: q('yaw'), pitch: q('pitch') } : null, q('hour'));
  }
} catch (e) { status(e.message); S.checksNote = 'No map is loaded.'; right.checks(); }

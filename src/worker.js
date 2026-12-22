// Off the main thread: generate, paint, contours, checks, exports. One request at a time; ui/engine.js drops stale ones.
import { generate } from './gen/generate.js';
import { paint } from './colour.js';
import { tempGrid } from './climate.js';
import { contours } from './ui/contours.js';
import { viewshed } from './sight.js';
import { build3D, buffersOf } from './build3d.js';

const optional = (path) => import(path).catch((e) => { console.warn(`${path}: ${e.message}`); return null; });
let layout = null, world = null;

const bitmap = (o) => createImageBitmap(new ImageData(paint(layout, world, { hour: 12, shade: true, water: true, ...o }), world.n, world.n));
// Copies to hand over, so the worker keeps its own world for the checks and exports.
function copyWorld() {
  const w = { ...world }, move = [];
  for (const k in w) if (ArrayBuffer.isView(w[k])) { w[k] = w[k].slice(); move.push(w[k].buffer); }
  return [w, move];
}
const asks = {
  paint: async (o) => bitmap(o),
  measure: async (a, b) => (await optional('./checks.js'))?.measure?.(layout, world, a, b) ?? null,
  reachByEra: async (era) => (await optional('./checks.js'))?.reachByEra?.(layout, world, era) ?? null,
  // what the field station sees: each landmark's top, and (mask) the ground
  sight: async (mask) => {
    const { x, y } = layout.start, mod = await optional('./checks.js');
    return { n: world.n, seen: mask ? viewshed(world, x, y) : null, landmarks: !mod ? [] : (layout.regions ?? []).filter((r) => r.landmark).map((r) => ({ id: r.id, ...mod.lineOfSight(world, x, y, 1.7, r.landmark.x, r.landmark.y, r.landmark.top_m ?? 0) })) };
  },
  build3D: async () => build3D(layout, world),
  worldJson: async () => (await import('./export.js')).worldJson(layout, world),
  heightPng: async () => (await import('./export.js')).heightPng(world),
};
async function make({ rev, step, checks }) {
  const t0 = performance.now();
  world = generate(layout, { step });
  const ms = performance.now() - t0, img = await bitmap();
  const tn = Math.min(world.n, 505), cold = tempGrid(layout, world, 5, tn), warm = tempGrid(layout, world, 14, tn);
  const [w, move] = copyWorld();
  postMessage({ type: 'world', rev, world: w, img, temp: { n: tn, cold, warm }, ms }, [...move, img, cold.buffer, warm.buffer]);
  const c = contours(world);
  postMessage({ type: 'contours', rev, contours: c });
  if (checks) {
    const mod = await optional('./checks.js'), t1 = performance.now();
    const result = mod ? mod.runChecks(layout, world) : null;
    postMessage({ type: 'checks', rev, step, result, ms: performance.now() - t1 });
  }
}
onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'make') { layout = m.layout; await make(m); postMessage({ type: 'done', rev: m.rev }); }
    else { const value = await asks[m.fn](...m.args); postMessage({ type: 'answer', id: m.id, value }, m.fn === 'build3D' ? buffersOf(value) : []); }
  } catch (e) {
    console.warn(e.stack);
    postMessage({ type: 'error', rev: m.rev, id: m.id, message: e.message });
  }
};

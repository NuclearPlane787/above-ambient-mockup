// The walk: one scene, one state, one loop. The parts are modules that each export create(ctx); this file starts them,
// moves the player and draws. Loaded only when somebody walks.
import * as THREE from '../../vendor/three.module.js';
import { SPEEDS_M_S, LAPSE_C_PER_M } from '../constants.js';
import { createLand } from './land.js';
import { createLight } from './light.js';
import { createSharp } from './sharp.js';
import { trunksNear, clearSpot } from './trunks.js';
import { createEye } from './eye.js';

export const EYE_M = 1.7, DAY_S = 2400, FOV = 62;                     // a day passes in 40 real minutes
const PARTS = { sky: './sky.js', ground: './ground.js', water: './water.js', plants: './plants.js', clutter: './clutter.js', marks: './marks.js', formations: '../formations/view.js', blocks: './blocks.js', shadow: './shadow.js', rides: './rides-view.js', weather: './weather.js', sound: './sound.js', hud: './hud.js' };
const FRAME_MS = 1000 / 60, SPLIT_M = 26;                                                   // near things and far things are drawn in two passes, so neither flickers

// canvas: where to draw. host: the element the on-screen text goes into. only: a list of parts (development). ask(name, ...args):
// the planner's worker (measure, ...). play: null, or { state, fresh }: the game on top of the walk (src/play/), loaded only then. store: { get(key), set(key, value) }. leave(): back to the planner.
export async function createWalk({ canvas, host = null, layout, world, cover = null, profiles = [], hour = 9, at = null, only = null, ask = null, store = null, leave = null, mapImage = null, antialias = true, stub = null, play = null }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance', preserveDrawingBuffer: navigator.webdriver === true });
  renderer.autoClear = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40000); camera.rotation.order = 'YXZ'; scene.matrixWorldAutoUpdate = true;
  const land = createLand(layout, world, cover), light = createLight(), handlers = new Map();
  const bus = { on(name, f) { (handlers.get(name) ?? handlers.set(name, new Set()).get(name)).add(f); return () => handlers.get(name).delete(f); }, emit(name, v) { if (name === 'key' && ctx.keys?.(typeof v === 'string' ? v : v?.code)) return; for (const f of handlers.get(name) ?? []) f(v); } };   // the game takes a key before the walk does
  const start = at ?? { x: layout.start.x, y: layout.start.y, yaw: 104 };          // the ice mountain on the left, the way out on the right
  // Metres and degrees. yaw: compass, 0 north, 90 east. pitch: up is positive. z: the feet. t: seconds walked, stands still while paused.
  const state = { x: start.x, y: start.y, z: land.height(start.x, start.y), yaw: start.yaw ?? 150, pitch: start.pitch ?? 0, eye: EYE_M, speed: 0, moving: false, onGround: true, hour, days: 0, rate: 1, t: 0, dt: 0, paused: false, riding: null, weather: 'clear', temp: 0, kind: null, panel: null };
  const ctx = { THREE, scene, camera, renderer, canvas, host, land, light, layout, world, cover, profiles, state, bus, ask, store, leave, mapImage, at, split: SPLIT_M, play, keys: null, again: () => trunks?.again?.(), parts: {} };
  let body = null, input = null, trunks = null, raf = 0, last = 0, dead = false, kindAt = 0;
  // Without ground there is no walk. Any other part that fails is left out, and the rest goes on.
  const want = (id) => !only || only.includes(id), load = async (path) => { try { return await import(path); } catch (e) { if (only || stub) { console.warn(`walk: ${path}: ${e.message}`); return null; } throw e; } };
  for (const id of Object.keys(PARTS)) if (want(id)) try { const p = await (await import(PARTS[id])).create(ctx); ctx.parts[id] = p; if (p?.object) scene.add(p.object); } catch (e) { if (id === 'ground' && !stub) throw e; console.warn(`walk: ${id}: ${e.message}`); }
  if (play) { const p = await (await import('../play/play.js')).create(ctx); ctx.parts.play = p; scene.add(p.object); }
  if (stub && !ctx.parts.ground) scene.add(stub(ctx));
  if (want('body')) { const m = await load('./body.js'); body = ctx.body = m?.createBody(land, { x: state.x, y: state.y }) ?? null; const bare = (f) => ctx.parts.play?.cleared?.without(f) ?? f; if (body) trunks = trunksNear(body, bare(ctx.parts.plants?.scatter), bare(ctx.parts.clutter), ctx.parts.water, ctx.parts.formations, ctx.parts.play); }   // trees, boulders, the things of the middle distance and the big stones in rivers stop you
  const eye = createEye(ctx);
  if (want('input')) { const m = await load('./input.js'); input = ctx.input = m?.createInput(ctx) ?? null; }

  function place() {                                                  // the camera follows the state
    const on = body && !state.riding;                                 // the body's own eye glides where the feet slide along a wall
    camera.position.set(on ? body.eyeX ?? state.x : state.x, (on ? body.eyeZ ?? state.z : state.z) + state.eye, -(on ? body.eyeY ?? state.y : state.y)); camera.rotation.set(state.pitch * Math.PI / 180, -state.yaw * Math.PI / 180, 0);
  }
  let ratio = Math.min(2, globalThis.devicePixelRatio || 1), sharp = createSharp(renderer, ratio, (r) => { ratio = r; });      // fewer pixels where a picture takes too long
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return false;
    const pw = Math.floor(w * ratio), ph = Math.floor(h * ratio); if (canvas.width !== pw || canvas.height !== ph) { renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); camera.aspect = w / h; }
    return true;
  }
  function draw() {
    if (!size()) return;
    renderer.clear(); camera.layers.enableAll();
    camera.near = SPLIT_M; camera.far = 40000; camera.updateProjectionMatrix(); renderer.render(scene, camera);
    renderer.clearDepth(); camera.layers.disable(1);                  // layer 1: the sky and other things only ever far away
    camera.near = 0.08; camera.far = SPLIT_M + 0.5; camera.updateProjectionMatrix(); renderer.render(scene, camera); camera.layers.enableAll();
    ctx.parts.play?.after?.(renderer);
  }
  function step(dt) {                                                 // everything that moves, dt in seconds
    state.dt = dt; state.t += dt; light.U.uTime.value = state.t;
    const h = state.hour + dt * 24 / DAY_S * state.rate; state.days += Math.floor(h / 24); state.hour = ((h % 24) + 24) % 24;
    const go = input?.read(dt) ?? null;
    if (go) { state.yaw = go.yaw; state.pitch = go.pitch; }
    if (body && !state.riding && go) { trunks?.(state.x, state.y); body.step(dt, go); Object.assign(state, { x: body.x, y: body.y, z: body.z, speed: body.speed, moving: body.speed > 0.3, onGround: body.onGround }); }
    if (state.t - kindAt > 0.25 || !state.kind) { kindAt = state.t; state.kind = land.kind(state.x, state.y); state.temp = land.temperature(state.x, state.y, state.hour) - (state.riding ? LAPSE_C_PER_M * Math.max(0, state.z - Math.max(land.height(state.x, state.y), land.water(state.x, state.y)?.level ?? -1e9)) : 0); }   // colder up in the aircraft
    for (const p of Object.values(ctx.parts)) p?.update?.(state);
    eye.update(state); for (const p of Object.values(ctx.parts)) p?.late?.(state); place();
  }
  function loop(now) {
    raf = requestAnimationFrame(loop); if (now - last < FRAME_MS - 2) return;      // 60 a second at most, also on a 120 Hz screen
    const dt = Math.min(0.1, (now - last) / 1000); last = now; if (state.paused || document.hidden) return;
    step(dt); if (state.panel !== 'map' && state.panel !== 'guess') { sharp?.before(); draw(); sharp?.after(); sharp?.judge(now / 1000); } bus.emit('frame', dt);   // the map covers the whole view
  }
  const walk = {
    state, land, ctx, light, renderer, camera, SPEEDS: SPEEDS_M_S,
    step, draw, get body() { return body; }, get input() { return input; },
    start() { last = performance.now(); input?.enable?.(true); if (!raf) raf = requestAnimationFrame(loop); },
    stop() { cancelAnimationFrame(raf); raf = 0; input?.enable?.(false); ctx.parts.play?.leaving?.(); },
    pause(on) { if (state.paused === !!on) return; state.paused = !!on; last = performance.now(); bus.emit('pause', state.paused); },
    setRatio(r) { sharp?.dispose(); sharp = null; ratio = r; }, get ratio() { return ratio; }, get sharp() { return sharp; },   // set by hand it stays
    setHour(h) { state.hour = ((h % 24) + 24) % 24; state.kind = null; },
    teleport(x, y, yaw = state.yaw, pitch = state.pitch, why = null) {   // why: 'ride' when a ride's end puts you down
      state.riding = null; state.x = x; state.y = y; state.z = Math.max(land.height(x, y), land.water(x, y)?.level ?? -1e9); state.yaw = yaw; state.pitch = pitch; trunks?.(x, y); body?.put(x, y); input?.look(yaw, pitch); state.kind = null; bus.emit('teleport', why); },
    clearSpot: (x, y, room = 2.5) => clearSpot(x, y, room, [ctx.parts.plants?.scatter, ctx.parts.clutter, ctx.parts.water, ctx.parts.formations], (u, v) => { const w = land.water(u, v); return (!w || w.frozen) && land.slope(u, v).tan < 0.58; }),   // a little aside, where nothing stands right in front of you
    settled: () => Object.values(ctx.parts).every((p) => p?.settled?.() ?? true),   // has everything around the camera arrived?
    dispose() { if (dead) return; dead = true; walk.stop(); sharp?.dispose(); eye.dispose(); input?.dispose?.(); for (const p of Object.values(ctx.parts)) p?.dispose?.(); renderer.dispose(); },
  };
  ctx.walk = walk; place();
  return walk;
}

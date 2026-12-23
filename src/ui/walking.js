// Between the planner and the walk (src/walk/): the walk takes the whole window, gets the world that is on the map, and gives the
// window back. Nothing of it is loaded before the first visit. It stays in memory between visits, asleep, until the map changes.
import { $, el } from './dom.js';
import * as saves from './saves.js';

// full(): a promise for the full map. left(state): back in the planner.
export function createWalking({ D, S, engine, full, left }) {
  const root = el('div', { id: 'walk', hidden: true }), note = el('p', { id: 'walk-note', role: 'status' }), planner = ['header', '#left', '#stage', '#right', '#readout'].map((q) => document.querySelector(q));
  let on = false, walk = null, world = null, job = null, wish = { at: null, hour: undefined }; document.body.append(root);
  const say = (text) => { note.textContent = text ?? ''; note.hidden = !text; };
  function take() { on = true; root.hidden = false; for (const n of planner) n.inert = true; document.activeElement?.blur?.(); document.title = 'Above Ambient: walking'; }
  function close() {
    if (!on) return; on = false; walk?.stop(); root.hidden = true; for (const n of planner) n.inert = false; document.title = 'Above Ambient: world planner'; $('walk-open').focus({ preventScroll: true }); left(walk?.state ?? null);
  }
  function drop() { const w = walk; walk = world = null; w?.dispose(); w?.renderer.forceContextLoss(); root.replaceChildren(); }

  // While the land gets ready there are no keys of the walk yet: Escape goes back to the planner all the same
  const early = (e) => { if (e.code !== 'Escape' || !on) return; e.preventDefault(); e.stopPropagation(); close(); };
  async function enter() {
    take(); let fresh = false; window.addEventListener('keydown', early, true);
    try {
      if (!walk || world !== D.world) {
        drop(); root.append(note); say('Drawing the full map…'); await full(); say('Working out what grows where…'); world = D.world; fresh = true;
        const layout = structuredClone(D.layout), [{ createWalk }, cover] = await Promise.all([import('../walk/walk.js'), engine.ask('cover')]); if (!on) { world = null; return null; }
        const canvas = el('canvas', { 'aria-label': 'The world at eye level' }), host = el('div', { id: 'walk-host' }); root.prepend(canvas, host); say('Getting the land ready…'); await new Promise((r) => setTimeout(r, 30)); const at = wish.at;   // the note gets drawn before the heavy part
        walk = await createWalk({ canvas, host, layout, world, cover, profiles: S.checks?.profiles ?? [], hour: S.hour, at, ask: (...a) => engine.ask(...a), store: saves, leave: close, mapImage: async () => S.layers.water && D.img ? D.img : engine.ask('paint', {}) });   // the planner's own picture, when it shows the water
        say();
        if (wish.at && wish.at !== at) walk.teleport(wish.at.x, wish.at.y, wish.at.yaw ?? walk.state.yaw, wish.at.pitch ?? 0);
      } else if (wish.at) walk.teleport(wish.at.x, wish.at.y, wish.at.yaw ?? walk.state.yaw, wish.at.pitch ?? 0);
      if (Number.isFinite(wish.hour)) walk.setHour(wish.hour);
      if (on) walk.start(); return walk;
    } catch (e) {
      console.warn(`walk: ${e.stack ?? e.message}`); if (fresh) drop(); close(); throw e;
    } finally { window.removeEventListener('keydown', early, true); }
  }
  return {
    // at: { x, y, yaw, pitch }, or nothing for the place you left. hour: 0 to 24, or nothing.
    open(at = null, hour = undefined) { wish = { at, hour }; if (job && !on) take(); return job ??= enter().finally(() => { job = null; }); }, close,   // asked again while it still loads: the same job goes on
    get on() { return on; }, get walk() { return walk; },
  };
}

// The game joined to the walk: one more part of it (src/walk/walk.js), loaded only when somebody plays. It makes the pieces of
// CONTRACT.md, keeps the walk's clock on the game's, turns keys and clicks into what the player does, and saves. No rules in here.
import * as N from './numbers.js';
import * as rooms from './rooms.js';
import * as heat from './heat.js';
import { createBuild } from './build.js';
import { createTool } from './tool.js';
import { createSim } from './sim.js';
import { newGame, save, load } from './saves.js';
import { createScreen } from './screen.js';
import { createLooks } from './looks.js';
import { createGames } from './games.js';
import { createCleared } from './cleared.js';

const NEAR_M = 5, FAR_M = 20, SAVE_S = 8, CLICK_PX = 6, RAD = Math.PI / 180;
const HOLDS = { KeyE: 'e', KeyQ: 'q' }, NOT_HERE = new Set(['KeyT', 'KeyG', 'KeyL']);                       // the walk's own keys that would break a game: the hour, being set down somewhere, trips
export const AUTO = 'play/auto';
// The screen's styles come with the game, not with the planner. A sheet that fails leaves a plain screen, not a broken game.
const dress = (href) => document.querySelector('link[data-aap]') ? null : new Promise((done) => { const n = document.createElement('link'); n.rel = 'stylesheet'; n.href = href; n.dataset.aap = '1'; n.onload = n.onerror = done; document.head.append(n); });

export async function create(ctx) {
  const { layout, land, state, bus, canvas, host, store, play } = ctx, map = layout.id ?? null, at = layout.start;
  const station = { x: at.x, y: at.y, z: land.height(at.x, at.y) }, deposits = layout.deposits ?? [], outdoors = (hour) => land.temperature(station.x, station.y, hour);
  const read = (key) => { try { const G = load(store.get(key)); return G && G.map === map ? G : null; } catch (e) { console.warn(`play: ${key}: ${e.message}`); return null; } };
  const fresh = () => { const G = newGame(N, { station, seed: 1, land, layout }); G.map = map; return G; };
  const game = { N, land, state, bus, ctx, outdoors, look: null, visor: false, busy: 0 }, group = new ctx.THREE.Group(); group.name = 'play'; const cleared = createCleared(ctx);
  let looks = null, screen = null, since = 0, dead = false, down = null, version = -1, simVersion = -1, held = new Set();

  // Begin with a state: everything that belongs to one game is made afresh, the drawing and the screen look at the same object
  function begin(G, { stand = true } = {}) {
    game.G = G; game.sim = null; const pay = (x, y, cost) => game.sim.pay(x, y, cost), give = (x, y, goods) => game.sim.give(x, y, goods);
    game.build = createBuild(G, N, land, { pay, give }); game.sim = createSim({ G, N, build: game.build, rooms, heat, outdoors, land, deposits });
    game.tool = createTool({ G, N, build: game.build, sim: game.sim, land }); game.visor = false; game.look = null; version = simVersion = -1; since = 0;
    const m = G.me; if (stand && m && Number.isFinite(m.x) && Number.isFinite(m.y)) { const put = { x: m.x, y: m.y, yaw: m.yaw ?? 0, pitch: m.pitch ?? 0 }; if (ctx.walk) ctx.walk.teleport(put.x, put.y, put.yaw, put.pitch); else { Object.assign(state, put); state.z = land.height(put.x, put.y); } }
    state.weather = 'clear'; state.rate = 1; state.hour = G.hour; state.days = G.day - 1;
    screen?.dispose(); looks?.dispose(); if (looks?.object) group.remove(looks.object);
    looks = game.looks = createLooks(ctx, game); if (looks?.object) group.add(looks.object); screen = game.screen = createScreen(host, game); bus.emit('game', game); again();
  }
  const again = () => ctx.again?.();                                  // the body looks afresh for what stands round it
  function keep(key = AUTO, name = null) {
    const G = game.G; if (!G) return false; G.me = { x: state.x, y: state.y, yaw: state.yaw, pitch: state.pitch }; G.map = map; if (name) G.name = name;
    return store.set(key, save(G, game.sim)) !== false;
  }
  game.keep = keep; game.begin = (G) => { begin(G); keep(); }; game.fresh = fresh; game.read = read;
  await dress(new URL('./play.css', import.meta.url).href);
  begin(play?.state ? load(play.state) ?? fresh() : (play?.fresh ? null : read(AUTO)) ?? fresh());
  const games = game.games = createGames(host, game);

  // ---- what the player looks at ----
  const eye = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };
  function aim() {
    const a = state.yaw * RAD, b = state.pitch * RAD, c = Math.cos(b), body = ctx.body; eye.x = state.x; eye.y = state.y; eye.z = (body?.eyeZ ?? state.z) + state.eye; dir.x = Math.sin(a) * c; dir.y = Math.cos(a) * c; dir.z = Math.sin(b);
    const most = game.tool.on || game.visor ? FAR_M : NEAR_M, p = game.build.ray(eye, dir, most), q = game.sim.ray(eye, dir, most); game.look = q && (!p || q.dist <= p.dist + 0.05) ? q : p && p.kind !== 'land' ? p : q ?? null;
    if (game.tool.on) game.tool.aim(eye, dir);
  }
  const say = (r) => { const text = typeof r === 'string' ? r : r?.said; if (text) screen?.say?.(text); };
  game.eye = eye; game.dir = dir; game.say = say;

  // ---- keys: true when the game used it ----
  const panel = () => screen?.panel ?? null;
  function key(code) {
    if (games.key(code)) return true; if (screen?.key?.(code)) return true; if (panel()) return code !== 'Escape' ? NOT_HERE.has(code) : false;
    const { tool, sim, G, build } = game;
    if (NOT_HERE.has(code)) return true;
    if (code === 'Escape') { if (tool.on || tool.taking) { tool.cancel(); if (tool.on) tool.pick(null); return true; } return false; }
    if (code === 'KeyE') { if (!game.look || game.look.kind === 'ground' || state.riding) return false; say(sim.use(game.look)); return true; }              // nothing here: the ride's own E
    if (code === 'KeyQ' && game.look) return true;
    if (code === 'KeyV') { game.visor = !game.visor; bus.emit('visor', game.visor); return true; }
    if (code === 'KeyF') { G.rate = G.rate > 1 ? 1 : N.CLOCK.fast; bus.emit('rate', G.rate); return true; }
    if (code === 'KeyP') { games.open(); return true; }
    if (code === 'KeyO') { screen.open('orders'); return true; } if (code === 'KeyH') { screen.open('keys'); return true; }
    if (code === 'KeyZ') { say(build.undo()); again(); return true; }
    if (code === 'KeyX') { tool.take(); return true; }
    if (code === 'Enter' || code === 'NumpadEnter') { if (!tool.on && !tool.taking) return false; click(); return true; }
    if (code === 'KeyR') { tool.turn(); return true; } if (code === 'KeyC') { tool.nextMat(); return true; }
    if (code === 'Equal' || code === 'NumpadAdd' || code === 'BracketRight') { tool.lift(1); return true; } if (code === 'Minus' || code === 'NumpadSubtract' || code === 'BracketLeft') { tool.lift(-1); return true; }
    return false;
  }
  ctx.keys = key;
  function click() { const { tool } = game; if (!tool.on && !tool.taking) return; aim(); say(tool.click()); again(); }
  const off = [], on = (el, name, f, o) => { el.addEventListener(name, f, o); off.push(() => el.removeEventListener(name, f, o)); };
  on(canvas, 'pointerdown', (e) => { if (!e.button) down = [e.clientX, e.clientY]; });
  on(canvas, 'click', (e) => { const locked = document.pointerLockElement === canvas, still = locked || (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < CLICK_PX); down = null; if (!e.button && still && !state.paused && (state.panel === null || state.panel === undefined)) click(); });
  on(window, 'keydown', (e) => { if (HOLDS[e.code] && !e.metaKey && !e.ctrlKey && !e.altKey && ctx.live !== false) held.add(e.code); }); on(window, 'keyup', (e) => { held.delete(e.code); if (/^(Meta|OS)/.test(e.code)) held.clear(); }); on(window, 'blur', () => held.clear());
  on(window, 'pagehide', () => { if (!dead) keep(); });

  return {
    object: group, game,
    get looks() { return looks; }, get screen() { return screen; },
    update() {
      const { sim, G, build } = game; if (state.riding) game.look = null; else aim();
      const open = panel() || games.panel; let share = 0; if (!open) for (const c of held) if (game.look) share = Math.max(share, sim.hold(game.look, state.dt, HOLDS[c]) || 0); game.busy = share;
      sim.advance(state.dt); state.hour = sim.hour ?? G.hour; state.days = G.day - 1;
      const changed = build.version !== version || sim.version !== simVersion; cleared.update(game, changed); if (changed) { version = build.version; simVersion = sim.version; again(); }
      looks?.update?.(state); screen?.update?.(state.dt); since += state.dt; if (since > SAVE_S) { since = 0; keep(); }
    },
    after(renderer) { looks?.after?.(renderer); },
    solids(x, y, reach, list = []) { game.build.solids(x, y, reach, list); game.sim.solids(x, y, reach, list); return list; },
    casters: (...a) => looks?.casters?.(...a) ?? [], cleared,
    settled: () => looks?.settled?.() ?? true,
    leaving() { keep(); held.clear(); },
    dispose() { if (dead) return; keep(); dead = true; for (const f of off) f(); ctx.keys = null; cleared.dispose(); games.dispose(); screen?.dispose?.(); looks?.dispose?.(); },
  };
}

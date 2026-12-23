// What is on the screen while walking: the hour, the temperature and the kind of country, and whatever is asked for with a key:
// the map (M), the hour and weather (T), trips (L), "Where am I?" (G), the keys (H). All DOM, inside ctx.host. It reads the
// walk's state and writes only panel, rate and weather; the sums are in trips.js and guess.js, the drawing in mapview.js.
import { el, fmt, metres, duration } from '../ui/dom.js';
import { dist } from '../geometry.js';
import { createMapView, worldPicture } from './mapview.js';
import { startTrip, stepTrip, thin, jumpTrip, endTrip, planOf, plannedTime, sprinted, versus, addTrip, bearing, compass, initials, POINT_M, NEAR_M } from './trips.js';
import { pickPlace, judge, sideBySide, regionAt, reachFrom, standNear, CLOSE_M, FORMATIONS } from './guess.js';
import { createKeep, EVERY_S, LOG_S, TRAIL_POINTS } from './keep.js';
import { all } from '../formations/list.js';
import { rockGap } from '../formations/solids.js';

export const KEYS = [['Click or drag', 'look'], ['W A S D', 'walk'], ['Shift', 'sprint'], ['Space', 'jump'], ['E', 'ride'], ['Q', 'another way'], ['M', 'map'], ['T', 'time'], ['G', 'where am I?'], ['L', 'trips'], ['N', 'sound'], ['H', 'these keys'], ['Escape', 'back to the planner']];
const HOURS = [['09:00', 9], ['13:00', 13], ['Dusk', 17.6], ['Midnight', 0]], RATES = [['Stop', 0], ['1×', 1], ['10×', 10], ['60×', 60]];
const AIR = { clear: 'Clear', blizzard: 'Blizzard', heat: 'Heat wave', coldnight: 'Still cold night' };
const MOVES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight']), OURS = new Set(['KeyM', 'KeyT', 'KeyG', 'KeyL', 'KeyH', 'Escape']);
const minutes = (h) => Math.floor(h * 60 + 1e-6) % 1440, two = (n) => String(n).padStart(2, '0'), clock = (h) => { const m = minutes(h); return `${two(Math.floor(m / 60))}:${two(m % 60)}`; };
const degrees = (t, d = 1) => `${fmt(Math.round(t * 10 ** d) / 10 ** d + 0, d)} °C`, percent = (v) => `${Math.round(v * 100)}%`, day = (ms) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const button = (text, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, text), put = (node, text) => { if (node.said !== text) { node.said = text; node.textContent = text ?? ''; node.hidden = !text; } };

async function stylesheet() {                                         // once a page
  if (document.getElementById('aaw-css')) return;
  const link = el('link', { id: 'aaw-css', rel: 'stylesheet', href: new URL('./walk.css', import.meta.url).href });
  await new Promise((done) => { link.onload = link.onerror = done; setTimeout(done, 2000); document.head.append(link); });
}
// Every place with a name: sites, landmarks, formations, the smaller names on the map and the waymarks that have one
export const namedPlaces = (L) => [...(L.sites ?? []).map((s) => ({ name: s.name || s.id, x: s.x, y: s.y, what: 'site' })), ...(L.regions ?? []).filter((r) => r.landmark).map((r) => ({ name: r.landmark.name, x: r.landmark.x, y: r.landmark.y, what: 'landmark' })), ...all(L).map((f) => ({ name: f.name, x: f.x, y: f.y, what: 'formation', wide: f.width_m ?? 0 })), ...[...(L.places ?? []), ...(L.marks ?? []).filter((m) => m.name)].map((p) => ({ name: p.name, x: p.x, y: p.y, what: 'place' }))];

export async function create(ctx) {
  const { state, land, layout: L, bus } = ctx, host = ctx.host ?? document.body, keep = createKeep(ctx.store, land), { walk: saved, log } = keep, places = namedPlaces(L), set = all(L).length ? FORMATIONS : null, off = [];   // set: guesses are counted apart from v0.2.0's, which had no formations to steer by
  const mine = (list) => list.filter((o) => o.map === (L.id ?? null)), listen = (target, name, f) => { target.addEventListener(name, f); off.push(() => target.removeEventListener(name, f)); };
  await stylesheet();
  let offset = null, airs = Object.keys(AIR); if (ctx.parts?.weather) try { const m = await import('./weather.js'); offset = m.tempOffset ?? null; airs = m.WEATHERS ?? airs; } catch (e) { console.warn(`walk: the weather's temperature: ${e.message}`); }

  // Back to where you were, unless the walk was asked to begin at a certain place
  if (saved.place && !ctx.at && state.x === L.start.x && state.y === L.start.y) { Object.assign(state, saved.place); state.z = land.height(state.x, state.y); }
  if (saved.hour !== null) { state.hour = saved.hour; state.days = saved.days; }
  if (airs.includes(saved.weather)) state.weather = saved.weather;

  // ---- always there
  const hour = el('b'), temp = el('span', { class: 'temp' }), country = el('span'), readout = el('div', { class: 'readout', role: 'group', 'aria-label': 'Hour, temperature and country' }, hour, temp, country);
  const way = el('div', { class: 'way', hidden: true, role: 'group', 'aria-label': 'Distance and bearing' }), ride = el('div', { class: 'ride', hidden: true, role: 'status' }), prompt = el('div', { class: 'prompt', hidden: true, role: 'status' }), still = el('div', { class: 'still', hidden: true }, 'Paused'), toast = el('div', { class: 'toast', hidden: true, role: 'status' });
  const holder = el('div', { class: 'holder' }), root = el('div', { class: 'aaw' }, toast, still, el('div', { class: 'low left' }, way, readout), el('div', { class: 'low mid' }, ride, prompt), holder); host.append(root);
  let panel = null, picture = null, trip = null, round = null, old = null, toastFor = 0, asked = null, gap = false, jumping = false, savedAt = 0, minute = -1, degree = NaN, name = '', next = '', nextAt = 0, textAt = -1;
  const say = (text, seconds = 7) => { put(toast, text); toastFor = seconds; };
  const lead = (n) => n.startsWith('Towards ') ? n : `To ${n}`, onTheWay = (n) => `On the way ${n.startsWith('Towards ') ? `t${n.slice(1)}` : `to ${n}`}`;

  // ---- where things are, in words
  const hidden = () => round?.phase === 'look';                       // while you guess, nothing may give the place away
  const nameOf = (x, y) => { let best = null, d = 600; for (const p of places) { const q = dist(x, y, p.x, p.y); if (q < d) { d = q; best = p; } } return best ? (d < 150 ? best.name : `Near ${best.name}`) : regionAt(L, x, y)?.name ?? 'Open country'; };
  const away = (p, words = compass) => { const d = dist(state.x, state.y, p.x, p.y); return d < 1 ? 'here' : `${metres(d)} ${words(bearing(state.x, state.y, p.x, p.y))}`; };
  const flood = reachFrom(land, L.start.x, L.start.y), rock = ctx.parts?.plants?.scatter?.rockOff ?? rockGap(land), onRock = (x, y) => rock(x, y, true) < 1.5, reachable = (x, y) => (ctx.reachable ? !!ctx.reachable(x, y) : flood.has(x, y)) && !onRock(x, y);   // nobody is sent into a formation: only to its foot

  // ---- panels: one at a time
  function shut() {
    if (!panel) return; const p = panel; panel = null; state.panel = null; p.dispose?.(); p.node.remove();
    if (p.name === 'map') old = null; if (p.name === 'keys' && !saved.keys) { saved.keys = true; keep.saveWalk(); }
    if (p.name === 'guess' && round?.phase === 'shown') { round = null; gap = true; textAt = -1; if (trip) jumpTrip(trip, here()); }   // closed on the answer: you stay where you are
  }
  function close(refocus = true) { if (!panel) return; shut(); if (refocus) ctx.canvas?.focus?.({ preventScroll: true }); bus.emit('panel', null); }
  function open(name) {
    const make = { map: mapPanel, guess: mapPanel, time: timePanel, trips: tripsPanel, keys: keysPanel }[name]; shut(); put(toast, null); still.hidden = true;
    if (!ctx.input && document.pointerLockElement) document.exitPointerLock();                                              // input.js frees the pointer itself, and takes it back
    state.panel = name; panel = { name, ...make(name === 'guess') }; holder.className = `holder ${name}`; holder.append(panel.node); (panel.first ?? panel.node).focus({ preventScroll: true }); bus.emit('panel', name);
  }
  const stay = (node) => { if (panel?.node.contains(node) && !panel.node.contains(document.activeElement)) (panel.first ?? panel.node).focus({ preventScroll: true }); };   // its contents were replaced under the focus
  const card = (label, title, ...kids) => el('div', { class: 'card', role: 'dialog', 'aria-label': label, tabindex: '-1' }, el('div', { class: 'head' }, el('h2', {}, title), button('×', () => close(), { class: 'x', 'aria-label': 'Close', title: 'Close (Escape)' })), ...kids);
  const pressed = (list, now, pick) => el('div', { class: 'row' }, list.map(([text, v]) => button(text, () => pick(v), { 'aria-pressed': String(v === now) })));

  function keysPanel() { const go = button('Walk', () => { close(); ctx.input?.lock?.(); }, { class: 'main' }); return { first: go, node: card('Keys', 'Keys', el('dl', {}, KEYS.map(([k, what]) => [el('dt', {}, k), el('dd', {}, what)])), go) }; }

  function timePanel() {
    const label = el('b'), range = el('input', { type: 'range', min: 0, max: 23.98, step: 0.02, 'aria-label': 'Hour of the day', oninput: () => { set(Number(range.value)); } }), rates = el('div'), winds = el('div'), node = card('Time and weather', 'Time', el('div', { class: 'between' }, el('span', { class: 'dim' }, 'Hour'), label), range, el('div', { class: 'row' }, HOURS.map(([t, h]) => button(t, () => set(h)))), el('p', { class: 'dim' }, 'How fast the day goes'), rates, el('p', { class: 'dim' }, 'Weather'), winds);
    const set = (h) => { ctx.walk?.setHour(h); if (!ctx.walk) state.hour = h; tick(); };
    const tick = () => { const h = clock(state.hour); if (label.textContent !== h) { label.textContent = h; range.setAttribute('aria-valuetext', h); } range.value = state.hour; };
    const fill = () => { rates.replaceChildren(pressed(RATES, state.rate, (v) => { state.rate = v; fill(); })); winds.replaceChildren(el('div', { class: 'row two' }, airs.map((id) => button(AIR[id] ?? id, () => { state.weather = id; fill(); }, { 'aria-pressed': String(state.weather === id) })))); };
    fill(); tick(); return { node, first: range, tick };
  }

  // ---- trips
  const here = () => ({ x: state.x, y: state.y, z: land.base(state.x, state.y), riding: !!state.riding });
  const short = (p, s) => Math.max(0, dist(s.x, s.y, p.x, p.y) - (p.wide ?? 0) / 2);                       // at the foot of a formation you have arrived
  // Where a walk to a place really ends: the nearest ground that can be reached. Over NEAR_M off, the trip says so in its name.
  const ends = new Map(), endOf = (p) => { let s = ends.get(p); if (s === undefined) { s = standNear(land, p.x, p.y, 1500, reachable); if (s) s = { ...s, off: short(p, s) }; ends.set(p, s); } return s; };
  const goal = (p, s) => ({ name: s.off > NEAR_M && places.some((q) => q.name === p.name) ? `Towards ${p.name}` : p.name, x: s.x, y: s.y, short: s.off > NEAR_M ? s.off : 0 });
  function begin(to) {
    if (trip) finish('given up'); const t = trip = log.now = startTrip(here(), to, nameOf(state.x, state.y)); t.map = L.id ?? null; old = null; keep.saveLog(); ask(t);
    t.short = to.short || 0; const short = t.short ? ` It ends ${metres(t.short)} short: nobody can walk the rest.` : ''; t.said = short;
    say(`${lead(to.name)}: ${metres(t.straight_m)} in a straight line.${short}${ctx.ask ? ' The planner is working out the way.' : ''}`);
  }
  function ask(t) {                                                   // the planner takes a second or two: the trip has begun meanwhile
    const { from, to } = t; t.line = null; t.asking = !!ctx.ask;
    Promise.resolve(ctx.ask?.('measure', [from.x, from.y], [to.x, to.y])).then((a) => {
      t.plan = planOf(a); t.line = a?.walk_line ?? null; if (t.record) t.record.plan = t.plan; keep.saveLog();
      if (trip === t) say(t.plan ? `${lead(to.name)}: ${metres(t.plan.m)} on foot, says the planner, ${duration(t.plan.walk_s)} walking or ${duration(t.plan.sprint_s)} sprinting.${t.said ?? ''}` : ctx.ask ? `The planner finds no way on foot to ${to.name}.` : null);
    }, () => {}).finally(() => { t.asking = false; panel?.refresh?.(); });
  }
  function finish(how) {
    const t = trip, r = t.record = endTrip(t, how), v = versus(r), begun = how === 'arrived' || t.m + t.ride_m > NEAR_M || t.jumps > 0; trip = log.now = null; if (t.line) r.line = thin(t.line.map(([x, y]) => [Math.round(x), Math.round(y)]), 80); r.map = L.id ?? null; if (begun) log.trips = addTrip(log.trips, r); keep.saveLog(); panel?.refresh?.();   // one given up before it began leaves nothing
    say(how === 'arrived' ? `${r.to.name}: ${metres(r.m)} in ${duration(r.s)}.${r.plan ? ` The planner said ${metres(r.plan.m)} in ${duration(plannedTime(r))}${v ? '' : ', all of it on foot'}.` : ''}` : `Trip to ${r.to.name} given up, ${metres(r.left_m)} short.`, 12);
  }
  function goThere(x, y, yaw) { jumping = true; try { ctx.walk?.teleport(x, y, yaw); } finally { jumping = false; } if (trip) jumpTrip(trip, here()); gap = true; remember(); }
  const walkTo = (p) => { const s = endOf(p); if (!s) { say(`There's no way on foot to ${p.name}.`); return; } close(); begin(goal(p, s)); };
  function record(r) {
    const flags = [r.rides && (r.rides > 1 ? `${r.rides} rides, ${metres(r.ride_m)}` : `a ride of ${metres(r.ride_m)}`), r.jumps && (r.jumps > 1 ? `${r.jumps} jumps` : 'a jump')].filter(Boolean), v = versus(r), more = (q) => { const p = Math.round((q - 1) * 100); return p ? `${p > 0 ? '+' : '−'}${Math.abs(p)}%` : 'the same'; };
    return el('li', {}, el('div', { class: 'between' }, el('b', {}, `${r.from.name} to ${r.to.name}`), el('span', { class: 'dim' }, day(r.when), !round && button('Map', () => { old = r; open('map'); }, { class: 'small', 'aria-label': `Show the trip to ${r.to.name} on the map` }))),
      el('div', { class: 'cols' }, el('span', { class: 'dim' }, 'You'), el('span', {}, metres(r.m)), el('span', {}, duration(r.s)), el('span', { class: 'dim' }, [r.m ? `${percent(sprinted(r))} sprinted` : '', r.still_s >= 10 ? `stood ${duration(r.still_s)}` : ''].filter(Boolean).join(', ')),
        el('span', { class: 'dim' }, 'Planner'), r.plan ? [el('span', {}, metres(r.plan.m)), el('span', {}, duration(plannedTime(r))), el('span', { class: 'dim' }, v ? `yours: way ${more(v.m)}, time ${more(v.s)}` : 'on foot')] : el('span', { class: 'dim wide' }, 'no way on foot known')),
      (r.end !== 'arrived' || flags.length > 0) && el('div', { class: 'warm' }, [r.end !== 'arrived' ? `Given up ${metres(r.left_m)} short` : '', flags.length ? `With ${flags.join(' and ')}` : ''].filter(Boolean).join('. ')));
  }
  function tripsPanel() {
    const now = el('div'), list = el('div'), past = el('div'), line = el('label', { class: 'tick' }, el('input', { type: 'checkbox', checked: saved.line, onchange: (e) => { saved.line = e.target.checked; keep.saveWalk(); } }), 'Show the distance and bearing while I walk'), node = card('Trips', 'Trips', el('div', { class: 'scroll' }, now, line, list, past)); let live = null;
    const refresh = () => {
      now.replaceChildren(...(trip ? [el('h3', {}, onTheWay(trip.to.name)), live = el('p'), button('Give up', () => finish('given up'))] : [])); if (!trip) live = null;
      list.replaceChildren(...(round ? [el('p', { class: 'dim' }, 'No places while you are guessing where you are.')] : [el('h3', {}, 'Walk to'), el('p', { class: 'dim' }, 'Pick a place here, or any place on the map (M).'), el('div', { class: 'places' }, places.map((p) => ({ p, d: dist(state.x, state.y, p.x, p.y) })).filter((q) => q.d > 2 * NEAR_M).sort((a, b) => a.d - b.d).map(({ p }) => button([el('span', {}, p.name), el('span', { class: 'dim' }, `${away(p, initials)}${endOf(p) ? endOf(p).off > NEAR_M ? `, ends ${metres(endOf(p).off)} short` : '' : ', no way on foot'}`)], () => walkTo(p), { class: p.what })))]));
      const done = mine(log.trips); past.replaceChildren(el('h3', {}, 'Done'), done.length ? el('ol', { class: 'log' }, done.map(record)) : el('p', { class: 'dim' }, 'No trips yet. Your way, time and distance come here, beside the planner\'s.')); tick(); stay(node);
    };
    const tick = () => { if (!live) return; const t = `${metres(trip.m)} in ${duration(trip.s)} so far${hidden() ? '' : `, ${metres(dist(state.x, state.y, trip.to.x, trip.to.y))} to go in a straight line`}. ${trip.plan ? `The planner: ${metres(trip.plan.m)}, ${duration(trip.plan.walk_s)} walking.` : trip.asking ? 'The planner is working out the way.' : ''}`; if (live.textContent !== t) live.textContent = t; };
    refresh(); return { node, refresh, tick };
  }

  // ---- the map, and the bare map of "Where am I?"
  function mapPanel(bare) {
    const canvas = el('canvas', { tabindex: '0', role: 'application', 'aria-label': bare ? 'Bare map of the world: point at where you think you are. The arrow keys move a cross, Enter points.' : 'Map of the world. The arrow keys move a cross, Enter picks the place under it, plus and minus zoom.' }), body = el('div', { class: 'scroll' }), side = card(bare ? 'Where am I?' : 'Map', bare ? 'Where am I?' : 'Map', body), node = el('div', { class: 'mapbox' }, canvas, side), view = createMapView(canvas, land, { click: (x, y) => bare ? answer(x, y) : choose(x, y) }), m = view.marks; let spot = null;
    m.bare = bare; m.img = picture?.width ? picture : null; m.me = { x: state.x, y: state.y, yaw: state.yaw };
    if (!m.img) setTimeout(() => worldPicture(ctx).then((p) => { picture = m.img = p; view.draw(); }, (e) => say(`The map could not be drawn: ${e.message}`)), 30);
    function choose(x, y) {
      const near = places.map((p) => { const [a, b] = view.px(p.x, p.y), [c, d] = view.px(x, y); return { p, d: Math.hypot(a - c, b - d) }; }).filter((q) => q.d < 13).sort((a, b) => a.d - b.d)[0]?.p;
      spot = near ? { ...near } : { x, y, name: nameOf(x, y) }; m.spot = spot; refresh(); view.draw();
    }
    function refresh() {
      m.trail = bare ? null : log.trail; m.trip = round ? null : old ?? trip;
      if (bare) { body.replaceChildren(...(round?.phase === 'shown' ? shown() : looking())); stay(node); return; }
      const kids = [];
      if (spot) {
        const k = land.kind(spot.x, spot.y), w = land.water(spot.x, spot.y), g = land.ground(spot.x, spot.y), s = standNear(land, spot.x, spot.y, 1500, reachable), moved = s ? short(spot, s) : 0, why = w && !w.frozen ? 'in the water' : g === 1 ? 'too steep to stand on' : onRock(spot.x, spot.y) ? 'solid rock' : 'out of reach on foot';
        kids.push(el('h3', {}, spot.name), el('p', {}, `${w && !w.frozen ? 'Open water' : w ? 'Lake ice' : k.name}, at ${fmt(w ? w.level : land.base(spot.x, spot.y))} m. ${dist(state.x, state.y, spot.x, spot.y) < 5 ? 'You are here.' : `${away(spot)} of you.`}`), !s ? el('p', { class: 'dim' }, `This is ${why}.`) : moved > NEAR_M && el('p', { class: 'dim' }, `This is ${why}: the nearest ground you can walk to is ${metres(moved)} away.`),
          s && el('div', { class: 'row' }, button('Walk there', () => { close(); begin(goal(spot, { ...s, off: moved })); }, { class: 'main', id: 'aaw-walk' }), button('Go there now', () => { close(); goThere(s.x, s.y); }, { id: 'aaw-jump' })));
      } else kids.push(el('p', {}, 'Click a place to walk to it or to go there now.'), el('p', { class: 'dim' }, 'Scroll or pinch to zoom, drag to move. With the keys: the arrows and Enter, + and −.'));
      if (old) kids.push(el('h3', {}, `${old.from.name} to ${old.to.name}`), el('p', {}, `You: ${metres(old.m)} in ${duration(old.s)}.${old.plan ? ` The planner: ${metres(old.plan.m)}, ${duration(old.plan.walk_s)} walking.` : ''}`), old.line && el('p', { class: 'dim' }, 'Blue: the planner\'s way. Orange: yours.'), button('Hide this trip', () => { old = null; refresh(); view.draw(); }));
      else if (trip) kids.push(el('h3', {}, onTheWay(trip.to.name)), el('p', {}, `${metres(trip.m)} in ${duration(trip.s)} so far.${trip.plan ? ` The planner: ${metres(trip.plan.m)}, ${duration(trip.plan.walk_s)} walking.` : ''}`), trip.line && el('p', { class: 'dim' }, 'Blue: the planner\'s way. Orange: yours.'), button('Give up', () => finish('given up')));
      body.replaceChildren(...kids.filter(Boolean)); stay(node);
    }
    const table = () => {                                              // v0.2.0's results beside those with the formations: did you get better?
      const { was, now, rows } = sideBySide(mine(log.guesses), L); if (!was.n && !now.n) return []; const cell = (r) => el('td', {}, r?.n ? [metres(r.median_m), el('small', {}, `${percent(r.close)} of ${fmt(r.n)}`)] : '–'), taken = (r) => (r.now ?? r.was)?.taken_for;
      return [el('h3', {}, 'So far'), el('p', { class: 'dim' }, 'Median error, and how many of your guesses were within 1 km.'), el('table', {}, el('thead', {}, el('tr', {}, ['Region', 'v0.2.0', 'With formations'].map((t) => el('th', { scope: 'col' }, t)))), el('tbody', {}, [...rows, { name: 'All', was, now }].map((r) => el('tr', { class: r.id ? null : 'all' }, el('td', {}, r.name, taken(r) && el('small', {}, `taken for ${taken(r)}`)), cell(r.was), cell(r.now)))))];
    };
    const looking = () => [el('p', {}, 'Click where you think you are.'), el('p', { class: 'dim' }, 'Not sure yet? Close the map, walk and look around as long as you like.'), el('div', { class: 'row two' }, button('Look around more', () => close(), { class: 'main' }), button('Back to where I was', back)), ...table()];
    const shown = () => { const g = round.result, far = g.m; return [el('p', { class: 'big' }, far < 1 ? 'Exactly right' : `${metres(far)} off`), el('p', {}, `You are in ${regionAt(L, g.x, g.y)?.name ?? 'open country'}: ${land.kind(g.x, g.y).name.toLowerCase()}. It took you ${duration(g.s)}.`), el('div', { class: 'row two' }, button('Another', setDown, { class: 'main', id: 'aaw-another' }), button('Stay here', () => close(), { id: 'aaw-stay' }), button('Back to where I was', back, { id: 'aaw-back' })), ...table()]; };
    function answer(x, y) {
      if (round?.phase !== 'look') return; const g = round.result = judge(round.region, state, { x, y }, round.s); g.map = L.id ?? null; if (set) g.set = set; log.guesses.push(g); round.phase = 'shown'; keep.saveLog();
      m.guess = g; refresh(); view.draw(); body.querySelector('button')?.focus({ preventScroll: true });
    }
    refresh(); let was = 0;
    return { node, first: canvas, view, refresh, dispose: view.dispose, tick() { if (bare || state.t - was < 0.2) return; was = state.t; if (m.me.x !== state.x || m.me.y !== state.y || m.me.yaw !== state.yaw) { Object.assign(m.me, { x: state.x, y: state.y, yaw: state.yaw }); view.draw(); } } };
  }

  // ---- "Where am I?"
  function setDown() {
    if (!round) remember(); const before = round?.before ?? { ...(state.riding && saved.place ? saved.place : { x: state.x, y: state.y, yaw: state.yaw, pitch: state.pitch }) };   // out of a ride you go back to where you last stood
    const at = pickPlace(land, (Date.now() ^ (log.guesses.length * 7919)) | 0, { results: mine(log.guesses).filter((g) => (g.set ?? null) === set), reachable }); if (!at) { say('There is nowhere to set you down on this map.'); return; }
    round = { phase: 'look', region: at.region, before, s: 0, result: null }; close(); jumping = true; const [x, y] = ctx.walk?.clearSpot?.(at.x, at.y, 3) ?? [at.x, at.y]; try { ctx.walk?.teleport(x, y, at.yaw, 0); } finally { jumping = false; } showPrompt();
    say('Where are you? Look and walk around as long as you like. G or M opens the bare map to point at.', 14);
  }
  function back() { const b = round?.before; round = null; close(); if (b) { jumping = true; try { ctx.walk?.teleport(b.x, b.y, b.yaw, b.pitch); } finally { jumping = false; } if (trip) { if (trip.at.riding || dist(trip.at.x, trip.at.y, state.x, state.y) > 3) jumpTrip(trip, here()); } } showPrompt(); }   // otherwise a trip goes on as if nothing had happened

  // ---- keys
  function key(code) {
    if (code === 'Escape') { if (panel) close(); else { if (round) back(); ctx.leave?.(); } return; }   // leaving in the middle of a round ends it: the planner's map would give the place away
    if (panel?.name === 'keys' && (MOVES.has(code) || code === 'KeyH')) return close();
    if (code === 'KeyH') open('keys');
    else if (code === 'KeyT') panel?.name === 'time' ? close() : open('time');
    else if (code === 'KeyL') panel?.name === 'trips' ? close() : open('trips');
    else if (code === 'KeyM' || code === 'KeyG') { if (panel?.name === 'map' && code === 'KeyM') close(); else if (panel?.name === 'guess') { if (round?.phase === 'shown' && code === 'KeyG') setDown(); else close(); } else if (round) open('guess'); else if (code === 'KeyM') open('map'); else setDown(); }
  }
  let handled = null;                                                  // one press can come over the bus and from inside a panel too: the event tells
  off.push(bus.on('key', (k) => { const code = typeof k === 'string' ? k : k?.code; handled = globalThis.event ?? null; if (code) key(code); }));
  root.addEventListener('keydown', (e) => {                           // inside a panel the letters still work, and what works a button stays here
    if (e.metaKey || e.ctrlKey || e.altKey || !panel) return; if (OURS.has(e.code)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat && e !== handled) key(e.code); return; }
    if (panel.name === 'keys' && MOVES.has(e.code) && e.code !== 'Space') { close(); return; }                          // the first step closes the card, and is a step
    if (e.code === 'Tab') { const all = [...panel.node.querySelectorAll('button:not(:disabled), input, canvas')].filter((n) => n.offsetParent), i = all.indexOf(document.activeElement), to = all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]; e.preventDefault(); to?.focus(); }
    e.stopPropagation();
  });
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'click', 'wheel']) holder.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  if (ctx.canvas) listen(ctx.canvas, 'pointerdown', () => { if (panel && panel.name !== 'map' && panel.name !== 'guess') close(false); });

  // ---- prompts and rides
  let promptText = null; const secret = [...places.map((p) => p.name), ...(L.regions ?? []).map((r) => r.name), ...(L.routes ?? []).map((r) => r.name)].filter(Boolean);
  function showPrompt() { put(prompt, promptText && hidden() && secret.some((s) => promptText.includes(s)) ? 'E: get on or off' : promptText); }
  off.push(bus.on('prompt', (p) => { promptText = (typeof p === 'string' ? p : p?.text) || null; showPrompt(); }));
  const called = (o) => typeof o === 'string' ? o : o?.name ?? null;
  function rideWords(r) {
    const left = [r.left_s, r.left, r.eta, r.remaining].find(Number.isFinite), time = left === undefined ? null : `${duration(Math.max(0, left))} left`; if (hidden()) return ['Riding', time].filter(Boolean).join(' · ');
    const to = called(r.to) ?? called(r.end); return [called(r) ?? called(r.route) ?? 'Riding', to && `to ${to}`, time].filter(Boolean).join(' · ');
  }

  // ---- remembering
  function remember() { if (!round && !state.riding) keep.stand(state); saved.hour = state.hour; saved.days = state.days; saved.weather = state.weather; savedAt = state.t; return keep.saveWalk(); }
  const saveAll = () => { remember(); keep.saveLog(); };
  function crumb() {                                                  // the way so far, a point every 10 m, with gaps where you jumped
    const w = log.trail; let i = w.length - 1; while (i >= 0 && !w[i]) i--; const last = w[i], d = last ? dist(last[0], last[1], state.x, state.y) : Infinity;
    if (gap || d > 400) { if (last) w.push(null); w.push([Math.round(state.x), Math.round(state.y)]); gap = false; } else if (d >= POINT_M) w.push([Math.round(state.x), Math.round(state.y)]);
    if (w.length > TRAIL_POINTS + 300) w.splice(0, 300);
  }
  off.push(bus.on('teleport', (why) => {
    name = next = ''; textAt = -1; if (jumping) { if (!round) gap = true; return; } gap = true; if (why === 'ride') return;   // a ride's end also puts you down: stepTrip books that
    if (round) { round = null; if (panel?.name === 'guess') close(); showPrompt(); }                // "Walk from here" in the planner: the round is over, and nothing is counted
    if (trip) jumpTrip(trip, here());
  }));
  off.push(bus.on('say', (t) => say(t, 2)));
  off.push(bus.on('pause', (on) => { still.hidden = !on || !!panel; if (on) saveAll(); }), bus.on('frame', () => { if (asked === null) { asked = !saved.keys; if (asked && !panel) open('keys'); } }));
  const HINT = 'Click to look around again. Escape: back to the planner.';                                                  // the browser's own Escape only frees the pointer: say what comes next
  off.push(bus.on('lock', (on) => { if (!on && !panel && !state.panel && !state.paused) say(HINT, 6); else if (on && toast.said === HINT) put(toast, null); }));
  listen(window, 'pagehide', saveAll); listen(document, 'visibilitychange', () => { if (document.hidden) saveAll(); });

  if (log.now) { trip = log.now; const p = here(); if (dist(trip.at.x, trip.at.y, p.x, p.y) > 30) jumpTrip(trip, p); else Object.assign(trip.at, p); say(`Still ${onTheWay(trip.to.name).toLowerCase().slice(0, 10)}${onTheWay(trip.to.name).slice(10)}.`); }   // the page was closed in the middle of a trip
  const step = { x: 0, y: 0, z: 0, speed: 0, riding: false, dt: 0 }, WET = { 1: 'Lake', 2: 'River', 3: 'Sea' }; let wasX = state.x, wasY = state.y, loggedAt = state.t;
  function update(s) {
    if (trip && trip.asking === undefined) ask(trip);                  // brought back by a reload: the planner's way was not kept
    if (toastFor > 0 && (toastFor -= s.dt) <= 0) put(toast, null);
    if (round) { if (round.phase === 'look') round.s += s.dt; } else {
      const went = s.x !== wasX || s.y !== wasY; wasX = s.x; wasY = s.y;                          // sliding, falling or swimming goes on under a panel
      if (!s.panel || s.riding || went) { crumb(); if (trip) { step.x = s.x; step.y = s.y; step.z = land.base(s.x, s.y); step.speed = s.speed; step.riding = !!s.riding; step.dt = s.dt; if (stepTrip(trip, step)) finish('arrived'); } }
      if (s.t - savedAt > (s.moving || s.riding ? EVERY_S : 20)) remember();
      if (s.t - loggedAt > LOG_S) { loggedAt = s.t; keep.saveLog(); }                            // a crash loses half a minute of a trip at most
    }
    if (!flood.done && !ctx.reachable && s.t > 6) flood.work(0.8);
    const m = minutes(s.hour); if (m !== minute) { minute = m; hour.textContent = clock(s.hour); }
    if (s.t - textAt < 0.25 && textAt >= 0) return; const quick = textAt < 0; textAt = s.t; const blind = hidden();
    if (blind) { put(temp, null); put(country, 'Where am I?'); degree = NaN; } else {
      const t = s.temp + (offset ? offset(s) || 0 : 0); if (!(Math.abs(t - degree) < 0.08)) { degree = Math.round(t * 10) / 10; put(temp, degrees(degree)); }
      const w = s.riding ? null : land.water(s.x, s.y), k = w ? (w.frozen ? (w.kind === 2 ? 'River ice' : 'Lake ice') : WET[w.kind] ?? 'Water') : s.kind?.name ?? ''; if (k !== next) { next = k; nextAt = s.t; } if (k !== name && (quick || !name || s.t - nextAt > 0.9)) { name = k; put(country, k); } else if (country.said !== name) put(country, name);
    }
    put(ride, s.riding ? rideWords(s.riding) : null);
    put(way, trip && saved.line && !round ? `${trip.to.name} · ${metres(dist(s.x, s.y, trip.to.x, trip.to.y))} · ${Math.round(bearing(s.x, s.y, trip.to.x, trip.to.y)) % 360}° ${compass(bearing(s.x, s.y, trip.to.x, trip.to.y))}` : null);
    panel?.tick?.();
  }
  return {
    update,
    dispose() { saveAll(); close(false); for (const f of off) f(); root.remove(); },
    // for the tests and the lead's scripts
    open, close, key, begin, goThere, setDown, back, keep, places, reachable, get panel() { return panel; }, get trip() { return trip; }, get round() { return round; }, get picture() { return picture; }, within: CLOSE_M,
  };
}

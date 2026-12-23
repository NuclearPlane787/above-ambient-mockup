// What one machine does in one step: how fast the air round it lets it go, what it takes, burns, gives off and hands back. Pure.
import { has, lacks, add, put, called, degrees } from './goods.js';

const DONE = 1e-9;
// The speed rule. Full speed between cold_full and hot_full, straight down to nothing at the two stops; once stopped it stays so until it's
// back past cold_again or hot_again. off: false, or which side stopped it. -> o: { v 0..1, off, why }
export function pace(T, off, K, o = {}) {
  if (off === true) off = T < (K.cold_full + K.hot_full) / 2 ? 'cold' : 'hot';
  if (off === 'cold' ? T > K.cold_again : off === 'hot' && T < K.hot_again) off = false;
  if (!off) off = T <= K.cold_stop ? 'cold' : T >= K.hot_stop ? 'hot' : false;
  o.v = off ? 0 : T < K.cold_full ? (T - K.cold_stop) / (K.cold_full - K.cold_stop) : T > K.hot_full ? (K.hot_stop - T) / (K.hot_stop - K.hot_full) : 1;
  o.off = off; o.why = off || (o.v < 1 ? (T < K.cold_full ? 'cold' : 'hot') : null);
  return o;
}

// What it would do next: the recipe chosen by hand, else the first of its own habits it has the goods for. goods: the store's, or null
export function nextRecipe(m, goods, N) {
  const K = N.MACHINES[m.kind]; if (m.recipe) return !goods || has(goods, N.RECIPES[m.recipe].in) ? m.recipe : null;
  if (K.auto && goods) for (const r of K.auto) if (has(goods, N.RECIPES[r].in)) return r;
  return null;
}
export const firstRecipe = (kind, N) => { const K = N.MACHINES[kind]; return K.auto || !K.recipes.length || (K.fuel_kw && K.recipes.length > 1) ? null : K.recipes[0]; };   // what a new one starts with: a kiln waits to be told, a press has its habits

// ---- fuel: burnt by the second, gone up the flue. kWmin: what is needed, in kW times minutes ----
const fuels = (N) => Object.keys(N.FUEL);
export const fuelIn = (goods, N) => { let e = 0; for (const f of fuels(N)) e += (goods[f] ?? 0) * N.FUEL[f]; return e; };
export function burn(goods, kWmin, N) {                              // -> kg burnt: timber first, then charcoal
  let kg = 0; for (const f of fuels(N)) { const q = Math.min(goods[f] ?? 0, kWmin / N.FUEL[f]); if (q > 0) { put(goods, f, -q); kg += q; kWmin -= q * N.FUEL[f]; } if (kWmin <= DONE) break; }
  return kg;
}
// Goods for a batch, and beyond them fuel for the whole of it?
function fuelled(goods, r, K, N) { if (!K.fuel_kw) return true; const R = N.RECIPES[r]; let e = fuelIn(goods, N); for (const k in R.in) if (N.FUEL[k]) e -= R.in[k] * N.FUEL[k]; return e >= K.fuel_kw * R.s / 60 - DONE; }

// One step of dt seconds. store: the one it works from, or null. T: the air round it. o is filled in:
// watts into the room · work: it had something to do · made: the recipe it finished · why it stands, in m.why
const P = {};
export function run(m, store, G, N, dt, T, o) {
  const K = N.MACHINES[m.kind], goods = store?.goods ?? null; o.watts = 0; o.work = false; o.made = null; m.temp = T;
  if (K.hardy) { P.v = 1; P.why = null; m.off = false; } else { pace(T, m.off, N.TEMPER, P); m.off = P.off; }
  const stand = (why) => { m.v = 0; m.why = why; return o; };
  if (!m.on) return stand('switched off');
  if (m.doing && m.left <= DONE) return finish(m, goods, G, N, o) ? o : stand('no store');               // a batch that found no store to go to
  if (!m.doing && K.recipes.length) {
    if (!m.recipe && !K.auto) return stand('no recipe chosen'); if (!goods) return stand('no store');
    const r = nextRecipe(m, goods, N); if (!r) return stand('goods'); if (!fuelled(goods, r, K, N)) return stand('fuel');
    o.work = true; if (P.v <= 0) return stand(P.why);
    add(goods, N.RECIPES[r].in, -1); m.doing = r; m.left = N.RECIPES[r].s;
  }
  if (P.v <= 0) { o.work = !!m.doing; return stand(P.why); }
  if (K.fuel_kw) {
    if (!goods) return stand('no store'); const e = K.fuel_kw * P.v * dt / 60; if (fuelIn(goods, N) < e) return stand('fuel');
    const kg = burn(goods, e, N); m.burnt += kg; G.air_kg += kg;
  }
  o.work = true; m.v = P.v; m.why = P.why; o.watts = K.heat_kw * 1000 * P.v;
  if (m.doing) { m.left -= dt * P.v; if (m.left <= DONE) { m.left = 0; if (goods) finish(m, goods, G, N, o); } }
  return o;
}
function finish(m, goods, G, N, o) {                                 // the products into the store, the rest up the flue
  if (!goods) return false; const R = N.RECIPES[m.doing]; add(goods, R.out); G.air_kg += R.air; o.made = m.doing; o.work = true; m.doing = null; m.left = 0; return true;
}
// The batch in hand, as it was: for a change of recipe, or when it's taken down
export function handBack(m, N) { const out = m.doing ? { ...N.RECIPES[m.doing].in } : {}; m.doing = null; m.left = 0; return out; }

// ---- words ----
export const nameOf = (m, N) => N.MACHINES[m.kind].name + (m.no > 1 ? ` ${m.no}` : '');
export const minutes = (s) => { const t = Math.max(0, Math.ceil(s - 1e-6)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const TOO = { cold: 'too cold', hot: 'too hot' };
export const percent = (v) => `${Math.max(0, Math.min(99, Math.floor(v * 100 + 1e-6)))}%`;
// What it's short of: the first thing missing for what it would do
export function waitsFor(m, goods, N) { const own = N.MACHINES[m.kind].auto ?? [], r = m.recipe ?? own.find((q) => !Object.keys(N.RECIPES[q].in).some((k) => own.some((p) => k in N.RECIPES[p].out)));      // of its habits the first that needs nothing it makes itself
  return r ? lacks(goods ?? {}, N.RECIPES[r].in) ?? Object.keys(N.RECIPES[r].in)[0] : null; }
// Short lines, the state and its reason first: '70% · too cold, −10 °C', 'Working · iron bloom, 2:10 left', 'Waiting for crushed ore'
export function states(m, goods, N) {
  const K = N.MACHINES[m.kind], out = [], what = m.doing ? N.RECIPES[m.doing].name : null, left = what ? `${minutes(m.left / (m.v > 0 ? m.v : 1))} left` : '', small = (s) => s.toLowerCase(), hold = what && m.left > DONE ? `${what}, ${left}` : null;
  if (m.why === 'switched off') { out.push('Switched off'); if (hold) out.push(hold); }
  else if (m.off && (m.why === 'cold' || m.why === 'hot')) { out.push(`Stopped · ${TOO[m.why]}, ${degrees(m.temp)}`); if (hold) out.push(hold); }
  else if (m.v > 0 && m.v < 1) { out.push(`${percent(m.v)} · ${TOO[m.why] ?? 'slow'}, ${degrees(m.temp)}`); if (hold) out.push(hold); }
  else if (m.v > 0) out.push(what ? `Working · ${small(what)}, ${left}` : 'Burning');
  else if (m.why === 'goods') { const k = waitsFor(m, goods, N); out.push(k ? `Waiting for ${called(k, N)}` : 'Waiting for goods'); }
  else if (m.why === 'fuel') { out.push('Waiting for fuel'); if (hold) out.push(hold); }
  else if (m.why === 'no store') { out.push(`No store within ${N.STORE.reach_m} m`); if (hold) out.push(hold); }
  else if (m.why) out.push(m.why[0].toUpperCase() + m.why.slice(1));
  else out.push('Starting');
  if (m.v === 0 && !K.hardy && m.on && m.why !== 'cold' && m.why !== 'hot') { const p = pace(m.temp, m.off, N.TEMPER, {}); if (p.v < 1) out.push(`${p.off ? 'Stopped' : `${percent(p.v)} speed`} · ${TOO[p.why]}, ${degrees(m.temp)}`); }
  return out;
}

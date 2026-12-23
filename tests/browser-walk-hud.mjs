// The walk's screen in headless Chrome: every panel and key once with real key events, a trip, a round of "Where am I?",
// and a reload that brings it all back. node tests/browser-walk-hud.mjs [folder for pictures] [--layout f] [--only body,input,hud,rides,weather | all]
// Needs Game Dump's server on port 8016. One headless, muted Chrome at a time: the same lock as tools/walkshots.mjs.
import assert from 'node:assert/strict';
import { mkdirSync, rmdirSync, statSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, layout = opt('layout', 'f'), only = opt('only', 'body,input,hud,rides,weather'), dir = args[0], LOCK = '/tmp/above-ambient/chrome.lock', ROOT = 'http://localhost:8016/games/above-ambient/';
if (dir) mkdirSync(dir, { recursive: true });
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b, passed = 0, failed = 0; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('SIGTERM', () => { drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }), errors = []; p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.stack ?? e.message)); p.on('console', (m) => { if (m.type() === 'error') { if (!/input\.js/.test(m.location()?.url ?? '')) errors.push(m.text()); } else if (m.type() === 'warning') console.log('warning:', m.text().slice(0, 300)); });
  const step = async (name, f) => { try { await f(); passed++; console.log(`ok ${name}`); } catch (e) { failed++; console.log(`NOT OK ${name}\n   ${String(e.stack ?? e).split('\n').slice(0, 4).join('\n   ')}`); } };
  const text = (q) => p.evaluate((q) => { const n = document.querySelector(`.aaw ${q}`); return n && !n.hidden && n.offsetParent !== null ? n.innerText : null; }, q), state = (k) => p.evaluate((k) => walk.state[k], k), key = (k) => p.keyboard.press(k), nap = (ms) => p.waitForTimeout(ms), shot = (n) => dir && p.screenshot({ path: `${dir}/${n}.png` });
  const saved = (k) => p.evaluate((k) => JSON.parse(localStorage.getItem(`gamedump:above-ambient:${k}`)), k), press = (name) => p.getByRole('button', { name, exact: true }).click(), hud = (f, ...a) => p.evaluate(([f, a]) => { const h = walk.ctx.parts.hud, r = h[f]; return typeof r === 'function' ? r(...a) : r; }, [f, a]);
  async function open() {
    await p.goto(`${ROOT}tools/walk.html?layout=${layout}${only === 'all' ? '' : `&only=${only}`}`); await p.waitForFunction(() => window.walk, null, { timeout: 90000 });
    await p.evaluate(() => {                                          // the planner's answer from its own checks, and the keys if input.js isn't there yet
      const { ctx } = walk; window.left = 0; ctx.leave = () => { window.left++; }; ctx.ask = async (f, ...a) => (await import('../src/checks.js'))[f](ctx.layout, ctx.world, ...a);
      if (!walk.input) addEventListener('keydown', (e) => { if (!e.repeat) ctx.bus.emit('key', e.code); }); walk.start();
    });
    await nap(500);
  }
  const place = () => p.evaluate(() => ({ x: walk.state.x, y: walk.state.y, yaw: walk.state.yaw, hour: walk.state.hour })), onMap = (x, y) => p.evaluate(([x, y]) => { const h = walk.ctx.parts.hud, r = document.querySelector('.aaw canvas').getBoundingClientRect(), [a, b] = h.panel.view.px(x, y); return [r.left + a, r.top + b]; }, [x, y]);
  const site = (id) => p.evaluate((id) => { const s = walk.ctx.layout.sites.find((q) => q.id === id); return { x: s.x, y: s.y, name: s.name }; }, id);

  await open(); console.log(`input.js is ${await p.evaluate(() => !!walk.input) ? 'there' : 'not there: the test hands the keys over'}`);
  await step('the keys are shown the first time, and the first step closes them', async () => {
    assert.equal(await state('panel'), 'keys'); const t = await text('.keys .card'); for (const w of ['Click or drag', 'look', 'W A S D', 'Shift', 'sprint', 'jump', 'ride', 'where am I?', 'trips', 'sound', 'back to the planner']) assert.ok(t.includes(w), w);
    await shot('1-keys'); await key('w'); assert.equal(await state('panel'), null); assert.equal((await saved('walk')).keys, true);
  });
  await step('the readout: hour, temperature, country; and nothing else', async () => {
    await nap(400); const t = await text('.readout'); assert.match(t, /^\d\d:\d\d\s+−?\d+\.\d °C\s+\S/); assert.ok(t.includes(await p.evaluate(() => walk.state.kind.name))); for (const q of ['.way', '.ride', '.prompt', '.card']) assert.equal(await text(q), null, q);
  });
  await step('walking with the keys; a panel stops it', async () => {
    const go = () => p.evaluate(() => [walk.state.x, walk.state.y]), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); if (!await p.evaluate(() => !!(walk.input && walk.body))) { console.log('   body.js or input.js is not there: not tried'); return; }
    const a = await go(); await p.keyboard.down('w'); await nap(900); const b = await go(); assert.ok(far(a, b) > 1.5, `${far(a, b)} m`); await key('t'); await nap(150); const c = await go(); await nap(400); assert.ok(far(c, await go()) < 0.2, 'stands still'); await key('t'); await nap(400); await p.keyboard.up('w'); console.log(`   ${far(a, b).toFixed(1)} m in 0.9 s`);
  });
  await step('a real ride: what it is, where to, how long', async () => {
    const at = await p.evaluate(() => { const r = walk.ctx.parts.rides; const list = r?.rides ?? r?.list ?? null; if (!Array.isArray(list)) return Object.keys(r ?? {}); const q = list.find((o) => o.kind === 'ropeway') ?? list[0], e = q.ends[0]; walk.teleport(e.stand.x, e.stand.y); walk.step(0.05); walk.pause(true); walk.pause(false); return e.name; }); if (Array.isArray(at)) { console.log(`   the rides part does not hand out its list (${at}): not tried`); return; }
    await nap(500); console.log(`   prompt: ${await text('.prompt')}`); await key('e'); await nap(700); const t = await text('.ride'); console.log(`   riding: ${t}`); assert.match(t, /^.+ · to .+ · .+ left$/); const stood = await saved('walk'); await p.evaluate(() => { for (let i = 0; i < 80; i++) walk.step(0.1); walk.pause(true); walk.pause(false); }); const kept = await saved('walk'), now = await place(); await key('m'); await nap(300); await key('m'); await p.evaluate(() => { walk.teleport(walk.ctx.layout.start.x, walk.ctx.layout.start.y); }); assert.ok(Math.hypot(now.x - kept.x, now.y - kept.y) > 10, 'under way'); assert.ok(Math.hypot(kept.x - stood.x, kept.y - stood.y) < 5, 'a place on a ride is not kept'); await nap(400); assert.equal(await text('.ride'), null);
  });
  await step('prompts and rides', async () => {
    await p.evaluate(() => walk.ctx.bus.emit('prompt', { text: 'E: ride the test line' })); assert.equal(await text('.prompt'), 'E: ride the test line'); await p.evaluate(() => { walk.state.riding = { name: 'Test line', to: 'Far end', left_s: 75 }; }); await nap(350); assert.equal(await text('.ride'), 'Test line · to Far end · 75 s left');
    await p.evaluate(() => { walk.state.riding = null; walk.ctx.bus.emit('prompt', null); }); await nap(350); assert.equal(await text('.prompt'), null); assert.equal(await text('.ride'), null);
  });
  await step('H opens the keys, Escape closes them and does not leave; Escape again leaves', async () => {
    await key('h'); assert.equal(await state('panel'), 'keys'); await key('Escape'); assert.equal(await state('panel'), null); assert.equal(await p.evaluate(() => left), 0); await key('Escape'); assert.equal(await p.evaluate(() => left), 1);
  });
  await step('T: hour, how fast it goes, weather', async () => {
    await key('t'); assert.equal(await state('panel'), 'time'); await press('13:00'); await nap(320); assert.match(await text('.readout'), /^13:0\d/); await press('60×'); const h0 = await state('hour'); await nap(700); assert.ok(await state('hour') - h0 > 0.2, 'the day runs'); await press('Stop'); const h1 = await state('hour'); await nap(200); assert.equal(await state('hour'), h1);
    await p.focus('.aaw input[type=range]'); await key('End'); await nap(300); assert.match(await text('.readout'), /^23:5\d/); await key('ArrowLeft'); await press('Dusk'); await press('Blizzard'); assert.equal(await state('weather'), 'blizzard'); await shot('2-time'); await press('Clear'); await press('1×'); await press('09:00'); await key('t'); assert.equal(await state('panel'), null); assert.equal(await state('rate'), 1);
  });
  await step('the weather changes the temperature shown', async () => {
    const r = await p.evaluate(async () => { const { ctx, state } = walk; if (!ctx.parts.weather) return null; const { tempOffset, OFFSET_C } = await import('../src/walk/weather.js'), read = () => Number(document.querySelector('.aaw .temp').textContent.replace('−', '-').replace(' °C', '')), out = {}; state.rate = 0; walk.stop(); for (const k of ['blizzard', 'heat', 'clear']) { state.weather = k; for (let i = 0; i < 100; i++) walk.step(0.1); out[k] = [read() - state.temp, OFFSET_C[k], tempOffset(state)]; } state.rate = 1; walk.start(); return out; });
    if (!r) { console.log('   weather.js is not there: not tried'); return; } console.log('  ', JSON.stringify(r)); for (const [shown, want] of Object.values(r)) assert.ok(Math.abs(shown - want) < 0.16, `${shown} should be ${want}`);
  });
  const steel = await site('steelworks');
  await step('M: the map, zoom and drag, a place picked, "Walk there"', async () => {
    await key('m'); assert.equal(await state('panel'), 'map'); await p.waitForFunction(() => walk.ctx.parts.hud.picture); await nap(250); await shot('3-map');
    const s0 = await p.evaluate(() => walk.ctx.parts.hud.panel.view.view.s), c = await onMap(0, 0); await p.mouse.move(...c); await p.mouse.wheel(0, -240); await nap(80); const v1 = await p.evaluate(() => ({ ...walk.ctx.parts.hud.panel.view.view })); assert.ok(v1.s > s0 * 1.3); await p.mouse.down(); await p.mouse.move(c[0] + 60, c[1] + 30, { steps: 4 }); await p.mouse.up(); await nap(60); assert.ok(await p.evaluate(() => walk.ctx.parts.hud.panel.view.view.cx) < v1.cx, 'dragged'); await key('0'); await nap(60);
    await p.mouse.click(...await onMap(steel.x, steel.y)); assert.ok((await text('.card')).includes(steel.name)); await press('Walk there'); assert.equal(await state('panel'), null); await p.waitForFunction(() => walk.ctx.parts.hud.trip?.plan, null, { timeout: 30000 }); assert.match(await text('.toast'), /on foot, says the planner/); console.log('  ', await text('.toast'));
  });
  await step('the trip is recorded along the planner\'s way and ends there', async () => {
    const r = await p.evaluate(() => { const h = walk.ctx.parts.hud, s = walk.state, line = h.trip.line; walk.stop(); let n = 0; for (const [x, y] of line) { const d0 = { x: s.x, y: s.y }, d = Math.hypot(x - d0.x, y - d0.y), k = Math.max(1, Math.ceil(d / 0.6)); for (let i = 1; i <= k && h.trip; i++, n++) { s.x = d0.x + (x - d0.x) * i / k; s.y = d0.y + (y - d0.y) * i / k; s.speed = 4.5; s.moving = true; s.dt = d / k / 4.5; s.t += s.dt; h.update(s); } } walk.body?.put(s.x, s.y); walk.start(); return { n, left: !!h.trip, log: h.keep.log.trips[0] }; });
    assert.equal(r.left, false); assert.equal(r.log.end, 'arrived'); assert.ok(Math.abs(r.log.m / r.log.plan.m - 1) < 0.06, `${r.log.m} m against ${r.log.plan.m}`); assert.ok(Math.abs(r.log.s / r.log.plan.walk_s - 1) < 0.06); assert.match(await text('.toast'), /The planner said/); console.log('  ', await text('.toast'));
  });
  await step('L: the log, a new trip from the list, the small line, giving up', async () => {
    await key('l'); assert.equal(await state('panel'), 'trips'); const t = await text('.card'); assert.ok(t.includes(`to ${steel.name}`)); assert.match(t, /You\s+[\d.]+ k?m/); assert.match(t, /Planner\s+[\d.]+ k?m/); await p.check('.aaw input[type=checkbox]'); await p.locator('.aaw .places button').nth(3).click(); await nap(400); assert.equal(await state('panel'), null); assert.match(await text('.way'), /· [\d.]+ k?m · \d+° (north|south|east|west)/);
    await key('l'); await nap(300); await shot('4-trips'); await key('Escape');
    await p.waitForFunction(() => walk.ctx.parts.hud.trip.plan, null, { timeout: 30000 }); await key('m'); await nap(250); await shot('4b-map-trip'); assert.match(await text('.card'), /On the way to/); await key('l'); await p.locator('.aaw .log button').first().click(); await nap(150); assert.equal(await state('panel'), 'map'); assert.match(await text('.card'), /You: [\d.]+ k?m/); await key('Escape'); await key('l'); await p.evaluate(() => { const { state: s, ctx } = walk; walk.stop(); s.panel = null; for (let i = 0; i < 120; i++) { s.x -= 0.4; s.speed = 4.5; s.dt = 0.4 / 4.5; s.t += s.dt; ctx.parts.hud.update(s); } walk.body?.put(s.x, s.y); s.panel = 'trips'; walk.start(); }); await press('Give up'); await p.locator('.aaw input[type=checkbox]').uncheck(); await key('Escape'); await nap(300); assert.equal(await text('.way'), null); const l = (await saved('walk-log')).trips; assert.equal(l.length, 2); assert.equal(l[0].end, 'given up'); assert.ok(Math.abs(l[0].m - 48) < 6, `${l[0].m}`);
  });
  await step('"Go there now" jumps', async () => { await key('m'); await nap(150); const s = await site('refinery'); await p.mouse.click(...await onMap(s.x, s.y)); await press('Go there now'); await nap(120); const q = await place(); assert.ok(Math.hypot(q.x - s.x, q.y - s.y) < 60); assert.ok((await text('.readout')).includes(await p.evaluate(() => walk.state.kind.name)), 'the new country at once'); });
  const before = await place(); await p.setViewportSize({ width: 1440, height: 900 });
  await step('G: set down somewhere, nothing gives it away, the bare map, a guess, another, and back', async () => {
    await key('g'); await nap(400); const q = await place(); assert.ok(Math.hypot(q.x - before.x, q.y - before.y) > 30); let t = await text('.readout'); assert.ok(t.includes('Where am I?')); assert.ok(!t.includes('°C')); assert.ok(!t.includes(await p.evaluate(() => walk.state.kind.name))); assert.equal(await state('panel'), null);
    await key('l'); assert.equal(await p.locator('.aaw .places').count(), 0); await key('l'); await key('g'); assert.equal(await state('panel'), 'guess'); await nap(200); await shot('5-bare'); await key('g'); assert.equal(await state('panel'), null); await key('m'); assert.equal(await state('panel'), 'guess'); await nap(100);
    await p.mouse.click(...await onMap(-1000, 500)); await nap(150); t = await text('.card'); assert.match(t, /k?m off/); assert.match(t, /Median error/); await shot('6-guess'); const g = (await saved('walk-log')).guesses; assert.equal(g.length, 1); assert.ok(Math.abs(g[0].m - Math.hypot(q.x + 1000, q.y - 500)) < 25, `${g[0].m}`);
    await press('Another'); await nap(300); assert.ok((await text('.readout')).includes('Where am I?')); await key('m'); await p.focus('.aaw canvas'); await key('ArrowUp'); await key('ArrowUp'); await key('Enter'); await nap(100); assert.equal((await saved('walk-log')).guesses.length, 2, 'with the keys alone'); await press('Back to where I was'); await nap(400); const r = await place(); assert.ok(Math.hypot(r.x - before.x, r.y - before.y) < 3, 'back'); assert.ok((await text('.readout')).includes('°C'));
  });
  await step('a reload brings the place, the look, the hour and the results back, without the keys', async () => {
    await p.evaluate(() => { walk.state.rate = 0; walk.setHour(16.5); walk.teleport(walk.state.x + 40, walk.state.y, 222, -5); }); await nap(300); const was = await place(); await open(); const now = await place(); assert.ok(Math.hypot(now.x - was.x, now.y - was.y) < 1, `${JSON.stringify(was)} ${JSON.stringify(now)}`); assert.ok(Math.abs(now.yaw - 222) < 1); assert.ok(Math.abs(now.hour - 16.5) < 0.1, `${now.hour}`); assert.equal(await state('panel'), null, 'no keys');
    const l = await hud('keep'); assert.equal(l.log.trips.length, 2); assert.equal(l.log.guesses.length, 2); await key('m'); await p.waitForFunction(() => walk.ctx.parts.hud.picture); await nap(250); await shot('7-map-1440'); await key('Escape');
  });
  await step('a trip goes on after a reload', async () => {
    await p.evaluate(() => { const s = walk.ctx.layout.sites.find((q) => q.id === 'steelworks'); walk.ctx.parts.hud.begin({ name: s.name, x: s.x, y: s.y }); }); await p.waitForFunction(() => walk.ctx.parts.hud.trip.plan, null, { timeout: 30000 }); await nap(200); await open(); const t = await p.evaluate(() => { const t = walk.ctx.parts.hud.trip; return t && { to: t.to.name, jumps: t.jumps, plan: !!t.plan }; }); assert.deepEqual(t, { to: steel.name, jumps: 0, plan: true }); await key('l'); await press('Give up'); await key('l');
  });
  await step('a round in the middle of a trip: going back leaves no mark, staying is a jump; a reload in a round brings you back', async () => {
    const trip = () => p.evaluate(() => { const t = walk.ctx.parts.hud.trip; return t && { jumps: t.jumps, m: Math.round(t.m), s: Math.round(t.s) }; }), a = await place(); await p.evaluate(() => { const s = walk.ctx.layout.sites.find((q) => q.id === 'station'); walk.ctx.parts.hud.begin({ name: s.name, x: s.x, y: s.y }); }); await nap(300); const t0 = await trip();
    await key('g'); await nap(300); await key('g'); await press('Back to where I was'); await nap(300); let q = await place(); assert.ok(Math.hypot(q.x - a.x, q.y - a.y) < 1); assert.deepEqual([(await trip()).jumps, (await trip()).m], [0, t0.m]);
    await key('g'); await nap(300); q = await place(); await open(); let r = await place(); assert.ok(Math.hypot(r.x - a.x, r.y - a.y) < 1, 'a reload ends the round'); assert.ok((await text('.readout')).includes('°C')); assert.equal((await trip()).jumps, 0);
    await key('g'); await nap(300); await key('m'); await nap(100); await p.mouse.click(...await onMap(0, 0)); await press('Stay here'); await nap(300); r = await place(); assert.ok(Math.hypot(r.x - a.x, r.y - a.y) > 30); assert.equal((await trip()).jumps, 1); await key('l'); await press('Give up'); await key('l');
  });
  await step('Tab stays inside a panel', async () => { await key('l'); const n = await p.locator('.aaw .card button, .aaw .card input').count(); for (let i = 0; i < n + 3; i++) { await key('Tab'); assert.ok(await p.evaluate(() => !!document.activeElement.closest('.aaw .card'))); } await key('Escape'); assert.equal(await state('panel'), null); });
  await step('paused shows, and saves', async () => { await p.evaluate(() => walk.pause(true)); assert.equal(await text('.still'), 'Paused'); await p.evaluate(() => walk.pause(false)); assert.equal(await text('.still'), null); });
  await step('one frame of it costs next to nothing', async () => {
    const r = await p.evaluate(() => { const h = walk.ctx.parts.hud, s = walk.state; walk.stop(); h.reachable(0, 0); const run = (n) => { let top = 0; const t0 = performance.now(); for (let i = 0; i < n; i++) { const a = performance.now(); s.dt = 1 / 60; s.t += s.dt; s.x += 0.13; h.update(s); top = Math.max(top, performance.now() - a); } return [(performance.now() - t0) / n, top]; }; run(300); const out = run(3000); s.x -= 0.13 * 3300; walk.start(); return out; });
    console.log(`   ${r[0].toFixed(4)} ms a frame, the longest ${r[1].toFixed(2)} ms`); assert.ok(r[0] < 0.1 && r[1] < 2);
  });
  await step('the map without a cover, and from a picture handed over', async () => {
    const r = await p.evaluate(async () => { const { worldPicture } = await import('../src/walk/mapview.js'), { land, cover } = walk.ctx, t0 = performance.now(), a = await worldPicture({ land, cover: null }), t1 = performance.now(), own = await worldPicture({ land, cover }), t2 = performance.now(), b = await worldPicture({ land, cover, mapImage: async () => createImageBitmap(a) }), c = await worldPicture({ land, cover, mapImage: () => { throw new Error('test'); } }); return { a: a.width, own: own.width, b: b.width, c: c.width, plain_ms: Math.round(t1 - t0), own_ms: Math.round(t2 - t1) }; }); console.log('  ', JSON.stringify(r)); assert.deepEqual([r.a, r.b], [252, 252]); assert.equal(r.own, r.c);
  });
  await step('the planner\'s own style sheet beside it changes nothing that shows', async () => {
    await nap(1500);                                                  // an earlier step put the player somewhere else and back: the country's name follows 0.9 s later
    const sizes = () => p.evaluate(() => [...document.querySelectorAll('.aaw .card, .aaw .card button, .aaw .card p, .aaw .card li, .aaw .readout, .aaw .card input')].map((n) => { const r = n.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }).join(' ')); const seen = [];
    for (const k of ['l', 't', 'h', 'm']) { await key(k); await nap(120); seen.push(await sizes()); await key('Escape'); } await p.evaluate(() => new Promise((f) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '../style.css'; l.onload = f; document.head.prepend(l); })); await p.addStyleTag({ content: 'body{display:block}' }); await nap(200); for (const [i, k] of ['l', 't', 'h', 'm'].entries()) { await key(k); await nap(120); const s = await sizes(); if (k === 'l') await shot('8-with-style'); const a = s.split(' '), b = seen[i].split(' '), diff = a.map((q, j) => q === b[j] ? null : `${j}: ${b[j]} to ${q}`).filter(Boolean); assert.ok(!diff.length, `${k}: ${diff.slice(0, 6).join('; ')}`); await key('Escape'); }
  });
  await step('broken saves are survived', async () => {
    await p.evaluate(() => { walk.stop(); walk.ctx.parts.hud.dispose(); if (document.querySelector('.aaw')) throw new Error('something is left on the page'); localStorage.setItem('gamedump:above-ambient:walk', '{"map":"f","x":1e9,"hour":"late"'); localStorage.setItem('gamedump:above-ambient:walk-log', '{"trips":[1,{"from":null}],"guesses":{"a":1},"trail":[]}'); }); await open(); assert.equal(await state('panel'), 'keys'); await key('Escape'); const q = await place(), s = await p.evaluate(() => walk.ctx.layout.start); assert.ok(Math.hypot(q.x - s.x, q.y - s.y) < 1); await key('l'); assert.match(await text('.card'), /No trips yet/); await key('l');
  });
  await step('no errors on the page', async () => { assert.ok(!errors.length, errors.join(' | ')); });
} finally { await b?.close(); drop(); }
console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);

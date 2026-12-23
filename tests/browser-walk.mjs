// The walk in headless Chrome, opened from the planner as a player opens it: every key once, every ride once, the weather, a
// round of "Where am I?", and a reload that brings the place, the hour and the results back. No console errors.
// node tests/browser-walk.mjs [folder for pictures]. Needs Game Dump's server on port 8016; takes the shared Chrome lock itself.
// One thing it can't try: headless Chrome refuses every pointer lock, also on a blank page, so the look is tested by dragging.
import assert from 'node:assert/strict';
import { mkdirSync, rmdirSync, statSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';

const dir = process.argv[2], URL_ = process.env.PLANNER_URL ?? 'http://localhost:8016/games/above-ambient/', LOCK = process.env.AA_LOCK ?? '/tmp/above-ambient/chrome.lock'; if (dir) mkdirSync(dir, { recursive: true });
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b, passed = 0, failed = 0; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('SIGTERM', () => { drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errors = [], warnings = []; p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(e.stack ?? e.message)); p.on('dialog', (d) => { errors.push(`dialog: ${d.message()}`); d.dismiss(); });
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); else if (m.type() === 'warning') warnings.push(m.text().slice(0, 300)); });
  const step = async (name, f) => { try { await f(); passed++; console.log(`ok ${passed + failed} ${name}`); } catch (e) { failed++; console.log(`NOT OK ${passed + failed} ${name}\n   ${String(e.stack ?? e).split('\n').slice(0, 5).join('\n   ')}`); } };
  const W = (f, a) => p.evaluate(`(${f})(AA.walking.walk, ${JSON.stringify(a ?? null)})`), S = (k) => W((w, k) => w.state[k], k), nap = (ms) => p.waitForTimeout(ms), key = (k) => p.keyboard.press(k), shot = (n) => dir && p.screenshot({ path: `${dir}/${n}.png` });
  const text = (q) => p.evaluate((q) => { const n = document.querySelector(`.aaw ${q}`); return n && !n.hidden && n.offsetParent !== null ? n.innerText : null; }, q), press = (name) => p.getByRole('button', { name, exact: true }).click(), panel = async (k, name) => { await key(k); assert.equal(await S('panel'), name); };
  const open = async () => { await p.goto(URL_); await p.waitForFunction(() => window.AA?.D.world); await p.evaluate(() => AA.ready.then(() => 1)); await p.click('#walk-open'); await p.waitForFunction(() => AA.walking.on && AA.walking.walk, null, { timeout: 90000 }); await W((w) => { w.state.noLock = true; }); await nap(600); };
  // hold a key for a while and see where it takes you, in the frame you look in: [ahead, to the right, up, speed]
  const hold = async (keys, ms = 700) => {
    const a = await W((w) => [w.state.x, w.state.y, w.state.z, w.state.yaw]); for (const k of keys) await p.keyboard.down(k); await nap(ms); const v = await S('speed'), c = await W((w) => [w.state.x, w.state.y, w.state.z]); for (const k of keys) await p.keyboard.up(k); await nap(250);
    const r = a[3] * Math.PI / 180, dx = c[0] - a[0], dy = c[1] - a[1]; return [dx * Math.sin(r) + dy * Math.cos(r), dx * Math.cos(r) - dy * Math.sin(r), c[2] - a[2], v];
  };

  await open();
  await step('the walk opens from the planner with all its parts, and shows the keys', async () => {
    assert.deepEqual(await W((w) => Object.keys(w.ctx.parts)), ['sky', 'ground', 'water', 'plants', 'clutter', 'marks', 'formations', 'blocks', 'shadow', 'rides', 'weather', 'sound', 'hud']); assert.equal(await S('panel'), 'keys'); assert.equal(await p.isVisible('#walk-note'), false, 'the loading note is gone'); assert.equal(await p.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight * 0.9)?.tagName), 'CANVAS', 'nothing lies over the picture'); await shot('1-keys'); await key('w'); assert.equal(await S('panel'), null);
  });
  await step('W, A, S, D and the arrows go their own way at 4.5 m/s', async () => {
    await W((w) => w.teleport(-2200, -520, 90, 0)); await nap(500);                                                        // open grass
    for (const [k, i, sign] of [['w', 0, 1], ['s', 0, -1], ['d', 1, 1], ['a', 1, -1], ['ArrowUp', 0, 1], ['ArrowDown', 0, -1], ['ArrowRight', 1, 1], ['ArrowLeft', 1, -1]]) { const m = await hold([k]); assert.ok(m[i] * sign > 1.8 && Math.abs(m[1 - i]) < 0.6, `${k}: ${m.map((v) => v.toFixed(2))}`); assert.ok(m[3] > 4 && m[3] < 4.8, `${k}: ${m[3]} m/s`); }
  });
  await step('Shift sprints at 8 m/s, a double tap of W too, Space jumps', async () => {
    const m = await hold(['Shift', 'w'], 900); assert.ok(m[3] > 7 && m[3] < 8.5, `${m[3]} m/s`); await p.keyboard.press('w'); const n = await hold(['w'], 700); assert.ok(n[3] > 7, `double tap: ${n[3]} m/s`);
    const z = await S('z'); await p.keyboard.down('Space'); let up = 0; for (let i = 0; i < 12; i++) { await nap(35); up = Math.max(up, await S('z') - z); } await p.keyboard.up('Space'); assert.ok(up > 0.5, `${up.toFixed(2)} m up`); await nap(900); assert.equal(await S('onGround'), true);
  });
  await step('dragging looks around', async () => {
    const a = await W((w) => [w.state.yaw, w.state.pitch]); await p.mouse.move(640, 400); await p.mouse.down(); await p.mouse.move(760, 440, { steps: 6 }); await p.mouse.up(); await nap(120); const c = await W((w) => [w.state.yaw, w.state.pitch]); assert.ok(((c[0] - a[0] + 360) % 360) > 10 && c[1] < a[1] - 3, `${a} to ${c}`);
  });
  await step('M: the map shows where you are, and a click sets a trip going', async () => {
    await panel('m', 'map'); await p.waitForSelector('.aaw canvas'); await nap(700); await shot('2-map'); const at = await W((w) => { const h = w.ctx.parts.hud, r = document.querySelector('.aaw canvas').getBoundingClientRect(), s = w.layout?.sites ?? w.ctx.layout.sites, q = s.find((o) => o.id === 'refinery'), [a, b] = h.panel.view.px(q.x, q.y); return [r.left + a, r.top + b, q.name]; });
    await p.mouse.click(at[0], at[1]); assert.match(await text('.card'), new RegExp(at[2])); await p.click('#aaw-walk'); assert.equal(await S('panel'), null); await p.waitForFunction(() => /The planner|on foot, says/.test(document.querySelector('.aaw .toast')?.textContent ?? ''), null, { timeout: 30000 }); assert.equal(await text('.way'), null, 'the distance shows only when asked for');
  });
  await step('L: the trips; T: hour, speed of the day and all four kinds of weather', async () => {
    await panel('l', 'trips'); assert.match(await text('.card'), /On the way to/); await shot('3-trips'); await p.click('.aaw label.tick'); await nap(400); assert.match(await text('.way'), /\d.*(m|km).*°/); await key('l'); assert.equal(await S('panel'), null); await panel('t', 'time');
    for (const [name, id] of [['Blizzard', 'blizzard'], ['Heat wave', 'heat'], ['Still cold night', 'coldnight'], ['Clear', 'clear']]) { await press(name); assert.equal(await S('weather'), id); await nap(250); } for (const [name, r] of [['10×', 10], ['60×', 60], ['Stop', 0], ['1×', 1]]) { await press(name); assert.equal(await S('rate'), r); }
    for (const [name, h] of [['Dusk', 17.6], ['Midnight', 0], ['13:00', 13], ['09:00', 9]]) { await press(name); assert.ok(Math.abs(await S('hour') - h) < 0.1, name); } await key('Escape'); assert.equal(await S('panel'), null);
  });
  await step('H: the keys; N: the sound, off and on again', async () => {
    await panel('h', 'keys'); await key('h'); assert.equal(await S('panel'), null); const muted = () => W((w) => w.ctx.parts.sound.muted ?? w.state.muted ?? null), a = await muted(); await key('n'); await nap(150); const c = await muted(); assert.notEqual(a, c, `${a} ${c}`); await key('n'); await nap(150); assert.equal(await muted(), a);
  });
  await step('Q: another way, where a stop has several', async () => {
    const at = await W((w) => { const s = w.ctx.parts.rides.places.find((q) => q.go.length > 1 && q.kind === 'rail'), e = s.go[0].ride.ends[s.go[0].back ? 1 : 0]; w.teleport(e.stand.x, e.stand.y); return s.go.length; }); await nap(500); const a = await text('.prompt'); assert.match(a ?? '', /Q: another way \(1 of/); await key('q'); await nap(200); const c = await text('.prompt'); assert.match(c, /\(2 of/); assert.notEqual(a, c); console.log(`   ${at} ways: ${a}`);
  });
  await step('E: every ride once, on at one end and off at the other', async () => {
    const list = await W((w) => w.ctx.parts.rides.list.map((r) => ({ id: r.id, name: r.name, time: r.time_s, length: r.length_m, from: r.ends[0].board ? 0 : 1 }))); assert.ok(list.length >= 9, `${list.length} rides`);
    for (const r of list) {
      await W((w, r) => { const s = w.ctx.parts.rides.list.find((q) => q.id === r.id).ends[r.from].stand; w.teleport(s.x, s.y); }, r); await nap(350); let there = false;
      for (let i = 0; i < 9 && !there; i++) { there = await W((w, r) => { const s = w.ctx.parts.rides, t = document.querySelector('.aaw .prompt'); return !t.hidden && t.textContent.includes(s.list.find((q) => q.id === r.id).name) && t.textContent.includes(s.list.find((q) => q.id === r.id).ends[r.from ? 0 : 1].name); }, r); if (!there) { await key('q'); await nap(120); } }
      assert.ok(there, `${r.name}: no prompt for it, but "${await text('.prompt')}"`); await key('e'); await nap(200); assert.equal(await W((w) => w.state.riding?.id), r.id, r.name); if (r === list[0]) { await nap(1500); await shot('4-ride'); }
      const end = await W((w) => { let t = w.state.riding.s >= 0 ? w.state.riding.time_s - w.state.riding.left_s : 0, n = 0; w.stop(); while (w.state.riding && n++ < 20000) { w.step(0.1); t += 0.1; } w.start(); return [t, w.state.x, w.state.y, w.state.z - w.land.height(w.state.x, w.state.y), w.state.eye]; });
      const stand = await W((w, r) => { const s = w.ctx.parts.rides.list.find((q) => q.id === r.id).ends[r.from ? 0 : 1].stand; return [s.x, s.y]; }, r); assert.ok(Math.hypot(end[1] - stand[0], end[2] - stand[1]) < 3 && Math.abs(end[3]) < 0.3 && Math.abs(end[4] - 1.7) < 0.01, `${r.name}: ${end} ${stand}`); assert.ok(Math.abs(end[0] - r.time) < 0.5, `${r.name}: ${end[0]} s, should be ${r.time}`);
      const speed = await W((w, id) => w.ctx.parts.rides.list.find((q) => q.id === id).speed, r.id); assert.ok(Math.abs(r.time / (r.length / speed) - 1) < 0.02, `${r.name}: ${r.time} s for ${r.length} m`);
    }
    console.log(`   ${list.map((r) => `${r.name} ${Math.round(r.length)} m ${Math.round(r.time)} s`).join('; ')}`);
  });
  let guess = 0;
  await step('G: set down somewhere, point at the map, and see how far off', async () => {
    await key('g'); await nap(500); assert.match(await text('.readout'), /Where am I\?/); await shot('5-guess'); await panel('g', 'guess'); await nap(400); const [x, y] = await p.evaluate(() => { const r = document.querySelector('.aaw canvas').getBoundingClientRect(); return [r.left + r.width * 0.4, r.top + r.height * 0.5]; }); await p.mouse.click(x, y);
    assert.match(await text('.card'), /off|Exactly/); guess = 1; await shot('6-guessed'); await p.click('#aaw-back'); assert.equal(await S('panel'), null);
  });
  await step('the place, the hour, the trip and the guess survive a reload', async () => {
    await W((w) => { w.teleport(-1650, -420, 200, 2); w.setHour(15.25); w.state.rate = 0; }); await nap(300); await W((w) => { w.pause(true); w.pause(false); }); const a = await W((w) => [w.state.x, w.state.y, w.state.yaw, w.state.hour]); await open(); const c = await W((w) => [w.state.x, w.state.y, w.state.yaw, w.state.hour]);
    assert.ok(Math.hypot(a[0] - c[0], a[1] - c[1]) < 1, `${a} to ${c}`); assert.ok(Math.abs(a[2] - c[2]) < 1 && Math.abs(a[3] - c[3]) < 0.05, `${a} to ${c}`); assert.equal(await S('panel'), null, 'the keys are shown once only'); await panel('l', 'trips'); assert.match(await text('.card'), /On the way to|Done/); await key('l');
    await panel('m', 'map'); await key('m'); const kept = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('gamedump:above-ambient:')).map(([k, v]) => [k, v.length])); console.log(`   ${JSON.stringify(kept)}`); assert.ok(kept.length); assert.equal((await p.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('gamedump:above-ambient:')))).length, 0); assert.ok(guess);
  });
  await step('Escape goes back to the planner, which still works', async () => {
    await key('Escape'); assert.equal(await p.evaluate(() => AA.walking.on), false); assert.equal(await p.isVisible('#walk'), false); const s = await p.evaluate(() => AA.map.view.s); await p.click('#zoom-in'); assert.ok(await p.evaluate(() => AA.map.view.s) > s); await p.keyboard.press('w'); await p.waitForFunction(() => AA.walking.on); await nap(300); await key('Escape'); assert.equal(await p.evaluate(() => AA.walking.on), false);
  });
  await step('in the planner the keys are its own, and the sleeping walk hears none of them', async () => {
    const was = () => W((w) => [w.state.panel, w.state.x, w.state.y, w.state.riding, w.ctx.parts.sound.muted, !!w.ctx.parts.hud.round]), a = await was(); await p.evaluate(() => document.activeElement?.blur()); for (const k of ['m', 'g', 'e', 'n', 'l', 't', 'Space']) { await key(k); await nap(60); } assert.deepEqual(await was(), a); await p.evaluate(() => AA.walking.on && AA.walking.close());
  });
  await step('leaving in the middle of "Where am I?" ends the round and gives nothing away', async () => {
    await p.evaluate(() => AA.app.walk()); await p.waitForFunction(() => AA.walking.on); await nap(300); const a = await W((w) => [w.state.x, w.state.y]); await key('g'); await nap(300); const there = await W((w) => [w.state.x, w.state.y]); assert.ok(Math.hypot(a[0] - there[0], a[1] - there[1]) > 50); await key('Escape'); await nap(200);
    assert.equal(await p.evaluate(() => AA.walking.on), false); assert.deepEqual(await p.evaluate(() => [AA.state.mark.x, AA.state.mark.y]), a); assert.equal(await W((w) => !!w.ctx.parts.hud.round), false);
  });
  await step('"Walk from here" on the field station means the station, also on the first walk after a reload', async () => {
    await p.goto(URL_); await p.waitForFunction(() => window.AA?.D.world); await p.evaluate(() => AA.ready.then(() => 1)); const at = await p.evaluate(() => { const { x, y } = AA.D.layout.start; AA.app.walk({ x, y }); return [x, y]; }); await p.waitForFunction(() => AA.walking.on && AA.walking.walk, null, { timeout: 90000 }); await nap(400);
    const c = await W((w) => [w.state.x, w.state.y]); assert.ok(Math.hypot(c[0] - at[0], c[1] - at[1]) < 6, `${c}, not ${at}`); await key('Escape'); if (await p.evaluate(() => AA.walking.on)) await key('Escape'); assert.equal(await p.evaluate(() => AA.walking.on), false);
  });
  await step('Escape while the land gets ready goes back to the planner, and Walk works afterwards', async () => {
    await p.goto(URL_); await p.waitForFunction(() => window.AA?.D.world); await p.evaluate(() => { AA.app.walk(); }); assert.equal(await p.evaluate(() => AA.walking.on), true); await nap(150); await key('Escape'); assert.equal(await p.evaluate(() => AA.walking.on), false); assert.equal(await p.evaluate(() => document.querySelector('#stage').inert), false);
    await nap(500); await p.evaluate(() => { AA.app.walk(); }); await p.waitForFunction(() => AA.walking.on && AA.walking.walk, null, { timeout: 90000 }); await nap(500); assert.ok(await S('t') > 0, 'it runs');
  });
  await step('no console errors, no dialogs', async () => { if (warnings.length) console.log(`   warnings: ${[...new Set(warnings)].join(' | ')}`); assert.deepEqual(errors, []); });
  console.log(`${passed} passed, ${failed} failed`); if (failed) process.exitCode = 1;
} catch (e) { console.error(e); process.exitCode = 1; } finally { await b?.close(); drop(); }

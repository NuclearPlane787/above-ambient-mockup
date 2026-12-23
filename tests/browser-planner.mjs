// The planner in headless Chrome, from Game Dump's server: every layer and tool once, an edit and its undo, a named
// save and the working copy over a reload. node tests/browser-planner.mjs [folder for screenshots]
// One Chrome at a time: hold the shared lock around it. PLANNER_URL picks another address.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';
import { MAP_VERSION } from '../src/constants.js';

const URL_ = process.env.PLANNER_URL ?? 'http://localhost:8016/games/above-ambient/', dir = process.argv[2];
if (dir) mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--use-angle=metal'] });
let passed = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), errors = [];
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => { errors.push(`dialog: ${d.message()}`); d.dismiss(); });
  page.setDefaultTimeout(60000);
  const step = async (name, f) => { await f(); passed++; console.log(`ok ${passed} ${name}`); };
  const ready = () => page.evaluate(() => AA.ready.then(() => 1));
  const open = async (q = '') => { await page.goto(URL_ + q); await page.waitForFunction(() => window.AA?.D.world); await ready(); };
  const shot = (n) => dir && page.screenshot({ path: `${dir}/${n}.png` });
  const at = (x, y) => page.evaluate(([x, y]) => { const v = AA.map.view, b = document.getElementById('map').getBoundingClientRect(); return [b.left + ((x - v.cx) * v.s + v.w / 2) / v.k, b.top + (v.h / 2 - (y - v.cy) * v.s) / v.k]; }, [x, y]);
  const drag = async (from, to) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 }); await page.mouse.move(...to, { steps: 4 }); await page.mouse.up(); };
  const site = (id) => page.evaluate((id) => { const s = AA.D.layout.sites.find((q) => q.id === id); return [s.x, s.y]; }, id);
  const view = () => page.evaluate(() => ({ ...AA.map.view })), settle = () => page.waitForTimeout(350);

  await step('opens with the full world and all sixteen checks, all passing', async () => {
    await open(); const r = await page.evaluate(() => ({ step: AA.D.world.step, checks: AA.checks.checks.map((c) => c.id), ok: AA.checks.checks.filter((c) => !c.ok).map((c) => c.id) }));
    assert.equal(r.step, 4); assert.equal(await page.evaluate(() => AA.state.layoutId), await page.evaluate(() => AA.app.index.find((l) => l.chosen).id)); assert.deepEqual(r.checks, ['reach', 'order', 'flat', 'rail', 'sink', 'airfield', 'early', 'deposits', 'rivers', 'places', 'empty', 'hub', 'choice', 'sinks', 'borders', 'pinpoint']); assert.deepEqual(r.ok, []); await shot('1-open');
  });
  await step('every layer switches, both ways, from the panel', async () => {
    for (const id of await page.evaluate(() => Object.keys(AA.state.layers))) {
      const was = await page.isChecked(`#layer-${id}`); await page.click(`#layer-${id}`); await page.waitForTimeout(60);
      assert.equal(await page.evaluate((id) => AA.state.layers[id], id), !was, id);
      if (id === 'wind') { await page.click('#wind-moving'); await page.waitForTimeout(200); await page.click('#wind-moving'); }
      if (['wind', 'temperature', 'slope', 'geology', 'biomes', 'marks'].includes(id)) await shot(`2-${id}`);
      await page.click(`#layer-${id}`);
    }
  });
  await step('hour and era sliders', async () => {
    await page.focus('#hour'); await page.keyboard.press('Home'); assert.equal(await page.evaluate(() => AA.state.hour), 0);
    await page.focus('#era'); await page.keyboard.press('Home'); assert.equal(await page.evaluate(() => AA.state.era), 1);
    await page.waitForFunction(() => /In use/.test(document.getElementById('left').textContent)); await shot('3-era-1'); await page.keyboard.press('End');
  });
  await step('trackpad and keyboard: pan, pinch, fit', async () => {
    const b = await page.locator('#map').boundingBox(), v0 = await view(); await page.mouse.move(b.x + 300, b.y + 300);
    await page.keyboard.down('Control'); await page.mouse.wheel(0, -60); await page.keyboard.up('Control'); const v1 = await view(); assert.ok(v1.s > v0.s * 1.5);
    await page.mouse.wheel(40, 30); const v2 = await view(); assert.ok(v2.cx > v1.cx && v2.cy < v1.cy);
    await page.focus('#map'); await page.keyboard.press('ArrowLeft'); assert.ok((await view()).cx < v2.cx);
    await page.keyboard.press('+'); await page.keyboard.press('-'); await page.keyboard.press('0'); assert.ok(Math.abs((await view()).s - v0.s) < 1e-9);
  });
  await step('readout under the pointer', async () => { await page.mouse.move(...await at(...await site('refinery'))); const t = await page.textContent('#readout'); assert.match(t, /Height [−\d]+ m/); assert.match(t, /°C at/); assert.ok(await page.evaluate((t) => [...document.querySelectorAll('#legend span')].some((q) => t.includes(q.textContent)), t), 'the kind of country, as in the legend'); });
  await step('a check item pans to its place and marks it', async () => {
    await page.click('[data-check=flat] summary'); await page.click('[data-check=flat] .item >> nth=1'); await settle();
    const r = await page.evaluate(() => [AA.state.mark.x, AA.state.mark.y, AA.map.view.cx, AA.map.view.cy]); assert.ok(Math.abs(r[0] - r[2]) < 1 && Math.abs(r[1] - r[3]) < 1); await shot('4-check'); await page.click('#zoom-fit');
  });
  await step('distance tool', async () => {
    await page.click('#tool-measure'); await page.mouse.click(...await at(...await site('station'))); await page.mouse.click(...await at(...await site('steelworks')));
    await page.waitForSelector('#distances'); assert.equal(await page.locator('#distances tr').count(), 7); assert.ok(await page.evaluate(() => AA.state.measure.line?.length > 1)); await shot('5-distance');
  });
  await step('sight from the field station: ground and landmarks', async () => {
    await page.click('#layer-sight'); await page.waitForFunction(() => AA.D.sight?.img); const r = await page.evaluate(() => [AA.D.sight.share, AA.D.sight.landmarks.length, AA.D.layout.regions.length]); assert.ok(r[0] > 0.005 && r[0] < 0.9); assert.equal(r[1], r[2]); await page.waitForTimeout(100); await shot('5b-sight'); await page.click('#layer-sight');
  });
  await step('cross-section: a drawn line, then a railway with its track; hovering marks the map', async () => {
    await page.click('#tool-section'); await page.mouse.click(...await at(-2900, 1200)); await page.mouse.click(...await at(-500, 600)); await page.mouse.dblclick(...await at(1500, -300));
    const d = await page.evaluate(() => { const s = AA.section.st; return [s.done, s.pts.length, s.data.length_m, s.data.parts.length, !!s.data.z]; }); assert.equal(d[0], true); assert.equal(d[1], 3); assert.ok(d[2] > 4000 && d[3] > 1 && !d[4]); await shot('5c-section');
    const rail = await page.evaluate(() => AA.D.world.geometry.routes.find((r) => r.kind === 'rail').id); await page.selectOption('#section-route', rail);
    const q = await page.evaluate(() => { const s = AA.section.st.data; return [s.z.length === s.s.length, Math.max(...s.parts.map((p) => Math.abs(p.grade)))]; }); assert.ok(q[0] && q[1] < 0.03, `${q}`);
    const b = await page.locator('#section-canvas').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + 60); assert.match(await page.textContent('#section-probe'), /ground .* track /); assert.ok(await page.evaluate(() => AA.section.st.probe?.length === 2)); await shot('5d-railway');
    await page.keyboard.press('Escape'); await page.click('#tool-pan'); assert.equal(await page.isVisible('#section'), false);
  });
  const layoutText = () => page.evaluate(() => JSON.stringify(AA.D.layout));
  await step('drag a site, then undo and redo', async () => {
    const before = await layoutText(), [x, y] = await site('station'); await page.click('#tool-edit');
    await page.selectOption('#edit-kind', 'sites'); const p = await at(x, y); await drag(p, [p[0] + 30, p[1]]); const after = await layoutText(); assert.notEqual(after, before);
    assert.match(await page.textContent('#checks'), /approximate|updating/); await page.waitForSelector('#item [data-field=x]'); await shot('6-edit');
    await page.keyboard.press('Meta+z'); assert.equal(await layoutText(), before); await page.keyboard.press('Shift+Meta+z'); assert.equal(await layoutText(), after); await page.keyboard.press('Meta+z'); assert.equal(await layoutText(), before);
  });
  await step('drag a landmark; its region says whether the station sees it', async () => {
    const mark = () => page.evaluate(() => AA.D.layout.regions[1].landmark), m = await mark(), before = await layoutText(); await page.selectOption('#edit-kind', 'regions'); const p = await at(m.x, m.y); await drag(p, [p[0] + 25, p[1] - 15]);
    assert.ok((await mark()).x > m.x + 50 && (await mark()).y > m.y + 30); assert.match(await page.textContent('#landmark-sight'), /field station/); await page.keyboard.press('Delete'); assert.equal(await page.evaluate(() => AA.D.layout.regions.length), JSON.parse(before).regions.length);
    await ready(); await page.waitForFunction(() => /visible|hidden/.test(document.getElementById('landmark-sight').textContent)); await page.keyboard.press('Meta+z'); assert.equal(await layoutText(), before);
  });
  await step('brush: every mode, live at once, one undo a stroke, kept in the layout', async () => {
    await ready(); await page.click('#tool-brush'); const spot = [-1900, -1900], h = () => page.evaluate(([x, y]) => { const w = AA.D.world; return w.h[Math.round((4032 - y) / w.step) * w.n + Math.round((x + 4032) / w.step)]; }, spot), before = await layoutText(), h0 = await h();
    const stroke = async (mode) => { await page.click(`#brush-${mode}`); await page.mouse.move(...await at(...spot)); await page.mouse.down(); await page.waitForTimeout(500); const live = await h(); await page.mouse.move(...await at(spot[0] + 200, spot[1]), { steps: 4 }); await page.waitForTimeout(80); await page.mouse.up(); return live; };
    assert.ok(await stroke('raise') > h0 + 3, 'live'); const up = await h(), one = await layoutText(); assert.match(one, /"sculpt":\{"cell":32/); await shot('6b-brush'); await ready(); assert.equal(await page.evaluate(() => AA.D.world.step), 4); assert.ok(Math.abs(await h() - up) < 1, `drawn again by the generator: ${up} and ${await h()}`);
    assert.ok(await stroke('lower') < up - 3); await stroke('smooth'); await stroke('flatten'); for (let i = 0; i < 3; i++) await page.keyboard.press('Meta+z'); assert.equal(await layoutText(), one); await page.click('#brush-clear'); assert.equal(await layoutText(), before); await page.keyboard.press('Meta+z'); await page.keyboard.press('Meta+z'); assert.equal(await layoutText(), before); await ready(); assert.ok(Math.abs(await h() - h0) < 0.01); await page.click('#tool-edit');
  });
  await step('ridge: drag a point, insert one, delete it, change a number', async () => {
    await page.selectOption('#edit-kind', 'ridges'); await page.selectOption('#edit-item', '0'); await settle(); await page.click('#zoom-fit');
    const pts = () => page.evaluate(() => AA.D.layout.ridges[0].points), p0 = await pts(), n = p0.length;
    const i = p0.findIndex(([x, y], j) => j && Math.abs(x) < 3700 && Math.abs(y) < 3700), a = await at(...p0[i]); await drag(a, [a[0] + 20, a[1] + 12]); const p1 = await pts(); assert.ok(p1[i][0] > p0[i][0] + 50, 'moved'); assert.equal(p1[i][2], p0[i][2], 'height kept');
    const [q, r] = [p1[i - 1], p1[i]]; await page.mouse.dblclick(...await at((q[0] + r[0]) / 2, (q[1] + r[1]) / 2)); assert.equal((await pts()).length, n + 1);
    await page.keyboard.press('Delete'); assert.equal((await pts()).length, n);
    await page.fill('#item table input >> nth=2', '555'); await page.keyboard.press('Tab'); assert.equal((await pts())[0][2], 555);
  });
  await step('every kind can be added and deleted; a formation, whose shape is made in code, only taken away and brought back', async () => {
    for (const kind of await page.locator('#edit-kind option').evaluateAll((o) => o.map((q) => q.value).slice(1))) {
      await page.selectOption('#edit-kind', kind); const count = () => page.evaluate((k) => AA.D.layout[k].length, kind), n = await count();
      if (await page.locator('#add').isDisabled()) { assert.equal(kind, 'formations'); assert.match(await page.getAttribute('#add', 'title'), /made in code/); await page.selectOption('#edit-item', '0'); await page.focus('#map'); await page.keyboard.press('Delete'); assert.equal(await count(), n - 1); await page.keyboard.press('Meta+z'); assert.equal(await count(), n); continue; }
      await page.click('#add');
      const spots = [[-300, -300], [500, -200], [300, 500]]; for (const s of spots) { await page.mouse.click(...await at(...s)); if (!await page.evaluate(() => AA.app.editor.adding)) break; }
      if (await page.evaluate(() => AA.app.editor.adding)) await page.click('#add-done');
      assert.equal(await count(), n + 1, kind); assert.ok(await page.locator('#item').count(), kind); await page.focus('#map'); await page.evaluate(() => { delete AA.app.editor.sel.v; }); await page.keyboard.press('Delete'); assert.equal(await count(), n, kind);
    }
  });
  await step('a new feature can become every kind there is, each drawn at once, and one Undo goes back a kind', async () => {
    await page.selectOption('#edit-kind', 'features'); const n = await page.evaluate(() => AA.D.layout.features.length); await page.click('#add'); await page.mouse.click(...await at(-300, -300)); await ready();
    for (const kind of await page.locator('#item select[data-field=kind] option').evaluateAll((o) => o.map((q) => q.value))) {
      await page.selectOption('#item select[data-field=kind]', kind); await page.waitForTimeout(120); await ready(); const r = await page.evaluate((n) => ({ kind: AA.D.layout.features[n].kind, sound: AA.D.world.h.every(Number.isFinite), said: document.getElementById('status').textContent }), n); assert.equal(r.kind, kind); assert.ok(r.sound, kind); assert.doesNotMatch(r.said, /could not|undefined|not a/i, kind);
    }
    await page.focus('#map'); await page.keyboard.press('Meta+z'); assert.equal(await page.evaluate((n) => AA.D.layout.features[n].kind, n), 'fin'); await page.evaluate(() => { delete AA.app.editor.sel.v; }); await page.keyboard.press('Delete'); assert.equal(await page.evaluate(() => AA.D.layout.features.length), n); await ready();
  });
  await step('a working copy of an older map, one that can\'t be read and one of a map that is gone: each says so', async () => {
    const KEY = 'gamedump:above-ambient:autosave', put = (f) => page.evaluate(([k, f]) => { const s = JSON.parse(localStorage.getItem(k)), l = structuredClone(AA.D.layout); const v = (0, eval)(`(${f})`)({ base: 'f', name: null, layout: l, made: s.made }); addEventListener('pagehide', () => localStorage.setItem(k, JSON.stringify(v))); }, [KEY, f.toString()]), notice = () => page.evaluate(() => document.getElementById('notice')?.textContent ?? ''), kept = await page.evaluate((k) => localStorage.getItem(k), KEY);
    await put((v) => { v.made = '0.2.0'; return v; }); await open(); assert.ok((await notice()).includes(`older map, from before v${MAP_VERSION}. Back to shipped shows`), await notice()); await page.click('#shipped'); await page.waitForFunction(() => !AA.state.edited); assert.equal(await notice(), '');
    await put((v) => { v.base = 'a'; delete v.made; return v; }); await open(); assert.equal(await page.evaluate(() => { const s = document.getElementById('layout'); return s.options[s.selectedIndex].textContent; }), 'An older draft'); assert.equal(await page.locator('#shipped').count(), 0);
    await put((v) => { v.layout.features.push({ id: 'x', kind: 'flow' }); return v; }); await open(); assert.match(await notice(), /could not be opened: "features" item \d+ \(x\) needs at least 2 "points"/); assert.equal(await page.evaluate(() => AA.state.edited), false); assert.ok(await page.evaluate(() => localStorage.getItem('gamedump:above-ambient:autosave-unread')));
    await page.evaluate(([k, v]) => { localStorage.removeItem('gamedump:above-ambient:autosave-unread'); addEventListener('pagehide', () => v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)); }, [KEY, kept]); await open();
  });
  await step('a named save and the working copy survive a reload', async () => {
    const name = '<img src=x onerror=boom()> 1', text = await layoutText(); await page.fill('#save-name', name); await page.click('#save'); await ready(); await open();
    assert.equal(await layoutText(), text, 'working copy'); assert.equal(await page.locator('.save .item').first().textContent(), name); assert.equal(await page.locator('#left img').count(), 0);
    await page.click('#shipped'); await page.waitForFunction(() => !AA.state.edited); assert.notEqual(await layoutText(), text); await page.locator('.save .item').first().click(); assert.equal(await layoutText(), text, 'named save'); await ready();
    await page.click('.save .x'); assert.equal(await page.locator('.save').count(), 0); await page.click('button:text-is("Put back")'); assert.equal(await page.locator('.save').count(), 1);
    await page.click('#shipped'); await page.waitForFunction(() => !AA.state.edited); await page.fill('#save-name', name); await page.click('#save'); assert.match(await page.textContent('#left'), /Replaced an older/); await page.click('button:text-is("Put back")'); await page.locator('.save .item').first().click(); assert.equal(await layoutText(), text, 'the replaced save is back'); await ready();
  });
  await step('exports and import', async () => {
    const save = async (sel) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); return readFileSync(await d.path()); };
    const l = await save('#export-layout'); assert.equal(JSON.parse(l).format, 1);
    const w = JSON.parse(await save('#export-world')); assert.equal(w.size_m, 8064); assert.ok(!w.biomes.some((b) => b.layer) && w.climate.file === 'climate.png', 'names no file the planner does not write'); assert.equal((await save('#export-climate')).readUInt32BE(16), w.climate.samples); const h = await save('#export-height'); assert.deepEqual([h.readUInt32BE(16), h.readUInt32BE(20), h[24], h[25]], [2017, 2017, 16, 0]);
    const m = await save('#export-map'); assert.ok(m.readUInt32BE(16) >= 2600 && m.readUInt32BE(20) >= 2600);
    await page.setInputFiles('#import-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":1}') }); await page.waitForFunction(() => /start point/.test(document.getElementById('status').textContent));
    await page.setInputFiles('#import-file', { name: 'x.json', mimeType: 'application/json', buffer: l }); await page.waitForFunction(() => /Imported|coarse|full map/i.test(document.getElementById('status').textContent)); await ready();
  });
  await step('3D: a note while it builds, no long stall, every preset', async () => {
    const r = await page.evaluate(async () => { let last = performance.now(), longest = 0, go = true; const f = () => { const t = performance.now(); longest = Math.max(longest, t - last); last = t; if (go) requestAnimationFrame(f); }; requestAnimationFrame(f); const p = AA.view3d('overview'); await new Promise((q) => setTimeout(q, 150)); const note = document.getElementById('note').textContent; const on = await p; go = false; return { on, note, longest: Math.round(longest), ...AA.three.ms, after: document.getElementById('note').hidden }; });
    console.log(`   ${JSON.stringify(r)}`); assert.ok(r.on && r.after); assert.match(r.note, /Building the 3D view/); assert.ok(r.longest < 400, `${r.longest} ms`);
    for (const b of await page.locator('#presets button').all()) { await b.click(); await page.waitForTimeout(80); } await shot('7-3d'); await page.click('#tool-3d'); assert.equal(await page.isVisible('#view3d'), false);
  });
  await step('Walk: opens on the clicked place, sleeps when left, and opens again', async () => {
    await page.click('#zoom-fit'); await page.mouse.click(...await at(-1300, -1000)); const spot = await page.evaluate(() => [AA.state.spot.x, AA.state.spot.y]); assert.ok(Math.hypot(spot[0] + 1300, spot[1] + 1000) < 150, `${spot}`); await page.click('#walk-here'); await page.waitForFunction(() => AA.walking.walk?.ctx.state.started !== false && AA.walking.walk?.ctx.state.x, null, { timeout: 90000 });
    await page.waitForTimeout(1500); const p = await page.evaluate(() => { const s = AA.walking.walk.ctx.state; return [s.x, s.y, AA.walking.on]; }); assert.ok(p[2] && Math.hypot(p[0] - spot[0], p[1] - spot[1]) < 30, `${p} and ${spot}`); await shot('9-walk');
    await page.evaluate(() => AA.walking.close()); assert.equal(await page.evaluate(() => AA.walking.on), false); await page.click('#walk-open'); await page.waitForFunction(() => AA.walking.on); await page.evaluate(() => AA.walking.close());
  });
  await step('no sideways scroll at either size', async () => { for (const [width, height] of [[1280, 800], [1680, 1050]]) { await page.setViewportSize({ width, height }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('aside')].every((a) => a.scrollWidth <= a.clientWidth)), `${width}`); } await shot('8-wide'); });
  await step('no console errors, no dialogs', async () => assert.deepEqual(errors, []));
  console.log(`${passed} passed`);
} catch (e) { console.error(e); process.exitCode = 1; } finally { await browser.close(); }

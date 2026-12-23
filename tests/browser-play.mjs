// A first evening of Play in headless Chrome, with real keys and clicks: opened from the planner as a player opens it. Every key
// once, every piece and machine placed once, a hole found and closed, iron made, a reload that brings the whole game back.
// node tests/browser-play.mjs [folder for pictures]. Needs Game Dump's server on port 8016; takes the shared Chrome lock itself.
// Looking is set by the test (headless Chrome refuses to give the pointer away); everything else goes through the keyboard and the mouse.
import assert from 'node:assert/strict';
import { mkdirSync, rmdirSync, statSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';

const dir = process.argv[2], URL_ = process.env.PLANNER_URL ?? 'http://localhost:8016/games/above-ambient/', LOCK = process.env.AA_LOCK ?? '/tmp/above-ambient/chrome.lock'; if (dir) mkdirSync(dir, { recursive: true });
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b, passed = 0, failed = 0; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('SIGTERM', () => { drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errors = []; p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => errors.push(e.stack ?? e.message)); p.on('dialog', (d) => { errors.push(`dialog: ${d.message()}`); d.dismiss(); }); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const step = async (name, f) => { const t = Date.now(); try { const note = await f(); passed++; console.log(`ok ${passed + failed} ${name}${note ? `: ${note}` : ''} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { failed++; console.log(`NOT OK ${passed + failed} ${name}\n   ${String(e.stack ?? e).split('\n').slice(0, 5).join('\n   ')}`); if (dir) await p.screenshot({ path: `${dir}/failed-${passed + failed}.png` }).catch(() => {}); } };
  const P = (f, a) => p.evaluate(`(${f})(AA.playing.walk.ctx.parts.play.game, ${JSON.stringify(a ?? null)}, AA.playing.walk)`), nap = (ms) => p.waitForTimeout(ms), key = (k) => p.keyboard.press(k), shot = (n) => dir && p.screenshot({ path: `${dir}/${n}.png` });
  const open = async () => { await p.waitForFunction(() => window.AA?.D.world); await p.evaluate(() => AA.ready.then(() => 1)); await p.click('#play-open'); await p.waitForFunction(() => AA.playing.on && AA.playing.walk, null, { timeout: 90000 }); await nap(1500); };
  // look at a place from where you stand, or from a place beside it
  const look = async (x, y, z, from = null) => {                       // from the eye the game itself aims with: it glides for a moment after a jump
    if (from) { await P((g, [x, y, z, from], w) => w.teleport(from[0], from[1], (Math.atan2(x - from[0], y - from[1]) * 180 / Math.PI + 360) % 360, 0), [x, y, z, from]); await nap(350); }
    await P((g, [x, y, z], w) => { const e = g.eye, dx = x - e.x, dy = y - e.y; w.input.look((Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360, Math.atan2(z - e.z, Math.hypot(dx, dy)) * 180 / Math.PI); }, [x, y, z]); await nap(110);
  };
  const click = async () => { await p.mouse.click(640, 400); await nap(90); };
  const said = () => P((g) => document.querySelector('.aap-say')?.textContent ?? ''), pick = async (id) => { const t = await P((g, id) => { const e = g.tool.list().find((q) => q.id === id); return e && { key: String(e.key), group: e.group, on: g.tool.on }; }, id); assert.ok(t, `no tool ${id}`); if (!t.on) { await key('b'); await nap(120); } for (let i = 0; i < 3 && await P((g) => g.tool.id) !== id; i++) { await key(t.key); await nap(130); if (await P((g) => g.tool.id) !== id) { await key('0'); await nap(130); } } assert.equal(await P((g) => g.tool.id), id); };
  const count = () => P((g) => ({ pieces: g.G.pieces.length, machines: g.G.machines.length }));

  await p.goto(URL_); await open();
  await step('Play opens from the planner, at 16:30 of the first day, with one message', async () => {
    const s = await P((g) => ({ hour: g.G.hour, day: g.G.day, said: g.G.said.map((m) => m.text), panel: g.screen.panel, crates: g.G.crates })); assert.ok(s.hour >= 16.5 && s.hour < 16.8, `${s.hour}`); assert.equal(s.day, 1); assert.equal(s.said.length, 1); await shot('1-arrival'); if (s.panel) await key('Escape'); return s.said[0];
  });
  await step('every key once', async () => {
    for (const [k, f, want] of [['h', (g) => g.screen.panel, 'keys'], ['o', (g) => g.screen.panel, 'orders']]) { await key(k); await nap(150); assert.equal(await P(f), want, k); await key('Escape'); await nap(150); assert.equal(await P(f), null, `${k} closes`); }
    await key('p'); await nap(300); assert.equal(await P((g) => g.games.panel), 'games'); await key('Escape'); await nap(150); assert.equal(await P((g) => g.games.panel), null);
    await key('v'); await nap(200); assert.equal(await P((g) => g.visor), true); await shot('2-visor-empty'); await key('v'); await nap(100); assert.equal(await P((g) => g.visor), false);
    await key('f'); await nap(150); assert.equal(await P((g) => g.G.rate), 8); await key('f'); await nap(100); assert.equal(await P((g) => g.G.rate), 1);
    await key('m'); await nap(400); assert.equal(await P((g) => g.state.panel), 'map'); await key('m'); await nap(200); assert.equal(await P((g) => g.state.panel), null);
    const hour = await P((g) => g.G.hour); for (const k of ['t', 'g', 'l']) { await key(k); await nap(120); assert.equal(await P((g) => g.state.panel), null, `${k} does nothing here`); } assert.ok(await P((g) => g.G.hour) - hour < 0.1);
    await key('b'); await nap(150); assert.equal(await P((g) => g.tool.on), true); await key('b'); await nap(150); assert.equal(await P((g) => g.tool.on), false);
  });
  let at = null;
  await step('a first machine from its crate, on the ground beside the store', async () => {
    at = await P((g) => { const s = g.G.stores[0]; for (let r = 7; r < 26; r++) for (let a = 0; a < 24; a++) { const x = Math.floor(s.i + Math.cos(a * Math.PI / 12) * r), y = Math.floor(s.j + Math.sin(a * Math.PI / 12) * r), z = g.land.height(x + 6, y + 6); let ok = true; for (let i = -1; i <= 13 && ok; i += 2) for (let j = -1; j <= 13 && ok; j += 2) { const h = g.land.height(x + i, y + j); if (Math.abs(h - z) > 0.45 || !g.build.free(x + i, y + j, h + 0.3, 1, 1, 2)) ok = false; } if (ok) return { x, y, z }; } return null; }); assert.ok(at, 'no level place of 14 x 14 m near the store');
    await pick('bloomery'); await look(at.x + 16, at.y + 6, at.z, [at.x + 16, at.y - 1]); await click(); const n = await count(); assert.equal(n.machines, 1, await said()); await shot('3-bloomery');
  });
  await step('a closed box: foundations, walls, a roof, a door; the screen says it is closed', async () => {
    const t = Date.now(); const clicks = async (id, a, c, from) => { await pick(id); await look(a[0], a[1], a[2], from); await click(); if (c) { await look(c[0], c[1], c[2]); await click(); } };
    await clicks('foundation', [at.x + 0.1, at.y + 0.1, at.z], [at.x + 7.9, at.y + 7.9, at.z], [at.x + 4, at.y - 6]); let n = await count(); assert.equal(n.pieces, 4, `${n.pieces} foundations: ${await said()}`);
    const top = await P((g) => g.G.frames[0].z); await clicks('wall', [at.x + 0.1, at.y + 0.1, top], [at.x + 7.9, at.y + 7.9, top], [at.x - 5, at.y - 6]); n = await P((g) => g.G.pieces.filter((q) => q.type === 'wall').length); assert.ok(n >= 8, `${n} walls: ${await said()}`);
    await shot('4-walls'); await clicks('roof', [at.x + 0.2, at.y, top + 3.8], [at.x + 7.8, at.y + 7.8, top + 4], [at.x + 4, at.y - 9]); n = await P((g) => g.G.pieces.filter((q) => q.type === 'roof').length); assert.ok(n >= 1, `no roof: ${await said()}`);
    await clicks('door', [at.x + 4.5, at.y, top + 1], null, [at.x + 4.5, at.y - 6]); n = await P((g) => g.G.pieces.filter((q) => q.type === 'door').length); assert.equal(n, 1, await said()); await key('b'); await nap(300);
    const r = await P((g) => g.sim.rooms.map((r) => r.size)); assert.equal(r.length, 1, 'no room'); assert.deepEqual(r[0], [8, 8, 4]); await shot('5-shut'); return `${r[0].join(' × ')} m, ${((Date.now() - t) / 1000).toFixed(0)} s by script`;
  });
  await step('the door opens and shuts with E', async () => {
    const door = await P((g) => { const d = g.G.pieces.find((q) => q.type === 'door'), f = g.G.frames.find((q) => q.id === d.frame); return { x: d.i + 0.5, y: d.j, z: f.z + d.k + 1.2, id: d.id }; }); await look(door.x, door.y, door.z, [door.x, door.y - 2.2]);
    const was = await P((g, id) => g.G.pieces.find((q) => q.id === id).open, door.id); await key('e'); await nap(200); assert.equal(await P((g, id) => g.G.pieces.find((q) => q.id === id).open, door.id), !was); await key('e'); await nap(200); assert.equal(await P((g, id) => g.G.pieces.find((q) => q.id === id).open, door.id), was);
  });
  await step('take down and undo give everything back', async () => {
    const goods = () => P((g) => JSON.stringify(Object.entries(g.G.stores[0].goods).filter(([, n]) => n > 1e-9).map(([k, n]) => [k, Math.round(n * 1000) / 1000]).sort())), a = await goods(), n = await count(); await pick('wall'); await look(at.x + 24.5, at.y + 3, at.z, [at.x + 21, at.y - 3]); await click(); await look(at.x + 24.5, at.y + 6, at.z); await click(); const m = await count(); assert.ok(m.pieces > n.pieces, `no wall: ${await said()}`); assert.notEqual(await goods(), a);
    await key('z'); await nap(200); assert.deepEqual(await count(), n); assert.equal(await goods(), a);
  });
  // Where could a player stand and look to place this? Found with the tool's own ghost; then it is really done, with keys and clicks
  const spot = (id, spots, lift = 0) => P((g, [id, spots, lift], w) => {
    const T = g.tool, keep = [T.id, T.on]; T.pick(id); for (let i = 0; i < Math.abs(lift); i++) T.lift(Math.sign(lift));
    for (const [x, y] of spots) { const z = Math.max(g.land.height(x, y), g.build.under(x, y, g.land.height(x, y) + 0.6).z) + 1.7; for (let p = 0; p < 12; p++) for (let a = 0; a < 36; a++) { const yaw = a * 10, pitch = [-20, -12, -30, -7, 5, 15, 30, 50, 70, -45, -60, 0][p], b = yaw * Math.PI / 180, c = pitch * Math.PI / 180, q = T.aim({ x, y, z }, { x: Math.sin(b) * Math.cos(c), y: Math.cos(b) * Math.cos(c), z: Math.sin(c) }); if (q?.ok) { T.pick(keep[0]); T.on = keep[1]; return { x, y, yaw, pitch }; } } }
    T.pick(keep[0]); T.on = keep[1]; return null;
  }, [id, spots, lift]);
  await step('every other piece and machine placed once', async () => {
    const inside = [[at.x + 4, at.y + 4], [at.x + 2.5, at.y + 5.5]], outside = [[at.x + 4, at.y - 5], [at.x - 5, at.y + 4], [at.x + 4, at.y + 13], [at.x + 13, at.y + 4]], free = [[at.x + 4, at.y - 9], [at.x - 9, at.y + 4], [at.x + 18, at.y + 4], [at.x + 4, at.y + 18], [at.x + 18, at.y - 9]], made = [], not = [];
    await P((g) => { g.sim.give(g.G.stores[0].i, g.G.stores[0].j, { timber: 900, rod: 60, brick: 80, plate: 20, frame: 12, coil: 8, clay: 200 }); });     // enough for one of everything; what is tested is the placing
    for (const [id, spots, lift] of [['roof_vent', inside, 0], ['wall_vent', outside, 0], ['big_door', outside, 0], ['floor', inside, -2], ['stairs', free, 0], ['kiln', free, 0], ['stove', inside.concat(free), 0], ['crusher', free, 0], ['press', free, 0], ['assembler', free, 0], ['store', free, 0]]) {
      const s = await spot(id, spots, lift); if (!s) { not.push(`${id}: nowhere to put it`); continue; } await pick(id); for (let i = 0; i < Math.abs(lift); i++) await key(lift < 0 ? '-' : '=');
      await P((g, s, w) => w.teleport(s.x, s.y, s.yaw, s.pitch), s); await nap(400); await P((g, s, w) => w.input.look(s.yaw, s.pitch), s); await nap(130); const n = await P((g) => [g.G.pieces.length, g.G.machines.length, g.G.stores.length]); await click(); if (id === 'floor') await click(); await nap(80); const m = await P((g) => [g.G.pieces.length, g.G.machines.length, g.G.stores.length]);
      if (m.join() === n.join()) not.push(`${id}: ${await said() || 'nothing happened'}`); else made.push(id);
    }
    await shot('5b-everything'); assert.deepEqual(not, []); return made.join(', ');
  });
  await step('dig at the nearest deposit: a full pack with E, a heap with Q, and a belt line home', async () => {
    const d = await P((g, _, w) => { const s = g.G.stores[0], D = w.ctx.layout.deposits.filter((q) => ['clay', 'timber', 'copper', 'limestone', 'rubiginite'].includes(q.resource)).map((q) => ({ ...q, m: Math.hypot(q.x - s.i, q.y - s.j) })).sort((a, b) => a.m - b.m); return D[0]; });
    if (await P((g) => g.tool.on)) await key('b'); await P((g, d, w) => w.teleport(d.x, d.y, 0, -35), d); await nap(500); assert.equal(await P((g) => g.look?.kind), 'deposit');
    await p.keyboard.down('e'); await nap(6500); await p.keyboard.up('e'); const k = await P((g) => g.G.pack); assert.equal(k.item, d.resource); assert.ok(k.n > 60, `${k.n} kg in the pack`);
    await p.keyboard.down('q'); await nap(4000); await p.keyboard.up('q'); const h = await P((g) => g.G.heaps[0]); assert.ok(h?.n > 50, `heap: ${h?.n}`); await shot('5c-heap');
    await pick('belt'); await look(h.x, h.y, await P((g, h) => g.land.height(h.x, h.y) + 0.1, h)); await click(); const s = await P((g) => { const q = g.G.stores[0]; return { x: q.i + q.w / 2, y: q.j + q.d / 2, z: q.z + 1 }; });
    let ok = false; for (const [u, v] of [[-5, 0], [0, -5], [5, 0], [0, 5]]) { await look(s.x, s.y, s.z, [s.x + u, s.y + v]); await nap(200); if (await P((g) => !!g.tool.ghost?.ok)) { ok = true; break; } } const why = await P((g) => g.tool.ghost?.why ?? g.tool.ghost?.text ?? 'no ghost'); await click(); assert.ok(ok && await P((g) => g.G.belts.length) === 1, `no belt from the ${d.resource}, ${Math.round(d.m)} m: ${why}`);
    await key('b'); await look(s.x, s.y, s.z); assert.equal(await P((g) => g.look?.kind), 'store'); await key('e'); await nap(150); assert.equal(await P((g) => g.G.pack.n), 0, 'E at a store empties the pack'); await nap(1500); assert.ok(await P((g, h) => g.G.heaps[0].n < h.n, h), 'the belt carries'); return `${d.resource}, ${Math.round(d.m)} m from the store`;
  });
  await step('iron: the bloomery works by itself, eight times as fast with F', async () => {
    await key('b'); await nap(60); if (await P((g) => g.tool.on)) await key('b'); await key('f'); await p.waitForFunction(() => { const g = AA.playing.walk.ctx.parts.play.game; if (g.G.rate === 1 && !g.G.orders.done.length) g.G.rate = 8; return g.G.orders.at > 0; }, null, { timeout: 90000 }); await nap(300); const s = await P((g) => ({ t: g.G.t, hour: g.G.hour, said: g.G.said.at(-1).text, rate: g.G.rate })); await shot('6-iron'); assert.equal(s.rate, 1, 'fast-forward stops for a message'); return `after ${Math.round(s.t)} s of the game`;
  });
  await step('a reload brings the whole game back', async () => {
    const look_ = () => P((g) => ({ pieces: g.G.pieces.length, machines: g.G.machines.map((m) => [m.kind, m.i, m.j]), at: g.G.orders.at, said: g.G.said.length, day: g.G.day, x: Math.round(g.state.x), y: Math.round(g.state.y) })), a = await look_(), h = await P((g) => g.G.hour); await P((g) => g.keep()); await p.reload(); await open(); const c = await look_(), k = await P((g) => g.G.hour); assert.deepEqual(c, a); assert.ok(k >= h && k - h < 0.15, `${h} then ${k}`); await shot('7-after-reload');
  });
  await step('Escape goes back to the planner, and Walk still opens without any of it', async () => {
    if (await P((g) => g.screen.panel)) await key('Escape'); await key('Escape'); await p.waitForFunction(() => !AA.playing.on); await p.click('#walk-open'); await p.waitForFunction(() => AA.walking.on && AA.walking.walk, null, { timeout: 90000 }); const parts = await p.evaluate(() => Object.keys(AA.walking.walk.ctx.parts)); assert.ok(!parts.includes('play')); assert.equal(await p.evaluate(() => AA.playing.walk), null);
  });
  await step('no errors in the console', async () => assert.deepEqual(errors, []));
  console.log(`${passed} of ${passed + failed} steps`);
} finally { await b?.close(); drop(); }
process.exit(failed ? 1 : 0);

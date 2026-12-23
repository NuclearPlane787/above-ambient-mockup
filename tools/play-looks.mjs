// Pictures of the game's own things: node tools/play-looks.mjs <views.json> <out folder> [--size 1280x720] [--ratio 1] [--only sky,ground]
// views.json: [{ "name": "works", "dx": -8, "dy": 2, "up": 0, "yaw": 90, "pitch": 0, "hour": 12, "run": 3, "js": "" }, ...]: dx, dy from the corner of the workshop
// (show.X, show.Y); run: seconds to let pass; js: run first, with walk and show in scope. The same lock and server as tools/walkshots.mjs.
import { mkdirSync, rmdirSync, readFileSync, statSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, [w, h] = opt('size', '1280x720').split('x').map(Number), ratio = Number(opt('ratio', '1')), only = opt('only', ''), [file, out] = args, LOCK = process.env.AA_LOCK ?? '/tmp/above-ambient/chrome.lock';
const views = JSON.parse(readFileSync(file, 'utf8')); mkdirSync(out, { recursive: true });
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: ratio }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`console ${m.type()}:`, m.text().slice(0, 1800)); });
  await p.goto(`http://localhost:8016/games/above-ambient/tools/play-looks.html?hour=${views[0].hour ?? 12}${only ? `&only=${only}` : ''}`); await p.waitForFunction(() => window.show, null, { timeout: 120000 });
  for (const v of views) {
    const r = await p.evaluate(async (v) => {
      const { walk, show } = window, x = v.x ?? show.X + (v.dx ?? 0), y = v.y ?? show.Y + (v.dy ?? 0); walk.setHour(v.hour ?? 12); walk.state.weather = v.weather ?? 'clear'; walk.teleport(x, y, v.yaw ?? 0, v.pitch ?? 0); walk.state.eye = 1.7 + (v.up ?? 0); show.game.sim.outside = v.out ?? show.game.land.temperature(x, y, v.hour ?? 12);
      if (v.js) await (new Function('walk', 'show', `return (async () => { ${v.js} })()`))(walk, show); const tick = () => new Promise((r) => requestAnimationFrame(r)), info = walk.renderer.info; let t = 0, u = 0; for (let i = 0; i < (v.run ?? 2) * 20; i++) walk.step(0.05);
      for (let i = 0; i < 400; i++) { walk.step(0.0001); const a = performance.now(); walk.draw(); t = performance.now() - a; await tick(); if (i > 5 && walk.settled()) break; }
      const a = performance.now(); for (let i = 0; i < 20; i++) show.looks.update(walk.state); u = (performance.now() - a) / 20; walk.step(0.0001); info.autoReset = false; info.reset(); walk.draw(); const all = info.render.calls; show.looks.object.visible = false; info.reset(); walk.draw(); const rest = info.render.calls; show.looks.object.visible = true; info.autoReset = true; walk.draw();
      return { t, u, calls: all - rest, built: show.looks.lastBuild, tris: Object.fromEntries(Object.entries(show.looks.meshes).map(([k, m]) => [k, (m.geometry.index?.count ?? 0) / 3])), puffs: show.looks.air.live };
    }, v);
    const f = `${out}/${v.name}.png`; await p.screenshot({ path: f }); console.log(f, `frame ${r.t.toFixed(1)} ms, looks ${r.u.toFixed(2)} ms, ${r.calls} draw calls, built in ${r.built.toFixed(1)} ms, triangles ${JSON.stringify(r.tris)}, ${r.puffs} puffs`);
  }
} finally { await b?.close(); drop(); }
process.exit(0);

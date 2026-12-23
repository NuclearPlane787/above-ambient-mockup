// Eye-level pictures: node tools/walkshots.mjs <views.json> <out folder> [--only sky,ground] [--layout f] [--size 1280x720] [--ratio 1] [--profiles]
// views.json: [{ "name": "gate", "x": -1690, "y": 420, "yaw": 160, "pitch": 0, "hour": 9, "up": 0, "weather": "clear", "run": 0, "js": "" }, ...]
// up: metres above the ground (a drone); run: seconds to let time pass first; js: extra code run before the picture, with walk in scope.
// One headless, muted Chrome at a time (the same lock as the other scripts). Needs Game Dump's server on port 8016.
import { mkdirSync, rmdirSync, readFileSync, statSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, flag = (k) => { const i = args.indexOf(`--${k}`); if (i < 0) return false; args.splice(i, 1); return true; };
const only = opt('only', ''), layout = opt('layout', 'f'), [w, h] = opt('size', '1280x720').split('x').map(Number), ratio = Number(opt('ratio', '1')), profiles = flag('profiles'), [file, out] = args, LOCK = process.env.AA_LOCK ?? '/tmp/above-ambient/chrome.lock';
const views = JSON.parse(readFileSync(file, 'utf8')); mkdirSync(out, { recursive: true });
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('SIGTERM', () => { drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: ratio }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`console ${m.type()}:`, m.text().slice(0, 1500)); });
  const v0 = views[0]; await p.goto(`http://localhost:8016/games/above-ambient/tools/walk.html?layout=${layout}&x=${v0.x}&y=${v0.y}&yaw=${v0.yaw ?? 0}&hour=${v0.hour ?? 9}${only ? `&only=${only}` : ''}${profiles ? '&profiles' : ''}`); await p.waitForFunction(() => window.walk, null, { timeout: 120000 });
  for (const v of views) {
    const ms = await p.evaluate(async (v) => {
      const { walk } = window; walk.setHour(v.hour ?? 9); walk.state.weather = v.weather ?? 'clear'; const [x, y] = v.up || v.exact ? [v.x, v.y] : walk.clearSpot?.(v.x, v.y) ?? [v.x, v.y]; walk.teleport(x, y, v.yaw ?? 0, v.pitch ?? 0); walk.state.eye = 1.7 + (v.up ?? 0);
      const tick = () => new Promise((r) => requestAnimationFrame(r)); let t = 0; for (let i = 0; i < (v.run ?? 0) * 20; i++) walk.step(0.05);
      if (v.js) await (new Function('walk', `return (async () => { ${v.js} })()`))(walk);
      for (let i = 0; i < 400; i++) { walk.step(0.0001); const a = performance.now(); walk.draw(); t = performance.now() - a; await tick(); if (i > 5 && walk.settled()) break; }
      walk.step(0.0001); walk.draw(); return Math.round(t * 10) / 10;
    }, v);
    const f = `${out}/${v.name}.png`; await p.screenshot({ path: f }); console.log(f, `${ms} ms to hand one frame to the GPU`);
  }
} finally { await b?.close(); drop(); }
process.exit(0);

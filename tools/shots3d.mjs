// Pictures from the 3D view: node tools/shots3d.mjs <layout> <out folder> [view=overview,valley,...] [step] [hour]
// A view is a region id, overview, or fx:fy:fz:tx:ty:tz (stand here, look there; z above the ground).
import { mkdirSync, rmdirSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';
const [, , id = 'a', out = '/tmp/above-ambient', views = 'overview', step = '4', hour = '13'] = process.argv, LOCK = '/tmp/above-ambient/chrome.lock';
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { if (i > 240) throw new Error('Chrome lock held for 4 minutes'); await new Promise((r) => setTimeout(r, 1000)); } }
let b; try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] }).catch(() => chromium.launch({ headless: true, args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] }));
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text()); });
  await p.goto(`http://localhost:8016/games/above-ambient/tools/look.html?layout=${id}&step=${step}`); await p.waitForFunction(() => window.look, null, { timeout: 90000 });
  for (const v of views.split(',')) {
    await p.evaluate(([v, h]) => { look.v.setHour(h); const n = v.split(':').map(Number); if (n.length === 6) look.v.stand(n.slice(0, 3), n.slice(3)); else look.v.lookAt(v); }, [v, Number(hour)]);
    await p.waitForTimeout(350); const f = `${out}/${id}-${v.replace(/:/g, '_')}.png`; await p.screenshot({ path: f }); console.log(f);
  }
} finally { await b?.close(); rmdirSync(LOCK); }
process.exit(0);

// Does the GPU draw the ground where the body stands on it? One page, one headless, muted Chrome: the real rings seen from
// straight above into a float picture, against land.height() at 500 places at each stop. Then the rings themselves: no hole in
// five kilometres of them, and nothing that jumps while the player walks. Last, ground and water are drawn as in the game: any complaint
// from the page (a shader that doesn't compile) fails the test. Needs Game Dump's server on port 8016:
//   node tests/browser-walk-ground.mjs [layout]
import { mkdirSync, rmdirSync, statSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';
const layout = process.argv[2] || 'f', LOCK = process.env.AA_LOCK ?? '/tmp/above-ambient/chrome.lock', LIMIT_M = 0.03;
const STOPS = [['station', -2740, 2280], ['gate', -1690, 440], ['golden grass', -2200, -500], ['foot of the tableland', 1330, -800], ['end of the ice', 560, 1580], ['a corner far from the middle', 3900, 3890]];
mkdirSync('/tmp/above-ambient', { recursive: true });                 // one Chrome at a time: the same lock as tools/walkshots.mjs
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b, bad = 0; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('SIGTERM', () => { drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });
  const p = await b.newPage({ viewport: { width: 640, height: 400 } }), said = []; p.on('pageerror', (e) => said.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(m.text().slice(0, 1200)); });
  await p.goto(`http://localhost:8016/games/above-ambient/tools/walk.html?layout=${layout}&only=ground,water&x=${STOPS[0][1]}&y=${STOPS[0][2]}`); await p.waitForFunction(() => window.walk, null, { timeout: 120000 });
  const got = await p.evaluate((stops) => {
    const { walk } = window, { land } = walk, G = walk.ctx.parts.ground, out = []; if (!G?.drawn) return null;
    for (const [name, x, y] of stops) {
      walk.teleport(x, y, 40, 0); walk.step(0.0001); const half = 24, n = 1536, z = G.drawn(x, y, half, n), off = []; let missing = 0;
      for (let i = 0; i < 500; i++) {                                 // spread evenly by the golden ratio, denser towards the feet
        const a = i * 2.399963, r = half * 0.98 * (i + 0.5) / 500, c = Math.floor((r * Math.cos(a) / half + 1) * n / 2), q = Math.floor((r * Math.sin(a) / half + 1) * n / 2), k = (q * n + c) * 4;
        if (z[k + 3] !== 1) { missing++; continue; } off.push(Math.abs(z[k + 1] - land.height(z[k], -z[k + 2])));
      }
      off.sort((s, t) => s - t); out.push({ name, missing, worst: off.at(-1), middle: off[off.length >> 1], most: off[Math.floor(off.length * 0.99)], blocks: G.blocks() });
    }
    return out;
  }, STOPS);
  if (!got) { console.log('no ground part to test'); bad++; } else for (const g of got) { const ok = g.missing === 0 && g.worst <= LIMIT_M; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${g.name}: 500 places within 24 m, worst ${(g.worst * 100).toFixed(2)} cm, 99% within ${(g.most * 100).toFixed(2)} cm, half within ${(g.middle * 100).toFixed(3)} cm${g.missing ? `, ${g.missing} not drawn` : ''}`); }
  const rings = got && await p.evaluate(([, x, y]) => {
    const { walk } = window, { state } = walk, G = walk.ctx.parts.ground, out = { holes: 0, worst: 0, at: 0, far: 0 }; walk.teleport(x, y, 40, 0); walk.step(0.0001);
    const big = G.drawn(x, y, 2500, 1536); for (let k = 3; k < big.length; k += 4) if (big[k] !== 1) out.holes++;
    for (const half of [30, 200, 1200]) {                             // the same square seen again after every 10 cm of a walk: how far does a place move, in pixels of a 900 line picture?
      const n = 384, z0 = state.z + state.eye; let last = null;
      for (let i = 0; i <= 60; i++) {
        G.update({ ...state, x: x + i * 0.1, y: y + i * 0.037 }); const z = G.drawn(x, y, half, n);
        if (last) for (let k = 0; k < z.length; k += 4) { const d = Math.hypot(z[k] - x - i * 0.1, z[k + 1] - z0, z[k + 2] + y + i * 0.037), px = Math.abs(z[k + 1] - last[k + 1]) / d * 735; if (px > out.worst) { out.worst = px; out.at = d; } }
        last = z;
      }
    }
    return out;
  }, STOPS[3]);
  if (rings) { const ok = !rings.holes && rings.worst < 1; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} rings: ${rings.holes} holes in 5 km; in a walk of 6 m no place moves by more than ${rings.worst.toFixed(2)} of a pixel between two steps of 10 cm (that one ${rings.at.toFixed(0)} m away)`); }
  await p.evaluate((spots) => { const { walk } = window; for (const [x, y, yaw] of spots) { walk.teleport(x, y, yaw, -8); walk.step(1 / 60); walk.draw(); } }, [[-2849.7, 15.6, 235], [2362, -498, 170], [-3060, 2560, 140], [1600, -3420, 200]]);   // a lake, a beck, a frozen lake, the sea
  if (!said.length) console.log('ok   ground and water draw without a word from the page');
  if (said.length) { bad++; console.log('the page said:', said.slice(0, 5).join('\n')); }
} finally { await b?.close(); drop(); }
console.log(bad ? `${bad} failed` : 'all agree'); process.exit(bad ? 1 : 0);

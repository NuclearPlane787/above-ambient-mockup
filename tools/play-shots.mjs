// Pictures of a first evening in Play, by the game's own rules: machines in the open, shut in, a second furnace, vents open, the
// visor, the board after the night. node tools/play-shots.mjs <folder> [--only outside,board] [--strip strip.jpg]
// Headless Chrome, its lock, the server on port 8016. The game it plays is its own: nothing is saved over yours.
import { mkdirSync, rmdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, only = opt('only', '').split(',').filter(Boolean), strip = opt('strip', null), dir = args[0] ?? '/tmp/above-ambient/play-shots', LOCK = process.env.AA_LOCK ?? '/tmp/above-ambient/chrome.lock'; mkdirSync(dir, { recursive: true });
// Each: what happens first (in the page: g the game, H the hut, T its tools), then where to stand and look, in metres from the hut's south-west corner
const SCENES = [
  { id: 'outside', text: 'In the open, 21:30', js: `T.build('floor'); T.until(1, 21.5);`, at: [-5, -4.5, 48, -4], look: 'press' },
  { id: 'shut', text: 'Shut in at 23:00, the same night, 02:00', js: `T.until(1, 23); T.build('walls'); T.until(2, 2);`, at: [6.6, 0.9, -28, 4], look: 'press' },
  { id: 'board', text: 'The board, next morning', js: `T.until(2, 7.7); g.screen.open('board');`, at: [-6, -6, 45, 0] },
  { id: 'hot', text: 'The second furnace, 10:30: too hot', js: `T.second(); T.until(2, 10.5);`, at: [6.6, 0.9, -28, 4], look: 'press' },
  { id: 'visor-hot', text: 'The same through the visor', js: `g.visor = true;`, at: [-7, -7, 42, 4] },
  { id: 'visor-inside', text: 'The visor inside', js: `g.visor = true;`, at: [6.6, 0.9, -28, 4] },
  { id: 'vented', text: 'Door and vents open, 11:00', js: `g.visor = false; T.vents(); T.until(2, 11);`, at: [-7, -8, 40, 8] },
  { id: 'vented-inside', text: 'Inside, vents open', js: '', at: [6.6, 0.9, -28, 6], look: 'press' },
  { id: 'visor-vented', text: 'The warm air on its way out', js: `g.visor = true;`, at: [-7, -7, 42, 6] },
];
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('SIGTERM', () => { drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack?.slice(0, 400) ?? e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`${m.type()}:`, m.text().slice(0, 300)); });
  await p.goto('http://localhost:8016/games/above-ambient/?play=new'); await p.waitForFunction(() => AA.playing.on && AA.playing.walk, null, { timeout: 120000 });
  await p.evaluate(async () => {
    const S = await import(new URL('src/play/starts.js', location.href)), { gift } = await import(new URL('src/play/goods.js', location.href)), { whenIs } = await import(new URL('src/play/era1.js', location.href)), w = AA.playing.walk, g = w.ctx.parts.play.game; g.keep = () => true; if (g.screen.panel) g.screen.open(null);
    gift(g.G, g.N, { timber: 1400, rubiginite: 700, charcoal: 500, rod: 60 }); let H = null; const all = () => ({ G: g.G, N: g.N, build: g.build, sim: g.sim, land: g.land });
    window.T = { build: (what) => { H = window.H = S.workshop(all(), { what }); }, until: (day, hour) => { const t = whenIs(day, hour, g.N.CLOCK); for (let i = 0; g.G.t < t && i < 1e5; i++) { g.G.rate = 1; g.sim.advance(0.25); } },
      put: (id, x, y, z, o = {}) => { const q = g.build.plan(id, { x, y, z }, null, { turn: 0, lift: 0, mat: 'timber', ...o }), ids = q.ok ? (q.machine ? g.sim.place(q) : g.build.place(q)) : []; if (!ids.length) console.warn(`${id}: ${q.why ?? ids.said}`); return ids; },
      second: () => { for (const k of ['bloomery', 'press']) g.G.crates[k] = (g.G.crates[k] ?? 0) + 1; T.put('bloomery', H.x + 6, H.y + 9.5, H.z); T.put('press', H.x + 1.5, H.y + 5, H.z); }, vents: () => { T.put('roof_vent', H.x + 4, H.y + 6, H.z + H.h); T.put('wall_vent', H.x, H.y + 6.5, H.z + 0.5); for (const q of g.G.pieces) if (/vent|door/.test(q.type)) g.build.setOpen(q.id, true); } }; window.g = g; window.w = w;
  });
  for (const s of SCENES) {
    await p.evaluate(async (s) => {
      if (g.screen.panel) g.screen.open(null); (new Function(s.js))(); await new Promise((r) => setTimeout(r, 200)); const [u, v, yaw, pitch] = s.at; w.teleport(H.x + u, H.y + v, (yaw + 360) % 360, pitch);
      const m = s.look && g.G.machines.find((q) => q.kind === s.look); if (m) { await new Promise((r) => setTimeout(r, 400)); const e = g.eye, x = m.i + m.w / 2 - e.x, y = m.j + m.d / 2 - e.y, z = m.z + m.h * 0.55 - e.z; w.input.look((Math.atan2(x, y) * 180 / Math.PI + 360) % 360, Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI); }
      if (/board/.test(s.js)) g.screen.open('board'); for (let i = 0; i < 100 && !w.settled(); i++) await new Promise((r) => setTimeout(r, 50));
    }, s);
    await p.waitForTimeout(2600); if (only.length && !only.includes(s.id)) continue; await p.screenshot({ path: `${dir}/${s.id}.png` });
    console.log(s.id.padEnd(14), await p.evaluate(() => `${g.G.day} ${g.G.hour.toFixed(2)}h outside ${g.sim.outside.toFixed(0)}° rooms ${g.sim.rooms.map((r) => `${r.size?.join('x')} ${g.sim.heat.T(r.id).toFixed(0)}°`).join(' ')} | ${g.G.machines.map((m) => `${m.kind} ${Math.round(m.v * 100)}% ${m.why ?? ''}`).join(', ')}`));
  }
  if (strip) {
    const four = ['outside', 'shut', 'hot', 'vented'].map((id) => SCENES.find((s) => s.id === id)), q = await b.newPage({ viewport: { width: 2 * 960 + 24, height: 700 } });
    await q.setContent(`<style>body{margin:0;padding:8px;background:#14181c;font:17px/1.4 system-ui;color:#e8e4dc;display:grid;grid-template-columns:1fr 1fr;gap:8px}figure{margin:0}img{width:100%;display:block}figcaption{padding:4px 2px 8px}</style>${four.map((s) => `<figure><img src="data:image/png;base64,${existsSync(`${dir}/${s.id}.png`) ? readFileSync(`${dir}/${s.id}.png`).toString('base64') : ''}"><figcaption>${s.text}</figcaption></figure>`).join('')}`); await q.waitForTimeout(500); await q.screenshot({ path: strip, type: 'jpeg', quality: 86, fullPage: true }); console.log(strip);
  }
} finally { await b?.close(); drop(); }
process.exit(0);

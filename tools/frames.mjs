// Frame times on the real GPU: node tools/frames.mjs [--ratio 2] [--size 1440x900] [--spots wood,gold] [--at "name:x,y,yaw;..."] [--seconds 8] [--layout f] [--off plants] [--fixed]
// For each spot: the GPU's own time for a frame while standing still and looking round (timer query where the browser has it, else a
// forced finish), then the real thing: the walk's own loop with W and Shift held, and on a train. The loop picks its own number of
// pixels (src/walk/sharp.js), unless --fixed. Run it alone: it measures the whole Mac.
// --play: in the game, beside a workshop of 300 pieces and 30 machines at the station, all of them at work.
import { mkdirSync, rmdirSync, statSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const ratio = Number(opt('ratio', 2)), [w, h] = opt('size', '1440x900').split('x').map(Number), seconds = Number(opt('seconds', 8)), layout = opt('layout', 'f'), off = opt('off', '').split(',').filter(Boolean), split = args.includes('--split'), noaa = args.includes('--noaa'), fixed = args.includes('--fixed'), LOCK = '/tmp/above-ambient/chrome.lock';
const SPOTS = { station: [-2740, 2280, 150], wood: [-3290, 1250, 60], larch: [1600, 640, 250], sound: [-559, -1504, 165], hills: [-180, -300, 60], gold: [-2200, -500, 100], birch: [1924, 612, 250], tundra: [-330, 2500, 60], ice: [560, 1500, 45], table: [1850, -900, 60], strand: [2100, -2700, 350], volcano: [-2300, -1500, 230], riverside: [-2509, -3194, 20] };
for (const t of opt('at', '').split(';').filter(Boolean)) { const [name, xyz] = t.split(':'); SPOTS[name] = xyz.split(',').map(Number); }                        // places of your own: --at "anvil:-3010,2300,250;tent:-3000,1500,20"
const pick = opt('spots', opt('at', '') ? opt('at', '').split(';').filter(Boolean).map((t) => t.split(':')[0]).join() : Object.keys(SPOTS).join()).split(','), rides = opt('ride', '1') !== '0';
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('SIGTERM', () => { drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: ratio }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  if (args.includes('--play')) {
    await p.goto('http://localhost:8016/games/above-ambient/?play=new'); await p.waitForFunction(() => AA.playing.on && AA.playing.walk, null, { timeout: 120000 });
    console.log(await p.evaluate(async () => {
      window.walk = AA.playing.walk; const g = walk.ctx.parts.play.game, { G, N, build, sim } = g, { gift } = await import(new URL('src/play/goods.js', location.href)); g.keep = () => true; gift(G, N, { timber: 60000, brick: 4000, rod: 3000, clay: 9000, rubiginite: 20000, charcoal: 9000, crushed: 9000, bloom: 200, bar: 900, plate: 900, quicklime: 2000 });
      const s = G.stores[0], X = s.i + 4, Y = s.j - 18, z = Math.max(...[0, 10, 20, 30].flatMap((u) => [0, 10, 20, 30].map((v) => g.land.height(X + u, Y + v)))) + 0.3, no = [];
      const lay = (id, a, b, o = {}) => { const q = build.plan(id, a, b, { turn: 0, lift: 0, mat: 'timber', ...o }); if (!q.ok || !(id === 'store' ? sim : build).place(q).length) no.push(`${id}: ${q.why ?? 'not placed'}`); };
      for (let k = 0; k < 3; k++) { const x = X + k * 18, w = 16, d = 40, h = 4; if (k === 2) { lay('store', { x: x - 13, y: Y + 42, z: g.land.height(x - 13, Y + 42) }); Object.assign(G.stores.at(-1).goods, structuredClone(s.goods)); }  /* the third hall is out of the first store's reach */ lay('foundation', { x: x + 0.1, y: Y + 0.1, z }, { x: x + w - 0.1, y: Y + d - 0.1, z }); const top = build.under(x + 1, Y + 1, z + 9)?.z ?? z; for (const [a, b] of [[[0, 0], [w, 0]], [[w, 0], [w, d]], [[w, d], [0, d]], [[0, d], [0, 0]], [[0, 20], [w, 20]]]) lay('wall', { x: x + a[0], y: Y + a[1], z: top }, { x: x + b[0], y: Y + b[1], z: top }); lay('roof', { x: x + 0.1, y: Y + 0.1, z: top + h }, { x: x + w - 0.1, y: Y + d - 0.1, z: top + h }); }
      const kinds = ['bloomery', 'press', 'assembler', 'crusher', 'kiln', 'stove']; let n = 0; for (let v = 0; v < 8 && n < 30; v++) for (let u = 0; u < 4 && n < 30; u++) { const kind = kinds[n % 6], hall = u >> 1, x = X + hall * 18 + 3 + (u % 2) * 7, y = Y + 2.5 + v * 4.9; G.crates[kind] = (G.crates[kind] ?? 0) + 1; const top = build.under(x, y, z + 3)?.z ?? z, q = build.plan(kind, { x, y, z: top }, null, { turn: 0, lift: 0, mat: 'timber' }); if (q.ok && sim.place(q).length) n++; else { G.crates[kind]--; no.push(`${kind}: ${q.why ?? 'not placed'}`); } }
      for (let i = 0; i < 400; i++) sim.advance(0.25); for (let i = 0; i < 200 && !walk.settled(); i++) await new Promise((r) => setTimeout(r, 50));
      return `a workshop of ${G.pieces.length} pieces and ${G.machines.length} machines; rooms ${sim.rooms.length}${no.length ? `; not placed: ${[...new Set(no)].join(', ')}` : ''}`;
    }));
  } else { await p.goto(`http://localhost:8016/games/above-ambient/tools/walk.html?layout=${layout}&x=-2740&y=2280&hour=13&profiles${noaa ? '&noaa' : ''}`); await p.waitForFunction(() => window.walk, null, { timeout: 120000 }); }
  console.log(await p.evaluate((off) => { const g = walk.renderer.getContext(), i = g.getExtension('WEBGL_debug_renderer_info'); for (const id of off) { const o = walk.ctx.parts[id]; if (o?.object) o.object.visible = false; } return `${i ? g.getParameter(i.UNMASKED_RENDERER_WEBGL) : 'GPU'}; timer query ${!!g.getExtension('EXT_disjoint_timer_query_webgl2')}; canvas ${g.drawingBufferWidth} x ${g.drawingBufferHeight}; ratio ${walk.ratio}`; }, off));
  const line = (n, r) => console.log(`${n.padEnd(26)} ${r}`), f1 = (v) => v.toFixed(1).padStart(5);
  if (split) {                                         // what each part costs: the frame with it, less the frame without it
    for (const id of pick) {
      const [x, y, yaw] = SPOTS[id], r = await p.evaluate(async ([x, y, yaw]) => {
        const g = walk.renderer.getContext(), ext = g.getExtension('EXT_disjoint_timer_query_webgl2'), tick = () => new Promise((r) => requestAnimationFrame(r)); walk.stop(); walk.setHour(13); walk.teleport(x, y, yaw, 0); for (let i = 0; i < 300; i++) { walk.step(0.001); walk.draw(); await tick(); if (i > 20 && walk.settled()) break; }
        const time = async () => { const out = []; for (let i = 0; i < 24; i++) { walk.input?.look(yaw + (i % 8) * 45, 0); walk.step(0.001); const q = g.createQuery(); g.beginQuery(ext.TIME_ELAPSED_EXT, q); walk.draw(); g.endQuery(ext.TIME_ELAPSED_EXT); let n = 0; do { await tick(); n++; } while (!g.getQueryParameter(q, g.QUERY_RESULT_AVAILABLE) && n < 60); out.push(g.getQueryParameter(q, g.QUERY_RESULT) / 1e6); g.deleteQuery(q); } out.sort((a, b) => a - b); return out[out.length >> 1]; };
        const all = await time(), o = { all }; for (const [k, p] of Object.entries(walk.ctx.parts)) if (p?.object) { p.object.visible = false; o[k] = all - await time(); p.object.visible = true; } return o;
      }, [x, y, yaw]); console.log(id.padEnd(12), Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  '));
    }
    process.exitCode = 0; await b.close(); drop(); process.exit(0);
  }
  for (const id of pick) {
    const [x, y, yaw] = SPOTS[id];
    const r = await p.evaluate(async ([x, y, yaw]) => {
      const g = walk.renderer.getContext(), ext = g.getExtension('EXT_disjoint_timer_query_webgl2'), tick = () => new Promise((r) => requestAnimationFrame(r)), out = [], cpu = [];
      walk.stop(); walk.setHour(13); walk.teleport(x, y, yaw, 0); for (let i = 0; i < 300; i++) { walk.step(0.001); walk.draw(); await tick(); if (i > 20 && walk.settled()) break; }
      for (let i = 0; i < 24; i++) {
        walk.input?.look(yaw + i * 15, 0); const a = performance.now(); walk.step(0.001); let q = null; if (ext) { q = g.createQuery(); g.beginQuery(ext.TIME_ELAPSED_EXT, q); } const c = performance.now(); walk.draw(); if (ext) g.endQuery(ext.TIME_ELAPSED_EXT); cpu.push(performance.now() - a);
        if (q) { let n = 0; do { await tick(); n++; } while (!g.getQueryParameter(q, g.QUERY_RESULT_AVAILABLE) && n < 60); if (!g.getParameter(ext.GPU_DISJOINT_EXT)) out.push(g.getQueryParameter(q, g.QUERY_RESULT) / 1e6); g.deleteQuery(q); } else { g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); out.push(performance.now() - c); await tick(); }
      }
      out.sort((a, b) => a - b); cpu.sort((a, b) => a - b); const i = walk.renderer.info.render; return { mid: out[out.length >> 1], worst: out.at(-1), cpu: cpu[cpu.length >> 1], calls: i.calls, tris: i.triangles };
    }, [x, y, yaw]);
    line(id, `GPU${f1(r.mid)} ms median,${f1(r.worst)} worst direction; CPU${f1(r.cpu)} ms`);
  }
  // the walk's own loop, with real keys
  const run = async (name, keys, setup) => {
    const okay = await p.evaluate(setup ?? (() => true)); if (!okay) { line(name, 'not started'); return; }
    await p.evaluate((fixed) => { if (fixed && walk.sharp) walk.setRatio(devicePixelRatio); walk.ctx.parts.hud?.close?.(); walk.start(); }, fixed); await p.waitForTimeout(1500); for (const k of keys) await p.keyboard.down(k);
    const r = await p.evaluate(async (s) => { const t = [], cpu = []; let last = 0; const off = walk.ctx.bus.on('frame', () => { const n = performance.now(); if (last) t.push(n - last); last = n; }), a = walk.step, x0 = walk.state.x, y0 = walk.state.y; await new Promise((r) => setTimeout(r, s * 1000)); off(); t.sort((a, b) => a - b); const at = (f) => t[Math.min(t.length - 1, Math.floor(t.length * f))]; return { n: t.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: t.at(-1), late: t.filter((v) => v > 20).length, moved: Math.hypot(walk.state.x - x0, walk.state.y - y0), riding: !!walk.state.riding }; }, seconds);
    for (const k of keys) await p.keyboard.up(k); const sharp = await p.evaluate(() => { walk.stop(); return walk.ratio; }); line(name, `at ${sharp} pixels a point, ${(r.n / seconds).toFixed(1)} frames a second; frame${f1(r.p50)} ms median,${f1(r.p95)} p95,${f1(r.p99)} p99,${f1(r.worst)} worst; ${r.late} of ${r.n} over 20 ms; ${r.moved.toFixed(0)} m${r.riding ? ', riding' : ''}`);
  };
  const [x, y, yaw] = SPOTS[opt('busiest', 'wood')], put = `walk.setHour(13); walk.teleport(${x}, ${y}, ${yaw}, 0); true`;
  await run('standing', [], put); await run('walking', ['w'], put); await run('sprinting', ['Shift', 'w'], put);
  if (rides) await run('on the train', [], 'const r = walk.ctx.parts.rides; const t = r.list.filter((q) => /through|east_line|rail/i.test(q.id + q.kind)).sort((a, b) => (b.length ?? 0) - (a.length ?? 0))[0]; r.board(t.id, false); !!walk.state.riding');
} finally { await b?.close(); drop(); }
process.exit(0);

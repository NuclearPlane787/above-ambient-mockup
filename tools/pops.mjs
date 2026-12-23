// Does anything pop into the picture while you walk? node tools/pops.mjs <folder> [--spots wood,gold] [--seconds 15] [--train] [--layout f] [--walk]
// It sprints straight on at every spot (--walk: at walking pace), 60 steps a second, and compares each picture with the one before, both seen from the
// same place, so that only what really changed is left. A patch that changes in one frame far more than in the frames around it is a pop. The folder gets the worst ones: the whole picture, and the patch before and after.
// Needs Game Dump's server on port 8016 and Chrome.
import { mkdirSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { chromium } from '../../flight-sim/tests/pw.mjs';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, has = (k) => { const i = args.indexOf(`--${k}`); if (i >= 0) args.splice(i, 1); return i >= 0; };
const SPOTS = { station: [-2740, 2280, 104], wood: [-3290, 1250, 60], gate: [-1833, 551, 185], gold: [-2200, -500, 100], sound: [-1200, -1700, 165], hills: [-180, -300, 60], larch: [1000, 640, 90], tundra: [-330, 2300, 20], ice: [560, 1500, 45], table: [1850, -900, 60], strand: [2100, -2700, 280], volcano: [-2170, -1290, 230] };
const seconds = Number(opt('seconds', 15)), layout = opt('layout', 'f'), pick = opt('spots', Object.keys(SPOTS).join()).split(','), worst = Number(opt('worst', 24)), train = has('train'), pace = has('walk') ? ['w'] : ['Shift', 'w'], [out = '/tmp/above-ambient/pops'] = args, LOCK = process.env.AA_LOCK ?? '/tmp/above-ambient/chrome.lock';
mkdirSync(out, { recursive: true });
for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('SIGTERM', () => { drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });
  const p = await b.newPage({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1 }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`console ${m.type()}:`, m.text().slice(0, 300)); });
  await p.goto(`http://localhost:8016/games/above-ambient/tools/walk.html?layout=${layout}&x=-2740&y=2280&hour=13&profiles`); await p.waitForFunction(() => window.walk, null, { timeout: 120000 });
  await p.evaluate(() => {
    document.getElementById('host').style.display = 'none'; walk.setRatio(1); const g = walk.renderer.getContext(), W = 960, H = 600, B = 20, C = W / B, R = H / B, N = 4, tick = () => new Promise((r) => requestAnimationFrame(r));
    window.settle = async (x, y, yaw) => { walk.stop(); walk.setHour(13); walk.teleport(x, y, yaw, 0); for (let i = 0; i < 400; i++) { walk.step(0.001); walk.draw(); await tick(); if (i > 20 && walk.settled()) break; } };
    // n steps of a sixtieth of a second. Each step is drawn twice: once seen from where the eye was before it, though everything in the world
    // already knows the new place, so that against the last picture only what really changed is left; and once as the player sees it.
    const same = (a, z, d) => { for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { let s = 0; for (let j = 0; j < B; j += 2) for (let i = 0; i < B; i += 2) { const k = ((r * B + j) * W + c * B + i) * 4, q = k + 4, u = k + W * 4, v = u + 4; for (let e = 0; e < 3; e++) s += Math.abs(a[k + e] + a[q + e] + a[u + e] + a[v + e] - z[k + e] - z[q + e] - z[u + e] - z[v + e]); } d[r * C + c] = s / 4 / 3 / (B * B / 4); } return d; };
    window.watch = async (n, yaw) => {
      const cam = walk.camera, ring = [], events = [], x0 = walk.state.x, y0 = walk.state.y, spare = [], grab = () => { const px = spare.pop() ?? new Uint8Array(W * H * 4); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px); return px; }, held = [cam.matrixWorld.clone(), cam.matrixWorldInverse.clone()], fresh = [held[0].clone(), held[1].clone()], keep = (q) => { q[0].copy(cam.matrixWorld); q[1].copy(cam.matrixWorldInverse); }, use = (q) => { cam.matrixWorld.copy(q[0]); cam.matrixWorldInverse.copy(q[1]); }, pose = () => { cam.matrixWorldAutoUpdate = true; cam.updateMatrixWorld(); cam.matrixWorldAutoUpdate = false; }; let way = 0, lx = x0, ly = y0;
      if (!walk.state.riding) walk.input.enable(true); pose(); walk.draw(); let last = grab();
      for (let t = 0; t < n + N; t++) {
        await tick(); keep(held); if (!walk.state.riding && yaw !== null) walk.input.look(yaw, 0); walk.step(1 / 60); pose(); keep(fresh); way += Math.hypot(walk.state.x - lx, walk.state.y - ly); lx = walk.state.x; ly = walk.state.y;
        use(held); walk.draw(); const now = grab(); use(fresh); ring.push({ t, was: last, now, d: same(last, now, new Float32Array(C * R)), x: lx, y: ly }); walk.draw(); last = grab();
        if (ring.length > 2 * N + 1) { const q = ring.shift(); spare.push(q.now, q.was); } if (ring.length < 2 * N + 1) continue;
        const it = ring[N], hit = new Float32Array(C * R), w = new Float32Array(2 * N); let any = false; for (let k = 0; k < C * R; k++) { if (it.d[k] < 1.6) continue; let m = 0; for (let i = 0; i <= 2 * N; i++) if (i !== N) w[m++] = ring[i].d[k]; w.sort(); const over = it.d[k] - w[N] * 2 - 1.1; if (over > 0) { hit[k] = over; any = true; } }
        if (any) { const seen = new Uint8Array(C * R); for (let k = 0; k < C * R; k++) if (hit[k] && !seen[k]) { const todo = [k]; seen[k] = 1; let sum = 0, cells = 0, c0 = C, c1 = 0, r0 = R, r1 = 0; while (todo.length) { const q = todo.pop(), c = q % C, r = (q - c) / C; sum += hit[q]; cells++; c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const e = c + u, f = r + v, i = f * C + e; if (e >= 0 && f >= 0 && e < C && f < R && hit[i] && !seen[i]) { seen[i] = 1; todo.push(i); } } }
          events.push({ t: it.t, x: it.x, y: it.y, sum, cells, box: [c0 * B, r0 * B, (c1 + 1) * B, (r1 + 1) * B], pair: null }); const e = events.at(-1), kept = events.filter((q) => q.pair); if (sum > 2.5) { if (kept.length >= 24) { const low = kept.reduce((a, z) => a.sum < z.sum ? a : z); if (low.sum < sum) { low.pair = null; e.pair = [it.was.slice(), it.now.slice()]; } } else e.pair = [it.was.slice(), it.now.slice()]; } } }
      }
      cam.matrixWorldAutoUpdate = true; walk.input.enable(false); window.events = events; return { way, straight: Math.hypot(walk.state.x - x0, walk.state.y - y0), events: events.map(({ pair, ...q }, i) => ({ ...q, i, kept: !!pair })) };
    };
    window.show = (i) => {                                               // the whole picture with a frame round the patch; the patch before and after, enlarged
      const { pair: [a, z], box: [x0, y0, x1, y1] } = events[i], cv = document.createElement('canvas'); cv.width = 1600; cv.height = 600; const c = cv.getContext('2d'), put = (px) => { const o = document.createElement('canvas'); o.width = W; o.height = H; const im = new ImageData(W, H); for (let r = 0; r < H; r++) im.data.set(px.subarray((H - 1 - r) * W * 4, (H - r) * W * 4), r * W * 4); for (let k = 3; k < im.data.length; k += 4) im.data[k] = 255; o.getContext('2d').putImageData(im, 0, 0); return o; };
      const A = put(a), Z = put(z), top = H - y1, cx = (x0 + x1) / 2, cy = top + (y1 - y0) / 2, s = Math.max(60, Math.min(300, Math.max(x1 - x0, (y1 - y0) * 2) + 30)), sx = Math.max(0, Math.min(W - s, cx - s / 2)), sy = Math.max(0, Math.min(H - s * 0.46, cy - s * 0.23));
      c.drawImage(Z, 0, 0); c.strokeStyle = '#ff2a2a'; c.lineWidth = 2; c.strokeRect(x0 - 3, top - 3, x1 - x0 + 6, y1 - y0 + 6); c.drawImage(A, sx, sy, s, s * 0.46, 965, 0, 635, 292); c.drawImage(Z, sx, sy, s, s * 0.46, 965, 300, 635, 292); return cv.toDataURL('image/png').split(',')[1];
    };
  });
  const all = []; let metres = 0, frames = 0;
  const run = async (name, yaw) => {
    if (!train) { await p.evaluate(() => { walk.input.enable(true); }); for (const k of pace) await p.keyboard.down(k); } const r = await p.evaluate(([n, yaw]) => watch(n, yaw), [Math.round(seconds * 60), yaw]); if (!train) for (const k of pace) await p.keyboard.up(k);
    metres += r.way; frames += Math.round(seconds * 60); const big = r.events.filter((q) => q.sum > 6), top = r.events.filter((q) => q.kept).sort((a, z) => z.sum - a.sum).slice(0, 5); console.log(`${name.padEnd(12)} ${r.way.toFixed(0).padStart(4)} m: ${String(r.events.length).padStart(4)} patches jumped, ${String(big.length).padStart(3)} you would notice; worst ${top.map((q) => `${q.sum.toFixed(0)} at ${(q.t / 60).toFixed(1)} s`).join(', ') || '-'}`);
    for (const q of top) all.push({ name, ...q, png: await p.evaluate((i) => show(i), q.i) });
  };
  if (train) { for (const id of ['east_line', 'sound_line', 'south_line']) { await p.evaluate(() => settle(-1600, 1180, 180)); const ok = await p.evaluate((id) => { const r = walk.ctx.parts.rides, t = r.list.find((q) => q.id === id) ?? r.list[0]; r.board(t.id, false); for (let i = 0; i < 300; i++) walk.step(1 / 60); return !!walk.state.riding; }, id); if (ok) await run(id, null); else console.log(id, 'not started'); } }
  else for (const id of pick) { const [x, y, yaw] = SPOTS[id]; await p.evaluate(([x, y, yaw]) => settle(x, y, yaw), [x, y, yaw]); await p.evaluate((i) => { window.events = null; }, 0); await run(id, yaw); }
  all.sort((a, z) => z.sum - a.sum); all.slice(0, worst).forEach((q, i) => { writeFileSync(`${out}/${String(i + 1).padStart(2, '0')}-${q.name}-${q.sum.toFixed(0)}.png`, Buffer.from(q.png, 'base64')); }); writeFileSync(`${out}/pops.json`, JSON.stringify(all.map(({ png, ...q }) => q), null, 1));
  console.log(`${metres.toFixed(0)} m, ${frames} pictures; the worst ${Math.min(worst, all.length)} are in the folder`);
} finally { await b?.close(); drop(); }
process.exit(0);

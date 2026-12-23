// A flight over the regions in the order of the eras, by day and into dusk, as a film: node tools/flyover.mjs <film.mp4> [--seconds 84] [--fps 30] [--size 1920x1080]
// or a sheet of single pictures to check the way: node tools/flyover.mjs <folder> --stills 24
// Every picture is drawn on its own and handed to ffmpeg, so a slow computer only takes longer. Needs Game Dump's server on port 8016 and ffmpeg.
import { mkdirSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { chromium } from '../../flight-sim/tests/pw.mjs';
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, seconds = Number(opt('seconds', 84)), fps = Number(opt('fps', 30)), [w, h] = opt('size', '1920x1080').split('x').map(Number), stills = Number(opt('stills', 0)), [out] = args, LOCK = process.env.AA_LOCK ?? '/tmp/above-ambient/chrome.lock', FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
// Where the camera is [x, y, metres above the ground], where it looks [x, y, height above the sea], and how long it takes to get there from the one before
const WAY = [
  [-2790, 2420, 14, -2444, 1596, 190, 0], [-2700, 2080, 34, -2444, 1596, 190, 6], [-2120, 1420, 90, -1690, 440, 130, 6], [-1700, 640, 60, -2000, -300, 110, 6],                                  // Frost Hollow, and out through the gate
  [-1850, -120, 80, -2500, -900, 160, 5], [-2150, -900, 150, -2760, -1980, 700, 5], [-3150, -1500, 520, -2720, -2050, 640, 6], [-2100, -2500, 380, -1000, -2300, 40, 7],                      // Saltgrass, round Cinder Head
  [-900, -2700, 120, -416, -2448, 40, 6], [-250, -2050, 110, -330, -900, 90, 5], [-420, -900, 130, -340, -100, 200, 5], [-700, 500, 170, 100, 2300, 200, 6],                                    // The Sound, The Knuckles
  [-420, 1900, 150, 700, 3100, 420, 6], [260, 3080, 190, 1300, 2900, 900, 6], [1250, 2150, 260, 2060, 2992, 1150, 6], [2350, 1750, 420, 2500, 700, 90, 6],                                       // Bleakmoor, the White Mountain
  [2100, 1050, 120, 2200, 350, 95, 5], [2225, 260, 90, 2350, -400, 300, 5], [2364, -560, 120, 2368, -900, 330, 5], [2312, -1090, 120, 2205, -1560, 300, 4], [2165, -1700, 130, 1900, -2650, 60, 5],   // The Larches, and through The Cut in Windpan
  [1500, -2450, 120, 1900, -2900, 40, 6], [2600, -2960, 60, 1300, -3000, 40, 7], [1500, -3260, 40, 1180, -3640, 60, 7], [1330, -3420, 34, 1130, -3700, 50, 5],                                    // Long Strand, the beach, The Gateposts
];
const total = WAY.reduce((s, p) => s + p[6], 0), knots = []; WAY.reduce((s, p) => { const t = s + p[6]; knots.push(t / total); return t; }, 0);
// A smooth way through the points (a cubic through each, its slope from its neighbours)
function at(u) {
  let i = 0; while (i < WAY.length - 2 && knots[i + 1] < u) i++; const t0 = knots[i], t1 = knots[i + 1], s = (u - t0) / (t1 - t0), P = (k) => WAY[Math.max(0, Math.min(WAY.length - 1, k))], K = (k) => k < 0 ? 2 * knots[0] - knots[1] : k >= WAY.length ? 2 * knots.at(-1) - knots.at(-2) : knots[k];
  return [0, 1, 2, 3, 4, 5].map((c) => { const a = P(i)[c], b = P(i + 1)[c], m0 = (b - P(i - 1)[c]) / (K(i + 1) - K(i - 1)) * (t1 - t0), m1 = (P(i + 2)[c] - a) / (K(i + 2) - K(i)) * (t1 - t0), s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * a + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * b + (s3 - s2) * m1; });
}
const hourAt = (u) => u < 0.55 ? 9.6 + u / 0.55 * 5 : 14.6 + (u - 0.55) / 0.45 * 3.15;                 // sunset is at 17:30

for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* it has just gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); if (!i) console.log('waiting for the other Chrome'); await new Promise((r) => setTimeout(r, 1000)); } }
let b, film = null; const drop = () => { try { rmdirSync(LOCK); } catch { /* gone */ } }; process.on('SIGTERM', () => { film?.kill(); drop(); process.exit(1); });
try {
  b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu'] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`console ${m.type()}:`, m.text().slice(0, 300)); });
  await p.goto(`http://localhost:8016/games/above-ambient/tools/walk.html?layout=f&x=${WAY[0][0]}&y=${WAY[0][1]}&hour=9.6&profiles`); await p.waitForFunction(() => window.walk, null, { timeout: 120000 });
  await p.evaluate(() => {
    document.getElementById('host').style.display = 'none'; walk.setRatio(1); let ground = null;
    window.frame = async ([x, y, up, tx, ty, tz], hour, dt, jpeg) => {                                 // the eye glides over a smoothed ground, never lower than 8 m above the real one
      const { state, land } = walk, real = Math.max(land.height(x, y), land.water(x, y)?.level ?? -1e9); let mean = 0, n = 0; for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) { mean += Math.max(land.height(x + a * 60, y + c * 60), land.water(x + a * 60, y + c * 60)?.level ?? -1e9); n++; } mean /= n;
      ground = ground === null || !dt ? mean : ground + (mean - ground) * Math.min(1, dt * 1.6); const eye = Math.max(real + 8, ground + up); state.hour = hour; state.riding ??= { name: '', to: '', left_s: 0 }; Object.assign(state, { x, y, z: real, eye: eye - real, yaw: (Math.atan2(tx - x, ty - y) * 180 / Math.PI + 360) % 360, pitch: Math.atan2(tz - eye, Math.hypot(tx - x, ty - y)) * 180 / Math.PI });
      walk.input?.look(state.yaw, state.pitch); walk.step(dt || 0.0001); if (!dt) for (let i = 0; i < 400; i++) { walk.step(0.0001); walk.draw(); await new Promise((r) => requestAnimationFrame(r)); if (i > 8 && walk.settled()) break; }
      walk.draw(); const blob = await new Promise((r) => walk.renderer.domElement.toBlob(r, 'image/jpeg', jpeg)), a = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s);
    };
  });
  if (stills) { mkdirSync(out, { recursive: true }); for (let i = 0; i < stills; i++) { const u = i / (stills - 1); writeFileSync(`${out}/${String(i).padStart(2, '0')}.jpg`, Buffer.from(await p.evaluate(([q, t]) => frame(q, t, 0, 0.88), [at(u), hourAt(u)]), 'base64')); } console.log(`${stills} pictures`); }
  else {
    const n = Math.round(seconds * fps), t0 = Date.now(); film = spawn(FFMPEG, ['-v', 'error', '-y', '-f', 'mjpeg', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] }); const done = new Promise((r) => film.on('close', r));
    await p.evaluate(([q, t]) => frame(q, t, 0, 0.9), [at(0), hourAt(0)]);
    for (let i = 0; i < n; i++) { const u = i / (n - 1), jpg = Buffer.from(await p.evaluate(([q, t, dt]) => frame(q, t, dt, 0.92), [at(u), hourAt(u), 1 / fps]), 'base64'); if (!film.stdin.write(jpg)) await new Promise((r) => film.stdin.once('drain', r)); if (i % 300 === 299) console.log(`${i + 1} of ${n}, ${((Date.now() - t0) / (i + 1)).toFixed(0)} ms a picture`); }
    film.stdin.end(); console.log(`ffmpeg ended with ${await done}; ${seconds} s, ${(statSync(out).size / 1048576).toFixed(1)} MB`);
  }
} finally { await b?.close(); drop(); }
process.exit(0);

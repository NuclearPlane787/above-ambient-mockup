// One picture of every formation in the walk, with its name: node tools/formation-sheet.mjs <out.jpg> [--only anvil,tent] [--dir <folder>] [--keep] [--from <deg>] [--far 1.6]
// It chooses for each a place to stand where the land lets you see most of it, from its front if it can, with the sun behind you or
// beside you. Where trees stand in the way it rises above them. --at "anvil:-3010,2300;..." says where to stand instead. The pictures go through tools/walkshots.mjs (headless Chrome, its lock, the server on port 8016).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../flight-sim/tests/pw.mjs';
import { landAt } from './shape.mjs';
import { sunAt } from '../src/walk/sun.js';
import { all } from '../src/formations/list.js';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, keep = args.includes('--keep') && args.splice(args.indexOf('--keep'), 1);
const only = opt('only', '')?.split(',').filter(Boolean), dir = opt('dir', '/tmp/above-ambient/sheet'), from = opt('from', null), far = Number(opt('far', '1.6')), stand = Object.fromEntries(opt('at', '').split(';').filter(Boolean).map((t) => { const [id, xy] = t.split(':'); return [id, xy.split(',').map(Number)]; })), out = args[0], root = new URL('../', import.meta.url), RAD = Math.PI / 180;
const L = JSON.parse(readFileSync(new URL('world/layouts/f.json', root), 'utf8')), h = await landAt(), W = 640, H = 400, HALF = Math.tan(31 * RAD), list = all(L).filter((f) => !only.length || only.includes(f.id));
// In the page, before the picture: how many trunks stand between you and it? Then up, and look at it from there
const rise = (f, z, d) => `document.getElementById('host').style.display = 'none'; const s = walk.state, q = [], a = Math.atan2(${f.x} - s.x, ${f.y} - s.y), c = Math.cos(a), e = Math.sin(a); walk.ctx.parts.plants?.scatter?.solids?.(s.x, s.y, 80, q); let n = 0; for (const b of q) { const u = b.x - s.x, v = b.y - s.y, on = u * e + v * c, off = Math.abs(u * c - v * e); if (on > 2 && on < ${Math.round(d * 0.7)} && off < 3 + on * 0.2 && b.z1 - b.z0 > 4) n++; } if (n > 1) { s.eye = 1.7 + Math.min(22, 8 + n * 2); } const p = Math.atan2(${z.toFixed(1)} - s.z - s.eye, ${d.toFixed(1)}) * 180 / Math.PI; walk.input?.look(a * 180 / Math.PI, p); s.yaw = (a * 180 / Math.PI + 360) % 360; s.pitch = p;`;
const turn = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
export function viewOf(f) {
  const g = Math.max(0, h(f.x, f.y)), tall = f.height_m, need = Math.max(tall * 0.62 / HALF, f.width_m * 0.6 / (HALF * W / H)) * far; let best = null;
  const own = stand[f.id], bear = own ? (Math.atan2(own[0] - f.x, own[1] - f.y) / RAD + 360) % 360 : 0; for (let b = own ? bear : 0; b < (own ? bear + 1 : 360); b += 10) for (const k of own ? [1] : [0.8, 1, 1.3, 1.8]) {
    const d = own ? Math.hypot(own[0] - f.x, own[1] - f.y) : need * k + f.width_m * 0.3, x = f.x + Math.sin(b * RAD) * d, y = f.y + Math.cos(b * RAD) * d; if (Math.abs(x) > 3990 || Math.abs(y) > 3990) continue;
    const z = Math.max(0.3, h(x, y)) + 1.7; let seen = 0; const N = 12;                                                  // how much of its height stands clear of the land in front
    for (let i = 0; i < N; i++) { const top = g + tall * (i + 0.5) / N; let ok = true; for (let s = 8; s < d - f.width_m * 0.45; s += 8) { const t = s / d; if (h(x + (f.x - x) * t, y + (f.y - y) * t) > z + (top - z) * t) { ok = false; break; } } seen += ok ? 1 : 0; }
    const yaw = (b + 180) % 360, steep = Math.hypot(h(x + 4, y) - h(x - 4, y), h(x, y + 4) - h(x, y - 4)) / 8; let sun = null; for (const hour of [9, 10.5, 12.5, 14.5, 16]) { const a = sunAt(hour), off = turn(a.az, b), s = off < 25 ? 0.6 : off < 85 ? 1 : off < 115 ? 0.6 : 0.1; if (!sun || s > sun.s) sun = { s, hour }; }
    const up = Math.abs(Math.atan2(g + tall * 0.5 - z, d) / RAD), score = seen / N * 4 + sun.s * 1.2 - turn(b, from === null ? f.yaw_deg ?? 0 : Number(from)) / 180 * 1.4 - (steep > 0.6 ? 0.8 : 0) - Math.max(0, up - 14) / 14 - Math.abs(k - 1) * 0.4;
    if (!best || score > best.score) best = { name: f.id, x: Math.round(x), y: Math.round(y), yaw, pitch: Math.round(Math.atan2(g + tall * 0.42 - z, d) / RAD * 10) / 10, hour: sun.hour, exact: true, score, seen: seen / N, d: Math.round(d), js: rise(f, g + tall * 0.42, d) };
  }
  return best;
}
const LOCK = process.env.AA_LOCK ?? '/tmp/above-ambient/chrome.lock', views = list.map(viewOf); mkdirSync(dir, { recursive: true }); writeFileSync(`${dir}/views.json`, JSON.stringify(views, null, 1));
if (!keep) execFileSync(process.execPath, [fileURLToPath(new URL('walkshots.mjs', import.meta.url)), `${dir}/views.json`, dir, '--size', `${W}x${H}`, '--ratio', '1.5'], { stdio: 'inherit' });
if (out) {
  const cell = (f) => { const p = `${dir}/${f.id}.png`; return `<figure>${existsSync(p) ? `<img src="data:image/png;base64,${readFileSync(p).toString('base64')}">` : '<i></i>'}<figcaption><b>${f.name}</b> <span>${L.regions.find((r) => r.id === f.region)?.name ?? ''} · ${Math.round(f.height_m)} m</span></figcaption></figure>`; }, cols = list.length > 30 ? 7 : list.length > 12 ? 5 : Math.min(4, list.length);
  for (let i = 0; ; i++) { try { mkdirSync(LOCK); break; } catch { try { if (Date.now() - statSync(LOCK).mtimeMs > 15 * 60e3) { rmdirSync(LOCK); continue; } } catch { /* gone */ } if (i > 900) throw new Error('Chrome lock held for 15 minutes'); await new Promise((r) => setTimeout(r, 1000)); } }
  const b = await chromium.launch({ headless: true, channel: 'chrome', args: ['--mute-audio'] });
  try { const p = await b.newPage({ viewport: { width: cols * 412 + 12, height: 800 } }); await p.setContent(`<style>body{margin:0;padding:6px;background:#14181c;font:15px/1.3 system-ui;color:#e8e4dc;display:grid;grid-template-columns:repeat(${cols},1fr);gap:8px}figure{margin:0}img,i{width:100%;display:block;aspect-ratio:8/5;background:#333;border-radius:3px}figcaption{padding:3px 2px 5px}span{color:#9aa4ab;font-size:13px}</style>${list.map(cell).join('')}`); await p.screenshot({ path: out, type: 'jpeg', quality: 86, fullPage: true }); } finally { await b.close(); try { rmdirSync(LOCK); } catch { /* gone */ } }
  console.log(`${list.length} formations in ${out}`);
}
process.exit(0);

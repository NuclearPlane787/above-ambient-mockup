// The same layout gives the same bytes in Node and in Chrome: SHA-256 of the heights, water and ice, at 4 m.
//   node tests/browser-determinism.mjs [layout ids]      default: every layout in the index
// Needs Game Dump's server on port 8016. Takes the shared Chrome lock.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from '../../flight-sim/tests/pw.mjs';
import { generate } from '../src/gen/generate.js';

const BASE = 'http://localhost:8016/games/above-ambient/', KEYS = ['h', 'waterKind', 'waterLevel', 'frozen', 'ice'], LOCK = '/tmp/above-ambient/chrome.lock';
const layouts = new URL('../world/layouts/', import.meta.url), index = JSON.parse(readFileSync(new URL('index.json', layouts), 'utf8'));
const ids = process.argv.length > 2 ? process.argv.slice(2) : index.map((e) => e.id);
mkdirSync('/tmp/above-ambient', { recursive: true });
for (let tries = 0; ; tries++) {
  try { mkdirSync(LOCK); break; } catch (e) { if (e.code !== 'EEXIST' || tries >= 300) throw e; }
  if (!tries) console.log('waiting for the other Chrome to finish');
  await sleep(2000);
}
let browser, failed = 0;
try {
  browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  const page = await browser.newPage();
  await page.goto(`${BASE}briefs/`);                     // any page of this origin that runs nothing itself
  console.log(`Node ${process.version}, Chrome ${browser.version()}`);
  for (const id of ids) {
    const entry = index.find((e) => e.id === id); if (!entry) throw new Error(`no layout "${id}"`);
    const layout = JSON.parse(readFileSync(new URL(entry.file, layouts), 'utf8'));   // one reading for both: the file may be being edited
    const here = generate(layout, { step: 4 });
    const there = await page.evaluate(async ([base, L, keys]) => {
      const { generate } = await import(`${base}src/gen/generate.js`), w = generate(L, { step: 4 }), out = {};
      for (const k of keys) out[k] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', w[k]))].map((b) => b.toString(16).padStart(2, '0')).join('');
      return out;
    }, [BASE, layout, KEYS]);
    for (const k of KEYS) {
      const a = here[k], mine = createHash('sha256').update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)).digest('hex'), ok = mine === there[k];
      if (!ok) failed++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${id} ${k.padEnd(10)} ${mine.slice(0, 16)}${ok ? '' : ` in Node, ${there[k].slice(0, 16)} in Chrome`}`);
    }
  }
} finally {
  await browser?.close();
  rmdirSync(LOCK);
}
console.log(failed ? `FAIL: ${failed}` : 'PASS');
process.exitCode = failed ? 1 : 0;

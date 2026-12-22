// node tools/export.mjs [layout id] [--map] [--out <folder>] [--samples <file>]
// Writes world/export/world.json and height.png from a layout (default: the one marked chosen in the index), at full
// size, or into --out. --samples writes a few thousand of the generator's own heights for tests/readback.py. --map also saves the planner's labelled map as map.png (needs Game Dump's server on port 8016).
import { readFileSync, writeFileSync, mkdirSync, rmdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { heightPng, decodePng, worldJson, worldText } from '../src/export.js';

const root = new URL('../', import.meta.url), args = process.argv.slice(2), given = {};
for (const name of ['--out', '--samples']) {
  const i = args.indexOf(name); if (i < 0) continue;
  if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`${name} needs a path`);
  given[name] = args.splice(i, 2)[1];
}
const out = given['--out'] ? pathToFileURL(resolve(given['--out']) + '/') : new URL('world/export/', root);
const wanted = args.find((a) => !a.startsWith('--')), unknown = args.find((a) => a.startsWith('--') && a !== '--map');
if (unknown) throw new Error(`unknown option ${unknown}`);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const index = readJson('world/layouts/index.json');
const entry = index.find((e) => wanted ? e.id === wanted : e.chosen);
if (!entry) throw new Error(wanted ? `no layout "${wanted}"; there are: ${index.map((e) => e.id).join(', ')}` : 'no layout is marked chosen: name one');

const { generate } = await import('../src/gen/generate.js');
const layout = readJson(`world/layouts/${entry.file}`), t0 = performance.now();
const world = await generate(layout, { step: 4 });
const png = await heightPng(world), back = await decodePng(png);
let worst = 0;                                          // read back before anything is written
for (let i = 0; i < world.h.length; i++) worst = Math.max(worst, Math.abs(back.data[i] / 65535 * 1500 - 60 - world.h[i]));
if (!(worst < 0.012)) throw new Error(`height.png is ${worst.toFixed(3)} m off the generated heights: are some outside -60 to 1440 m?`);
mkdirSync(out, { recursive: true });
const text = worldText(worldJson(layout, world));
writeFileSync(new URL('height.png', out), png);
writeFileSync(new URL('world.json', out), text);
console.log(`${entry.id} (${layout.name}): height.png ${world.n} x ${world.n}, ${(png.length / 1e6).toFixed(2)} MB; world.json ${(text.length / 1e3).toFixed(0)} kB; ${((performance.now() - t0) / 1000).toFixed(1)} s`);

if (given['--samples']) {                               // [column, row, metres]: a scatter that no flip or turn of the map leaves alone
  const points = []; for (let i = 0; i < world.h.length; i += 1009) points.push([i % world.n, Math.floor(i / world.n), world.h[i]]);
  writeFileSync(given['--samples'], JSON.stringify({ layout: entry.id, samples: world.n, points }));
  console.log(`${points.length} sample heights`);
}

if (args.includes('--map')) {
  const lock = '/tmp/above-ambient/chrome.lock';        // one headless Chrome at a time, across every script
  mkdirSync('/tmp/above-ambient', { recursive: true });
  for (let tries = 0; ; tries++) {
    try { mkdirSync(lock); break; } catch (e) { if (e.code !== 'EEXIST' || tries >= 300) throw e; }
    if (!tries) console.log('waiting for the other Chrome to finish');
    await sleep(2000);
  }
  let browser;
  try {
    const { chromium } = await import('../../flight-sim/tests/pw.mjs');
    browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
    const page = await browser.newPage();
    await page.goto(`http://localhost:8016/games/above-ambient/index.html?layout=${encodeURIComponent(entry.id)}&export=map`);
    await page.waitForFunction(() => typeof window.AA?.mapPng === 'function', null, { timeout: 60000 });
    await page.evaluate(async () => { await window.AA.ready; });
    const data = Buffer.from((await page.evaluate(() => window.AA.mapPng())).replace(/^data:[^,]*,/, ''), 'base64');
    if (data.toString('latin1', 1, 4) !== 'PNG') throw new Error('AA.mapPng() did not return a PNG');
    writeFileSync(new URL('map.png', out), data);
    console.log(`map.png ${data.readUInt32BE(16)} x ${data.readUInt32BE(20)}, ${(data.length / 1e6).toFixed(2)} MB`);
  } finally {
    await browser?.close();
    rmdirSync(lock);
  }
}

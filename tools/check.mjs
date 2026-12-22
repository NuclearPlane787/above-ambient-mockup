// node tools/check.mjs <layout id or file> [--step 4] [--verbose]: make the world and print the checks. Exit 1 on a failure.
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChecks } from '../src/checks.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'world', 'layouts');
export function loadLayout(name) {
  let file = existsSync(name) ? name : join(DIR, `${name}.json`);
  if (!existsSync(file)) { const hit = JSON.parse(readFileSync(join(DIR, 'index.json'), 'utf8')).find((l) => l.id === name); if (!hit) throw new Error(`no layout "${name}"`); file = join(DIR, hit.file); }
  return JSON.parse(readFileSync(file, 'utf8'));
}
export async function makeWorld(layout, step) { const { generate } = await import('../src/gen/generate.js'); return generate(layout, { step }); }
export const option = (args, name, other) => { const i = args.indexOf(`--${name}`); return i < 0 ? other : args[i + 1]; };

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2), step = +option(args, 'step', 4), verbose = args.includes('--verbose'), name = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--step');
  if (!name) { console.error('usage: node tools/check.mjs <layout id or file> [--step 4] [--verbose]'); process.exit(2); }
  const layout = loadLayout(name), t0 = performance.now(), world = await makeWorld(layout, step), t1 = performance.now(), res = runChecks(layout, world), t2 = performance.now();
  console.log(`${layout.id ?? name}: ${layout.name ?? ''}  step ${step} m${res.approximate ? ' (approximate)' : ''}  generated in ${Math.round(t1 - t0)} ms, checked in ${Math.round(t2 - t1)} ms`);
  for (const c of res.checks) {
    console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.id.padEnd(9)} ${c.summary}  [${Math.round(c.ms)} ms]`);
    for (const i of c.items) if (!i.ok || verbose) console.log(`     ${i.ok ? '+' : '-'} ${i.text}`);
  }
  console.log(res.ok ? 'ALL PASS' : `FAILED: ${res.checks.filter((c) => !c.ok).map((c) => c.id).join(', ')}`);
  process.exitCode = res.ok ? 0 : 1;
}

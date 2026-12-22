// Write a layout file back in the house shape, one item per line: node tools/fmt.mjs world/layouts/b.json
import { readFileSync, writeFileSync } from 'node:fs';
export const layoutText = (L) => '{\n' + Object.entries(L).map(([k, v]) => JSON.stringify(k) + ': ' + (Array.isArray(v) && v.length && typeof v[0] === 'object' && !Array.isArray(v[0]) ? '[\n  ' + v.map((q) => JSON.stringify(q)).join(',\n  ') + '\n]' : JSON.stringify(v))).join(',\n') + '\n}\n';
if (process.argv[2]) writeFileSync(process.argv[2], layoutText(JSON.parse(readFileSync(process.argv[2], 'utf8'))));

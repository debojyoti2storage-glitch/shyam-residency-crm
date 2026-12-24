// Copies apps-script/Core.js to docs/demo/core.js so the browser demo runs the same rules.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SOURCE = fileURLToPath(new URL('../apps-script/Core.js', import.meta.url));
export const TARGET = fileURLToPath(new URL('../docs/demo/core.js', import.meta.url));
export const BANNER =
  '// GENERATED FILE, do not edit. Source: apps-script/Core.js. Regenerate: node scripts/sync-core.mjs\n';

export function buildDemoCore(source) {
  return BANNER + source.replace(/\r\n/g, '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(TARGET, buildDemoCore(readFileSync(SOURCE, 'utf8')));
  console.log('Wrote docs/demo/core.js');
}

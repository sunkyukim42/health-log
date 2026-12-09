// Run: node tests/engine.test.mjs
// Re-runs itself with TZ=America/Los_Angeles so the local-date case is checked in PST.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.env.TZ !== 'America/Los_Angeles') {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
    stdio: 'inherit',
    env: { ...process.env, TZ: 'America/Los_Angeles' },
  });
  process.exit(r.status ?? 1);
}

const E = await import('../engine.js');
const { runAll } = await import('./cases.mjs');

const results = runAll(E);
let failed = 0;
console.log(`TZ=${process.env.TZ} (offset ${new Date('2026-12-15T06:00:00Z').getTimezoneOffset()}분)\n`);
for (const r of results) {
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}`);
  for (const e of r.errors) console.log(`        - ${e}`);
  for (const n of r.notes) console.log(`        · ${n}`);
  if (!r.pass) failed++;
}
console.log(`\n${results.length - failed}/${results.length} 통과`);
process.exit(failed ? 1 : 0);

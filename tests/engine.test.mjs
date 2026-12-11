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

const { readFile, readdir } = await import('node:fs/promises');
const B = await import('../tools/build.mjs');
const root = fileURLToPath(new URL('..', import.meta.url));

// Node-only: build output must give index.html, engine.js and sw.js one shared version per deploy.
async function buildCase() {
  const errors = [];
  const ok = (c, m) => { if (!c) errors.push(m); };
  const a = B.buildId({ VERCEL_GIT_COMMIT_SHA: 'abcdef1234567890' }, new Date('2027-01-01T00:00:00Z'));
  const b = B.buildId({ VERCEL_GIT_COMMIT_SHA: 'abcdef1234567890' }, new Date('2027-01-02T00:00:00Z'));
  ok(a.startsWith('abcdef12-') && a !== b, `buildId: commit + time (${a}, ${b})`);
  ok(B.buildId({}, new Date()).startsWith('local-'), 'buildId: local fallback');
  const html = B.stamp(await readFile(`${root}index.html`, 'utf8'), a);
  const sw = B.stamp(await readFile(`${root}sw.js`, 'utf8'), a);
  ok(html.includes(`from './engine.js?v=${a}'`), 'index.html imports engine.js?v=<build>');
  ok(sw.includes(`const VERSION = '${a}'`) && sw.includes('`hr-${VERSION}`') && sw.includes('`./engine.js?v=${VERSION}`'), 'sw.js cache name + engine URL use the same build');
  ok(!html.includes('__BUILD__') && !sw.includes('__BUILD__'), 'no placeholder left');
  ok(html.includes('업데이트 적용') && sw.includes("e.data === 'skipWaiting'") && !/install[\s\S]{0,200}skipWaiting\(\)/.test(sw), '새 버전은 대기 → 배너에서 적용');
  const { spawnSync } = await import('node:child_process');
  const out = spawnSync(process.execPath, [`${root}tools/build.mjs`], { env: { ...process.env, BUILD_ID: 'test-build' }, encoding: 'utf8' });
  ok(out.status === 0, `build exits 0: ${out.stderr}`);
  const files = await readdir(`${root}dist`, { recursive: true });
  ok(['index.html', 'sw.js', 'engine.js', 'manifest.webmanifest', 'icon-180.png'].every((f) => files.includes(f)), `dist files: ${files.join(', ')}`);
  ok((await readFile(`${root}dist/sw.js`, 'utf8')).includes("'test-build'"), 'dist/sw.js stamped');
  return { id: 'B1', name: '배포 버전: index.html · engine.js · sw.js 캐시 이름이 한 빌드 ID로 같이 바뀜', pass: !errors.length, errors, notes: [] };
}

const results = [...runAll(E), await buildCase()];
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

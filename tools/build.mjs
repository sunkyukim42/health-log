// Vercel build: copies the app to dist/ and stamps one version into index.html and sw.js.
// node tools/build.mjs  (BUILD_ID overrides; on Vercel the commit SHA is used)
import { mkdir, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'dist');
const STAMPED = ['index.html', 'sw.js'];
const COPIED = ['engine.js', 'manifest.webmanifest', 'icon-180.png', 'tests/cases.mjs'];

export function buildId(env = process.env, now = new Date()) {
  if (env.BUILD_ID) return env.BUILD_ID;
  const sha = env.VERCEL_GIT_COMMIT_SHA;
  const stamp = now.toISOString().replace(/\D/g, '').slice(0, 12);
  return sha ? `${sha.slice(0, 8)}-${stamp}` : `local-${stamp}`;
}

export const stamp = (text, id) => text.replaceAll('__BUILD__', id);

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const id = buildId();
  await rm(out, { recursive: true, force: true });
  for (const f of [...STAMPED, ...COPIED]) {
    await mkdir(dirname(join(out, f)), { recursive: true });
    if (STAMPED.includes(f)) await writeFile(join(out, f), stamp(await readFile(join(root, f), 'utf8'), id));
    else await copyFile(join(root, f), join(out, f));
  }
  const left = (await Promise.all(STAMPED.map((f) => readFile(join(out, f), 'utf8')))).some((t) => t.includes('__BUILD__'));
  if (left) throw new Error('build: __BUILD__ placeholder left in output');
  console.log(`build ${id} → dist/`);
}

/* Builds the public static site without publishing workspace or preview files.
 * Entry point: node scripts/build.mjs; output: dist/ for Cloudflare Pages.
 * Dependencies: Node.js standard library and git, which names the release. */
import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import { buildDexPages } from './dex/render.mjs';
import { copyPublic } from './public-files.mjs';
import { versionAssets } from './version-assets.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = join(root, 'dist');
const publicFiles = [
  'index.html', 'favicon.svg', 'robots.txt', 'sitemap.xml',
  'brand', 'css', 'docs', 'guides', 'js', 'tools', '.well-known',
  'install.sh', '_headers', '_redirects', '404.html',
];

await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
for (const file of publicFiles) {
  await copyPublic(join(root, file), join(destination, file));
}
await buildDexPages(destination);
await versionAssets(destination);
// Daily copies of the data pages are stored under this name. Local changes make it one that has none.
const release = execFileSync('git', ['describe', '--always', '--dirty', '--exclude=*', '--abbrev=12'], { cwd: root, encoding: 'utf8' }).trim();
await writeFile(join(destination, 'dex', 'release.json'), `${JSON.stringify({ release })}\n`);
console.log('Built public website in dist/');

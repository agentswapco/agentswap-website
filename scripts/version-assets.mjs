/* Moves built scripts and styles into folders named after their content and updates the pages.
 * Browsers keep these files for hours, so a changed file needs a new address to match the new pages.
 * Exports: versionAssets. Dependencies: Node.js standard library. */
// @ts-check
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** The base stylesheet keeps its address, so pages that use nothing else stay byte-identical between releases. A change
 * to it can take hours to reach returning visitors; new pages must not depend on one. */
const FIXED = new Set(['css/style.css']);

/** @param {string} root @param {string} folder @param {string} extension @returns {Promise<string[]>} Paths from the root, sorted */
async function filesIn(root, folder, extension) {
  const names = await readdir(join(root, folder), { recursive: true });
  return names.filter((name) => name.endsWith(extension)).map((name) => join(folder, name)).filter((name) => !FIXED.has(name)).sort();
}

/** @param {string} root @param {string} folder @returns {Promise<string>} The folder name that now holds the files */
async function moveToHash(root, folder) {
  const files = await filesIn(root, folder, `.${folder}`);
  const hash = createHash('sha256');
  for (const name of files) hash.update(name).update(await readFile(join(root, name)));
  const version = hash.digest('hex').slice(0, 10);
  for (const name of files) {
    const target = join(root, folder, version, name.slice(folder.length + 1));
    await mkdir(dirname(target), { recursive: true });
    await rename(join(root, name), target);
  }
  return version;
}

/** @param {string} root Root of the built site. @returns {Promise<string>} Name of this set of scripts and styles */
export async function versionAssets(root) {
  const js = await moveToHash(root, 'js');
  const css = await moveToHash(root, 'css');
  for (const name of await filesIn(root, '.', '.html')) {
    const html = await readFile(join(root, name), 'utf8');
    const updated = html.replace(/"\/(js|css)\/([^"]+)"/g, (match, folder, path) =>
      (FIXED.has(`${folder}/${path}`) ? match : `"/${folder}/${folder === 'js' ? js : css}/${path}"`));
    if (updated !== html) await writeFile(join(root, name), updated);
  }
  return `${js}-${css}`;
}

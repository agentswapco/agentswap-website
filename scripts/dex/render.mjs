/* Writes the DEX data section into the built site from the committed snapshot.
 * Exports: buildDexPages. Dependencies: hub-page, chain-page, chains, data/dex-snapshot.json. */
// @ts-check
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { chainPage } from './chain-page.mjs';
import { CHAINS } from './chains.mjs';
import { hubPage } from './hub-page.mjs';

/** @typedef {import('./tables.mjs').Row} Row */

const SNAPSHOT = new URL('../../data/dex-snapshot.json', import.meta.url);

/** @param {string} destination Root of the built site. */
export async function buildDexPages(destination) {
  const source = await readFile(SNAPSHOT, 'utf8');
  /** @type {{ date: string, chains: Row[] }} */
  const { date, chains } = JSON.parse(source);
  const rows = new Map(chains.map((row) => [row.chainId, row]));
  const directory = join(destination, 'dex');
  await mkdir(directory, { recursive: true });
  for (const chain of CHAINS) {
    const row = rows.get(chain.id);
    if (!row) throw new Error(`The snapshot has no data for ${chain.name}`);
    await writeFile(join(directory, `${chain.slug}.html`), chainPage(chain, row, date));
  }
  await writeFile(join(directory, 'index.html'), hubPage(rows, date));
  await writeFile(join(directory, 'snapshot.json'), source);
}

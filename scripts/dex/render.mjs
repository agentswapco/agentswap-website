/* Writes the DEX data section into the built site from the committed snapshot and daily readings.
 * Exports: buildDexPages. Dependencies: hub-page, chain-page, dashboard, chains, data/dex-snapshot.json, data/dex/. */
// @ts-check
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { chainPage } from './chain-page.mjs';
import { CHAINS } from './chains.mjs';
import { dashboardPage } from './dashboard/page.mjs';
import { hubPage } from './hub-page.mjs';

/** @typedef {import('./tables.mjs').Row} Row */

const SNAPSHOT = new URL('../../data/dex-snapshot.json', import.meta.url);
/** Daily on-chain readings, written by onchain/update.mjs. Chains without them keep the plain page. */
const READINGS = new Map([['robinhood-chain', new URL('../../data/dex/robinhood-chain.json', import.meta.url)]]);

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
    const readings = READINGS.get(chain.slug);
    const page = readings ? dashboardPage(chain, row, date, JSON.parse(await readFile(readings, 'utf8'))) : chainPage(chain, row, date);
    await writeFile(join(directory, `${chain.slug}.html`), page);
  }
  await writeFile(join(directory, 'index.html'), hubPage(rows, date));
  await writeFile(join(directory, 'snapshot.json'), source);
}

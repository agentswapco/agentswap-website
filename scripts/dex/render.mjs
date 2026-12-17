/* Writes the DEX data section into the built site from the committed snapshot, daily readings and lists of the largest pools.
 * Exports: buildDexPages. Dependencies: hub-page, exchanges/page, dashboard/, chains, onchain/sources, pools/list, data/dex-snapshot.json,
 * data/dex/, data/dex-pools/. */
// @ts-check
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { CHAINS } from './chains.mjs';
import { buildModel } from './dashboard/model.mjs';
import { dashboardPage } from './dashboard/page.mjs';
import { exchangesPage } from './exchanges/page.mjs';
import { hubPage } from './hub-page.mjs';
import { SOURCES } from './onchain/sources.mjs';
import { loadStore } from './onchain/store.mjs';
import { loadList, loadNames } from './pools/list.mjs';

/** @typedef {import('./tables.mjs').Row} Row */
/** @typedef {import('./onchain/store.mjs').Store} Store */

const SNAPSHOT = new URL('../../data/dex-snapshot.json', import.meta.url);

/** The page for all chains adds them up day by day, so days after the last one they all have are left out.
 * @param {Store[]} stores @returns {Store[]} */
function upToSharedDay(stores) {
  const last = stores.map(({ days }) => days[days.length - 1]).sort()[0];
  return stores.map((store) => {
    const end = store.days.indexOf(last) + 1;
    /** @template T @param {T[]} series */
    const cut = (series) => series.slice(0, end);
    return {
      ...store, days: cut(store.days), blocks: cut(store.blocks),
      tokens: store.tokens.map((token) => ({ ...token, supply: cut(token.supply) })),
      pools: store.pools.map((pool) => ({ ...pool, held: pool.held.map(cut), rate: cut(pool.rate) })),
    };
  });
}

/** @param {string} destination Root of the built site. */
export async function buildDexPages(destination) {
  const snapshot = await readFile(SNAPSHOT, 'utf8');
  /** @type {{ date: string, chains: Row[] }} */
  const { date, chains: rows } = JSON.parse(snapshot);
  const listed = CHAINS.map((chain) => {
    const row = rows.find(({ chainId }) => chainId === chain.id);
    const source = SOURCES.find(({ chainId }) => chainId === chain.id);
    if (!row || !source) throw new Error(`No data for ${chain.name}`);
    return { chain, row, source };
  });
  const stores = await Promise.all(listed.map(({ source }) => loadStore(source.slug, source.chainId)));
  const unfinished = listed.filter((_, index) => !stores[index].searched).map(({ chain }) => chain.name);
  if (unfinished.length) throw new Error(`The history of ${unfinished.join(', ')} is not complete: run scripts/dex/onchain/update.mjs`);
  const names = await loadNames();
  const lists = await Promise.all(listed.map(({ source }) => loadList(source.slug, source.chainId)));
  /** @param {Store[]} days */
  const modelled = (days) => listed.map((entry, index) => ({
    ...entry, model: buildModel(days[index], entry.source, { list: lists[index], names: names[entry.source.chainId] ?? {} }),
  }));
  const directory = join(destination, 'dex');
  await mkdir(directory, { recursive: true });
  for (const { chain, row, source, model } of modelled(stores)) {
    await writeFile(join(directory, `${chain.slug}.html`), dashboardPage(chain, row, date, model, source));
  }
  const shared = modelled(upToSharedDay(stores));
  await writeFile(join(directory, 'index.html'), hubPage(shared, date));
  const times = lists.flatMap((list) => (list ? [list.generated_at] : []));
  const venues = shared.map((entry, index) => ({ ...entry, venues: lists[index]?.venues ?? null }));
  await writeFile(join(directory, 'exchanges.html'), exchangesPage(venues, times.length ? Math.min(...times) : null));
  await writeFile(join(directory, 'snapshot.json'), snapshot);
}

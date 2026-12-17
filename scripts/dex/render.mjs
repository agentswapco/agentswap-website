/* Writes the DEX data section into the built site from the committed snapshot, daily readings and lists of the largest pools,
 * and adds the pages of single tokens and exchanges to the sitemap. Exports: buildDexPages. Dependencies: hub-page, exchanges/,
 * tokens/page, taxes/, dashboard/, chains, onchain/sources, pools/list, data/dex-snapshot.json, data/dex/, data/dex-pools/, data/dex-taxes/. */
// @ts-check
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { CHAINS } from './chains.mjs';
import { buildModel } from './dashboard/model.mjs';
import { dashboardPage } from './dashboard/page.mjs';
import { exchangePage } from './exchanges/detail-page.mjs';
import { exchangeDetails } from './exchanges/detail.mjs';
import { exchangesPage } from './exchanges/page.mjs';
import { hubPage } from './hub-page.mjs';
import { SOURCES } from './onchain/sources.mjs';
import { loadStore } from './onchain/store.mjs';
import { loadList, loadNames } from './pools/list.mjs';
import { loadTaxes } from './taxes/list.mjs';
import { taxFact, taxPages } from './taxes/page.mjs';
import { indexed, tokenPage } from './tokens/page.mjs';

/** @typedef {import('./tables.mjs').Row} Row */
/** @typedef {import('./onchain/store.mjs').Store} Store */

const SNAPSHOT = new URL('../../data/dex-snapshot.json', import.meta.url);
const ORIGIN = 'https://agentswap.co';

/** @typedef {{ chain: import('./chains.mjs').Chain, source: import('./onchain/sources.mjs').Source, model: import('./dashboard/model.mjs').Model }} Modelled */

/** Writes pages below the root of the site and returns those for the sitemap.
 * @param {string} destination @param {{ path: string, html: string, indexed: boolean }[]} pages @returns {Promise<string[]>} */
async function writePages(destination, pages) {
  for (const { path, html } of pages) {
    const file = join(destination, `${path.slice(1)}.html`);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, html);
  }
  return pages.filter((page) => page.indexed).map(({ path }) => path);
}

/** One page for every token of every chain; each links to the tokens with the same ticker on the other chains. A link goes only to
 * a page that search engines may list, as the chain pages do. @param {Modelled[]} chains
 * @param {Map<string, import('./taxes/list.mjs').TaxRow>[]} taxes Measured taxes of each chain by address */
function tokenPages(chains, taxes) {
  const all = chains.flatMap(({ chain, model }) => model.details.map((detail) => ({ chain, detail })));
  /** @param {string} ticker */
  const key = (ticker) => ticker.toUpperCase();
  return chains.flatMap(({ chain, source, model }, index) => model.details.map((detail) => ({
    path: detail.path, indexed: indexed(detail),
    html: tokenPage({ chain, source, detail, days: model.days, tax: taxFact(chain, taxes[index].get(detail.address)),
      others: all.filter((other) => other.chain !== chain && key(other.detail.ticker) === key(detail.ticker) && indexed(other.detail)).map((other) => ({ chain: other.chain, path: other.detail.path })) }),
  })));
}

/** Pages built here are listed after the hand-written entries. @param {string} destination @param {string[]} paths @param {string} date */
async function extendSitemap(destination, paths, date) {
  const file = join(destination, 'sitemap.xml');
  const entries = paths.map((path) => `  <url>\n    <loc>${ORIGIN}${path}</loc>\n    <lastmod>${date}</lastmod>\n    <priority>0.5</priority>\n  </url>\n`).join('');
  await writeFile(file, (await readFile(file, 'utf8')).replace('</urlset>', `${entries}</urlset>`));
}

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
  const taxes = await Promise.all(listed.map(({ source }) => loadTaxes(source.slug, source.chainId)));
  /** @param {Store[]} days */
  const modelled = (days) => listed.map((entry, index) => ({
    ...entry, model: buildModel(days[index], entry.source, { list: lists[index], names: names[entry.source.chainId] ?? {} }),
  }));
  const directory = join(destination, 'dex');
  await mkdir(directory, { recursive: true });
  const own = modelled(stores);
  for (const { chain, row, source, model } of own) {
    await writeFile(join(directory, `${chain.slug}.html`), dashboardPage(chain, row, date, model, source));
  }
  const shared = modelled(upToSharedDay(stores));
  await writeFile(join(directory, 'index.html'), hubPage(shared, date));
  const times = lists.flatMap((list) => (list ? [list.generated_at] : []));
  const venues = shared.map((entry, index) => ({ ...entry, venues: lists[index]?.venues ?? null }));
  await writeFile(join(directory, 'exchanges.html'), exchangesPage(venues, times.length ? Math.min(...times) : null));
  await writeFile(join(directory, 'snapshot.json'), snapshot);
  const days = shared[0].model.days;
  const exchanges = exchangeDetails(venues).map((detail) => ({ path: detail.path, html: exchangePage(detail, days), indexed: true }));
  const taxed = taxPages(own.map(({ chain, source, model }, index) => ({ chain, list: taxes[index],
    names: { ...Object.fromEntries((lists[index]?.top_pools ?? []).flatMap(({ tokens }) => tokens.map(({ address, symbol }) => [address, { symbol }]))), ...names[source.chainId] },
    pages: new Map(model.details.map(({ address, ticker, path }) => [address, { ticker, path }])) })));
  const measured = taxes.map((list) => new Map((list?.tokens ?? []).map((row) => [row.token, row])));
  await extendSitemap(destination, await writePages(destination, [...tokenPages(own, measured), ...exchanges, ...taxed]), days[days.length - 1]);
}

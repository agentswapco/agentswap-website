/* The saved history of one chain: raw supplies, balances and rates, one entry per day. Prices and values are
 * worked out when the site is built, so a change to those rules never needs a new read.
 * Exports: loadStore, saveStore, extend, record and the Store types. Dependencies: search, sources. */
// @ts-check
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';

/** @typedef {import('./sources.mjs').Asset} Asset */
/** @typedef {import('./search.mjs').Found} Found */
/** @typedef {import('./read.mjs').State} State */
/** @typedef {(number | null)[]} Series One entry per day; null means no reading. */
/** @typedef {Asset & { supply: Series }} StoredToken */
/** @typedef {Found & { held: Series[], rate: Series }} StoredPool */
/** `searched` is the day of the last full search for tokens and pools, `covered` the settings it used.
 * @typedef {{ chainId: number, searched: string, covered: string[], days: string[], blocks: number[], tokens: StoredToken[], pools: StoredPool[] }} Store */

/** @param {string} slug */
const target = (slug) => new URL(`../../../data/dex/${slug}.json`, import.meta.url);

/** @param {string} slug @param {number} chainId @returns {Promise<Store>} */
export async function loadStore(slug, chainId) {
  try {
    return JSON.parse(await readFile(target(slug), 'utf8'));
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error;
    return { chainId, searched: '', covered: [], days: [], blocks: [], tokens: [], pools: [] };
  }
}

/** One entry per line keeps later diffs small. @param {string} slug @param {Store} store */
export async function saveStore(slug, { tokens, pools, ...days }) {
  /** @param {object[]} entries */
  const lines = (entries) => `[\n${entries.map((entry) => JSON.stringify(entry)).join(',\n')}\n]`;
  const head = Object.entries(days).map(([key, value]) => `"${key}":${JSON.stringify(value)}`).join(',\n');
  const file = target(slug);
  const draft = new URL(`${file.href}.part`);
  await mkdir(new URL('.', file), { recursive: true });
  await writeFile(draft, `{\n${head},\n"tokens":${lines(tokens)},\n"pools":${lines(pools)}\n}\n`);
  await rename(draft, file);
}

/** Adds tokens, pools and new assets of known pools, without readings for the days already saved.
 * @param {Store} store @param {Asset[]} tokens @param {Found[]} pools @returns {StoredPool[]} The pools with something left to read */
export function extend(store, tokens, pools) {
  const blank = () => /** @type {Series} */ (store.days.map(() => null));
  const addresses = new Set(store.tokens.map(({ address }) => address));
  for (const token of tokens) if (!addresses.has(token.address)) store.tokens.push({ ...token, supply: blank() });
  const known = new Map(store.pools.map((pool) => [pool.address, pool]));
  return pools.flatMap((pool) => {
    const saved = known.get(pool.address);
    if (!saved) {
      const added = { ...pool, held: pool.assets.map(blank), rate: blank() };
      store.pools.push(added);
      return [added];
    }
    saved.exchange = pool.exchange;
    const assets = pool.assets.filter((asset) => !saved.assets.includes(asset));
    saved.assets.push(...assets);
    saved.held.push(...assets.map(blank));
    return assets.length ? [saved] : [];
  });
}

/** Writes one day's readings; a value already saved for that day is kept.
 * @param {Pick<Store, 'tokens' | 'pools'>} store @param {number} day @param {State} state */
export function record({ tokens, pools }, day, state) {
  tokens.forEach(({ supply }, index) => { supply[day] ??= state.supplies[index]; });
  pools.forEach(({ held, rate }, index) => {
    held.forEach((series, position) => { series[day] ??= state.pools[index].held[position]; });
    rate[day] ??= state.pools[index].rate;
  });
}

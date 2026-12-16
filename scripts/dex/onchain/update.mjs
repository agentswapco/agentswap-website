/* Adds the missing days to data/dex/robinhood-chain.json from on-chain state.
 * Entry point: node scripts/dex/onchain/update.mjs, then rebuild. Saved days are never read again, and the
 * full search for tokens and pools runs once a week, so a daily run costs about a dozen requests.
 * Dependencies: discover, day, rpc. */
// @ts-check
import { mkdir, readFile, writeFile } from 'node:fs/promises';

import { readDay } from './day.mjs';
import { findPools, stockTokens } from './discover.mjs';
import { ROBINHOOD } from './robinhood.mjs';
import { blockBefore, usage } from './rpc.mjs';

/** @typedef {import('./discover.mjs').Token} Token */
/** @typedef {import('./discover.mjs').Pool} Pool */
/** @typedef {(number | null)[]} Series One entry per day; null means there was no reading, or for a token no price. */
/** `searched` is the day of the last full search for tokens and pools.
 * @typedef {{ chainId: number, searched: string, days: string[], blocks: number[], ethUsd: number[], usdgSupply: number[], v4Eth: number[], v4Usdg: number[],
 *   pools: (Pool & { value: Series })[], tokens: (Token & { price: Series, supply: Series, v4: Series })[] }} Store */

const TARGET = new URL('../../../data/dex/robinhood-chain.json', import.meta.url);
const HISTORY_DAYS = 90;
const DAY = 86_400;
const SEARCH_EVERY = 7 * DAY;
/** A pool is saved once it has held this many dollars on any day. */
const POOL_FLOOR = 1000;

/** @param {number} value */
const compact = (value) => Number(value.toPrecision(6));

/** @returns {Promise<Store>} */
async function load() {
  try {
    return JSON.parse(await readFile(TARGET, 'utf8'));
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error;
    return { chainId: ROBINHOOD.chainId, searched: '', days: [], blocks: [], ethUsd: [], usdgSupply: [], v4Eth: [], v4Usdg: [], pools: [], tokens: [] };
  }
}

/** @param {Store} store */
async function discover(store) {
  const blank = () => /** @type {Series} */ (store.days.map(() => null));
  const tokens = new Set(store.tokens.map(({ address }) => address));
  for (const token of await stockTokens()) {
    if (!tokens.has(token.address)) store.tokens.push({ ...token, price: blank(), supply: blank(), v4: blank() });
  }
  const pools = new Set(store.pools.map(({ address }) => address));
  for (const pool of await findPools(store.tokens)) {
    if (!pools.has(pool.address)) store.pools.push({ ...pool, value: blank() });
  }
}

/** @param {Store} store @param {string} date @param {number} block */
async function addDay(store, date, block) {
  const day = await readDay(store.tokens, store.pools, block);
  store.days.push(date);
  store.blocks.push(block);
  store.ethUsd.push(compact(day.ethUsd));
  store.usdgSupply.push(Math.round(day.usdgSupply));
  store.v4Eth.push(compact(day.v4.eth));
  store.v4Usdg.push(Math.round(day.v4.usdg));
  store.pools.forEach((pool, index) => pool.value.push(Math.round(day.values[index])));
  store.tokens.forEach((token, index) => {
    const price = day.prices[index];
    token.price.push(price === null ? null : compact(price));
    token.supply.push(price === null ? null : compact(day.supplies[index]));
    token.v4.push(price === null ? null : compact(day.v4Tokens[index]));
  });
}

/** One entry per line keeps later diffs small. @param {Store} store */
function serialize({ pools, tokens, ...series }) {
  /** @param {object[]} entries */
  const lines = (entries) => `[\n${entries.map((entry) => JSON.stringify(entry)).join(',\n')}\n]`;
  const head = Object.entries(series).map(([key, value]) => `"${key}":${JSON.stringify(value)}`).join(',\n');
  const kept = pools.filter(({ value }) => value.some((dollars) => (dollars ?? 0) >= POOL_FLOOR));
  return `{\n${head},\n"pools":${lines(kept)},\n"tokens":${lines(tokens)}\n}\n`;
}

/** @param {number} time */
const isoDay = (time) => new Date(time * 1000).toISOString().slice(0, 10);

const store = await load();
const today = Math.floor(Date.now() / 1000 / DAY) * DAY;
const last = store.days.at(-1);
if (last === isoDay(today)) {
  console.log('Already up to date');
  process.exit(0);
}
if (!store.searched || today - Date.parse(store.searched) / 1000 >= SEARCH_EVERY) {
  await discover(store);
  store.searched = isoDay(today);
}
console.log(`${store.tokens.length} stock tokens, ${store.pools.length} pools`);

const first = last ? Date.parse(last) / 1000 + DAY : today - (HISTORY_DAYS - 1) * DAY;
await mkdir(new URL('.', TARGET), { recursive: true });
for (let time = first; time <= today; time += DAY) {
  const date = isoDay(time);
  const block = await blockBefore(ROBINHOOD.rpc, time, store.blocks.at(-1));
  await addDay(store, date, block);
  await writeFile(TARGET, serialize(store));
  console.log(`${date} block ${block}, ${usage.requests} requests so far`);
}

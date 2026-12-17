/* The Smart Router's daily list of the largest pools of each chain, as kept in data/dex-pools: checks, loading, import.
 * Exports: checkList, loadList, loadNames, importLists, NAMES and the List, ListPool, ListToken, ListVenue, ChainNames types.
 * Dependencies: onchain/sources. A list is kept in the format of the Smart Router file, with only the fields used here. */
// @ts-check
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { SOURCES } from '../onchain/sources.mjs';

/** `amount` is in raw units, as decimal digits. @typedef {{ address: string, symbol: string | null, decimals: number | null, amount: string }} ListToken */
/** `fee` is in millionths, null where it changes, and above a million where the file has no real fee; `hooks` is only in pools of a shared contract, null without a hook.
 * @typedef {{ id: string, dex: string, fee: number | null, tokens: ListToken[], liquidity_usd: number, liquidity_basis: 'balances' | 'reserves' | 'positions', hooks?: string | null }} ListPool */
/** Pools of one exchange id under one factory, and the Smart Router's estimate of the pools it can value. The factory is left out.
 * @typedef {{ dex: string, pools: number, pools_valued: number, liquidity_usd: number }} ListVenue */
/** `venues` is null in a list saved before the file had it. @typedef {{ chain_id: number, generated_at: number, venues: ListVenue[] | null, top_pools: ListPool[] }} List */
/** Names and decimals read from token contracts where the list has none, by address. @typedef {Record<string, { symbol: string | null, decimals: number | null }>} ChainNames */

const DATA = new URL('../../../data/dex-pools/', import.meta.url);
export const NAMES = new URL('names.json', DATA);
const BASES = ['balances', 'reserves', 'positions'];
const ADDRESS = /^0x[0-9a-f]{40}$/i;
const POOL_ID = /^0x(?:[0-9a-f]{40}|[0-9a-f]{64})$/i;
const AMOUNT = /^\d{1,78}$/;
const MAX_POOLS = 1000;
const DEX_ID = /^[A-Za-z0-9]{1,40}$/;

/** @param {unknown} value @returns {value is Record<string, any>} */
const isObject = (value) => typeof value === 'object' && value !== null;
/** @param {unknown} value */
const isDecimals = (value) => value === null || (Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 36);
/** The file has a byte for decimals; more than 36 cannot be used and counts as unknown. @param {unknown} value */
const decimalsOf = (value) => (value === null || (Number.isInteger(value) && Number(value) > 36 && Number(value) <= 255) ? null : value);
/** @param {number} time */
const iso = (time) => new Date(time * 1000).toISOString();

/** @param {unknown} token @returns {ListToken | null} */
function keepToken(token) {
  if (!isObject(token) || !ADDRESS.test(token.address) || !AMOUNT.test(token.amount)) return null;
  const decimals = decimalsOf(token.decimals);
  if (!(token.symbol === null || typeof token.symbol === 'string') || !isDecimals(decimals)) return null;
  return { address: token.address.toLowerCase(), symbol: token.symbol, decimals: /** @type {number | null} */ (decimals), amount: token.amount };
}

/** @param {unknown} pool @returns {ListPool | null} */
function keepPool(pool) {
  if (!isObject(pool) || !POOL_ID.test(pool.id) || typeof pool.dex !== 'string' || !BASES.includes(pool.liquidity_basis)) return null;
  if (!(Number.isFinite(pool.liquidity_usd) && pool.liquidity_usd >= 0)) return null;
  if (!(pool.fee === null || (Number.isSafeInteger(pool.fee) && pool.fee >= 0))) return null;
  if (!(pool.hooks === undefined || pool.hooks === null || ADDRESS.test(pool.hooks))) return null;
  const tokens = Array.isArray(pool.tokens) ? pool.tokens.map(keepToken) : [];
  if (tokens.length < 2 || tokens.length > 8 || tokens.includes(null)) return null;
  const hooks = pool.hooks === undefined ? {} : { hooks: pool.hooks && pool.hooks.toLowerCase() };
  return { id: pool.id.toLowerCase(), dex: pool.dex, fee: pool.fee, tokens: /** @type {ListToken[]} */ (tokens),
    liquidity_usd: pool.liquidity_usd, liquidity_basis: pool.liquidity_basis, ...hooks };
}

/** @param {unknown} value */
const isCount = (value) => Number.isSafeInteger(value) && Number(value) >= 0;

/** @param {unknown} venue @returns {ListVenue | null} */
function keepVenue(venue) {
  if (!isObject(venue) || typeof venue.dex !== 'string' || !DEX_ID.test(venue.dex) || !isCount(venue.pools) || !isCount(venue.pools_valued)) return null;
  if (!(Number.isFinite(venue.liquidity_usd) && venue.liquidity_usd >= 0)) return null;
  return { dex: venue.dex, pools: venue.pools, pools_valued: venue.pools_valued, liquidity_usd: venue.liquidity_usd };
}

/** A list is used whole or not at all: one row that does not fit means that the format changed.
 * @param {unknown} file @param {number} chainId @returns {{ list: List | null, problems: string[] }} */
export function checkList(file, chainId) {
  if (!isObject(file)) return { list: null, problems: ['not a JSON object'] };
  const problems = [];
  if (file.chain_id !== chainId) problems.push(`chain ${file.chain_id} instead of ${chainId}`);
  if (!(Number.isInteger(file.generated_at) && file.generated_at > 1.7e9 && file.generated_at < Date.now() / 1000 + 3600)) problems.push(`time ${file.generated_at}`);
  const rows = Array.isArray(file.top_pools) ? file.top_pools : [];
  const pools = rows.map(keepPool);
  const bad = pools.filter((pool) => !pool).length;
  if (!rows.length || rows.length > MAX_POOLS || bad) problems.push(`${bad} of ${rows.length} pools cannot be used`);
  const venues = file.venues === undefined ? null : Array.isArray(file.venues) ? file.venues.map(keepVenue) : [null];
  const odd = venues ? venues.filter((venue) => !venue).length : 0;
  if (venues && (odd || venues.length > MAX_POOLS)) problems.push(`${odd} of ${venues.length} exchanges cannot be used`);
  if (problems.length) return { list: null, problems };
  return { list: { chain_id: chainId, generated_at: file.generated_at, venues: /** @type {ListVenue[] | null} */ (venues), top_pools: /** @type {ListPool[]} */ (pools) }, problems };
}

/** @param {string} slug @param {URL} root */
const pathOf = (slug, root) => new URL(`${slug}.json`, root);

/** The saved list of a chain, or null without one. A saved list that fails the checks stops the build.
 * @param {string} slug @param {number} chainId @param {URL} [root] @returns {Promise<List | null>} */
export async function loadList(slug, chainId, root = DATA) {
  let text;
  try {
    text = await readFile(pathOf(slug, root), 'utf8');
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  const { list, problems } = checkList(JSON.parse(text), chainId);
  if (!list) throw new Error(`data/dex-pools/${slug}.json: ${problems.join('; ')}`);
  return list;
}

/** @param {URL} [file] @returns {Promise<Record<string, ChainNames>>} By chain id. */
export async function loadNames(file = NAMES) {
  const names = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'));
  for (const chain of Object.values(names)) {
    for (const [address, entry] of Object.entries(chain)) {
      if (!ADDRESS.test(address) || !isObject(entry) || !(entry.symbol === null || typeof entry.symbol === 'string') || !isDecimals(entry.decimals)) {
        throw new Error(`data/dex-pools/names.json: entry ${address} cannot be used`);
      }
    }
  }
  return names;
}

/** One exchange or pool per line keeps diffs small. @param {List} list */
function format({ chain_id: chainId, generated_at: time, venues, top_pools: pools }) {
  const lines = (/** @type {object[]} */ rows) => rows.map((row) => JSON.stringify(row)).join(',\n');
  const listed = venues ? `"venues":[\n${lines(venues)}\n],` : '';
  return `{"chain_id":${chainId},"generated_at":${time},${listed}"top_pools":[\n${lines(pools)}\n]}\n`;
}

/** Saves the lists in `<dir>/<chain id>/dex_snapshot.json` that are newer than the saved ones and pass the checks.
 * @param {string} dir @param {URL} [root] @returns {Promise<string[]>} Problems; a list that is not newer is none. */
export async function importLists(dir, root = DATA) {
  /** @type {string[]} */
  const problems = [];
  await mkdir(root, { recursive: true });
  for (const { slug, chainId } of SOURCES) {
    const name = join(dir, String(chainId), 'dex_snapshot.json');
    let file;
    try {
      file = JSON.parse(await readFile(name, 'utf8'));
    } catch (error) {
      problems.push(`${slug}: ${name} cannot be read (${/** @type {Error} */ (error).message})`);
      continue;
    }
    const saved = await loadList(slug, chainId, root).catch(() => null);
    if (saved && isObject(file) && Number.isInteger(file.generated_at) && file.generated_at <= saved.generated_at) {
      console.log(`${slug}: kept the list of ${iso(saved.generated_at)}`);
      continue;
    }
    const { list, problems: found } = checkList(file, chainId);
    if (!list) {
      problems.push(`${slug}: ${found.join('; ')}`);
      continue;
    }
    const target = pathOf(slug, root);
    const draft = new URL(`${target.href}.part`);
    await writeFile(draft, format(list));
    await rename(draft, target);
    console.log(`${slug}: ${list.top_pools.length} pools of ${iso(list.generated_at)}`);
  }
  return problems;
}

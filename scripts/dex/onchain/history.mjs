/* Brings one chain's saved history up to date: missing days are read once, saved days are not read again.
 * Exports: addDays, DAY. Dependencies: prices, read, rpc, search, stocks, store. */
// @ts-check
import { valueStore } from './prices.mjs';
import { readState } from './read.mjs';
import { blockBefore } from './rpc.mjs';
import { findPools, lookupKey, NATIVE } from './search.mjs';
import { stockTokens } from './stocks.mjs';
import { extend, record } from './store.mjs';

/** @typedef {import('./sources.mjs').Source} Source */
/** @typedef {import('./search.mjs').Found} Found */
/** @typedef {import('./store.mjs').Store} Store */

const HISTORY_DAYS = 90;
export const DAY = 86_400;
const SEARCH_EVERY = 7 * DAY;
/** Most pools on a chain are abandoned; one that never held this many dollars is not followed. */
const DUST = 50;

/** @param {number} time */
const isoDay = (time) => new Date(time * 1000).toISOString().slice(0, 10);

/** Everything the settings of a chain look up: tokens, shared contracts, and each factory with each of its tiers.
 * @param {Source} source */
const settingsOf = ({ dollars, tokens, vaults, factories }) => [
  ...[...dollars, ...tokens, ...vaults].map(({ address }) => address), ...factories.flatMap((factory) => factory.params.map((param) => lookupKey(factory, param))),
];

/** Adds every token and pool that can be found and reads the new ones back: to the previous search, or over the whole
 * history when the settings gained what finds them, because such pools can be older than that.
 * @param {Source} source @param {Store} store @param {(line: string) => void} report */
async function search(source, store, report) {
  const saved = new Set(store.tokens.map(({ address }) => address));
  const listed = source.stockReference ? await stockTokens(source, saved) : source.tokens;
  const quotes = [source.wrapped, ...source.dollars];
  const isQuote = new Set(quotes.map(({ address }) => address));
  const tokens = [...store.tokens.filter(({ address }) => !isQuote.has(address)), ...listed.filter(({ address }) => !saved.has(address))];
  const assets = [...quotes, ...tokens];
  const vaults = source.vaults.map(({ exchange, address }) =>
    /** @type {Found} */ ({ address, exchange, kind: 'vault', fee: null, assets: [NATIVE, ...assets.map((asset) => asset.address)] }));
  const settings = new Set(settingsOf(source).filter((entry) => !store.covered.includes(entry)));
  /** @type {Set<string>} */
  const whole = new Set();
  const found = [...vaults.map((vault) => ({ ...vault, origin: vault.address })), ...await findPools(source, tokens)].map(({ origin, ...pool }) => {
    if ([origin, ...pool.assets].some((entry) => settings.has(entry))) whole.add(pool.address);
    return pool;
  });
  const added = extend(store, assets, found);
  const older = added.filter(({ address }) => whole.has(address));
  const since = store.days.filter((day) => day <= store.searched).length;
  report(`${added.length} pools to check, ${older.length} of them for all ${store.days.length} saved days, the others for ${store.days.length - since}`);
  for (let day = older.length ? 0 : since; day < store.days.length; day += 1) {
    const pools = day < since ? older : added;
    if (day % 10 === 9) report(`read back to ${store.days[day]}`);
    record({ tokens: store.tokens, pools }, day, await readState(source, store.tokens, pools, store.blocks[day]));
  }
}

/** @param {Source} source @param {Store} store */
function dropDust(source, store) {
  const worth = new Set(valueStore(store, source).pools.filter(({ total }) => Math.max(...total) >= DUST).map(({ pool }) => pool.address));
  store.pools = store.pools.filter(({ kind, address }) => kind === 'vault' || worth.has(address));
}

/** `save` runs after every day, so an interrupted run continues where it stopped. A chain without a finished search starts
 * with one; later the days come first, so a search that fails leaves them saved and runs again next time.
 * @param {Source} source @param {Store} store @param {number} today @param {(day: string) => Promise<void>} save @param {(line: string) => void} [report] */
export async function addDays(source, store, today, save, report = () => {}) {
  const last = store.days.at(-1);
  const first = last ? Date.parse(last) / 1000 + DAY : today - (HISTORY_DAYS - 1) * DAY;
  const started = Boolean(store.searched);
  const due = !started || today - Date.parse(store.searched) / 1000 >= SEARCH_EVERY || settingsOf(source).some((entry) => !store.covered.includes(entry));
  if (!started) await search(source, store, report);
  for (let time = first; time <= today; time += DAY) {
    const block = await blockBefore(source.archive, time, store.blocks.at(-1));
    const state = await readState(source, store.tokens, store.pools, block);
    store.days.push(isoDay(time));
    store.blocks.push(block);
    record(store, store.days.length - 1, state);
    await save(isoDay(time));
  }
  if (!due) return;
  if (started) await search(source, store, report);
  dropDust(source, store);
  store.searched = isoDay(today);
  store.covered = settingsOf(source);
  await save(isoDay(today));
}

/* Brings one chain's saved history up to date: missing days are read once, saved days are not read again.
 * Exports: addDays, DAY. Dependencies: prices, read, rpc, search, stocks, store. */
// @ts-check
import { valueStore } from './prices.mjs';
import { readState } from './read.mjs';
import { blockBefore } from './rpc.mjs';
import { findPools, NATIVE } from './search.mjs';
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

/** Adds every token and pool that can be found, and reads the new ones back for the days since the previous search.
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
  const before = store.pools.length;
  extend(store, assets, [...vaults, ...await findPools(source, tokens)]);
  const added = store.pools.filter(({ kind }, index) => index >= before || kind === 'vault');
  const since = store.days.findIndex((day) => day > store.searched);
  report(`${added.length} pools to check, ${since < 0 ? 0 : store.days.length - since} saved days to read back`);
  for (let day = since; day >= 0 && day < store.days.length; day += 1) {
    if ((day - since) % 10 === 9) report(`read back to ${store.days[day]}`);
    record({ tokens: store.tokens, pools: added }, day, await readState(source.archive, store.tokens, added, store.blocks[day]));
  }
}

/** @param {Source} source @param {Store} store */
function dropDust(source, store) {
  const worth = new Set(valueStore(store, source).pools.filter(({ total }) => Math.max(...total) >= DUST).map(({ pool }) => pool.address));
  store.pools = store.pools.filter(({ kind, address }) => kind === 'vault' || worth.has(address));
}

/** `save` runs after every day, so an interrupted run continues where it stopped. The search counts as done only once the
 * last day is read; until then the next run searches again.
 * @param {Source} source @param {Store} store @param {number} today @param {(day: string) => Promise<void>} save @param {(line: string) => void} [report] */
export async function addDays(source, store, today, save, report = () => {}) {
  const last = store.days.at(-1);
  const first = last ? Date.parse(last) / 1000 + DAY : today - (HISTORY_DAYS - 1) * DAY;
  const due = !store.searched || today - Date.parse(store.searched) / 1000 >= SEARCH_EVERY;
  if (due) await search(source, store, report);
  for (let time = first; time <= today; time += DAY) {
    const block = await blockBefore(source.archive, time, store.blocks.at(-1));
    const state = await readState(source.archive, store.tokens, store.pools, block);
    store.days.push(isoDay(time));
    store.blocks.push(block);
    record(store, store.days.length - 1, state);
    if (time < today) await save(isoDay(time));
  }
  if (due) {
    dropDust(source, store);
    store.searched = isoDay(today);
  }
  if (due || first <= today) await save(isoDay(today));
}

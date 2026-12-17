/* Joins the site's own pool readings with the Smart Router's list of the largest pools: one row per pool, largest first.
 * Exports: mergePools, shortId, cleanName, fold and the PoolRow, Side and OwnPool types. Dependencies: onchain/prices, venues, pools/list types.
 * A list row is valued with the prices of this site where it has all of them, otherwise with the value in the list. */
// @ts-check
import { carry, latest } from '../onchain/prices.mjs';
import { venueName } from '../venues.mjs';

/** @typedef {import('../onchain/sources.mjs').Source} Source */
/** @typedef {import('../onchain/store.mjs').StoredPool} StoredPool */
/** @typedef {import('../onchain/store.mjs').Series} Series */
/** @typedef {import('./list.mjs').List} List */
/** @typedef {import('./list.mjs').ListPool} ListPool */
/** @typedef {import('./list.mjs').ListToken} ListToken */
/** @typedef {import('./list.mjs').ChainNames} ChainNames */
/** A token of a pair and its page; a token is linked by its address, so a copy of a ticker is not, and only under its own
 * ticker, so a Curve pool's WETH shown as ETH is not. @typedef {{ ticker: string, page: string | null }} Side */
/** `value` has a reading a day for the site's own pools and one reading for the others. `held` amounts are null where the
 * decimals are unknown. `estimate` marks the list's own value; `id` is a short pool id, set only where pools look the same.
 * @typedef {{ pair: string, exchange: string, fee: string, value: number[], held?: { ticker: string, amount: number | null }[], sides?: Side[], id?: string, hook?: boolean, estimate?: boolean }} PoolRow */
/** `labels` name the pool's assets. @typedef {{ pool: StoredPool, total: number[], labels: string[], fee: string }} OwnPool */
/** @typedef {{ pool: StoredPool }} Vault */
/** `paths` holds the page of each token by address. @typedef {{ source: Source, tickers: Map<string, string>, paths: Map<string, string>, reserved: Set<string>, units: Map<string, number>, decimals: Map<string, number | null>, names: ChainNames, holdings: Map<string, Map<string, number>> }} Context */

/** Listed amounts that add up to more than this share of what the shared contract holds are not believed. */
const SLACK = 1.02;
/** Letters, digits, currency signs and a few marks; the rest of a contract's name is dropped. */
const NOT_NAME = /[^\p{L}\p{N}\p{Sc}_+-]/gu;
const LONGEST = 12;
/** A fee is in millionths; DODO private pools can set the whole of it, more is no fee. */
const WHOLE = 1_000_000;
/** Cyrillic and Greek capitals that look like Latin ones, so that a copied ticker is found. */
const LOOKALIKE = new Map([...'АВСЕНІЈКМОРЅТХУ'].map((letter, index) => /** @type {[string, string]} */ ([letter, 'ABCEHIJKMOPSTXY'[index]]))
  .concat([...'ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ'].map((letter, index) => /** @type {[string, string]} */ ([letter, 'ABEZHIKMNOPTYX'[index]]))));
/** @param {string} name */
export const fold = (name) => [...name.toUpperCase()].map((letter) => LOOKALIKE.get(letter) ?? letter).join('');

/** A name from a token contract, cut and without characters that could pass for markup or other letters. @param {string} symbol */
export function cleanName(symbol) {
  const letters = [...symbol.normalize('NFKC').replace(NOT_NAME, '')];
  return letters.length > LONGEST ? `${letters.slice(0, LONGEST).join('')}…` : letters.join('');
}

/** @param {string} id */
export const shortId = (id) => `${id.slice(0, 6)}…${id.slice(-4)}`;

/** What every shared contract held on the last day, by exchange and token; native coins count as the wrapped token.
 * @param {Vault[]} vaults @param {string} wrapped */
function holdingsOf(vaults, wrapped) {
  /** @type {Map<string, Map<string, number>>} */
  const holdings = new Map();
  for (const { pool } of vaults) {
    const held = holdings.get(pool.exchange) ?? new Map();
    pool.assets.forEach((asset, index) => {
      const token = asset === 'native' ? wrapped : asset;
      held.set(token, (held.get(token) ?? 0) + latest(carry(pool.held[index])));
    });
    holdings.set(pool.exchange, held);
  }
  return holdings;
}

/** @param {Context} context @param {ListToken} token @returns {number | null} */
function amountOf({ decimals, names }, { address, amount, decimals: listed }) {
  const places = decimals.get(address) ?? names[address]?.decimals ?? listed;
  return places === null || places === undefined ? null : Number(BigInt(amount)) / 10 ** places;
}

/** A listed token keeps its ticker. Another name is cleaned and cut, and one that copies a listed ticker shows its address.
 * @param {Context} context @param {ListToken} token */
function tickerOf({ tickers, reserved, names }, { address, symbol }) {
  const listed = tickers.get(address);
  if (listed) return listed;
  const name = cleanName(symbol ?? names[address]?.symbol ?? '');
  if (!name) return shortId(address);
  return reserved.has(fold(name)) ? `${name} ${shortId(address)}` : name;
}

/** Tokens whose amounts in the list's pools of a shared contract add up to more than the contract held, or cannot be checked.
 * @param {List} list @param {Context} context @returns {Set<string>} `<exchange> <address>` */
function overdrawn(list, context) {
  /** @type {Map<string, number>} */
  const sums = new Map();
  for (const pool of list.top_pools.filter(({ liquidity_basis: basis }) => basis === 'positions')) {
    const exchange = venueName(context.source.chainId, pool.dex);
    for (const token of pool.tokens) {
      const key = `${exchange} ${token.address}`;
      sums.set(key, (sums.get(key) ?? 0) + (amountOf(context, token) ?? Infinity));
    }
  }
  return new Set([...sums].filter(([key, sum]) => {
    const [exchange, address] = [key.slice(0, key.lastIndexOf(' ')), key.slice(key.lastIndexOf(' ') + 1)];
    const held = context.holdings.get(exchange)?.get(address);
    return held === undefined || sum > held * SLACK;
  }).map(([key]) => key));
}

/** In millionths; null for a fee that changes. @param {ListPool} pool */
const feeOf = ({ fee }) => (fee === null ? 'Variable' : fee > WHOLE ? '–' : `${Number((fee / 10_000).toPrecision(6))}%`);

/** @param {ListPool} pool @param {Context} context @param {Set<string>} doubtful @returns {PoolRow} */
function listRow(pool, context, doubtful) {
  const { source, units } = context;
  const exchange = venueName(source.chainId, pool.dex);
  const twice = pool.tokens.filter(({ address }) => address === source.wrapped.address).length > 1;
  const unwrapped = twice ? pool.tokens.findIndex(({ address }) => address === source.wrapped.address) : -1;
  const held = pool.tokens.map((token, index) => ({
    ticker: index === unwrapped ? source.native : tickerOf(context, token),
    amount: amountOf(context, token),
  }));
  const sides = pool.tokens.map(({ address }, index) => ({ ticker: held[index].ticker, page: index === unwrapped ? null : context.paths.get(address) ?? null }));
  const priced = pool.tokens.every(({ address }, index) => held[index].amount !== null && units.has(address));
  const trusted = pool.liquidity_basis !== 'positions' || pool.tokens.every(({ address }) => !doubtful.has(`${exchange} ${address}`));
  const estimate = !(priced && trusted);
  const value = estimate ? pool.liquidity_usd
    : pool.tokens.reduce((total, { address }, index) => total + (held[index].amount ?? 0) * (units.get(address) ?? 0), 0);
  return { pair: held.map(({ ticker }) => ticker).join('/'), exchange, fee: feeOf(pool),
    value: [value], held, sides, id: shortId(pool.id), hook: Boolean(pool.hooks), estimate };
}

/** Short ids stay only where the pair, exchange and fee are the same as in another row. @param {PoolRow[]} rows */
function keepIdsOfLookalikes(rows) {
  const key = (/** @type {PoolRow} */ { pair, exchange, fee }) => `${pair} ${exchange} ${fee}`;
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  for (const row of rows) if ((counts.get(key(row)) ?? 0) < 2) row.id = '';
}

/** @param {{ own: OwnPool[], vaults: Vault[], source: Source, tickers: Map<string, string>, paths: Map<string, string>, decimals: Map<string, number>, price: Map<string, Series>, list: List | null, names: ChainNames }} input
 * @returns {PoolRow[]} */
export function mergePools({ own, vaults, source, tickers, paths, decimals, price, list, names }) {
  /** @type {PoolRow[]} */
  const rows = own.map(({ pool, total, labels, fee }) => ({ pair: labels.join('/'), exchange: pool.exchange, fee, value: total, id: shortId(pool.address),
    hook: false, estimate: false, held: labels.map((ticker, index) => ({ ticker, amount: latest(carry(pool.held[index])) })),
    sides: labels.map((ticker, index) => ({ ticker, page: ticker === tickers.get(pool.assets[index]) ? paths.get(pool.assets[index]) ?? null : null })) }));
  if (list) {
    const units = new Map([...source.dollars.map(({ address }) => /** @type {[string, number]} */ ([address, 1])),
      ...[...price].map(([address, series]) => /** @type {[string, number]} */ ([address, latest(carry(series))])).filter(([, unit]) => unit > 0)]);
    /** @type {Context} */
    const context = { source, tickers, paths, units, decimals, names, holdings: holdingsOf(vaults, source.wrapped.address),
      reserved: new Set([...tickers.values()].map(fold)) };
    const doubtful = overdrawn(list, context);
    const seen = new Set(own.map(({ pool }) => pool.address.toLowerCase()));
    for (const pool of list.top_pools.filter(({ id }) => !seen.has(id) && seen.add(id))) rows.push(listRow(pool, context, doubtful));
  }
  rows.sort((a, b) => latest(b.value) - latest(a.value));
  keepIdsOfLookalikes(rows);
  return rows;
}

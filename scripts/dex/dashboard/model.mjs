/* Turns one chain's saved readings and its list of the largest pools into the figures, charts and table rows of its dashboard.
 * Exports: buildModel and the Model, TokenRow, PoolRow and Part types. Dependencies: onchain/prices, pools/merge. */
// @ts-check
import { carry, latest, sum, valueStore } from '../onchain/prices.mjs';
import { mergePools } from '../pools/merge.mjs';

/** @typedef {import('../../../js/dex/chart.js').Chart} Chart */
/** @typedef {import('../onchain/sources.mjs').Source} Source */
/** @typedef {import('../onchain/store.mjs').Store} Store */
/** @typedef {import('../onchain/store.mjs').StoredPool} StoredPool */
/** @typedef {import('../onchain/prices.mjs').Valued} Valued */
/** @typedef {Valued['pools'][number]} ValuedPool */
/** `v4` is the part of the token held by Uniswap V4; `pools` and `main`, the largest one, leave out shared contracts.
 * @typedef {{ ticker: string, name: string, price: number[], supplyValue: number, liquidity: number, pools: number, v4: number, main: StoredPool | undefined, mainQuote: string }} TokenRow */
/** @typedef {import('../pools/merge.mjs').PoolRow} PoolRow */
/** @typedef {{ list: import('../pools/list.mjs').List | null, names: import('../pools/list.mjs').ChainNames }} PoolList */
/** @typedef {{ name: string, value: number }} Part */
/** `highlight` is the figure that sets the chain's tokens apart from its ETH and stablecoin pools.
 * `blockSeconds` covers the last day, because a chain can change its block time. `exchanges` has the daily value of every measured exchange; `shared` names those that keep all pools in one contract.
 * `listedAt` is the time of the list of the largest pools in unix seconds, null without one.
 * @typedef {{ days: string[], charts: Record<'liquidity' | 'v4' | 'tokens' | 'stables' | 'native', Chart>, tokens: TokenRow[], pools: PoolRow[],
 *   highlight: { label: string, values: number[] }, fees: Part[], pairs: Part[], exchanges: Map<string, number[]>, shared: string[], listed: number, blockSeconds: number, listedAt: number | null }} Model */

const SLOTS = ['c1', 'c2', 'c3', 'c4', 'c5'];
const OTHER = 'c0';
/** The store keeps every day; a page shows the most recent ones. */
const WINDOW = 90;
/** A pool holding less than this many dollars is not counted as one of a token's pools. */
export const COUNTED_POOL = 50;

/** @template T @param {T[]} items @param {(item: T) => string} key @returns {Map<string, T[]>} */
function groupBy(items, key) {
  /** @type {Map<string, T[]>} */
  const groups = new Map();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item); else groups.set(key(item), [item]);
  }
  return groups;
}

/** The days shown, valued over the whole history so that a gap on the first day is filled from the day before.
 * @param {Store} store @param {Source} source @returns {{ store: Store, valued: Valued }} */
function recent(store, source) {
  /** @template T @param {T[]} series */
  const cut = (series) => series.slice(-WINDOW);
  const { native, price, pools } = valueStore(store, source);
  return {
    store: { ...store, days: cut(store.days), blocks: cut(store.blocks), tokens: store.tokens.map((token) => ({ ...token, supply: cut(carry(token.supply)) })) },
    valued: {
      native: cut(native), price: new Map([...price].map(([address, series]) => [address, cut(series)])),
      pools: pools.map(({ pool, values, total }) => ({ pool, values: values.map(cut), total: cut(total) })),
    },
  };
}

/** The largest groups keep a color each; the rest share the neutral one.
 * @param {Iterable<[string, number[]]>} groups @param {number} days @param {string} rest @returns {Chart['series']} */
function topSeries(groups, days, rest) {
  const ranked = [...groups].sort((a, b) => latest(b[1]) - latest(a[1]));
  const series = ranked.slice(0, SLOTS.length).map(([name, values], index) => ({ name, color: SLOTS[index], values }));
  const others = ranked.slice(SLOTS.length).map(([, values]) => values);
  return others.length ? [...series, { name: rest, color: OTHER, values: sum(others, days) }] : series;
}

/** @param {ValuedPool[]} pools @param {(pool: StoredPool) => string} key @param {number} days @returns {Map<string, number[]>} */
const totalsBy = (pools, key, days) => new Map([...groupBy(pools, ({ pool }) => key(pool))]
  .map(([name, group]) => [name, sum(group.map(({ total }) => total), days)]));

/** @param {Map<string, number[]>} groups @returns {Part[]} */
const parts = (groups) => [...groups].map(([name, values]) => ({ name, value: latest(values) })).sort((a, b) => b.value - a.value);

/** Names and classes of assets on one chain. @param {Source} source @param {Store} store */
function naming(source, store) {
  const tickers = new Map([['native', source.native], ...store.tokens.map(({ address, ticker }) => /** @type {[string, string]} */ ([address, ticker]))]);
  const dollars = new Set(source.dollars.map(({ address }) => address));
  const stables = new Set([...dollars, ...source.tokens.filter(({ pegged }) => pegged).map(({ address }) => address)]);
  const token = source.stockReference ? 'Stock token' : 'Token';
  const stable = source.dollars.length === 1 ? source.dollars[0].ticker : 'stablecoin';
  /** @param {string} asset */
  const isNative = (asset) => asset === 'native' || asset === source.wrapped.address;
  /** @param {StoredPool} pool @returns {string} */
  const pairClass = ({ assets }) => {
    if (assets.every((asset) => stables.has(asset))) return 'Stablecoins only';
    if (assets.length > 2) return 'Three or more tokens';
    if (assets.every((asset) => isNative(asset) || stables.has(asset))) return `${source.native}/${stable}`;
    return isNative(assets[1]) ? `${token}/${source.native}` : `${token}/${stable}`;
  };
  return {
    tickers, stables, isNative, pairClass,
    /** A Curve pool can hold its ETH unwrapped. @param {StoredPool} pool @returns {string[]} */
    labels: ({ kind, assets }) => assets.map((asset) => (kind === 'curve' && isNative(asset) ? source.native : tickers.get(asset) ?? '')),
    /** @param {StoredPool} pool */
    hasToken: ({ assets }) => assets.some((asset) => !dollars.has(asset) && !isNative(asset)),
    /** The token a pool is about. @param {StoredPool} pool @returns {string} */
    subject: (pool) => {
      const [first] = pool.assets.filter((asset) => !stables.has(asset) && !isNative(asset));
      return (first && tickers.get(first)) ?? pairClass(pool);
    },
  };
}

/** A rate set per swap, by vote or per pool has no fixed figure. @param {StoredPool} pool */
const feeLabel = ({ fee }) => (fee === null ? 'Variable' : `${fee}%`);

/** @param {ValuedPool[]} vaults @param {ReturnType<typeof naming>} names @param {Source} source @param {number} days @returns {Chart} */
function v4Chart(vaults, names, source, days) {
  const rows = vaults.filter(({ pool }) => pool.exchange === 'Uniswap V4').flatMap(({ pool, values }) => pool.assets.map((asset, index) => ({ asset, values: values[index] })));
  /** @param {(asset: string) => boolean} test */
  const part = (test) => sum(rows.filter(({ asset }) => test(asset)).map(({ values }) => values), days);
  return { title: 'Held by Uniswap V4', mode: 'stack', format: 'usd', series: [
    { name: source.dollars.length === 1 ? source.dollars[0].ticker : 'Listed stablecoins', color: 'c1', values: part((asset) => names.stables.has(asset)) },
    { name: `${source.native} and ${source.wrapped.ticker}`, color: 'c2', values: part(names.isNative) },
    { name: source.stockReference ? 'Stock tokens' : 'Other listed tokens', color: 'c3', values: part((asset) => !names.stables.has(asset) && !names.isNative(asset)) },
  ] };
}

/** @param {Store} store @param {Source} source @param {number} days @returns {Chart} */
function stableChart(store, { dollars }, days) {
  const supplies = new Map(store.tokens.map(({ address, supply }) => [address, carry(supply)]));
  const groups = new Map(dollars.map(({ address, ticker }) => [ticker, supplies.get(address) ?? []]));
  const single = dollars.length === 1;
  const title = single ? `${dollars[0].ticker} supply` : 'Stablecoin supply';
  return { title, mode: single ? 'line' : 'stack', format: 'usd', series: single ? [{ name: title, color: 'c1', values: groups.get(dollars[0].ticker) ?? [] }] : topSeries(groups, days, 'Others') };
}

/** Tokens with a price on the latest day, largest liquidity first.
 * @param {Store} store @param {Source} source @param {Valued} valued @param {ReturnType<typeof naming>} names @returns {TokenRow[]} */
function tokenRows(store, source, { price, pools }, names) {
  const listed = store.tokens.filter(({ address }) => latest(price.get(address) ?? [null]) !== null && !(source.stockReference && address === source.wrapped.address));
  return listed.map(({ address, ticker, name, supply }) => {
    const prices = carry(price.get(address) ?? []);
    const own = pools.filter(({ pool }) => pool.kind !== 'vault' && pool.assets.includes(address)).sort((a, b) => latest(b.total) - latest(a.total));
    const v4 = pools.filter(({ pool }) => pool.kind === 'vault' && pool.exchange === 'Uniswap V4')
      .reduce((total, { pool, values }) => total + pool.assets.reduce((held, asset, index) => (asset === address || (address === source.wrapped.address && asset === 'native') ? held + latest(values[index]) : held), 0), 0);
    const main = own[0]?.pool;
    return { ticker, name: name ?? ticker, price: prices, supplyValue: latest(carry(supply)) * latest(prices), v4, main,
      liquidity: own.reduce((total, { total: value }) => total + latest(value), 0), pools: own.filter(({ total }) => latest(total) >= COUNTED_POOL).length,
      mainQuote: main?.assets.filter((asset) => asset !== address).map((asset) => names.tickers.get(asset)).join('/') ?? '' };
  }).sort((a, b) => b.liquidity - a.liquidity);
}

/** @param {Store} all @param {Source} source @param {PoolList} [largest] @returns {Model} */
export function buildModel(all, source, largest = { list: null, names: {} }) {
  const { store, valued } = recent(all, source);
  const { days, blocks } = store;
  const names = naming(source, store);
  const vaults = valued.pools.filter(({ pool }) => pool.kind === 'vault');
  const pools = valued.pools.filter(({ pool }) => pool.kind !== 'vault');
  const byExchange = totalsBy(pools, ({ exchange }) => exchange, days.length);
  const stocks = store.tokens.filter(({ address }) => address !== source.wrapped.address).map(({ address, ticker, supply }) => {
    const prices = carry(valued.price.get(address) ?? days.map(() => null));
    return /** @type {[string, number[]]} */ ([ticker, carry(supply).map((amount, day) => amount * prices[day])]);
  });
  return {
    days, exchanges: new Map([...byExchange, ...totalsBy(vaults, ({ exchange }) => exchange, days.length)]),
    highlight: source.stockReference
      ? { label: 'Stock token value', values: sum(stocks.map(([, values]) => values), days.length) }
      : { label: 'Liquidity of listed tokens', values: sum(pools.filter(({ pool }) => names.hasToken(pool)).map(({ total }) => total), days.length) },
    shared: [...new Set(source.vaults.map(({ exchange }) => exchange))],
    blockSeconds: 86_400 / (latest(blocks) - blocks[blocks.length - 2]),
    listed: store.tokens.length - source.dollars.length - (source.stockReference ? 1 : 0),
    tokens: tokenRows(store, source, valued, names),
    pools: mergePools({ ...largest, source, vaults, tickers: names.tickers, price: valued.price,
      own: pools.map(({ pool, total }) => ({ pool, total, labels: names.labels(pool), fee: feeLabel(pool) })),
      decimals: new Map([source.wrapped, ...source.dollars, ...store.tokens].map(({ address, decimals }) => [address, decimals])) }),
    listedAt: largest.list?.generated_at ?? null,
    fees: parts(totalsBy(pools, feeLabel, days.length)),
    pairs: parts(totalsBy(pools, names.pairClass, days.length)),
    charts: {
      liquidity: { title: 'Liquidity by exchange', mode: 'stack', format: 'usd', series: topSeries(byExchange, days.length, 'Other exchanges') },
      v4: v4Chart(vaults, names, source, days.length),
      tokens: source.stockReference
        ? { title: 'Stock token value', mode: 'stack', format: 'usd', series: topSeries(stocks, days.length, 'Other stock tokens') }
        : { title: 'Liquidity by token', mode: 'stack', format: 'usd', series: topSeries(totalsBy(pools, names.subject, days.length), days.length, 'Other tokens') },
      stables: stableChart(store, source, days.length),
      native: { title: `${source.native} price`, mode: 'line', format: 'price', series: [{ name: `${source.native} price`, color: 'c1', values: valued.native }] },
    },
  };
}

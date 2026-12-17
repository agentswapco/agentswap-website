/* The figures of one token on one chain for its own page: price, supply, pool liquidity by exchange, holdings of shared
 * contracts and its pools. Exports: tokenDetails and the TokenDetail and TokenPool types. Dependencies: onchain/prices, dashboard/series. */
// @ts-check
import { feeLabel, topSeries, totalsBy } from '../dashboard/series.mjs';
import { carry, latest } from '../onchain/prices.mjs';

/** @typedef {import('../../../js/dex/chart.js').Chart} Chart */
/** @typedef {import('../onchain/store.mjs').Store} Store */
/** @typedef {import('../onchain/store.mjs').StoredPool} StoredPool */
/** @typedef {import('../onchain/sources.mjs').Source} Source */
/** @typedef {import('../onchain/prices.mjs').Valued} Valued */
/** `sides` link the other tokens of the pair to their pages. @typedef {{ pair: string, sides: import('../pools/merge.mjs').Side[], exchange: string, fee: string, value: number[] }} TokenPool */
/** `price` is zero on days without a pool deep enough, and repeats the last one for up to a week; a dollar stablecoin counts as one
 * dollar. `fresh` says whether the last day has a reading of its own. `dollar` marks a dollar stablecoin. `held` is the part of the token held by each exchange that keeps all
 * pools in one contract. `pools` leaves those out and is largest first.
 * @typedef {{ address: string, ticker: string, name: string, path: string, price: number[], fresh: boolean, dollar: boolean, supply: number[], liquidity: Chart,
 *   held: Map<string, number[]>, pools: TokenPool[] }} TokenDetail */

/** @param {Valued['pools']} vaults @param {string} address @param {boolean} native Whether the token is the wrapped native coin */
function heldBy(vaults, address, native) {
  /** @type {Map<string, number[]>} */
  const held = new Map();
  for (const { pool, values } of vaults) {
    pool.assets.forEach((asset, index) => {
      if (asset !== address && !(native && asset === 'native')) return;
      const before = held.get(pool.exchange);
      held.set(pool.exchange, before ? before.map((value, day) => value + values[index][day]) : [...values[index]]);
    });
  }
  return held;
}

/** @param {{ store: Store, source: Source, valued: Valued, labels: (pool: StoredPool) => string[], paths: Map<string, string> }} input
 * @returns {TokenDetail[]} */
export function tokenDetails({ store, source, valued, labels, paths }) {
  const days = store.days.length;
  const own = valued.pools.filter(({ pool }) => pool.kind !== 'vault');
  const vaults = valued.pools.filter(({ pool }) => pool.kind === 'vault');
  const tickers = new Map(store.tokens.map(({ address, ticker }) => [address, ticker]));
  /** A label links only where it is the token's own ticker. @param {StoredPool} pool @param {string} self */
  const sidesOf = (pool, self) => labels(pool).map((label, index) => {
    const asset = pool.assets[index];
    return { ticker: label, page: asset !== self && label === tickers.get(asset) ? paths.get(asset) ?? null : null };
  });
  return store.tokens.flatMap(({ address, ticker, name, supply }) => {
    const path = paths.get(address);
    if (!path) return [];
    const pools = own.filter(({ pool }) => pool.assets.includes(address)).sort((a, b) => latest(b.total) - latest(a.total));
    /** @type {Chart} */
    const liquidity = { title: 'Pool liquidity by exchange', mode: 'stack', format: 'usd',
      series: topSeries(totalsBy(pools, ({ exchange }) => exchange, days), days, 'Other exchanges') };
    const dollar = source.dollars.some((coin) => coin.address === address);
    const readings = valued.price.get(address) ?? store.days.map(() => null);
    return [{
      address, ticker, name: name ?? ticker, path, liquidity, dollar,
      price: dollar ? store.days.map(() => 1) : carry(readings), fresh: dollar || readings[readings.length - 1] !== null,
      supply: carry(supply),
      held: heldBy(vaults, address, address === source.wrapped.address),
      pools: pools.map(({ pool, total }) => ({ pair: labels(pool).join('/'), exchange: pool.exchange, fee: feeLabel(pool), value: total,
        sides: sidesOf(pool, address) })),
    }];
  });
}

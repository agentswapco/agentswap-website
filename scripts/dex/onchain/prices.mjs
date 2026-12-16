/* Works out daily prices and pool values from the saved balances and rates.
 * Exports: valueStore, carry, sum, latest and the Valued type. Dependencies: the source settings of the chain. */
// @ts-check

/** @typedef {import('./sources.mjs').Source} Source */
/** @typedef {import('./store.mjs').Store} Store */
/** @typedef {import('./store.mjs').StoredPool} StoredPool */
/** @typedef {import('./store.mjs').Series} Series */
/** `price` has a null on days without a pool deep enough; `values` follows the pool's assets, in dollars.
 * @typedef {{ native: number[], price: Map<string, Series>, pools: { pool: StoredPool, values: number[][], total: number[] }[] }} Valued */

const NATIVE = 'native';
/** A pool sets a token's price only when its native or stablecoin side is worth at least this many dollars. */
const PRICE_FLOOR = 1000;
/** A quiet pool may have no reading for a day or two; the last one stands in for this many days. */
const CARRY_DAYS = 7;

/** Missing readings become the last known value, then zero. @param {Series} series @returns {number[]} */
export function carry(series) {
  let last = 0;
  let age = 0;
  return series.map((value) => {
    age = value === null ? age + 1 : 0;
    if (value !== null) last = value; else if (age > CARRY_DAYS) last = 0;
    return last;
  });
}

/** @param {number[][]} rows @param {number} days */
export const sum = (rows, days) => Array.from({ length: days }, (_, day) => rows.reduce((total, row) => total + row[day], 0));

/** @template T @param {T[]} values */
export const latest = (values) => values[values.length - 1];

/** Price of a pool's first asset in its second: the saved rate, or the balances of a constant-product pair.
 * @param {StoredPool} pool @param {number} day */
function rateOn({ kind, stable, held, rate }, day) {
  if (kind !== 'v2' && !kind.startsWith('solidly')) return rate[day];
  const [token, quote] = [held[0][day], held[1][day]];
  return !stable && token && quote ? quote / token : null;
}

/** The pool with the largest native or stablecoin side sets the price.
 * @param {StoredPool[]} pools Pools with this token first @param {Map<string, number[]>} quotes @param {number} days @param {number} floor @returns {Series} */
function priceOf(pools, quotes, days, floor) {
  return Array.from({ length: days }, (_, day) => {
    let best = { cash: floor, price: /** @type {number | null} */ (null) };
    for (const pool of pools) {
      const unit = quotes.get(pool.assets[1])?.[day] ?? 0;
      const cash = (pool.held[1][day] ?? 0) * unit;
      const rate = rateOn(pool, day);
      if (rate && pool.held[0][day] && cash >= best.cash) best = { cash, price: rate * unit };
    }
    return best.price;
  });
}

/** @param {Store} store @param {Source} source @returns {Valued} */
export function valueStore(store, source) {
  const days = store.days.length;
  const dollars = new Map(source.dollars.map(({ address }) => [address, /** @type {number[]} */ (new Array(days).fill(1))]));
  const pairs = store.pools.filter(({ kind, assets }) => kind !== 'vault' && assets.length === 2);
  /** @param {string} token @param {Map<string, number[]>} quotes */
  const pairsOf = (token, quotes) => pairs.filter(({ assets }) => assets[0] === token && quotes.has(assets[1]));

  const { address: wrapped } = source.wrapped;
  const native = carry(priceOf(pairsOf(wrapped, dollars), dollars, days, PRICE_FLOOR));
  if (native.includes(0)) throw new Error(`${source.slug} has a day without a ${source.native} price`);
  const quotes = new Map([...dollars, [wrapped, native]]);
  const price = new Map(store.tokens.filter(({ address }) => !quotes.has(address))
    .map(({ address }) => [address, priceOf(pairsOf(address, quotes), quotes, days, PRICE_FLOOR)]));

  const units = new Map([...quotes, [NATIVE, native], ...[...price].map(([address, series]) => /** @type {[string, number[]]} */ ([address, carry(series)]))]);
  return {
    native, price: new Map([...price, [wrapped, native]]),
    pools: store.pools.map((pool) => {
      const values = pool.held.map((series, index) => {
        const unit = units.get(pool.assets[index]) ?? new Array(days).fill(0);
        return carry(series).map((amount, day) => amount * unit[day]);
      });
      return { pool, values, total: sum(values, days) };
    }),
  };
}

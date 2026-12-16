/* Turns the saved daily readings into the figures, charts and table rows of one dashboard.
 * Exports: buildModel and the Model, TokenRow, PoolRow and Part types. Dependencies: none. */
// @ts-check

/** @typedef {import('../../../js/dex/chart.js').Chart} Chart */
/** @typedef {(number | null)[]} Series */
/** @typedef {{ address: string, ticker: string, name: string, price: Series, supply: Series, v4: Series }} Token */
/** @typedef {{ address: string, ticker: string, quote: string, exchange: string, kind: string, fee: number | null, value: Series }} Pool */
/** @typedef {{ days: string[], blocks: number[], ethUsd: number[], usdgSupply: number[], v4Eth: number[], v4Usdg: number[], pools: Pool[], tokens: Token[] }} Store */
/** @typedef {{ ticker: string, name: string, price: number[], supplyValue: number, liquidity: number, v4Value: number, main: Pool | undefined }} TokenRow */
/** @typedef {{ pair: string, exchange: string, fee: string, value: number[] }} PoolRow */
/** @typedef {{ name: string, value: number }} Part */
/** @typedef {{ days: string[], charts: Record<string, Chart>, tokens: TokenRow[], pools: PoolRow[], fees: Part[], pairs: Part[], exchanges: Map<string, number[]>,
 *   priced: number, issued: number, blockSeconds: number }} Model */

/** Each exchange keeps one color; the rest share the neutral slot. */
const EXCHANGE_COLORS = new Map([['Uniswap V3', 'c1'], ['GIGA V3', 'c2'], ['Aero CL', 'c3'], ['Ramses V3', 'c4'], ['up V3', 'c5']]);
const SLOTS = ['c1', 'c2', 'c3', 'c4', 'c5'];
const OTHER = 'c0';
/** A quiet pool may have no price for a day or two; the last one stands in for this many days. */
const CARRY_DAYS = 7;
/** The store keeps every day; a page shows the most recent ones. */
const WINDOW = 90;

/** @param {Series} series @returns {number[]} Missing readings become the last known value, then zero. */
function carry(series) {
  let last = 0;
  let age = 0;
  return series.map((value) => {
    age = value === null ? age + 1 : 0;
    if (value !== null) last = value; else if (age > CARRY_DAYS) last = 0;
    return last;
  });
}

/** @param {number[][]} rows @param {number} days */
const sum = (rows, days) => Array.from({ length: days }, (_, day) => rows.reduce((total, row) => total + row[day], 0));

/** @param {number[]} values */
const latest = (values) => values[values.length - 1];

/** @template T @param {T[]} items @param {(item: T) => string} key @returns {Map<string, T[]>} */
function groupBy(items, key) {
  /** @type {Map<string, T[]>} */
  const groups = new Map();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

/** Concentrated pools with a fee set per swap or by vote have no fixed tier. @param {Pool} pool */
function feeLabel({ kind, fee }) {
  if (kind === 'v2') return '0.3%';
  return kind === 'v3' && fee !== null ? `${fee}%` : 'Variable';
}

/** @param {Pool[]} pools @param {(pool: Pool) => string} key @returns {Part[]} */
const parts = (pools, key) => [...groupBy(pools, key)]
  .map(([name, group]) => ({ name, value: group.reduce((total, { value }) => total + (latest(carry(value))), 0) }))
  .sort((a, b) => b.value - a.value);

/** @param {Store} store @returns {Chart} */
function exchangeChart({ days, pools }) {
  const groups = groupBy(pools, ({ exchange }) => (EXCHANGE_COLORS.has(exchange) ? exchange : 'Other exchanges'));
  const series = [...groups].map(([name, group]) => ({
    name, color: EXCHANGE_COLORS.get(name) ?? OTHER, values: sum(group.map(({ value }) => carry(value)), days.length),
  }));
  series.sort((a, b) => a.color.replace(OTHER, 'c9').localeCompare(b.color.replace(OTHER, 'c9')));
  return { title: 'Liquidity by exchange', mode: 'stack', format: 'usd', series };
}

/** @param {Store} store @param {{ price: number[], v4: number[] }[]} tokens @returns {Chart} */
function v4Chart({ days, ethUsd, v4Eth, v4Usdg }, tokens) {
  const stocks = sum(tokens.map(({ price, v4 }) => price.map((value, day) => value * v4[day])), days.length);
  return { title: 'Held by Uniswap V4', mode: 'stack', format: 'usd', series: [
    { name: 'USDG', color: 'c1', values: v4Usdg },
    { name: 'ETH and WETH', color: 'c2', values: v4Eth.map((amount, day) => amount * ethUsd[day]) },
    { name: 'Stock tokens', color: 'c3', values: stocks },
  ] };
}

/** @param {{ ticker: string, value: number[] }[]} tokens @param {number} days @returns {Chart} */
function stockChart(tokens, days) {
  const ranked = [...tokens].sort((a, b) => latest(b.value) - latest(a.value));
  const series = ranked.slice(0, SLOTS.length).map(({ ticker, value }, index) => ({ name: ticker, color: SLOTS[index], values: value }));
  series.push({ name: 'Other stock tokens', color: OTHER, values: sum(ranked.slice(SLOTS.length).map(({ value }) => value), days) });
  return { title: 'Stock token value', mode: 'stack', format: 'usd', series };
}

/** @param {Store} store @returns {Store} */
function recent({ days, blocks, ethUsd, usdgSupply, v4Eth, v4Usdg, pools, tokens }) {
  /** @template T @param {T[]} series */
  const cut = (series) => series.slice(-WINDOW);
  return {
    days: cut(days), blocks: cut(blocks), ethUsd: cut(ethUsd), usdgSupply: cut(usdgSupply), v4Eth: cut(v4Eth), v4Usdg: cut(v4Usdg),
    pools: pools.map((pool) => ({ ...pool, value: cut(pool.value) })),
    tokens: tokens.map((token) => ({ ...token, price: cut(token.price), supply: cut(token.supply), v4: cut(token.v4) })),
  };
}

/** @param {Store} all @returns {Model} */
export function buildModel(all) {
  const store = recent(all);
  const { days, blocks, ethUsd, usdgSupply, pools } = store;
  const filled = store.tokens.map(({ ticker, name, price, supply, v4 }) => {
    const prices = carry(price);
    const supplies = carry(supply);
    return { ticker, name, price: prices, v4: carry(v4), value: prices.map((value, day) => value * supplies[day]) };
  });
  const byTicker = groupBy(pools, ({ ticker }) => ticker);
  const tokens = filled.filter(({ price }) => latest(price) > 0).map(({ ticker, name, price, v4, value }) => {
    const own = (byTicker.get(ticker) ?? []).map((pool) => ({ pool, now: latest(carry(pool.value)) })).sort((a, b) => b.now - a.now);
    return { ticker, name, price, supplyValue: latest(value), v4Value: latest(v4) * latest(price),
      liquidity: own.reduce((total, { now }) => total + now, 0), main: own[0]?.pool };
  }).sort((a, b) => b.liquidity - a.liquidity);
  return {
    days, tokens, priced: tokens.length, issued: store.tokens.length,
    blockSeconds: ((days.length - 1) * 86_400) / (latest(blocks) - blocks[0]),
    pools: pools.map((pool) => ({ pair: `${pool.ticker}/${pool.quote}`, exchange: pool.exchange, fee: feeLabel(pool), value: carry(pool.value) }))
      .sort((a, b) => latest(b.value) - latest(a.value)),
    exchanges: new Map([...groupBy(pools, ({ exchange }) => exchange)]
      .map(([name, group]) => [name, sum(group.map(({ value }) => carry(value)), days.length)])),
    fees: parts(pools, feeLabel),
    pairs: parts(pools, ({ ticker, quote }) => (ticker === 'WETH' ? 'WETH/USDG' : `Stock token/${quote}`)),
    charts: {
      liquidity: exchangeChart(store),
      v4: v4Chart(store, filled),
      stocks: stockChart(filled, days.length),
      usdg: { title: 'USDG supply', mode: 'line', format: 'usd', series: [{ name: 'USDG supply', color: 'c1', values: usdgSupply }] },
      eth: { title: 'ETH price', mode: 'line', format: 'price', series: [{ name: 'ETH price', color: 'c1', values: ethUsd }] },
    },
  };
}

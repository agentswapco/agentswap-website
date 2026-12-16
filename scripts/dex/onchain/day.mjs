/* Reads one day's state: pool values, token prices and supplies, and Uniswap V4 holdings.
 * Exports: readDay and the Day type. Dependencies: rpc, robinhood. */
// @ts-check
import { ROBINHOOD } from './robinhood.mjs';
import { multicall, pad, rpc, word } from './rpc.mjs';

/** @typedef {import('./discover.mjs').Token} Token */
/** @typedef {import('./discover.mjs').Pool} Pool */
/** Pool values are in dollars and count both sides of the pool. `v4Tokens` is each token's balance in Uniswap V4.
 * @typedef {{ ethUsd: number, usdgSupply: number, v4: { eth: number, usdg: number }, values: number[],
 *   prices: (number | null)[], supplies: number[], v4Tokens: number[] }} Day */
/** `cash` is the USDG or WETH side in dollars; `price` is null without active concentrated liquidity.
 * @typedef {{ ticker: string, cash: number, amount: number, price: number | null }} State */

/** A pool sets a token's price only when its USDG or WETH side is worth at least this much. */
const PRICE_FLOOR = 1000;
const SUPPLY = '0x18160ddd';
const SLOT0 = '0x3850c7bd';
const GLOBAL_STATE = '0xe76c01e4';
const LIQUIDITY = '0x1a686502';
const CALLS_PER_POOL = 4;

/** @param {string} owner */
const balanceOf = (owner) => `0x70a08231${pad(owner)}`;

/** Raw quote units per raw token unit. @param {bigint | null} sqrtPrice @param {string} token @param {string} quote */
function rawPrice(sqrtPrice, token, quote) {
  if (!sqrtPrice) return null;
  const ratio = (Number(sqrtPrice) / 2 ** 96) ** 2;
  return BigInt(token) < BigInt(quote) ? ratio : 1 / ratio;
}

/** @param {Pool} pool @param {string} token @param {string} quote */
function poolCalls({ address, kind }, token, quote) {
  return [
    { to: quote, data: balanceOf(address) },
    { to: token, data: balanceOf(address) },
    { to: address, data: kind === 'algebra' ? GLOBAL_STATE : SLOT0 },
    { to: address, data: LIQUIDITY },
  ];
}

/** @param {Pool} pool @param {string} token @param {string} quote @param {(string | null)[]} results */
function readPool(pool, token, quote, [quoteBalance, tokenBalance, slot, liquidity]) {
  const concentrated = pool.kind !== 'v2' && pool.kind !== 'solidly';
  const raw = concentrated && word(liquidity) ? rawPrice(word(slot), token, quote) : null;
  const decimals = pool.quote === 'USDG' ? 6 : 18;
  return {
    pool, quote: Number(word(quoteBalance) ?? 0n) / 10 ** decimals, amount: Number(word(tokenBalance) ?? 0n) / 1e18,
    price: raw === null ? null : raw * 10 ** (18 - decimals),
  };
}

/** The pool with the largest USDG or WETH side sets the price. @param {State[]} states @returns {Map<string, number>} */
function bestPrices(states) {
  /** @type {Map<string, State>} */
  const best = new Map();
  for (const state of states) {
    const { ticker, cash, amount, price } = state;
    if (price && amount && cash >= PRICE_FLOOR && cash > (best.get(ticker)?.cash ?? 0)) best.set(ticker, state);
  }
  return new Map([...best].map(([ticker, { price }]) => [ticker, /** @type {number} */ (price)]));
}

/** @param {Token[]} tokens @param {Pool[]} pools @param {number} block @returns {Promise<Day>} */
export async function readDay(tokens, pools, block) {
  const { archive, weth, usdg, uniswapV4 } = ROBINHOOD;
  const tag = `0x${block.toString(16)}`;
  const addresses = new Map([['WETH', weth], ['USDG', usdg]]);
  for (const { ticker, address } of tokens) addresses.set(ticker, address);
  /** @param {string} ticker */
  const addressOf = (ticker) => /** @type {string} */ (addresses.get(ticker));
  const calls = [
    { to: usdg, data: SUPPLY }, { to: usdg, data: balanceOf(uniswapV4) }, { to: weth, data: balanceOf(uniswapV4) },
    ...tokens.map(({ address }) => ({ to: address, data: SUPPLY })),
    ...tokens.map(({ address }) => ({ to: address, data: balanceOf(uniswapV4) })),
    ...pools.flatMap((pool) => poolCalls(pool, addressOf(pool.ticker), addressOf(pool.quote))),
  ];
  const results = await multicall(archive, calls, tag);
  const native = Number(BigInt(await rpc(archive, 'eth_getBalance', [uniswapV4, tag]))) / 1e18;
  /** @param {number} index @param {number} decimals */
  const amount = (index, decimals) => Number(word(results[index]) ?? 0n) / 10 ** decimals;

  const firstPool = 3 + tokens.length * 2;
  const read = pools.map((pool, index) => {
    const at = firstPool + index * CALLS_PER_POOL;
    return readPool(pool, addressOf(pool.ticker), addressOf(pool.quote), results.slice(at, at + CALLS_PER_POOL));
  });
  const ethUsd = read.filter(({ pool, price }) => pool.ticker === 'WETH' && price).sort((a, b) => b.quote - a.quote)[0]?.price;
  if (!ethUsd) throw new Error(`No ETH price at block ${block}`);
  const states = read.map(({ pool, quote, amount: held, price }) => {
    const unit = pool.quote === 'USDG' ? 1 : ethUsd;
    return { ticker: pool.ticker, cash: quote * unit, amount: held, price: price === null ? null : price * unit };
  });
  const prices = bestPrices(states);
  return {
    ethUsd, usdgSupply: amount(0, 6), v4: { eth: native + amount(2, 18), usdg: amount(1, 6) },
    values: states.map(({ ticker, cash, amount: held }) => cash + held * (prices.get(ticker) ?? 0)),
    prices: tokens.map(({ ticker }) => prices.get(ticker) ?? null),
    supplies: tokens.map((_, index) => amount(3 + index, 18)),
    v4Tokens: tokens.map((_, index) => amount(3 + tokens.length + index, 18)),
  };
}

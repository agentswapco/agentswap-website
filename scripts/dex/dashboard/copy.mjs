/* Chain-dependent wording of the dashboards.
 * Exports: copyFor and the Copy type. Dependencies: notes, series, the source settings of the chain. */
// @ts-check
import { COUNTED_POOL } from './series.mjs';
import { list } from './notes.mjs';

/** @typedef {import('../onchain/sources.mjs').Source} Source */
/** @typedef {import('./model.mjs').Model} Model */
/** @typedef {{ title: string, tokens: string, counted: string, notes: Record<keyof Model['charts'], string>, method: string[] }} Copy */

/** @param {Source} source @param {string} chain @param {Model} model @returns {Copy} */
export function copyFor({ stockReference, dollars, wrapped, native }, chain, { tokens, listed, shared }) {
  const coins = dollars.map(({ ticker }) => ticker);
  const subject = stockReference ? 'a stock token' : 'a listed token';
  const counted = `${native}, ${coins.join(', ')} and ${stockReference ? 'stock tokens' : 'the tokens listed on this page'}`;
  return {
    title: stockReference ? `${chain} DEX List, Liquidity and Stock Tokens` : `${chain} DEX List, Liquidity and Token Prices`,
    tokens: stockReference ? `Stock tokens on ${chain} exchanges` : `Tokens on ${chain} exchanges`,
    counted,
    notes: {
      liquidity: `Both sides of every measured pool that pairs ${subject} with ${list([wrapped.ticker, ...coins], 'or')}, or two of those with each other. Other tokens in a pool are not counted. ${list(shared)} ${shared.length > 1 ? 'keep' : 'keeps'} all pools in one contract and ${shared.length > 1 ? 'are' : 'is'} not part of this chart.`,
      v4: `Counts ${counted}. Uniswap V4 keeps all pools in one contract; other tokens held there, including other stablecoins, are left out.`,
      tokens: stockReference ? 'Token supply times pool price, for the stock tokens that had a pool price in the last seven days.' : 'The same pools as in the first chart, grouped by the token traded in them.',
      stables: dollars.length > 1 ? `Total supply of ${list(coins)} on ${chain}, counted at one dollar each. Other stablecoins are left out.` : `${dollars[0].ticker} is the dollar stablecoin in the pools measured here. Counted at one dollar each.`,
      native: `From the ${wrapped.ticker} pool that holds the most stablecoins.`,
    },
    method: [
      `Balances, supplies and pool rates are read from the chain once a day at 00:00 UTC. A token's price comes from the pool with the most ${native} or stablecoins on its other side, among constant-product pools and concentrated pools with liquidity at the current price.${stockReference ? ' It can differ from the stock market price.' : ''} ${list(coins)} ${coins.length > 1 ? 'count' : 'counts'} as one dollar.`,
      stockReference
        ? `A stock token is listed only when its contract is the one Robinhood uses for all of its stock tokens. Copies that reuse a name are left out. ${tokens.length} of ${listed} stock tokens had a pool deep enough to give a price that day.`
        : `${tokens.length} of ${listed} listed tokens had a pool deep enough to give a price that day. Pools is the number of measured pools that hold the token and at least $${COUNTED_POOL}.`,
    ],
  };
}

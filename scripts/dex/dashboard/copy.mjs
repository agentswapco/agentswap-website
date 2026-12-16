/* Chain-dependent wording of the dashboards.
 * Exports: copyFor and the Copy type. Dependencies: the source settings of the chain. */
// @ts-check

/** @typedef {import('../onchain/sources.mjs').Source} Source */
/** @typedef {import('./model.mjs').Model} Model */
/** @typedef {{ title: string, tokens: string, notes: Record<keyof Model['charts'], string>, method: string[] }} Copy */

/** @param {string[]} names */
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** @param {Source} source @param {string} chain @param {Model} model @returns {Copy} */
export function copyFor({ stockReference, dollars, wrapped, native }, chain, { tokens, listed, shared }) {
  const quotes = list([wrapped.ticker, ...dollars.map(({ ticker }) => ticker)]);
  const subject = stockReference ? 'a stock token' : 'a listed token';
  return {
    title: stockReference ? `${chain} DEX List, Liquidity and Stock Tokens` : `${chain} DEX List, Liquidity and Token Prices`,
    tokens: stockReference ? `Stock tokens on ${chain} exchanges` : `Tokens on ${chain} exchanges`,
    notes: {
      liquidity: `Both sides of every measured pool that pairs ${subject} with ${quotes}, or two of those with each other. ${list(shared)} ${shared.length > 1 ? 'keep' : 'keeps'} all pools in one contract and ${shared.length > 1 ? 'are' : 'is'} not part of this chart.`,
      v4: `Uniswap V4 keeps every pool in one contract, so this covers all of its pools. Tokens outside the table below are not counted.`,
      tokens: stockReference ? 'Token supply times pool price, for the stock tokens that have a pool price.' : 'The same pools as in the first chart, grouped by the token traded in them.',
      stables: dollars.length > 1 ? `Total supply of each token contract on ${chain}, counted at one dollar each.` : `${dollars[0].ticker} is the dollar stablecoin in the pools measured here. Counted at one dollar each.`,
      native: `From the ${wrapped.ticker} pool that holds the most stablecoins.`,
    },
    method: [
      `Balances, supplies and pool rates are read from the chain once a day at 00:00 UTC. A token's price comes from the pool with the most ${native} or stablecoins on its other side${stockReference ? ' and can differ from the stock market price' : ''}. Stablecoins count as one dollar.`,
      stockReference
        ? `A stock token is listed only when its contract is the one Robinhood uses for all of its stock tokens. Copies that reuse a name are left out. ${tokens.length} of ${listed} stock tokens had a pool deep enough to give a price that day.`
        : `${tokens.length} of ${listed} listed tokens had a pool deep enough to give a price that day. Value on chain is the token's supply on ${chain} times that price.`,
    ],
  };
}

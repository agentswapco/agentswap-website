/* Finds the stock tokens issued on Robinhood Chain.
 * Exports: stockTokens. Dependencies: rpc, the public Smart Router token list. */
// @ts-check
import { multicall, rpc, text } from './rpc.mjs';

/** @typedef {import('./sources.mjs').Source} Source */
/** @typedef {import('./sources.mjs').Asset} Asset */

const TOKEN_LIST = 'https://api.agentswap.co/api/token-list?chain_id=';
const SUFFIX = / [•·] Robinhood Token$/;
const NAME = '0x06fdde03';
const SYMBOL = '0x95d89b41';

/** Spreads the requests out; the public endpoint limits bursts.
 * @param {string[]} urls @param {string} address @param {number} delay @returns {Promise<string>} */
async function codeAt(urls, address, delay) {
  await new Promise((done) => { setTimeout(done, delay); });
  return rpc(urls, 'eth_getCode', [address, 'latest']);
}

/** The list is a few megabytes and sometimes arrives slowly. @param {number} chainId @returns {Promise<{ address: string }[]>} */
async function tokenList(chainId) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(TOKEN_LIST + chainId, { signal: AbortSignal.timeout(150_000) });
      if (!response.ok) throw new Error(`Token list answered ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}

/** Any token can copy a name, so the contract code, which embeds the issuer's beacon, must match too. Known tokens are
 * not checked again. @param {Source} source @param {Set<string>} known @returns {Promise<Asset[]>} */
export async function stockTokens({ chainId, current, stockReference }, known) {
  const listed = (await tokenList(chainId)).map(({ address }) => address.toLowerCase()).filter((address) => !known.has(address));
  const names = await multicall(current, listed.map((address) => ({ to: address, data: NAME })));
  const named = listed.map((address, index) => ({ address, name: text(names[index]) })).filter(({ name }) => SUFFIX.test(name));
  const expected = await rpc(current, 'eth_getCode', [stockReference, 'latest']);
  const codes = await Promise.all(named.map(({ address }, index) => codeAt(current, address, index * 25)));
  const genuine = named.filter((_, index) => codes[index] === expected);
  const symbols = await multicall(current, genuine.map(({ address }) => ({ to: address, data: SYMBOL })));
  return genuine.map(({ address, name }, index) => ({ address, ticker: text(symbols[index]), name: name.replace(SUFFIX, ''), decimals: 18 }));
}

/* Finds the issuer's stock tokens and every pool that pairs them, or WETH, with USDG or WETH.
 * Exports: stockTokens, findPools and the Token and Pool types. Dependencies: rpc, robinhood. */
// @ts-check
import { ROBINHOOD } from './robinhood.mjs';
import { multicall, pad, rpc, text, word, wordAddress } from './rpc.mjs';

/** @typedef {import('./robinhood.mjs').Factory} Factory */
/** @typedef {{ address: string, ticker: string, name: string }} Token */
/** @typedef {{ address: string, ticker: string, quote: 'USDG' | 'WETH', exchange: string, kind: Factory['kind'], fee: number | null }} Pool */

const TOKEN_LIST = 'https://api.agentswap.co/api/token-list?chain_id=4663';
const SUFFIX = / [•·] Robinhood Token$/;
const NAME = '0x06fdde03';
const SYMBOL = '0x95d89b41';
const FEE = '0xddca3f43';

/** Spreads the requests out; the public endpoint limits bursts. @param {string} address @param {number} delay @returns {Promise<string>} */
async function codeAt(address, delay) {
  await new Promise((done) => { setTimeout(done, delay); });
  return rpc(ROBINHOOD.rpc, 'eth_getCode', [address, 'latest']);
}

/** Any token can copy a name, so the contract code, which embeds the issuer's beacon, must match too.
 * @returns {Promise<Token[]>} */
export async function stockTokens() {
  const response = await fetch(TOKEN_LIST, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Token list answered ${response.status}`);
  /** @type {{ address: string }[]} */
  const listed = await response.json();
  const names = await multicall(ROBINHOOD.rpc, listed.map(({ address }) => ({ to: address, data: NAME })));
  const named = listed.map(({ address }, index) => ({ address: address.toLowerCase(), name: text(names[index]) }))
    .filter(({ name }) => SUFFIX.test(name));
  const expected = await rpc(ROBINHOOD.rpc, 'eth_getCode', [ROBINHOOD.stockReference, 'latest']);
  const codes = await Promise.all(named.map(({ address }, index) => codeAt(address, index * 25)));
  const genuine = named.filter((_, index) => codes[index] === expected);
  const symbols = await multicall(ROBINHOOD.rpc, genuine.map(({ address }) => ({ to: address, data: SYMBOL })));
  return genuine.map(({ address, name }, index) => ({ address, ticker: text(symbols[index]), name: name.replace(SUFFIX, '') }));
}

/** @param {Factory} factory @param {string} a @param {string} b @param {number} param */
function poolQuery({ kind, address }, a, b, param) {
  const pair = pad(a) + pad(b);
  const data = {
    v3: `0x1698ee82${pair}${pad(param)}`,
    slipstream: `0x28af8d0b${pair}${pad(param)}`,
    algebra: `0xd9a641e1${pair}`,
    v2: `0xe6a43905${pair}`,
    solidly: `0x79bc57d5${pair}${pad(param)}`,
  }[kind];
  return { to: address, data };
}

async function requireCode() {
  for (const { exchange, address } of ROBINHOOD.factories) {
    if (await rpc(ROBINHOOD.rpc, 'eth_getCode', [address, 'latest']) === '0x') throw new Error(`No contract at the ${exchange} factory`);
  }
}

/** @param {Token[]} tokens @returns {Promise<Pool[]>} */
export async function findPools(tokens) {
  await requireCode();
  const { weth, usdg, factories } = ROBINHOOD;
  const pairs = [
    { address: weth, ticker: 'WETH', quote: /** @type {const} */ ('USDG'), other: usdg },
    ...tokens.flatMap(({ address, ticker }) => [
      { address, ticker, quote: /** @type {const} */ ('USDG'), other: usdg },
      { address, ticker, quote: /** @type {const} */ ('WETH'), other: weth },
    ]),
  ];
  const queries = pairs.flatMap((pair) => factories.flatMap((factory) =>
    factory.params.map((param) => ({ pair, factory, call: poolQuery(factory, pair.address, pair.other, param) }))));
  const answers = await multicall(ROBINHOOD.rpc, queries.map(({ call }) => call));
  const found = queries.flatMap(({ pair, factory }, index) => {
    const address = wordAddress(answers[index]);
    return address ? [{ address, ticker: pair.ticker, quote: pair.quote, exchange: factory.exchange, kind: factory.kind }] : [];
  });
  const fees = await multicall(ROBINHOOD.rpc, found.map(({ address }) => ({ to: address, data: FEE })));
  return found.map((pool, index) => {
    const fee = pool.kind === 'v2' ? null : word(fees[index]);
    return { ...pool, fee: fee === null ? null : Number(fee) / 10_000 };
  });
}

/* Finds the pools that pair listed tokens with the wrapped native token or a dollar stablecoin.
 * Exports: findPools and the Found type. Dependencies: rpc, sources. */
// @ts-check
import { multicall, pad, rpc, word, wordAddress } from './rpc.mjs';

/** @typedef {import('./sources.mjs').Source} Source */
/** @typedef {import('./sources.mjs').Asset} Asset */
/** @typedef {import('./sources.mjs').Factory} Factory */
/** `assets` are token addresses, the priced token first; "native" is the chain's own coin. The balances of a
 * `stable` pair do not show its price.
 * @typedef {{ address: string, exchange: string, kind: Factory['kind'] | 'vault', fee: number | null, stable?: boolean, assets: string[] }} Found */

export const NATIVE = 'native';
const CURVE_NATIVE = `0x${'ee'.repeat(20)}`;
/** Longest pool list read from one answer; lists are ordered by age, not size. */
const LIST_LIMIT = 200;

/** @param {Factory} factory @param {string} token @param {string} quote @param {number} param */
function query({ kind, address }, token, quote, param) {
  const pair = pad(token) + pad(quote);
  const ordered = BigInt(token) < BigInt(quote) ? pair : pad(quote) + pad(token);
  const data = {
    v3: `0x1698ee82${pair}${pad(param)}`,
    slipstream: `0x28af8d0b${pair}${pad(param)}`,
    algebra: `0xd9a641e1${pair}`,
    v2: `0xe6a43905${pair}`,
    solidly: `0x79bc57d5${pair}${pad(param)}`,
    'solidly-pair': `0x6801cc30${pair}${pad(param)}`,
    bins: `0x6622e0d7${pair}`,
    maverick: `0xe262790d${ordered}${pad(0)}${pad(LIST_LIMIT)}`,
    curve: `0x6982eb0b${pair}${pad(param)}`,
    'curve-registry': `0xa064072b${pair}`,
  }[kind];
  return { to: address, data };
}

/** Pool addresses in an answer; some factories return a list. @param {Factory['kind']} kind @param {string | null} answer */
function poolsIn(kind, answer) {
  const listed = kind === 'bins' || kind === 'maverick' || kind === 'curve-registry';
  if (!listed) return [wordAddress(answer)].flatMap((address) => address ?? []);
  const length = Math.min(LIST_LIMIT, Number(word(answer, 1) ?? 0n));
  const [first, step] = kind === 'bins' ? [3, 4] : [2, 1];
  return Array.from({ length }, (_, index) => wordAddress(answer, first + index * step)).flatMap((address) => address ?? []);
}

/** @param {Factory} factory @param {number} param */
function feeOf({ kind, fee, variableFee }, param) {
  if (kind === 'v3' && !variableFee) return param / 10_000;
  return fee ?? null;
}

/** Every token against every quote asset, and the quote assets against each other. @param {Source} source @param {Asset[]} tokens */
function pairsOf({ wrapped, dollars }, tokens) {
  const quotes = [wrapped, ...dollars].map(({ address }) => address);
  return [
    ...tokens.flatMap(({ address }) => quotes.map((quote) => [address, quote])),
    ...quotes.flatMap((quote, index) => quotes.slice(index + 1).map((other) => [quote, other])),
  ];
}

/** @param {Source} source @param {Asset[]} tokens @returns {Promise<Found[]>} */
export async function findPools(source, tokens) {
  for (const { exchange, address } of source.factories) {
    if (await rpc(source.current, 'eth_getCode', [address, 'latest']) === '0x') throw new Error(`No contract at the ${exchange} factory`);
  }
  const pairs = pairsOf(source, tokens);
  const queries = source.factories.flatMap((factory) => {
    const native = factory.kind === 'curve-registry' ? tokens.map(({ address }) => [address, NATIVE]) : [];
    return [...pairs, ...native].flatMap((assets) => factory.params.map((param) => ({
      factory, param, assets, call: query(factory, assets[0], assets[1] === NATIVE ? CURVE_NATIVE : assets[1], param),
    })));
  });
  const answers = await multicall(source.current, queries.map(({ call }) => call));
  /** @type {Map<string, Found>} */
  const found = new Map();
  queries.forEach(({ factory, param, assets }, index) => {
    for (const address of poolsIn(factory.kind, answers[index])) {
      const known = found.get(address);
      if (known) {
        known.assets = [...new Set([...known.assets, ...assets])];
        continue;
      }
      const stable = factory.kind.startsWith('solidly') && param === 1 ? { stable: true } : {};
      found.set(address, { address, exchange: factory.exchange, kind: factory.kind, fee: feeOf(factory, param), ...stable, assets: [...assets] });
    }
  });
  return [...found.values()];
}

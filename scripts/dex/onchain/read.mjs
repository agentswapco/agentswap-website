/* Reads token supplies, pool balances and pool rates at one block.
 * Exports: readState and the State type. Dependencies: rpc, search, sources. */
// @ts-check
import { multicall, MULTICALL3, pad, word } from './rpc.mjs';
import { NATIVE } from './search.mjs';

/** @typedef {import('./sources.mjs').Source} Source */
/** @typedef {import('./sources.mjs').Asset} Asset */
/** @typedef {import('./search.mjs').Found} Found */
/** `held` follows the pool's assets. `rate` is the price of its first asset in its second, or null without active liquidity.
 * A null means the contract gave no answer, for example before it was deployed.
 * @typedef {{ supplies: (number | null)[], pools: { held: (number | null)[], rate: number | null }[] }} State */

const SUPPLY = '0x18160ddd';
const SLOT0 = '0x3850c7bd';
const GLOBAL_STATE = '0xe76c01e4';
const LIQUIDITY = '0x1a686502';
const CONCENTRATED = new Set(['v3', 'slipstream', 'algebra']);

/** @param {Found} pool */
function callsFor({ address, kind, assets }) {
  const balances = assets.map((asset) => (asset === NATIVE
    ? { to: MULTICALL3, data: `0x4d2301cc${pad(address)}` } : { to: asset, data: `0x70a08231${pad(address)}` }));
  const price = CONCENTRATED.has(kind) ? [{ to: address, data: kind === 'algebra' ? GLOBAL_STATE : SLOT0 }, { to: address, data: LIQUIDITY }] : [];
  return [...balances, ...price];
}

/** @param {string | null} answer @param {number} decimals */
function amount(answer, decimals) {
  const value = word(answer);
  return value === null ? null : Number((Number(value) / 10 ** decimals).toPrecision(5));
}

/** @param {Found} pool @param {(string | null)[]} answers @param {Map<string, number>} decimals */
function rateOf({ kind, assets: [token, quote] }, [slot, liquidity], decimals) {
  const root = word(slot);
  if (!CONCENTRATED.has(kind) || !root || !word(liquidity)) return null;
  const ratio = (Number(root) / 2 ** 96) ** 2;
  const raw = BigInt(token) < BigInt(quote) ? ratio : 1 / ratio;
  const scaled = raw * 10 ** ((decimals.get(token) ?? 18) - (decimals.get(quote) ?? 18));
  return Number.isFinite(scaled) ? Number(scaled.toPrecision(6)) : null;
}

/** @param {string[]} urls @param {Asset[]} assets Every asset a pool can hold @param {Found[]} pools @param {number | 'latest'} block @returns {Promise<State>} */
export async function readState(urls, assets, pools, block) {
  const decimals = new Map(assets.map(({ address, decimals: places }) => [address, places]));
  const perPool = pools.map(callsFor);
  const calls = [...assets.map(({ address }) => ({ to: address, data: SUPPLY })), ...perPool.flat()];
  const results = await multicall(urls, calls, block === 'latest' ? block : `0x${block.toString(16)}`);
  let at = assets.length;
  return {
    supplies: assets.map(({ decimals: places }, index) => amount(results[index], places)),
    pools: pools.map((pool, index) => {
      const answers = results.slice(at, at + perPool[index].length);
      at += perPool[index].length;
      const held = pool.assets.map((asset, position) => amount(answers[position], decimals.get(asset) ?? 18));
      return { held, rate: rateOf(pool, answers.slice(pool.assets.length), decimals) };
    }),
  };
}

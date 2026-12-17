/* Reads the names and decimals that the saved pool lists lack from the token contracts into data/dex-pools/names.json.
 * Entry point: node scripts/dex/pools/names.mjs, by hand after new lists; a token read once is not read again.
 * Dependencies: onchain/rpc, onchain/sources, onchain/store, pools/list. */
// @ts-check
import { writeFile } from 'node:fs/promises';

import { multicall, text, word } from '../onchain/rpc.mjs';
import { SOURCES } from '../onchain/sources.mjs';
import { loadStore } from '../onchain/store.mjs';
import { loadList, loadNames, NAMES } from './list.mjs';

const SYMBOL = '0x95d89b41';
const DECIMALS = '0x313ce567';

/** A string, or the bytes32 that some older tokens return. @param {string | null} hex @returns {string | null} */
function symbolOf(hex) {
  if (!hex || hex.length < 66) return null;
  try {
    const value = hex.length === 66 ? Buffer.from(hex.slice(2), 'hex').toString('utf8').replace(/\0+$/, '') : text(hex);
    return value || null;
  } catch {
    return null;
  }
}

/** @param {Record<string, any>} value Keys sorted, so that a new read changes few lines */
const sorted = (value) => Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));

const names = await loadNames();
for (const source of SOURCES) {
  const list = await loadList(source.slug, source.chainId);
  if (!list) continue;
  const store = await loadStore(source.slug, source.chainId);
  const known = new Set([source.wrapped, ...source.dollars, ...store.tokens].map(({ address }) => address));
  const chain = (names[source.chainId] ??= {});
  const missing = [...new Set(list.top_pools.flatMap(({ tokens }) => tokens)
    .filter(({ address, symbol, decimals }) => (symbol === null || decimals === null) && !known.has(address) && !(address in chain))
    .map(({ address }) => address))];
  const answers = await multicall(source.current, missing.flatMap((to) => [{ to, data: SYMBOL }, { to, data: DECIMALS }]));
  missing.forEach((address, index) => {
    const decimals = word(answers[index * 2 + 1]);
    chain[address] = { symbol: symbolOf(answers[index * 2]), decimals: decimals !== null && decimals <= 36n ? Number(decimals) : null };
  });
  names[source.chainId] = sorted(chain);
  console.log(`${source.slug}: ${missing.length} tokens read`);
}
await writeFile(NAMES, `${JSON.stringify(names, null, 1)}\n`);

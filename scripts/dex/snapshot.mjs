/* Refreshes data/dex-snapshot.json from the public Smart Router endpoints.
 * Entry point: node scripts/dex/snapshot.mjs, then rebuild. Only the fields below are kept.
 * Dependencies: Node.js fetch, venues.mjs. */
// @ts-check
import { writeFile } from 'node:fs/promises';

import { describeVenues } from './venues.mjs';

const API = 'https://api.agentswap.co';
const TARGET = new URL('../../data/dex-snapshot.json', import.meta.url);

/** @param {string} path */
async function read(path) {
  const response = await fetch(API + path, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}

const [chains, health] = await Promise.all([read('/api/chains'), read('/health')]);
const counts = new Map(health.bootstrap.chains.map((/** @type {{ chain_id: number }} */ c) => [c.chain_id, c]));

const rows = chains.map((/** @type {{ chain_id: number, pool_count: number, dexes: string[] }} */ chain) => {
  const count = counts.get(chain.chain_id);
  if (!count) throw new Error(`No pool counts for chain ${chain.chain_id}`);
  const { v3_pools: concentrated, v4_pools: uniswapV4, pcs4_pools: infinity } = count;
  const other = chain.pool_count - concentrated - uniswapV4 - infinity;
  if (!(chain.pool_count > 0) || !(other >= 0)) throw new Error(`Inconsistent pool counts for chain ${chain.chain_id}`);
  return {
    chainId: chain.chain_id,
    pools: { total: chain.pool_count, concentrated, uniswapV4, infinity, other },
    ...describeVenues(chain.chain_id, chain.dexes),
  };
});

const snapshot = {
  source: 'AgentSwap, https://agentswap.co/dex/',
  terms: 'Name AgentSwap as the source and link to https://agentswap.co/dex/ when you reuse this data.',
  date: new Date().toISOString().slice(0, 10), chains: rows,
};
await writeFile(TARGET, `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`Saved ${rows.length} chains to data/dex-snapshot.json`);

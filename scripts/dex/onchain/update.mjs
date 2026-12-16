/* Adds the missing days to data/dex/<chain>.json from on-chain state.
 * Entry point: node scripts/dex/onchain/update.mjs [chain ...], then rebuild. A daily run costs about a dozen requests
 * per chain; the full search for tokens and pools runs once a week. Dependencies: history, sources, store, rpc. */
// @ts-check
import { addDays, DAY } from './history.mjs';
import { usage } from './rpc.mjs';
import { SOURCES } from './sources.mjs';
import { loadStore, saveStore } from './store.mjs';

const wanted = process.argv.slice(2);
const unknown = wanted.filter((slug) => !SOURCES.some((source) => source.slug === slug));
if (unknown.length) throw new Error(`Unknown chain: ${unknown.join(', ')}`);
const today = Math.floor(Date.now() / 1000 / DAY) * DAY;
for (const source of SOURCES.filter(({ slug }) => !wanted.length || wanted.includes(slug))) {
  const { slug, chainId } = source;
  const store = await loadStore(slug, chainId);
  await addDays(source, store, today, async (day) => {
    await saveStore(slug, store);
    console.log(`${slug}: ${day}, ${store.tokens.length} tokens, ${store.pools.length} pools, ${usage.requests} requests so far`);
  }, (line) => { console.log(`${slug}: ${line}, ${usage.requests} requests so far`); });
  console.log(`${slug}: up to date`);
}

/* Checks the exchanges page: the exchange rows kept from the Smart Router lists, how they join the measured liquidity and
 * the largest pools, and the built page. Entry point: node --test tests/*.test.mjs. Dependencies: scripts/dex/pools,
 * scripts/dex/exchanges, dist/. */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

import { exchangeCatalog, rankOf, unlisted } from '../scripts/dex/exchanges/catalog.mjs';
import { checkList, importLists, loadList } from '../scripts/dex/pools/list.mjs';
import { A } from './fake-chain.mjs';

const venue = (dex, pools, valued, usd, fields = {}) => ({ dex, factory: A(9), pools, pools_valued: valued, liquidity_usd: usd, ...fields });
const pool = { id: `0x${'1'.repeat(64)}`, dex: 'UniswapV4', pool_type: 'v4', fee: 500, liquidity_usd: 5, liquidity_basis: 'positions', hooks: null,
  tokens: [{ address: A(1), symbol: 'A', decimals: 18, amount: '1' }, { address: A(2), symbol: 'B', decimals: 6, amount: '2' }] };
const file = (venues) => ({ chain_id: 8453, generated_at: 1797480000, ...(venues === undefined ? {} : { venues }), top_pools: [pool] });

test('exchange rows are kept without their factory, whole or not at all', async () => {
  const { list } = checkList(file([venue('AerodromeSlipstream', 3, 2, 10.5), venue('BscV2Clone', 0, 0, 0)]), 8453);
  assert.deepEqual(list.venues, [{ dex: 'AerodromeSlipstream', pools: 3, pools_valued: 2, liquidity_usd: 10.5 }, { dex: 'BscV2Clone', pools: 0, pools_valued: 0, liquidity_usd: 0 }]);
  assert.equal(checkList(file(undefined), 8453).list.venues, null, 'a list saved before the field existed');
  for (const odd of [venue('UniswapV3', -1, 0, 1), venue('Bad id!', 1, 1, 1), venue('UniswapV3', 1.5, 1, 1), venue('UniswapV3', 1, 1, Number.NaN), venue(`<b>${'x'.repeat(5)}`, 1, 1, 1), 'UniswapV3']) {
    const { list: rejected, problems } = checkList(file([odd]), 8453);
    assert.equal(rejected, null, JSON.stringify(odd));
    assert.match(problems.join(), /1 of 1 exchanges cannot be used/);
  }
  assert.equal(checkList(file('UniswapV3'), 8453).list, null);
  const dir = mkdtempSync(join(tmpdir(), 'venues-'));
  const root = pathToFileURL(join(dir, 'saved/'));
  mkdirSync(join(dir, '8453'));
  writeFileSync(join(dir, '8453', 'dex_snapshot.json'), JSON.stringify(file([venue('UniswapV4', 9, 4, 7)])));
  await importLists(dir, root);
  assert.deepEqual((await loadList('base', 8453, root)).venues, [{ dex: 'UniswapV4', pools: 9, pools_valued: 4, liquidity_usd: 7 }]);
  assert.doesNotMatch(readFileSync(new URL('base.json', root), 'utf8'), /factory|0x0{30}/);
});

const chain = (id, name, slug) => ({ id, name, slug });
const base = {
  chain: chain(8453, 'Base', 'base'), row: { chainId: 8453, venues: [] },
  venues: [venue('AerodromeSlipstream', 10, 5, 100), venue('AerodromeSlipstream', 4, 2, 50), venue('BscV2Clone', 7, 3, 30), venue('UniswapV4', 100, 10, 1000), venue('Mystery', 1, 1, 5), venue('AerodromeV2', 2, 1, 7)],
  model: {
    exchanges: new Map([['Aerodrome Slipstream', [1, 2]], ['WindSwap V3', [1, 1]], ['Uniswap V4', [500, 900]]]),
    pools: [
      { pair: 'A/B', exchange: 'Aerodrome Slipstream or WindSwap V3', fee: '0.05%', value: [40] },
      { pair: 'C/D', exchange: 'Aerodrome Slipstream', fee: 'Variable', value: [2, 3] },
      { pair: 'E/F', exchange: 'Uniswap V4', fee: '0.3%', value: [300], hook: true },
      { pair: 'G/H', exchange: 'Uniswap V4', fee: '0.05%', value: [100] },
    ],
  },
};
const ethereum = {
  chain: chain(1, 'Ethereum', 'ethereum'), row: { chainId: 1, venues: [] }, venues: [venue('UniswapV4', 50, 5, 200)],
  model: { exchanges: new Map([['Curve', [10, 20]], ['Uniswap V4', [100, 150]], ['Aerodrome V2', [3, 4]]]), pools: [{ pair: 'X/Y', exchange: 'Curve', fee: 'Variable', value: [5, 20] }] },
};

test('exchanges join the counts of all chains with the liquidity measured here and the largest pools', () => {
  const rows = exchangeCatalog([base, ethereum]);
  const find = (name) => rows.find((row) => row.name === name);
  assert.deepEqual(rows.slice(0, 6).map(({ name }) => name), ['Uniswap V4', 'Aerodrome Slipstream or WindSwap V3', 'Unnamed fork', 'Curve', 'Aerodrome V2', 'Mystery']);
  assert.deepEqual(unlisted(rows, (name) => name), ['Curve', 'Aerodrome V2 on Ethereum'], 'a gap on one chain is named with the chain');
  const shared = find('Aerodrome Slipstream or WindSwap V3');
  assert.deepEqual([shared.pools, shared.valued, shared.estimate, shared.measured, shared.design], [14, 7, 150, [2, 3], 'concentrated'], 'forks that share an id share a row');
  assert.equal(find('Aerodrome Slipstream'), undefined);
  assert.equal(shared.largest.pair, 'A/B');
  assert.deepEqual(shared.listed.fees, [{ fee: '0.05%', value: 40 }, { fee: 'Variable', value: 3 }]);
  const v4 = find('Uniswap V4');
  assert.deepEqual([v4.pools, v4.estimate, v4.measured, v4.chains.length, v4.listed.hooked], [150, 1200, [600, 1050], 2, 0.75]);
  assert.deepEqual([find('Unnamed fork').design, find('Mystery').design, find('Mystery').pools], [null, null, 1]);
  const curve = find('Curve');
  assert.deepEqual([curve.estimate, curve.pools, rankOf(curve), curve.listed.hooked], [null, null, 20, null], 'measured only, ranked by what is measured');
  assert.deepEqual(find('Fluid').chains.map(({ chain, estimate, measured }) => [chain, estimate, measured]), [['Base', null, null], ['Ethereum', null, null]], 'a known exchange that is not read stays listed');
});

test('the exchanges page is linked from the other data pages and shows no full address', () => {
  const dex = new URL('../dist/dex/', import.meta.url);
  const html = readFileSync(new URL('exchanges.html', dex), 'utf8');
  for (const id of ['all-exchanges', 'by-chain', 'fee-tiers']) assert.match(html, new RegExp(`<table class="data collapsed" id="${id}"`));
  assert.match(html, /<a href="\/dex\/exchanges" aria-current="page">Exchanges<\/a>/);
  assert.match(html, /Pool counts and estimates from the AgentSwap Smart Router at \d\d:\d\d UTC on /);
  assert.doesNotMatch(html, /[0-9a-f]{40}|BscV2Clone|Unnamed fork</i);
  for (const page of ['index.html', 'ethereum.html']) assert.match(readFileSync(new URL(page, dex), 'utf8'), /<a href="\/dex\/exchanges">/, page);
  assert.match(readFileSync(new URL('../sitemap.xml', import.meta.url), 'utf8'), /<loc>https:\/\/agentswap.co\/dex\/exchanges<\/loc>/);
});

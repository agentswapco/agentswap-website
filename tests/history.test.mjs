/* Checks the daily on-chain update against an in-memory chain: new days, late pools, failures and missing readings.
 * Entry point: node --test tests/*.test.mjs. Dependencies: Node.js test runner, scripts/dex/onchain, fake-chain. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, DAY } from '../scripts/dex/onchain/history.mjs';
import { blockBefore, usage } from '../scripts/dex/onchain/rpc.mjs';
import { SOURCES } from '../scripts/dex/onchain/sources.mjs';
import { designOf } from '../scripts/dex/venues.mjs';
import { ADDRESSES, fakeChain } from './fake-chain.mjs';

const { token, weth, usd, factory, vault, pool, late, native, brief } = ADDRESSES;
const SPACING = 100;
const START = 1000 * DAY;
const asset = (ticker, address, decimals = 0) => ({ ticker, address, decimals });
const SOURCE = {
  chainId: 1, slug: 'test', current: ['http://test'], archive: ['http://test'], native: 'ETH', wrapped: asset('WETH', weth), dollars: [asset('USD', usd)],
  tokens: [asset('AAA', token)], vaults: [{ exchange: 'Uniswap V4', address: vault }], factories: [{ exchange: 'Uniswap V2', kind: 'v2', address: factory, params: [0], fee: 0.3 }],
};
const isoDay = (day) => new Date((START + day * DAY) * 1000).toISOString().slice(0, 10);
const dayOf = (block) => Math.floor((block * SPACING - START) / DAY);
const empty = () => ({ chainId: 1, searched: '', days: [], blocks: [], tokens: [], pools: [] });

/** A pool with the token and one with ETH from the first day, one that opens on `opens`, and one that holds money on a single day. */
const chain = (today, { opens = Infinity, briefDay = -9, fail } = {}) => fakeChain({
  latest: (START + today * DAY) / SPACING + 50, spacing: SPACING, fail,
  state: (block) => ({
    pairs: { [`${token}/${usd}`]: pool, [`${weth}/${usd}`]: native, [`${token}/${weth}`]: dayOf(block) >= opens ? late : brief },
    balances: { [`${token}@${pool}`]: 100, [`${usd}@${pool}`]: 500 + dayOf(block), [`${token}@${late}`]: 7, [`${weth}@${late}`]: 9, [`${weth}@${native}`]: 50, [`${usd}@${native}`]: 5000, [`${weth}@${brief}`]: dayOf(block) === briefDay ? 2 : 0, [`native@${vault}`]: 3, [`${usd}@${vault}`]: 4 },
    supplies: { [token]: 1000, [usd]: 5000 },
  }),
});
const find = (store, address) => store.pools.find((entry) => entry.address === address);

test('a first run fills 90 days and later runs read only the new day', async (context) => {
  const mock = context.mock.method(globalThis, 'fetch', chain(0));
  const store = empty();
  const saved = [];
  await addDays(SOURCE, store, START, async (day) => { saved.push(day); });
  assert.equal(store.days.length, 90);
  assert.deepEqual([saved.length, saved[89], store.searched], [90, isoDay(0), isoDay(0)]);
  assert.equal(find(store, pool).held[1][89], 499, 'the last block before midnight belongs to the day before');
  assert.equal(find(store, brief).held[1][81], 2, 'a pool that held money on one day only is kept');
  assert.equal(store.tokens.find(({ ticker }) => ticker === 'WETH').supply[0], null, 'a call without an answer is no reading, not zero');

  mock.mock.mockImplementation(chain(1));
  const before = usage.requests;
  await addDays(SOURCE, store, START + DAY, async () => {});
  assert.deepEqual([store.days.length, find(store, pool).held[1][90]], [91, 500]);
  assert.ok(usage.requests - before < 15, `${usage.requests - before} requests`);
  const after = usage.requests;
  await addDays(SOURCE, store, START + DAY, async () => {});
  assert.equal(usage.requests, after, 'an up-to-date history sends nothing');
});

test('a pool found by the weekly search is read back to the previous search', async (context) => {
  const mock = context.mock.method(globalThis, 'fetch', chain(0, { opens: 3 }));
  const store = empty();
  await addDays(SOURCE, store, START, async () => {});
  for (let day = 1; day <= 7; day += 1) {
    mock.mock.mockImplementation(chain(day, { opens: 3 }));
    await addDays(SOURCE, store, START + day * DAY, async () => {});
    assert.equal(Boolean(find(store, late)), day === 7);
  }
  assert.equal(store.searched, isoDay(7));
  const { held } = find(store, late);
  assert.deepEqual([held[1].length, held[1][89], held[1][90], held[1][96]], [97, null, 9, 9]);
});

test('a run that stops early keeps its days and searches again next time', async (context) => {
  let broken = true;
  const limit = (START - 40 * DAY) / SPACING;
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const fail = (method, block) => { if (broken && method === 'eth_call' && block > limit && block < START / SPACING) throw new Error('down'); };
  const mock = context.mock.method(globalThis, 'fetch', chain(0, { fail, briefDay: Infinity }));
  const store = { ...empty(), days: [isoDay(-45)], blocks: [(START - 45 * DAY) / SPACING - 1] };
  const run = addDays(SOURCE, store, START, async () => {}).then(() => 'done', (error) => error.message);
  let outcome;
  void run.then((value) => { outcome = value; });
  while (!outcome) { context.mock.timers.tick(60_000); await new Promise((next) => { setImmediate(next); }); }
  assert.deepEqual([outcome, store.days.at(-1), store.searched], ['down', isoDay(-40), '']);
  broken = false;
  mock.mock.mockImplementation(chain(0, { opens: -60, briefDay: Infinity }));
  await addDays(SOURCE, store, START, async () => {});
  assert.deepEqual([store.days.length, store.searched, find(store, brief)], [46, isoDay(0), undefined], 'a pool that never held money is dropped');
  assert.ok(find(store, late).held[1].slice(1).every((value) => value === 9), 'a pool found later covers the saved days too');
});

test('the day boundary is found in few requests even when block times change', async (context) => {
  const timeOf = (block) => (block < 5e7 ? block * 0.25 : 5e7 * 0.25 + (block - 5e7) * 0.1);
  const latest = 139_000_000;
  context.mock.method(globalThis, 'fetch', async (_, { body }) => {
    const tag = JSON.parse(body).params[0];
    const number = tag === 'latest' ? latest : Number(tag);
    return { json: async () => ({ result: { number: `0x${number.toString(16)}`, timestamp: `0x${Math.floor(timeOf(number)).toString(16)}` } }) };
  });
  const target = 20_000_000;
  for (const known of [1, 120_000_000]) {
    const before = usage.requests;
    const block = await blockBefore(['http://test'], target, known);
    assert.ok(Math.floor(timeOf(block)) < target && Math.floor(timeOf(block + 1)) >= target, String(block));
    assert.ok(usage.requests - before <= 16, `${usage.requests - before} requests`);
  }
});

test('chain settings name known exchanges and list each contract once', () => {
  for (const { slug, wrapped, dollars, tokens, vaults, factories } of SOURCES) {
    for (const { exchange } of [...vaults, ...factories]) assert.ok(designOf(exchange), exchange);
    for (const group of [[wrapped, ...dollars, ...tokens], vaults, factories]) {
      const addresses = group.map(({ address }) => address);
      assert.equal(new Set(addresses).size, addresses.length, `${slug} repeats an address`);
      for (const address of addresses) assert.match(address, /^0x[0-9a-f]{40}$/, slug);
    }
    const tickers = [wrapped, ...dollars, ...tokens].map(({ ticker }) => ticker);
    assert.equal(new Set(tickers).size, tickers.length, `${slug} repeats a ticker`);
  }
});

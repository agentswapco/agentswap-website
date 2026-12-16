/* Checks dashboard numbers, chart scales, the daily block search and fingerprinted assets.
 * Entry point: node --test tests/*.test.mjs. Dependencies: Node.js test runner, js/dex, scripts/dex, dist/. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

import { scale, sparkline } from '../js/dex/chart.js';
import { axisValue, change, compact, percent, price } from '../js/dex/format.js';
import { buildModel } from '../scripts/dex/dashboard/model.mjs';
import { poolTable } from '../scripts/dex/dashboard/rows.mjs';
import { blockBefore, usage } from '../scripts/dex/onchain/rpc.mjs';

const DAYS = ['2026-01-01', '2026-01-02', '2026-01-03'];
const pool = (fields) => ({ address: '0x1', ticker: 'AAA', quote: 'USDG', exchange: 'Uniswap V3', kind: 'v3', fee: 0.05, value: [10, 20, 30], ...fields });
const token = (fields) => ({ address: '0x2', ticker: 'AAA', name: 'Triple A', price: [1, 2, 3], supply: [100, 100, 100], v4: [5, 5, 5], ...fields });
const store = (fields) => ({ days: DAYS, blocks: [0, 1000, 2000], ethUsd: [2, 2, 2], usdgSupply: [9, 9, 9], v4Eth: [1, 1, 1], v4Usdg: [4, 4, 4], pools: [pool({})], tokens: [token({})], ...fields });

test('figures keep three digits and round up to the next unit', () => {
  assert.deepEqual([999, 1234, 12_345, 999_960, 75_300_000, 1.5e9].map(compact), ['999', '1.23K', '12.3K', '1.00M', '75.3M', '1.50B']);
  assert.deepEqual(['$75.0M', '$2,800.00', '$62.5M', '$0.0500', '$100M'].map(axisValue), ['$75M', '$2,800', '$62.5M', '$0.05', '$100M']);
  assert.deepEqual([price(1006.234), price(0.1234)], ['$1,006.23', '$0.1234']);
  assert.deepEqual([percent(0), percent(0.0002), percent(0.4567)], ['0.0%', 'under 0.1%', '45.7%']);
});

test('changes are signed and missing readings give none', () => {
  assert.deepEqual(change(100, 112.34), { text: '+12.3%', direction: 'up' });
  assert.deepEqual(change(100, 90), { text: '−10.0%', direction: 'down' });
  assert.deepEqual(change(100, 100.01), { text: '0.0%', direction: 'flat' });
  assert.equal(change(0, 5), null);
  assert.equal(change(null, 5), null);
});

test('axis steps are even and cover the data', () => {
  for (const [low, high] of [[0, 97_573_525], [2300.5, 2775.44], [5, 5], [0, 0]]) {
    const ticks = scale(low, high);
    assert.ok(ticks[0] <= low && ticks[ticks.length - 1] >= high && ticks.length >= 2 && ticks.length <= 7, `${low} to ${high}: ${ticks}`);
  }
  assert.equal(sparkline([null, 4, null]), '');
});

test('a short gap repeats the last reading and a long one becomes zero', () => {
  const days = Array.from({ length: 12 }, (_, index) => `2026-01-${index + 10}`);
  const flat = (value) => days.map(() => value);
  const gap = [10, ...new Array(11).fill(null)];
  const { charts, tokens } = buildModel(store({ days, blocks: days.map((_, index) => index), ethUsd: flat(2), usdgSupply: flat(1), v4Eth: flat(1), v4Usdg: flat(1),
    pools: [pool({ value: gap })], tokens: [token({ price: gap, supply: flat(1), v4: flat(0) })] }));
  assert.deepEqual(charts.liquidity.series[0].values, [10, 10, 10, 10, 10, 10, 10, 10, 0, 0, 0, 0]);
  assert.equal(tokens.length, 0);
});

test('a page shows the latest 90 days of a longer history', () => {
  const days = Array.from({ length: 120 }, (_, index) => new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10));
  const rising = days.map((_, index) => index);
  const model = buildModel(store({ days, blocks: rising, ethUsd: rising, usdgSupply: rising, v4Eth: rising, v4Usdg: rising,
    pools: [pool({ value: rising })], tokens: [token({ price: rising, supply: rising, v4: rising })] }));
  assert.equal(model.days.length, 90);
  assert.equal(model.charts.eth.series[0].values[0], 30);
  assert.equal(model.pools[0].value.length, 90);
});

test('token rows join supply, pools and Uniswap V4 holdings', () => {
  const { tokens, pairs, fees, exchanges } = buildModel(store({ pools: [pool({}), pool({ exchange: 'Aero CL', kind: 'slipstream', value: [0, 0, 70] })] }));
  const [{ supplyValue, liquidity, v4Value, main }] = tokens;
  assert.deepEqual({ supplyValue, liquidity, v4Value, main: main.exchange }, { supplyValue: 300, liquidity: 100, v4Value: 15, main: 'Aero CL' });
  assert.deepEqual(pairs, [{ name: 'Stock token/USDG', value: 100 }]);
  assert.deepEqual(fees.map(({ name }) => name), ['Variable', '0.05%']);
  assert.deepEqual(exchanges.get('Aero CL'), [0, 0, 70]);
});

test('a listed pool shows its share of all liquidity, including pools left out of the table', () => {
  const { pools } = buildModel(store({ pools: [pool({ value: [0, 0, 75] }), pool({ value: [0, 0, 25] })] }));
  const html = poolTable(pools, 1);
  assert.equal(html.match(/<tr>/g)?.length, 2);
  assert.match(html, />75\.0%</);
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
    const block = await blockBefore('http://test', target, known);
    assert.ok(Math.floor(timeOf(block)) < target && Math.floor(timeOf(block + 1)) >= target, String(block));
    assert.ok(usage.requests - before <= 16, `${usage.requests - before} requests`);
  }
});

test('pages use fingerprinted scripts and styles', () => {
  const dist = new URL('../dist/', import.meta.url);
  for (const name of readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.html'))) {
    for (const [, path] of readFileSync(new URL(name, dist), 'utf8').matchAll(/"(\/(?:js|css)\/[^"]+)"/g)) {
      assert.match(path, /^\/(?:js|css)\/(?:[0-9a-f]{10}\/.+|style\.css)$/, name);
    }
  }
});

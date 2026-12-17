/* Checks dashboard numbers, prices, chart scales and fingerprinted assets.
 * Entry point: node --test tests/*.test.mjs. Dependencies: Node.js test runner, js/dex, scripts/dex, dist/. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

import { scale, sparkline } from '../js/dex/chart.js';
import { axisValue, change, compact, percent, price } from '../js/dex/format.js';
import { delta } from '../scripts/dex/dashboard/cards.mjs';
import { exchangeRows } from '../scripts/dex/dashboard/exchanges.mjs';
import { buildModel } from '../scripts/dex/dashboard/model.mjs';
import { poolTable } from '../scripts/dex/dashboard/rows.mjs';
import { A } from './fake-chain.mjs';

const [AAA, WETH, USD, BBB] = [A(1), A(2), A(3), A(4)];
const SOURCE = { chainId: 1, slug: 'test', native: 'ETH', wrapped: { ticker: 'WETH', address: WETH, decimals: 18 }, dollars: [{ ticker: 'USD', address: USD, decimals: 6 }], tokens: [], vaults: [{ exchange: 'Uniswap V4', address: A(9) }], factories: [] };
const always = (length, value) => new Array(length).fill(value);
const entry = (exchange, assets, held, rate, fields = {}) => ({ address: exchange + assets.join(), exchange, kind: 'v3', fee: 0.05, assets, held, rate, ...fields });

/** Three tokens and an ETH pool at $2 per ETH, which every test needs for a native price. */
function store(length, pools) {
  const start = Date.UTC(2026, 0, 1);
  return {
    chainId: 1, searched: '', days: always(length, 0).map((_, day) => new Date(start + day * 86_400_000).toISOString().slice(0, 10)), blocks: always(length, 0).map((_, day) => day * 1000),
    tokens: [['WETH', WETH, 50], ['USD', USD, 900], ['AAA', AAA, 100], ['BBB', BBB, 10]].map(([ticker, address, supply]) => ({ ticker, address, name: ticker, decimals: 18, supply: always(length, supply) })),
    pools: [entry('Uniswap V3', [WETH, USD], [always(length, 1000), always(length, 2000)], always(length, 2)), ...pools],
  };
}
const tokenNamed = ({ tokens }, name) => tokens.find(({ ticker }) => ticker === name);

test('figures keep three digits and round up to the next unit', () => {
  assert.deepEqual([999, 1234, 12_345, 999_960, 75_300_000, 1.5e9].map(compact), ['999', '1.23K', '12.3K', '1.00M', '75.3M', '1.50B']);
  assert.deepEqual(['$75.0M', '$2,800.00', '$62.5M', '$0.0500', '$100M'].map(axisValue), ['$75M', '$2,800', '$62.5M', '$0.05', '$100M']);
  assert.deepEqual([price(1006.234), price(0.1234), price(0.0000041237)], ['$1,006.23', '$0.1234', '$0.000004124']);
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

test('the pool with the most ETH or stablecoins sets the price', () => {
  const pools = [entry('Aero CL', [AAA, USD], [always(2, 9000), always(2, 1500)], always(2, 4)), entry('Uniswap V3', [AAA, WETH], [always(2, 10), always(2, 1600)], always(2, 3))];
  const row = tokenNamed(buildModel(store(2, pools), SOURCE), 'AAA');
  assert.deepEqual(row.price, [6, 6], '3 ETH at $2, because $3,200 beats $1,500');
  assert.equal(row.supplyValue, 600);
  assert.equal(row.main.exchange, 'Aero CL', 'the largest pool counts both sides');
});

test('constant-product pools are priced from their balances, stable pairs are not', () => {
  const pairs = (kind, fields) => [entry('Uniswap V2', [AAA, USD], [always(2, 500), always(2, 2000)], always(2, null), { kind, ...fields })];
  assert.equal(tokenNamed(buildModel(store(2, pairs('v2')), SOURCE), 'AAA').price[1], 4);
  assert.equal(tokenNamed(buildModel(store(2, pairs('solidly', { stable: true })), SOURCE), 'AAA'), undefined);
});

test('a token without a price today is valued at its last one and left out of the table', () => {
  const held = [always(12, 1000), [5000, ...always(11, 10)]];
  const model = buildModel(store(12, [entry('Aero CL', [AAA, USD], held, always(12, 5))]), SOURCE);
  const values = model.exchanges.get('Aero CL');
  assert.deepEqual([values[0], values[1], values[7], values[8]], [10_000, 5010, 5010, 10], 'the last price holds for seven days');
  assert.equal(tokenNamed(model, 'AAA'), undefined);
  assert.equal(model.listed, 3);
});

test('a missing balance repeats the last one, a balance of zero does not', () => {
  const held = [[100, null, 0], [2000, null, 0]];
  const model = buildModel(store(3, [entry('Aero CL', [AAA, USD], held, [5, null, null])]), SOURCE);
  assert.deepEqual(model.exchanges.get('Aero CL'), [2500, 2500, 0]);
});

test('a page shows the latest 90 days of a longer history', () => {
  const model = buildModel(store(120, []), SOURCE);
  assert.deepEqual([model.days.length, model.days[0], model.pools[0].value.length], [90, '2026-01-31', 90]);
});

test('Uniswap V4 is kept apart from pools and added to the exchange list', () => {
  const vault = entry('Uniswap V4', ['native', WETH, USD, AAA, BBB], [[1, 1], [2, 2], [30, 30], [4, 4], [5, 5]], [null, null], { kind: 'vault', fee: null });
  const model = buildModel(store(2, [vault, entry('Aero CL', [AAA, USD], [always(2, 400), always(2, 1200)], always(2, 3), { kind: 'slipstream', fee: null })]), SOURCE);
  assert.deepEqual(model.charts.v4.series.map(({ values }) => values[1]), [30, 6, 12], 'a token without a price adds nothing');
  assert.equal(tokenNamed(model, 'WETH').v4, 6);
  assert.deepEqual(model.charts.liquidity.series.map(({ name, values }) => [name, values[1]]), [['Uniswap V3', 4000], ['Aero CL', 2400]]);
  assert.deepEqual(model.pairs, [{ name: 'ETH/USD', value: 4000 }, { name: 'Token/USD', value: 2400 }]);
  assert.deepEqual(model.fees.map(({ name }) => name), ['0.05%', 'Variable']);
  const rows = exchangeRows({ chainId: 56, venues: [{ name: 'Curve', design: 'curve' }, { name: 'Aero CL', design: 'concentrated' }] }, model);
  assert.deepEqual(rows.map(({ name, values }) => [name, values?.[1] ?? null]), [['Uniswap V3', 4000], ['Aero CL', 2400], ['Uniswap V4', 48], ['Curve', null]]);
});

test('a listed pool shows its share of all liquidity, including pools left out of the table', () => {
  const row = (value) => ({ pair: 'AAA/USD', exchange: 'Aero CL', fee: '0.05%', value: [0, value] });
  const html = poolTable([row(75), row(25)], 1);
  assert.equal(html.match(/<tr>/g)?.length, 2);
  assert.match(html, />75\.0%</);
});

test('a change from less than $1,000 is left out, a price change is not', () => {
  const pool = (before) => ({ pair: 'AAA/USD', exchange: 'Aero CL', fee: '0.05%', value: [before, ...always(30, 50_000)] });
  assert.doesNotMatch(poolTable([pool(0.09)], 1), /class="up"/);
  assert.match(poolTable([pool(25_000)], 1), /class="up">\+100\.0%</);
  assert.match(delta([0.5, 1], 1), /\+100\.0%/);
});

test('a pool of two dollar stablecoins is one whether or not both are used as quotes', () => {
  const source = { ...SOURCE, tokens: [{ ticker: 'AAA', address: AAA, decimals: 18, pegged: true }] };
  const model = buildModel(store(2, [entry('Curve', [AAA, USD], [always(2, 600), always(2, 400)], always(2, null), { kind: 'curve' }), entry('Curve', [AAA, WETH], [always(2, 0), always(2, 100)], always(2, null), { kind: 'curve' })]), source);
  assert.deepEqual(model.pairs.map(({ name }) => name), ['ETH/USD', 'Stablecoins only']);
  assert.deepEqual(model.charts.tokens.series.map(({ name }) => name), ['ETH/USD', 'Stablecoins only'], 'both splits use the same classes');
  assert.ok(model.pools.some(({ pair }) => pair === 'AAA/ETH'), 'a Curve pool can hold its ETH unwrapped');
});

test('a gap on the first day shown is filled from the day before', () => {
  const eth = entry('Uniswap V3', [WETH, USD], [always(91, 1000), always(91, 2000)], always(91, 2).map((rate, day) => (day === 1 ? null : rate)));
  const saved = { ...store(91, []), pools: [eth] };
  assert.equal(buildModel(saved, SOURCE).charts.native.series[0].values[0], 2);
});

test('every data page names the source to credit', () => {
  const dex = new URL('../dist/dex/', import.meta.url);
  const pages = readdirSync(dex).filter((name) => name.endsWith('.html'));
  assert.equal(pages.length, 7);
  for (const name of pages) {
    const html = readFileSync(new URL(name, dex), 'utf8');
    assert.match(html, /<a href="#reuse">/, name);
    assert.match(html, /must name AgentSwap as the source and link to this page/, name);
    const [, data] = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s) ?? [];
    const { creditText, license, url } = JSON.parse(data);
    assert.ok(html.includes(creditText) && creditText.endsWith(url) && license === `${url}#reuse`, name);
  }
  assert.match(JSON.parse(readFileSync(new URL('snapshot.json', dex), 'utf8')).terms, /AgentSwap/);
});

test('pages use fingerprinted scripts and styles', () => {
  const dist = new URL('../dist/', import.meta.url);
  for (const name of readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.html'))) {
    for (const [, path] of readFileSync(new URL(name, dist), 'utf8').matchAll(/"(\/(?:js|css)\/[^"]+)"/g)) {
      assert.match(path, /^\/(?:js|css)\/(?:[0-9a-f]{10}\/.+|style\.css)$/, name);
    }
  }
});

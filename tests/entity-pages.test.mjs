/* Checks the pages of single tokens and exchanges: their addresses, the figures they join, one page per token and per named
 * exchange, and the links from the other data pages. Entry point: node --test tests/*.test.mjs, after node scripts/build.mjs.
 * Dependencies: scripts/dex/paths, tokens/, exchanges/, chains, data/dex, dist/. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

import { CHAINS } from '../scripts/dex/chains.mjs';
import { exchangePage } from '../scripts/dex/exchanges/detail-page.mjs';
import { exchangeDetails } from '../scripts/dex/exchanges/detail.mjs';
import { EXCHANGE_NAMES, exchangeLink, slugOf, tokenPaths } from '../scripts/dex/paths.mjs';
import { tokenDetails } from '../scripts/dex/tokens/data.mjs';
import { tokenPage } from '../scripts/dex/tokens/page.mjs';
import { pairText } from '../scripts/dex/dashboard/rows.mjs';
import { A } from './fake-chain.mjs';

const dist = new URL('../dist/', import.meta.url);
/** @param {string} path */
const read = (path) => readFileSync(new URL(`.${path}.html`, dist), 'utf8');

test('token and exchange addresses are unique, readable and safe', () => {
  assert.deepEqual(['AERO (old)', 'USDC.e', 'THENA (Algebra)', 'Crypto.com DeFi Swap', '$$', 'Café'].map(slugOf), ['aero-old', 'usdc-e', 'thena-algebra', 'crypto-com-defi-swap', '', 'cafe']);
  const tokens = [{ address: '0xAbCdEf0000000000000000000000000000000001', ticker: 'ABC' }, { address: A(1), ticker: 'abc' }, { address: A(2), ticker: '$$' }, { address: A(3), ticker: 'X' }];
  assert.deepEqual([...tokenPaths('base', tokens).values()], ['/dex/base/abc-abcdef', '/dex/base/abc-111111', '/dex/base/x'], 'a shared slug adds the start of the address');
  assert.equal(pairText({ pair: 'A</B', sides: [{ ticker: 'A<', page: '/dex/base/a' }, { ticker: 'B', page: null }] }), '<a href="/dex/base/a">A&lt;</a>/B', 'a token without a page stays plain');
  assert.equal(pairText({ pair: 'A<B/C' }), 'A&lt;B/C');
  const slugs = EXCHANGE_NAMES.map(slugOf);
  assert.equal(new Set(slugs).size, slugs.length);
  assert.ok(!slugs.includes('') && !EXCHANGE_NAMES.includes('Unnamed fork'));
  assert.equal(exchangeLink('Aerodrome Slipstream or WindSwap V3'), '<a href="/dex/exchanges/aerodrome-slipstream">Aerodrome Slipstream</a> or <a href="/dex/exchanges/windswap-v3">WindSwap V3</a>');
  assert.equal(exchangeLink('Unnamed fork'), 'Unnamed fork');
  assert.equal(exchangeLink('Bsc<V2>'), 'Bsc&lt;V2&gt;');
  assert.deepEqual([...tokenPaths('base', [{ address: A(4), ticker: 'INDEX' }]).values()], ['/dex/base/index-444444'], 'a static host serves index as the folder');
});

const [token, wrapped, dollar] = [A(1), A(2), A(3)];
const store = { days: ['2026-12-16', '2026-12-17'], tokens: [{ address: token, ticker: 'TKN', name: 'Token', decimals: 18, supply: [100, 100] },
  { address: wrapped, ticker: 'WETH', name: null, decimals: 18, supply: [5, 5] }] };
const valued = {
  price: new Map([[token, [null, 2]], [wrapped, [3000, 3000]]]),
  pools: [
    { pool: { kind: 'v2', exchange: 'Uniswap V2', assets: [token, wrapped], fee: 0.3 }, values: [[5, 10], [5, 10]], total: [10, 20] },
    { pool: { kind: 'v3', exchange: 'Uniswap V3', assets: [token, dollar], fee: null }, values: [[1, 1], [1, 1]], total: [2, 2] },
    { pool: { kind: 'vault', exchange: 'Uniswap V4', assets: ['native', token], fee: null }, values: [[7, 8], [1, 2]], total: [8, 10] },
  ],
};
const source = { native: 'ETH', wrapped: { address: wrapped, ticker: 'WETH' }, dollars: [{ address: dollar, ticker: 'USDC' }] };
const labels = ({ assets }) => assets.map((asset) => ({ [token]: 'TKN', [wrapped]: 'WETH', [dollar]: 'USDC' })[asset]);

test('a token page joins its price, its pools and what shared contracts hold of it', () => {
  const details = tokenDetails({ store, source, valued, labels, paths: tokenPaths('base', store.tokens) });
  const [tkn, weth] = details;
  assert.deepEqual([tkn.path, tkn.price, [...tkn.held], tkn.pools.map(({ pair, fee }) => [pair, fee])],
    ['/dex/base/tkn', [0, 2], [['Uniswap V4', [1, 2]]], [['TKN/WETH', '0.3%'], ['TKN/USDC', 'Variable']]]);
  assert.deepEqual([...weth.held], [['Uniswap V4', [7, 8]]], 'the native coin in a shared contract counts for the wrapped token');
  assert.deepEqual(tkn.liquidity.series.map(({ name, values }) => [name, values]), [['Uniswap V2', [10, 20]], ['Uniswap V3', [2, 2]]]);
  const html = tokenPage({ chain: CHAINS.find(({ slug }) => slug === 'base'), source, detail: tkn, days: store.days, others: [{ chain: CHAINS[2], path: '/dex/ethereum/tkn' }] });
  assert.match(html, /<dt>Price<\/dt><dd><strong>\$2\.00<\/strong>/);
  assert.match(html, /<dt>Pool liquidity<\/dt><dd><strong>\$22<\/strong>/);
  assert.match(html, /Tokens named TKN on other chains: <a href="\/dex\/ethereum\/tkn">Ethereum<\/a>/);
  assert.match(html, /<a href="\/dex\/exchanges\/uniswap-v4">Uniswap V4<\/a><\/th><td>\$2<\/td>/);
  assert.doesNotMatch(html, /[0-9a-f]{40}|robots/i);
});

test('a token page without a reading on the last day shows no price, is not listed, and escapes contract text', () => {
  const stocks = { ...source, stockReference: A(9) };
  const quiet = { ...store, tokens: [{ ...store.tokens[0], ticker: 'X"<b>' }, store.tokens[1]] };
  const [odd] = tokenDetails({ store: quiet, source: stocks, valued: { ...valued, price: new Map([[token, [2, null]]]) }, labels, paths: new Map([[token, '/dex/robinhood-chain/x-b']]) });
  assert.deepEqual([odd.price, odd.fresh], [[2, 2], false], 'the last price stands in for the chart only');
  const html = tokenPage({ chain: CHAINS[0], source: stocks, detail: odd, days: store.days, others: [] });
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /<dt>Price<\/dt><dd><strong>–<\/strong>/);
  assert.match(html, /no price on December 17, 2026/);
  assert.doesNotMatch(html, /Value on chain|aria-label="X"|<b>"/);
  assert.match(html, /<h3 id="chart-price">X&quot;b price<\/h3>/);
  const [dollarPage] = tokenDetails({ store: { ...store, tokens: [{ address: dollar, ticker: 'USDG', name: 'USDG', decimals: 6, supply: [5, 5] }] }, source: stocks, valued, labels, paths: new Map([[dollar, '/dex/robinhood-chain/usdg']]) });
  const usdg = tokenPage({ chain: CHAINS[0], source: stocks, detail: dollarPage, days: store.days, others: [] });
  assert.match(usdg, /<title>USDG Price on Robinhood Chain/, 'a stablecoin on the stock chain is not a stock token');
  assert.match(usdg, /USDG counts as one dollar/);
  assert.doesNotMatch(usdg, /stock token|noindex/i);
});

const venue = (dex, pools, valuedPools, usd) => ({ dex, pools, pools_valued: valuedPools, liquidity_usd: usd });
const base = { chain: CHAINS.find(({ slug }) => slug === 'base'), row: { venues: [{ name: 'Biswap V2' }] },
  venues: [venue('AerodromeSlipstream', 10, 5, 100), venue('BscV2Clone', 7, 3, 30), venue('UniswapV4', 100, 10, 1000)],
  model: { exchanges: new Map([['WindSwap V3', [1, 1]], ['Uniswap V4', [500, 900]]]),
    pools: [{ pair: 'A/B', exchange: 'Aerodrome Slipstream or WindSwap V3', fee: '0.05%', value: [40] }, { pair: 'C/D', exchange: 'WindSwap V3', fee: '1%', value: [2, 3] }] } };
const ethereum = { chain: CHAINS.find(({ slug }) => slug === 'ethereum'), row: { venues: [] }, venues: null,
  model: { exchanges: new Map([['Curve', [10, 20]]]), pools: [] } };

test('an exchange page joins its figures on every chain, and says where the Smart Router counts exchanges together', () => {
  const details = new Map(exchangeDetails([base, ethereum]).map((detail) => [detail.name, detail]));
  assert.deepEqual(EXCHANGE_NAMES, [...details.keys()]);
  const wind = /** @type {any} */ (details.get('WindSwap V3'));
  assert.deepEqual(wind.chains.map(({ chain, pools, estimate, share, together, measured }) => [chain.slug, pools, estimate, share, together, measured]),
    [['base', 10, 100, 100 / 1130, ['Aerodrome Slipstream'], [1, 1]]]);
  assert.deepEqual(wind.pools.map(({ pair, chain }) => [pair, chain.slug]), [['A/B', 'base'], ['C/D', 'base']]);
  assert.deepEqual(details.get('Fluid')?.chains.map(({ chain, unread, estimate }) => [chain.slug, unread, estimate]), [['base', true, null], ['ethereum', true, null]]);
  assert.deepEqual(details.get('Curve')?.chains.map(({ chain, measured }) => [chain.slug, measured]), [['ethereum', [10, 20]]]);
  assert.deepEqual(details.get('Biswap V2')?.chains.map(({ chain, pools }) => [chain.slug, pools]), [['base', null]], 'a listed exchange without figures');
  const days = ['2026-12-16', '2026-12-17'];
  const page = exchangePage(wind, days);
  assert.match(page, /On Base the Smart Router counts the pools of WindSwap V3 and Aerodrome Slipstream together/);
  assert.match(page, /<meta name="description" content="WindSwap V3 on Base: 10 pools counted by the AgentSwap Smart Router together with Aerodrome Slipstream/);
  assert.match(page, /<b>A\/B<\/b> <span class="flat"><a href="\/dex\/exchanges\/aerodrome-slipstream">Aerodrome Slipstream<\/a> or <a href="\/dex\/exchanges\/windswap-v3">WindSwap V3<\/a><\/span>/, 'a pool counted for both keeps both names');
  assert.doesNotMatch(page, /<b>C\/D<\/b> <span class="flat">/);
  assert.match(page, /id="chart-data"/);
  assert.match(exchangePage(/** @type {any} */ (details.get('Maverick V2')), days), /No chain of these pages lists Maverick V2/);
});

test('every token of every chain and every named exchange has a built page, linked from the other data pages', () => {
  for (const chain of CHAINS) {
    const { tokens } = JSON.parse(readFileSync(new URL(`../data/dex/${chain.slug}.json`, import.meta.url), 'utf8'));
    const expected = [...tokenPaths(chain.slug, tokens).values()];
    assert.deepEqual(readdirSync(new URL(`dex/${chain.slug}/`, dist)).sort(), expected.map((path) => `${path.split('/').at(-1)}.html`).sort(), chain.slug);
    const page = read(`/dex/${chain.slug}`);
    for (const [, path, price] of page.matchAll(/<b><a href="([^"]+)">[^<]+<\/a><\/b>.*?<td data-value="[^"]*">([^<]+)<\/td>/g)) {
      assert.match(read(path), new RegExp(`<dt>Price</dt><dd><strong>${price.replace(/[$.]/g, '\\$&')}</strong>`), `${path} shows the price of the chain page`);
    }
  }
  assert.deepEqual(readdirSync(new URL('dex/exchanges/', dist)).sort(), EXCHANGE_NAMES.map((name) => `${slugOf(name)}.html`).sort());
  for (const other of ['ethereum', 'arbitrum']) assert.match(read('/dex/base/weth'), new RegExp(`<a href="/dex/${other}/weth">`), other);
  for (const path of ['/dex/index', '/dex/exchanges', '/dex/base']) assert.match(read(path), /<a href="\/dex\/exchanges\/uniswap-v3">Uniswap V3<\/a>/, path);
  const bothLinked = /<b><a href="\/dex\/([a-z-]+)\/[a-z0-9-]+">[^<]+<\/a>\/<a href="\/dex\/\1\/[a-z0-9-]+">/;
  for (const path of ['/dex/index', '/dex/base', '/dex/robinhood-chain', '/dex/exchanges', '/dex/exchanges/uniswap-v3']) assert.match(read(path), bothLinked, `${path} links the tokens of a pool`);
  assert.match(read('/dex/base/aero'), /<b><a href="\/dex\/base\/usdc">USDC<\/a><\/b>|<b>AERO\/<a href="\/dex\/base\/(usdc|weth)">/, 'a token page links the other token of its pools');
  assert.doesNotMatch(read('/dex/base/aero'), /href="\/dex\/base\/aero"/, 'but not itself');
  const pages = ['/dex/index', '/dex/exchanges', ...CHAINS.map(({ slug }) => `/dex/${slug}`), ...EXCHANGE_NAMES.slice(0, 5).map((name) => `/dex/exchanges/${slugOf(name)}`)];
  let checked = 0;
  for (const page of pages) {
    for (const [, path, text] of read(page).matchAll(/<a href="(\/dex\/(?!exchanges\/)[a-z0-9-]+\/[a-z0-9-]+)">([^<]+)<\/a>/g)) {
      const heading = /<h1[^>]*>(?:<span[^>]*>[^<]*<\/span>)?([^<]+)/.exec(read(path))?.[1] ?? '';
      assert.ok(heading.startsWith(`${text.replace(/&lt;|&gt;/g, '')} Price and Liquidity`), `${page}: ${text} links to ${path} (${heading})`);
      checked += 1;
    }
  }
  assert.ok(checked > 500, `${checked} token links checked`);
});

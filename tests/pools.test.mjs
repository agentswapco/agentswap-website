/* Checks the lists of the largest pools: what is accepted and saved, how rows are valued and named, and that no full
 * address reaches a page. Entry point: node --test tests/*.test.mjs. Dependencies: scripts/dex/pools, rows, dist/. */
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

import { poolTable } from '../scripts/dex/dashboard/rows.mjs';
import { checkList, importLists, loadList, loadNames } from '../scripts/dex/pools/list.mjs';
import { mergePools } from '../scripts/dex/pools/merge.mjs';
import { A } from './fake-chain.mjs';

const [AAA, WETH, USD, ZZZ, NUL] = [A(1), A(2), A(3), A(4), A(5)];
const ID = (n) => `0x${String(n).padStart(64, '0')}`;
const token = (address, amount, fields = {}) => ({ address, symbol: 'T', decimals: 18, verified: true, amount: String(amount), ...fields });
const row = (id, tokens, fields = {}) => ({ id, dex: 'UniswapV2', pool_type: 'v2', fee: 3000, tokens, liquidity_usd: 50, liquidity_basis: 'reserves', valued_at: 1797480000, ...fields });
const file = (pools, fields = {}) => ({ chain_id: 1, generated_at: 1797480000, venues: [], top_pools: pools, ...fields });
const E18 = 10n ** 18n;

test('a list is taken whole with the fields in use, or not at all', () => {
  const { list } = checkList(file([row(A(7).toUpperCase().replace('0X', '0x'), [token(WETH, E18), token(USD, 3_000_000, { decimals: 200 })], { fee: 8_388_608 })]), 1);
  assert.deepEqual([list.top_pools[0].fee, list.top_pools[0].tokens[1].decimals], [8_388_608, null], 'odd values the page can show do not drop the list');
  assert.deepEqual(Object.keys(list.top_pools[0]).sort(), ['dex', 'fee', 'id', 'liquidity_basis', 'liquidity_usd', 'tokens']);
  assert.deepEqual(Object.keys(list.top_pools[0].tokens[0]).sort(), ['address', 'amount', 'decimals', 'symbol']);
  assert.equal(list.top_pools[0].id, A(7).toLowerCase());
  const broken = [
    file([row(ID(1), [token(WETH, '1.5'), token(USD, 1)])]),
    file([row(ID(1), [token(WETH, 1, { decimals: 256 }), token(USD, 1)])]),
    file([row(ID(1), [token(WETH, 1), token(USD, 1)], { fee: -1 })]),
    file([row(ID(1), [token(WETH, 1)])]),
    file([row(ID(1), [token(WETH, 1), token(USD, 1)], { liquidity_basis: 'virtual' })]),
    file([row(ID(1), [token(WETH, 1), token(USD, 1)])], { chain_id: 56 }),
    file([]),
  ];
  for (const value of broken) assert.equal(checkList(value, 1).list, null, JSON.stringify(value).slice(0, 120));
});

test('an import saves newer lists, keeps older ones quietly and reports a broken one', async () => {
  const work = mkdtempSync(join(tmpdir(), 'pools-'));
  const root = pathToFileURL(`${work}/saved/`);
  const day = (time, pools) => {
    const dir = mkdtempSync(join(work, 'day-'));
    mkdirSync(join(dir, '1'));
    writeFileSync(join(dir, '1', 'dex_snapshot.json'), JSON.stringify(file(pools, { generated_at: time })));
    return dir;
  };
  const good = [row(ID(1), [token(WETH, E18), token(USD, 3_000_000)])];
  const problems = await importLists(day(1797480000, good), root);
  assert.equal(problems.length, 4, 'the four chains without a file are reported');
  assert.equal((await loadList('ethereum', 1, root)).generated_at, 1797480000);
  assert.equal((await importLists(day(1797470000, [{}]), root)).length, 4, 'an older list is skipped before it is checked');
  const later = await importLists(day(1797490000, [row(ID(2), [token(WETH, 'x'), token(USD, 1)])]), root);
  assert.match(later.find((line) => line.startsWith('ethereum')), /1 of 1 pools cannot be used/);
  assert.equal((await loadList('ethereum', 1, root)).generated_at, 1797480000, 'a broken list leaves the saved one');
  writeFileSync(join(work, 'saved', 'base.json'), '{"chain_id":8453}');
  await assert.rejects(loadList('base', 8453, root), /base\.json/);
  writeFileSync(join(work, 'names.json'), JSON.stringify({ 1: { [AAA]: { symbol: 3, decimals: 18 } } }));
  await assert.rejects(loadNames(pathToFileURL(join(work, 'names.json'))), /cannot be used/);
});

const SOURCE = { chainId: 1, native: 'ETH', wrapped: { ticker: 'WETH', address: WETH, decimals: 18 }, dollars: [{ ticker: 'USD', address: USD, decimals: 6 }] };
const OWN = { pool: { address: A(9).toUpperCase().replace('0X', '0x'), exchange: 'Uniswap V3', assets: [WETH, USD], held: [[1, 1], [2, 2]] }, total: [10, 4], labels: ['WETH', 'USD'], fee: '0.05%' };

/** @param {object[]} pools */
function merged(pools) {
  return mergePools({
    own: [OWN], source: SOURCE, list: checkList(file(pools), 1).list,
    vaults: [{ pool: { exchange: 'Uniswap V4', assets: ['native', WETH, USD, AAA], held: [[5], [5], [100], [10]] } }],
    tickers: new Map([['native', 'ETH'], [WETH, 'WETH'], [USD, 'USD'], [AAA, 'AAA']]),
    paths: new Map([[WETH, '/dex/ethereum/weth'], [USD, '/dex/ethereum/usd'], [AAA, '/dex/ethereum/aaa']]),
    decimals: new Map([[WETH, 18], [USD, 6], [AAA, 18]]),
    price: new Map([[WETH, [2]], [AAA, [3, null]]]),
    names: { [NUL]: { symbol: 'NUL', decimals: null } },
  });
}
const v4 = (id, tokens) => row(id, tokens, { dex: 'UniswapV4', pool_type: 'v4', liquidity_basis: 'positions', hooks: null, tick_spacing: 10 });
const find = (rows, pair) => rows.find((entry) => entry.pair === pair);

test('a listed pool is valued with prices of this site, or shown at the list value when one is missing', () => {
  const rows = merged([
    row(A(9), [token(WETH, E18), token(USD, 1)]),
    row(ID(3), [token(WETH, E18), token(USD, 3_000_000)]),
    row(ID(4), [token(ZZZ, E18, { symbol: 'usd' }), token(USD, 1)], { liquidity_usd: 7 }),
    row(ID(5), [token(NUL, 1, { symbol: null, decimals: null }), token(USD, 1)], { liquidity_usd: 6 }),
  ]);
  assert.equal(rows.filter(({ exchange }) => exchange === 'Uniswap V3').length, 1, 'the own reading of a pool wins');
  const own = rows.find(({ exchange }) => exchange === 'Uniswap V3');
  assert.deepEqual([own.value, own.estimate, own.held.map(({ amount }) => amount)], [[10, 4], false, [1, 2]]);
  const plain = rows.find(({ exchange, pair }) => exchange === 'Uniswap V2' && pair === 'WETH/USD');
  assert.deepEqual([plain.value, plain.estimate, plain.fee], [[5], false, '0.3%']);
  const fake = rows.find(({ pair }) => pair.startsWith('usd '));
  assert.ok(fake && fake.estimate && fake.value[0] === 7 && fake.pair.includes('…'), 'a name like a listed ticker shows its address');
  assert.deepEqual(fake.sides.map(({ page }) => page), [null, '/dex/ethereum/usd'], 'and is not linked to the page of the listed token');
  assert.deepEqual([own.sides, plain.sides.map(({ page }) => page)], [[{ ticker: 'WETH', page: '/dex/ethereum/weth' }, { ticker: 'USD', page: '/dex/ethereum/usd' }], ['/dex/ethereum/weth', '/dex/ethereum/usd']]);
  const unknown = find(rows, 'NUL/USD');
  assert.deepEqual([unknown.estimate, unknown.held[0].amount], [true, null]);
});

test('pools of a shared contract are believed only up to what the contract holds', () => {
  const rows = merged([v4(ID(6), [token(AAA, 20n * E18), token(USD, 1_000_000)]), v4(ID(7), [token(WETH, E18), token(WETH, E18)])]);
  assert.equal(find(rows, 'AAA/USD').estimate, true, 'more AAA than the contract holds');
  const both = find(rows, 'ETH/WETH');
  assert.deepEqual([both.estimate, both.value[0]], [false, 4]);
  assert.deepEqual(both.sides.map(({ page }) => page), [null, '/dex/ethereum/weth'], 'the side shown as the native coin has no page');
});

test('names are cleaned and cut, look-alike pools keep a short id and odd fees are shown as such', () => {
  const rows = merged([
    row(ID(8), [token(ZZZ, 1, { symbol: '<img src=x>Wonderful-Token-Name' }), token(USD, 1)], { fee: null }),
    row(ID(9), [token(WETH, 1), token(USD, 1)], { dex: 'DODO', fee: 1_000_000 }),
    row(ID(10), [token(WETH, 1), token(USD, 1)], { dex: 'DODO', fee: 8_388_608 }),
    row(ID(13), [token(WETH, 1), token(USD, 1)], { dex: 'DODO', fee: 1_000_000 }),
    row(ID(11), [token(AAA.replace(/.$/, 'f'), 1, { symbol: 'АAА' }), token(USD, 1)], { liquidity_usd: 3 }),
    row(ID(12), [token(A(6), 1, { symbol: '𠀀'.repeat(13) }), token(USD, 1)], { liquidity_usd: 2 }),
  ]);
  const odd = rows.find(({ fee }) => fee === 'Variable');
  assert.equal(odd.pair, 'imgsrcxWonde…/USD');
  const dodo = rows.filter(({ exchange }) => exchange === 'DODO');
  assert.deepEqual(dodo.map(({ fee }) => fee).sort(), ['100%', '100%', '–'], 'a whole fee is shown, more than that is not a fee');
  assert.match(rows.find(({ value }) => value[0] === 3).pair, /^АAА 0x/, 'Cyrillic letters do not hide a copied ticker');
  assert.equal(rows.find(({ value }) => value[0] === 2).pair, `${'𠀀'.repeat(12)}…/USD`, 'a name is cut between characters');
  assert.deepEqual(dodo.map(({ fee, id }) => fee === '100%' && /^0x0{4}…\d{4}$/.test(id) || fee === '–' && id === ''), [true, true, true]);
  assert.equal(odd.id, '');
  const html = poolTable(rows, 10);
  assert.doesNotMatch(html, /<img|0x[0-9a-f]{40}/i);
  assert.match(html, /<b>АAА 0x[0-9a-f]{4}…[0-9a-f]{4}\/<a href="\/dex\/ethereum\/usd">USD<\/a><\/b>/, 'a copied ticker stays plain next to a linked one');
  assert.match(html, /class="mark">\*</);
});

test('no full address or pool id reaches a data page, except the contract of a measured token on the tax pages', () => {
  const dex = new URL('../dist/dex/', import.meta.url);
  const measured = new Set(readdirSync(new URL('../data/dex-taxes/', import.meta.url)).flatMap((file) =>
    JSON.parse(readFileSync(new URL(`../data/dex-taxes/${file}`, import.meta.url), 'utf8')).tokens.map(({ token }) => token)));
  let shown = 0;
  for (const name of readdirSync(dex, { recursive: true, encoding: 'utf8' }).filter((entry) => entry.endsWith('.html'))) {
    let html = readFileSync(new URL(name, dex), 'utf8');
    if (/^taxes(\.html|\/)/.test(name)) {
      html = html.replace(/<code class="address">(0x[0-9a-f]{40})<\/code>/g, (_, address) => {
        assert.ok(measured.has(address), `${name}: ${address}`);
        shown += 1;
        return '';
      });
    }
    assert.doesNotMatch(html, /[0-9a-f]{40}/i, name);
    if (!name.includes('/') && !['exchanges.html', 'taxes.html'].includes(name)) assert.match(html, /id="largest-pools"/, name);
  }
  assert.ok(shown > 0);
});

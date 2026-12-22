/* Checks the token tax pages: the Smart Router's file is checked and only measured rows are kept, names from token contracts
 * are cleaned, a token links to its page by address only, and the built pages show every measured tax with its contract.
 * Entry point: node --test tests/*.test.mjs, after node scripts/build.mjs. Dependencies: scripts/dex/taxes, chains, data/dex-taxes, dist/. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

import { CHAINS } from '../scripts/dex/chains.mjs';
import { checkTaxes, importTaxes, loadTaxes } from '../scripts/dex/taxes/list.mjs';
import { taxFact, taxPages } from '../scripts/dex/taxes/page.mjs';
import { A } from './fake-chain.mjs';

const TIME = 1_797_474_874;
const BASE = CHAINS.find(({ slug }) => slug === 'base');
/** @param {string} token @param {object} [extra] */
const row = (token, extra = {}) => ({ token, symbol: 'TKN', tax_bps: 300, evidence: 'simulated', measured_at: TIME - 60, applies_all_pools: false, taxed_pools: 1, pools: 4, ...extra });
const file = (tokens, extra = {}) => ({ chain_id: 8453, generated_at: TIME, tokens, ...extra });

test('only measured taxes are kept, and a file with a broken row is not used', () => {
  const { list } = checkTaxes(file([row(A(1)), row(A(2), { evidence: 'transfer_reverted', tax_bps: 10_000 }), row(A(3), { evidence: 'unknown', measured_at: null }),
    row(A(4), { evidence: 'fee_getter_estimate' }), row(A(5), { evidence: 'token_getter', tax_bps: 0, symbol: 'x'.repeat(99) }), row(A(6), { evidence: 'observed_swap' })]), 8453);
  assert.deepEqual(list.tokens.map(({ token }) => token), [A(1), A(5), A(6)], 'failed transfers, estimates and records without evidence are left out');
  assert.equal(list.listed, 6);
  assert.equal(list.tokens[1].symbol.length, 64);
  for (const [broken, why] of [[file([row(A(1))], { chain_id: 1 }), 'another chain'], [file([row(A(1), { tax_bps: 10_001 })]), 'more than all'],
    [file([row(A(1), { measured_at: TIME + 7200 })]), 'measured after the file'], [file([row(A(1)), row(A(1))]), 'twice'],
    [file([row(`0x${'A'.repeat(40)}`)]), 'not lower case'], [file([row(A(1), { pools: -1 })]), 'a negative count'],
    [file([row(A(1), { evidence: 'guess' })]), 'an unknown method']]) {
    assert.equal(checkTaxes(broken, 8453).list, null, why);
  }
});

test('a newer file replaces the saved one; an older one or a broken one leaves it', async () => {
  const work = mkdtempSync(join(tmpdir(), 'taxes-'));
  const root = pathToFileURL(join(work, 'saved/'));
  const put = (content) => { mkdirSync(join(work, 'in', '8453'), { recursive: true }); writeFileSync(join(work, 'in', '8453', 'token_taxes.json'), JSON.stringify(content)); };
  put(file([row(A(1))]));
  const problems = await importTaxes(join(work, 'in'), root);
  assert.equal(problems.length, 4, 'the chains without a file are reported');
  assert.equal((await loadTaxes('base', 8453, root)).tokens.length, 1);
  put(file([row(A(1)), row(A(2))], { generated_at: TIME - 1 }));
  await importTaxes(join(work, 'in'), root);
  put(file([row(A(1), { tax_bps: -1 })], { generated_at: TIME + 1 }));
  assert.match((await importTaxes(join(work, 'in'), root)).join(), /base taxes: 1 of 1 tokens cannot be used/);
  assert.deepEqual((await loadTaxes('base', 8453, root)).tokens.map(({ token }) => token), [A(1)]);
});

test('a tax page cleans names, marks a copied ticker, links by address and shows the full contract', () => {
  const pages = new Map([[A(1), { ticker: 'USDC', path: '/dex/base/usdc' }], [A(2), { ticker: 'AAA', path: '/dex/base/aaa' }]]);
  const tokens = [row(A(1), { tax_bps: 0 }), row(A(2), { tax_bps: 250, applies_all_pools: true, pools: 3 }), row(A(3), { symbol: 'USDС' }),
    row(A(4), { symbol: '<script>alert(1)</script>', tax_bps: 10_000, pools: 9 }), row(A(5), { symbol: null })];
  const chains = [{ chain: BASE, list: { chain_id: 8453, generated_at: TIME, listed: 9, tokens }, pages, names: { [A(5)]: { symbol: 'NAMED' } } },
    { chain: CHAINS.find(({ slug }) => slug === 'arbitrum'), list: null, pages: new Map(), names: {} }];
  const [hub, base, arbitrum] = taxPages(chains);
  assert.deepEqual([hub.path, base.path, arbitrum.path, base.indexed, arbitrum.indexed], ['/dex/taxes', '/dex/taxes/base', '/dex/taxes/arbitrum', true, false]);
  assert.match(base.html, new RegExp(`<b><a href="/dex/base/aaa">AAA</a></b></th><td data-value="250">2.5%</td><td data-value="1">1</td><td data-value="3">3</td><td class="left"><code class="address">${A(2)}</code></td>`));
  assert.match(base.html, /<td data-value="10000"><span class="id">Our router cannot trade this token\.<\/span><\/td>/);
  assert.doesNotMatch(base.html, /100%|nothing arrived/i, 'a full rate is not shown as a tax');
  assert.match(base.html, /<b>USDС<\/b><span class="id">not the listed USDC<\/span>/, 'a look-alike name says that it is another token');
  assert.match(base.html, /<b>scriptalert1…<\/b>/);
  assert.match(base.html, /<b>NAMED<\/b>/, 'a name read from the contract fills a missing one');
  assert.doesNotMatch(base.html, /<script>alert|href="\/dex\/base\/usdc">USDC<\/a><\/b><\/th><td class="left"><code/, 'a token without a tax is not in the table');
  assert.match(base.html, /Listed tokens measured without a tax: <a href="\/dex\/base\/usdc">USDC<\/a>\./);
  assert.equal(base.html.indexOf(A(4)) < base.html.indexOf(A(2)), true, 'tokens in more pools come first');
  assert.match(arbitrum.html, /<meta name="robots" content="noindex">[\s\S]*No token on Arbitrum One has a measured tax/);
  assert.match(hub.html, /<a href="\/dex\/taxes\/base">Base<\/a><\/th><td>5<\/td><td>4<\/td><td>1<\/td>/);
  assert.match(hub.html, /<code class="address">0x2{40}<\/code>/, 'the page for all chains lists the taxed tokens with a page');
  assert.doesNotMatch(hub.html, /0x3{40}/);
  assert.equal(taxFact(BASE, tokens[0]), '<a href="/dex/taxes/base">None measured</a>, Dec 17, 2026');
  assert.equal(taxFact(BASE, tokens[1]), '<a href="/dex/taxes/base">A pool received 2.5% less</a>, Dec 17, 2026');
  assert.equal(taxFact(BASE, tokens[3]), '<a href="/dex/taxes/base">Our router cannot trade this token.</a> Dec 17, 2026');
  assert.equal(taxFact(BASE, undefined), null, 'a token without a result gets no statement');
});

test('the built tax pages list every measured tax, and token pages give the same figure', () => {
  const dist = new URL('../dist/dex/', import.meta.url);
  const read = (path) => readFileSync(new URL(`${path}.html`, dist), 'utf8');
  assert.match(read('base'), /<a href="\/dex\/taxes">Token taxes<\/a>/);
  assert.match(read('taxes'), /<h1[^>]*>(?:<span[^>]*>[^<]*<\/span>)?Token Taxes<\/h1>/);
  const sitemap = readFileSync(new URL('../sitemap.xml', dist), 'utf8');
  let facts = 0;
  for (const chain of CHAINS) {
    const { tokens } = JSON.parse(readFileSync(new URL(`../data/dex-taxes/${chain.slug}.json`, import.meta.url), 'utf8'));
    const page = read(`taxes/${chain.slug}`);
    assert.match(page, /No tax found does not mean that a token can be sold/, `${chain.slug}: no claim that an untaxed token can be sold`);
    const taxed = tokens.filter(({ tax_bps: bps }) => bps > 0);
    const shown = [...page.matchAll(/<code class="address">(0x[0-9a-f]{40})<\/code>/g)].map(([, token]) => token);
    assert.equal(shown.length, Math.min(taxed.length, 1000), `${chain.slug}: the table holds every taxed token up to its limit`);
    const rates = new Map(taxed.map(({ token, tax_bps: bps }) => [token, bps]));
    for (const token of shown) assert.ok(rates.has(token), `${chain.slug} ${token} has a measured tax`);
    assert.equal(sitemap.includes(`/dex/taxes/${chain.slug}<`), taxed.length > 0, chain.slug);
    for (const name of readdirSync(new URL(`${chain.slug}/`, dist))) {
      const fact = /Transfer tax<\/dt><dd>(.*?)<\/dd>/.exec(readFileSync(new URL(`${chain.slug}/${name}`, dist), 'utf8'))?.[1];
      if (fact) facts += 1;
      if (fact) assert.match(fact, new RegExp(`^<a href="/dex/taxes/${chain.slug}">`), name);
    }
  }
  assert.ok(facts > 20, `${facts} token pages give a tax`);
});

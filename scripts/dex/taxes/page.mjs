/* The token tax pages: for each chain, the tokens that arrive in a pool with less than was sent, as the AgentSwap Smart Router
 * measured them, with full contract addresses; and a page for all chains. Exports: taxPages, taxFact, taxPath.
 * Dependencies: taxes/list, pools/merge, dashboard/, page-shell, chains, tables. */
// @ts-check
import { escapeHtml, renderPage } from '../../page-shell.mjs';
import { list, listTime, reuseCard, reuseLine } from '../dashboard/notes.mjs';
import { dataset } from '../dashboard/page.mjs';
import { dataTable } from '../dashboard/rows.mjs';
import { cleanName, fold } from '../pools/merge.mjs';
import { count } from '../tables.mjs';

/** @typedef {import('./list.mjs').TaxRow} TaxRow */
/** @typedef {import('./list.mjs').TaxList} TaxList */
/** @typedef {import('../chains.mjs').Chain} Chain */
/** `pages` are the token pages of the chain by address, `names` the names in the list of the largest pools or read from token contracts.
 * @typedef {{ chain: Chain, list: TaxList | null, pages: Map<string, { ticker: string, path: string }>, names: Record<string, { symbol: string | null }> }} TaxChain */

const HUB = '/dex/taxes';
const ROWS = 1000;
const METHODS = { simulated: 'Simulated transfer', token_getter: 'Token contract', observed_swap: 'Swaps on chain' };

/** @param {Chain} chain */
export const taxPath = (chain) => `${HUB}/${chain.slug}`;
/** @param {number} bps */
const rate = (bps) => `${Number((bps / 100).toFixed(2))}%`;
/** @param {number} time Unix seconds */
const day = (time) => new Date(time * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
/** The Smart Router's sentence for a full rate. It is no tax, and it does not say that holders cannot sell. */
const UNTRADABLE = 'Our router cannot trade this token.';
/** @param {number} bps */
const untradable = (bps) => bps >= 10_000;

/** A token with a page links to it; another shows the name in its contract, and says so when that copies a listed ticker.
 * @param {TaxChain} chain @param {TaxRow} row */
function tokenCell({ pages, names }, { token, symbol }) {
  const page = pages.get(token);
  if (page) return `<b><a href="${page.path}">${escapeHtml(page.ticker)}</a></b>`;
  const name = cleanName(symbol ?? names[token]?.symbol ?? '');
  const copied = [...pages.values()].find(({ ticker }) => name && fold(ticker) === fold(name));
  return `<b>${name ? escapeHtml(name) : '–'}</b>${copied ? `<span class="id">not the listed ${escapeHtml(copied.ticker)}</span>` : ''}`;
}

/** @param {TaxChain[]} chains @param {(chain: TaxChain, row: TaxRow) => boolean} keep @param {boolean} withChain */
function taxTable(chains, keep, withChain) {
  const rows = chains.flatMap((chain) => (chain.list?.tokens ?? []).filter((row) => keep(chain, row)).map((row) => ({ chain, row })))
    .sort((a, b) => b.row.pools - a.row.pools || b.row.tax_bps - a.row.tax_bps).slice(0, ROWS);
  const head = [{ text: 'Token' }, { text: 'Tax' }, { text: 'Taxed pools' }, { text: 'Pools' }, ...(withChain ? [{ text: 'Chain', left: true }] : []),
    { text: 'Contract', left: true, plain: true }, { text: 'Measured' }, { text: 'Method', left: true }];
  return { shown: rows.length, html: dataTable('taxes', head, rows.map(({ chain, row }) => [
    { html: tokenCell(chain, row) }, { html: untradable(row.tax_bps) ? `<span class="id">${UNTRADABLE}</span>` : rate(row.tax_bps), sort: row.tax_bps },
    { html: count(row.taxed_pools), sort: row.taxed_pools }, { html: count(row.pools), sort: row.pools },
    ...(withChain ? [{ html: `<a href="${taxPath(chain.chain)}">${chain.chain.name}</a>` }] : []),
    { html: `<code class="address">${row.token}</code>` }, { html: day(row.measured_at), sort: row.measured_at }, { html: METHODS[row.evidence] },
  ]), 'tokens') };
}

/** @param {TaxChain[]} chains @param {Chain | null} current */
function taxTabs(chains, current) {
  const here = (/** @type {boolean} */ yes) => (yes ? ' aria-current="page"' : '');
  const links = chains.map(({ chain }) => `<a href="${taxPath(chain)}"${here(chain === current)}>${chain.name}</a>`);
  return `<nav class="tabs" aria-label="Token taxes"><a href="${HUB}"${here(!current)}>All chains</a>${links.join('')}</nav>`;
}

const howCard = `<section class="card" aria-labelledby="how"><h2 id="how">How to read these figures</h2>
            <ul>
              <li>The AgentSwap Smart Router sends each token into the constant-product and concentrated pools that hold it, in a simulation, and records how much less a pool received than was sent. Some tokens state their tax in their contract, and some taxes are read from swaps on the chain; the Method column says which.</li>
              <li>Tax is how much less a pool received than was sent, the highest figure over the pools that were tried: up to 24 constant-product and concentrated pools in a measurement, never Uniswap V4 or other shared contracts. Taxed pools is the number of pools where a tax was found, which can add up over several measurements; Pools counts every pool that holds the token, including those that were not tried.</li>
              <li>“${UNTRADABLE}” stands in place of a rate where nothing of our test transfers arrived. It does not say that holders cannot sell the token. These tokens are included in the number with a tax.</li>
              <li>A token that sells its own fees into the pool during a sale can cost a seller more than this figure. A contract can change its tax at any time, so the date matters.</li>
              <li>No tax found does not mean that a token can be sold: a contract can let people buy and refuse a sale some blocks later.</li>
              <li>The Smart Router lists tokens in at least one pool worth $2,000 or more by its estimate. A token that is not listed has no result here, which does not mean that it has no tax. The wrapped native coin and stablecoins are not measured. Estimates and records that do not say how they were made are left out.</li>
              <li>Names come from the token contracts and are not checked: compare the full contract address before you trade.</li>
            </ul>
          </section>`;

/** Listed tokens measured without a tax, linked. @param {TaxChain} chain */
function untaxed({ list: taxes, pages }) {
  const links = (taxes?.tokens ?? []).filter(({ tax_bps: bps, token }) => bps === 0 && pages.has(token))
    .map(({ token }) => /** @type {{ ticker: string, path: string }} */ (pages.get(token))).sort((a, b) => a.ticker.localeCompare(b.ticker))
    .map(({ ticker, path }) => `<a href="${path}">${escapeHtml(ticker)}</a>`);
  return links.length ? `<p class="note">Listed tokens measured without a tax: ${links.join(', ')}.</p>` : '';
}

/** @param {{ path: string, heading: string, title: string, description: string, body: string, time: number, noindex: boolean, crumb: string }} page */
function render({ path, heading, title, description, body, time, noindex, crumb }) {
  const date = new Date(time * 1000).toISOString().slice(0, 10);
  return renderPage({
    path, heading, title, description, crumb, noindex,
    body: `${body}
        <div class="cards">
          ${howCard}
          ${reuseCard(path, heading, date)}
        </div>`,
    summary: 'Generated by scripts/dex/taxes/page.mjs from data/dex-taxes: token transfer taxes measured by the AgentSwap Smart Router.',
    layout: 'dashboard', styles: ['/css/dex.css'], scripts: ['/js/dex/page.js'],
    jsonLd: dataset(path, heading, `${heading}: token transfer taxes measured in DEX pools`, description, date),
  });
}

/** @param {TaxChain[]} chains @param {TaxChain} entry */
function chainPage(chains, entry) {
  const { chain, list: taxes } = entry;
  const rows = taxes?.tokens ?? [];
  const taxed = rows.filter(({ tax_bps: bps }) => bps > 0);
  const table = taxTable([entry], (_, { tax_bps: bps }) => bps > 0, false);
  const heading = `${chain.name} Token Taxes`;
  const description = taxed.length
    ? `Token transfer taxes on ${chain.name} measured by the AgentSwap Smart Router: ${count(taxed.length)} tokens with a tax, listed with their full contract addresses, and ${count(rows.length - taxed.length)} without.`
    : `Token transfer taxes on ${chain.name} measured by the AgentSwap Smart Router: no token with a tax, ${count(rows.length)} without.`;
  const body = `        ${taxTabs(chains, chain)}
        <p class="lead">Some tokens keep a part of every transfer. These are the tokens on <a href="/dex/${chain.slug}">${chain.name}</a> for which the AgentSwap Smart Router measured a tax when they were sent into a pool, with their full contract addresses.</p>
        <p class="asof">${taxes ? `From the Smart Router's file of ${listTime(taxes.generated_at)}. ` : ''}${reuseLine}</p>
        <dl class="tiles fit">${[['Measured', rows.length, `of ${count(taxes?.listed ?? 0)} tokens in the file`], ['With a tax', taxed.length, 'listed below'], ['Without a tax', rows.length - taxed.length, 'none in the pools tried']]
          .map(([label, value, note]) => `<div><dt>${label}</dt><dd><strong>${count(Number(value))}</strong></dd><dd>${note}</dd></div>`).join('')}</dl>
        <section class="wide" aria-labelledby="taxes">
          <div class="section-head"><h2 id="taxes">Tokens with a tax</h2></div>
          ${table.shown ? table.html : `<p class="note">No token on ${chain.name} has a measured tax in this file.</p>`}
          ${table.shown < taxed.length ? `<p class="note">The table lists the ${count(table.shown)} tokens held by the most pools, of ${count(taxed.length)} with a tax.</p>` : ''}
          ${untaxed(entry)}
        </section>`;
  return { path: taxPath(chain), indexed: taxed.length > 0, html: render({ path: taxPath(chain), heading, description, body, time: taxes?.generated_at ?? 0,
    title: `${chain.name} Token Tax List: Transfer Taxes Measured in DEX Pools | AgentSwap`, noindex: taxed.length === 0,
    crumb: `<a href="/dex/">dex</a>/<a href="${HUB}">taxes</a>/${chain.slug}` }) };
}

/** @param {TaxChain[]} chains */
function hubPage(chains) {
  const all = chains.flatMap(({ list: taxes }) => taxes?.tokens ?? []);
  const taxed = all.filter(({ tax_bps: bps }) => bps > 0).length;
  const table = taxTable(chains, ({ pages }, { tax_bps: bps, token }) => bps > 0 && pages.has(token), true);
  const summary = chains.map(({ chain, list: taxes }) => {
    const rows = taxes?.tokens ?? [];
    const with_ = rows.filter(({ tax_bps: bps }) => bps > 0).length;
    return `<tr><th scope="row"><a href="${taxPath(chain)}">${chain.name}</a></th><td>${count(rows.length)}</td><td>${count(with_)}</td><td>${count(rows.length - with_)}</td><td>${taxes ? listTime(taxes.generated_at) : '–'}</td></tr>`;
  });
  const names = list(chains.map(({ chain }) => chain.name));
  const heading = 'Token Taxes';
  const description = `Token transfer taxes measured by the AgentSwap Smart Router on ${names}: ${count(taxed)} tokens with a tax and ${count(all.length - taxed)} without, by chain.`;
  const body = `        ${taxTabs(chains, null)}
        <p class="lead">Some tokens keep a part of every transfer, so a sale returns less than the price suggests. The AgentSwap Smart Router measures this tax by sending each token into its pools in a simulation. Each chain page lists the tokens with a tax and their full contract addresses.</p>
        <p class="asof">${reuseLine}</p>
        <div class="table-scroll"><table class="mini">
          <thead><tr><th scope="col">Chain</th><th scope="col">Measured</th><th scope="col">With a tax</th><th scope="col">Without</th><th scope="col">File</th></tr></thead>
          <tbody>${summary.join('')}</tbody>
        </table></div>
        <section class="wide" aria-labelledby="taxes">
          <div class="section-head"><h2 id="taxes">Listed tokens with a tax</h2></div>
          ${table.shown ? table.html : '<p class="note">None of the tokens with a page here has a measured tax.</p>'}
          <p class="note">Tokens that have a page on these DEX pages. The chain pages list every token with a measured tax.</p>
        </section>`;
  const time = Math.min(...chains.flatMap(({ list: taxes }) => (taxes ? [taxes.generated_at] : [])));
  return { path: HUB, indexed: true, html: render({ path: HUB, heading, description, body, time: Number.isFinite(time) ? time : 0, noindex: false,
    title: 'Token Tax List: Transfer Taxes Measured in DEX Pools on Five Chains | AgentSwap', crumb: '<a href="/dex/">dex</a>/taxes' }) };
}

/** The pages for all chains and for each one. @param {TaxChain[]} chains */
export const taxPages = (chains) => [hubPage(chains), ...chains.map((entry) => chainPage(chains, entry))];

/** @param {number} bps */
const taxText = (bps) => (untradable(bps) ? UNTRADABLE : bps ? `A pool received ${rate(bps)} less` : 'None measured');

/** The fact on a token page, or null for a token without a measurement. @param {Chain} chain @param {TaxRow | undefined} row */
export const taxFact = (chain, row) => (row
  ? `<a href="${taxPath(chain)}">${taxText(row.tax_bps)}</a>${untradable(row.tax_bps) ? '' : ','} ${day(row.measured_at)}` : null);

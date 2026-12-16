/* Dashboard page for one chain: facts, stat tiles, charts, token and pool tables, exchange list and notes.
 * Exports: dashboardPage. Dependencies: model, cards, rows, page-shell, chains, tables. */
// @ts-check
import { compact, FORMATS, usd } from '../../../js/dex/format.js';
import { renderPage } from '../../page-shell.mjs';
import { CHAINS } from '../chains.mjs';
import { designTable, longDate } from '../tables.mjs';
import { chartCard, shareCard, tiles, totals } from './cards.mjs';
import { buildModel } from './model.mjs';
import { exchangeTable, poolTable, tokenTable } from './rows.mjs';

/** @typedef {import('../chains.mjs').Chain} Chain */
/** @typedef {import('../tables.mjs').Row} Row */
/** @typedef {import('./model.mjs').Model} Model */

const POOLS_LISTED = 60;
const NOTES = {
  liquidity: 'Pools that pair WETH or a stock token with USDG or WETH, both sides counted. Other tokens and Uniswap V4 are not included.',
  v4: 'Uniswap V4 keeps every pool in one contract, so this covers all of its pools. Other tokens it holds are not counted.',
  stocks: 'Token supply times pool price, for the stock tokens that have a pool price.',
  usdg: 'USDG is the dollar stablecoin most pools on this chain trade against.',
  eth: 'From the largest WETH/USDG pool.',
};

/** @param {Chain} current */
function chainTabs(current) {
  const links = CHAINS.map((chain) => `<a href="/dex/${chain.slug}"${chain === current ? ' aria-current="page"' : ''}>${chain.name}</a>`);
  return `<nav class="tabs" aria-label="Chains"><a href="/dex/">All chains</a>${links.join('')}</nav>`;
}

/** @param {Chain} chain @param {Row} row @param {Model} model */
function facts(chain, row, model) {
  const items = [
    ['Chain ID', chain.id], ['Gas token', chain.gas], ['Block time', `${model.blockSeconds.toFixed(2)} s`],
    ['Named exchanges', row.venues.length], ['Tracked pools', compact(row.pools.total)],
    ['Latest block', '<span data-live="block">–</span>'], ['Gas price', '<span data-live="gas">–</span>'],
    ['Explorer', `<a href="${chain.explorer}">${chain.explorer.replace('https://', '').split('.')[1]}</a>`],
  ];
  return `<dl class="facts" data-chain="${chain.id}">${items.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

/** @param {Model} model */
function statTiles({ charts }) {
  const order = /** @type {const} */ (['liquidity', 'v4', 'stocks', 'usdg', 'eth']);
  return tiles(order.map((id) => {
    const values = totals(charts[id]);
    return { label: id === 'liquidity' ? 'Pool liquidity' : charts[id].title, value: FORMATS[charts[id].format](values[values.length - 1]), values };
  }));
}

/** @param {Model} model */
function chartGrid({ days, charts, pairs, fees }) {
  const ranges = [7, 30, 90].map((range) =>
    `<button type="button" data-range="${range}" aria-pressed="${range === 90}">${range} days</button>`).join('');
  /** @param {keyof typeof NOTES} id */
  const card = (id) => chartCard(id, days, charts[id], NOTES[id]);
  return `<div class="section-head"><h2 id="trends">Liquidity and supply</h2><div class="ranges" role="group" aria-label="Chart range" hidden>${ranges}</div></div>
          <div class="cards">
          ${card('liquidity')}
          ${card('v4')}
          ${card('stocks')}
          ${shareCard(pairs, fees)}
          ${card('usdg')}
          ${card('eth')}
          </div>`;
}

/** @param {Chain} chain @param {Row} row @param {Model} model */
function reference(chain, row, model) {
  return `<div class="cards">
          <section class="card" aria-labelledby="exchanges"><h2 id="exchanges">Exchanges on ${chain.name}</h2>${exchangeTable(row.venues, model)}</section>
          <div class="stack">
          <section class="card" aria-labelledby="designs"><h2 id="designs">Tracked pools by design</h2>${designTable(row)}</section>
          <section class="card" aria-labelledby="before"><h2 id="before">Before you trade</h2>
            <ul>${chain.notes.map((note) => `<li>${note}</li>`).join('')}</ul>
            <p>The <a href="https://app.agentswap.co/">AgentSwap app</a> compares routes across these exchanges and shows the expected output before you sign. Check the cost with the <a href="/tools/gas-fee-calculator">gas fee calculator</a> and set a limit with the <a href="/tools/slippage-calculator">slippage calculator</a>. To let an AI agent trade within limits, read the <a href="/guides/agent-wallet">agent wallet guide</a>.</p>
          </section>
          </div>
          </div>`;
}

/** @param {Model} model @param {string} catalogDate */
function method({ priced, issued }, catalogDate) {
  return `<section class="card" aria-labelledby="reading"><h2 id="reading">How to read these numbers</h2>
            <ul>
              <li>Balances, supplies and prices are read from the chain once a day at 00:00 UTC. A price is the rate in a token's deepest pool and can differ from the stock market price.</li>
              <li>A stock token is listed only when its contract is the one Robinhood uses for all of its stock tokens. Copies that reuse a name are left out. ${priced} of ${issued} stock tokens have a pool deep enough to give a price.</li>
              <li>Exchange and pool counts come from the Smart Router catalog of ${longDate(catalogDate)}. A tracked pool can be empty. Trading volume is not shown.</li>
              <li>A listing is not an endorsement. Stock tokens may not be available where you live, so check the issuer's terms.</li>
            </ul>
          </section>`;
}

/** @param {string} url @param {string} name @param {string} description @param {string} date */
const dataset = (url, name, description, date) => ({
  '@context': 'https://schema.org', '@type': 'Dataset', name, description, url, dateModified: date, isAccessibleForFree: true,
  creator: { '@type': 'Organization', name: 'AgentSwap', url: 'https://agentswap.co/' },
});

/** @param {Chain} chain @param {Row} row @param {string} catalogDate @param {import('./model.mjs').Store} store */
export function dashboardPage(chain, row, catalogDate, store) {
  const model = buildModel(store);
  const { days, charts, tokens, pools } = model;
  const date = days[days.length - 1];
  const data = JSON.stringify({ days, charts }, (_, value) => (typeof value === 'number' ? Number(value.toPrecision(5)) : value));
  if (data.includes('<')) throw new Error('Chart data must not contain markup');
  const liquidity = totals(charts.liquidity);
  const path = `/dex/${chain.slug}`;
  const description = `${row.venues.length} decentralized exchanges on ${chain.name}, with ${usd(liquidity[liquidity.length - 1])} of WETH and stock token liquidity by exchange, prices for ${model.priced} stock tokens and the largest pools.`;
  const body = `        ${chainTabs(chain)}
        <p class="lead">${chain.intro}</p>
        <p class="asof">On-chain data from ${longDate(date)}, 00:00 UTC. Changes next to the figures cover 30 days.</p>
        ${facts(chain, row, model)}
        ${statTiles(model)}
        ${chartGrid(model)}
        <section class="wide" aria-labelledby="stock-tokens">
          <div class="section-head"><h2 id="stock-tokens">Stock tokens on ${chain.name} exchanges</h2></div>
          ${tokenTable(tokens)}
        </section>
        <section class="wide" aria-labelledby="largest-pools">
          <div class="section-head"><h2 id="largest-pools">Largest pools</h2></div>
          ${poolTable(pools, POOLS_LISTED)}
        </section>
        ${reference(chain, row, model)}
        ${method(model, catalogDate)}
        <script type="application/json" id="chart-data">${data}</script>`;
  return renderPage({
    path, crumb: `<a href="/dex/">dex</a>/${chain.slug}`, heading: `${chain.name} DEX List and Data`, body, description,
    title: `${chain.name} DEX List, Liquidity and Stock Tokens | AgentSwap`,
    summary: `Generated by scripts/dex/dashboard/page.mjs from data/dex: ${chain.name} liquidity, tokens, pools and exchanges.`,
    layout: 'dashboard', styles: ['/css/dex.css'], scripts: ['/js/dex/page.js'],
    jsonLd: dataset(`https://agentswap.co${path}`, `${chain.name} DEX liquidity and stock token prices`, description, date),
  });
}

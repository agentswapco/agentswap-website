/* Dashboard page for one chain: facts, stat tiles, charts, token and pool tables, exchange list and notes.
 * Exports: dashboardPage, chainTabs, ranges, chartData, dataset. Dependencies: cards, rows, exchanges, copy, notes, page-shell, chains, tables, venues. */
// @ts-check
import { compact, FORMATS, usd } from '../../../js/dex/format.js';
import { renderPage } from '../../page-shell.mjs';
import { CHAINS } from '../chains.mjs';
import { designTable, longDate } from '../tables.mjs';
import { UNREAD } from '../venues.mjs';
import { chartCard, shareCard, tiles, totals } from './cards.mjs';
import { copyFor } from './copy.mjs';
import { exchangeRows } from './exchanges.mjs';
import { catalogNote, credit, exchangeNote, poolNote, reuseCard, reuseLine } from './notes.mjs';
import { exchangeTable, latest, poolTable, tokenTable } from './rows.mjs';

/** @typedef {import('../chains.mjs').Chain} Chain */
/** @typedef {import('../tables.mjs').Row} Row */
/** @typedef {import('./model.mjs').Model} Model */
/** @typedef {import('./copy.mjs').Copy} Copy */
/** @typedef {import('./exchanges.mjs').ExchangeRow} ExchangeRow */
/** @typedef {import('../../../js/dex/chart.js').Chart} Chart */

const POOLS_LISTED = 100;

/** @param {Chain | 'exchanges' | 'taxes'} [current] None on the page for all chains */
export function chainTabs(current) {
  const here = (/** @type {boolean} */ yes) => (yes ? ' aria-current="page"' : '');
  const links = CHAINS.map((chain) => `<a href="/dex/${chain.slug}"${here(chain === current)}>${chain.name}</a>`);
  return `<nav class="tabs" aria-label="DEX data"><a href="/dex/"${here(!current)}>All chains</a>${links.join('')}<a href="/dex/exchanges"${here(current === 'exchanges')}>Exchanges</a><a href="/dex/taxes"${here(current === 'taxes')}>Token taxes</a></nav>`;
}

/** Range buttons for every chart on the page; hidden until the script is ready. */
export function ranges() {
  const buttons = [7, 30, 90].map((range) => `<button type="button" data-range="${range}" aria-pressed="${range === 90}">${range} days</button>`);
  return `<div class="ranges" role="group" aria-label="Chart range" hidden>${buttons.join('')}</div>`;
}

/** Chart values for js/dex/page.js. @param {string[]} days @param {Record<string, Chart>} charts */
export function chartData(days, charts) {
  const data = JSON.stringify({ days, charts }, (_, value) => (typeof value === 'number' ? Number(value.toPrecision(5)) : value));
  if (data.includes('<')) throw new Error('Chart data must not contain markup');
  return `<script type="application/json" id="chart-data">${data}</script>`;
}

/** @param {Chain} chain @param {Row} row @param {Model} model @param {number} exchanges */
function facts(chain, row, model, exchanges) {
  const items = [
    ['Chain ID', chain.id], ['Gas token', chain.gas], ['Block time', `${model.blockSeconds.toFixed(2)} s`],
    ['Named exchanges', exchanges], ['Tracked pools', compact(row.pools.total)],
    ['Latest block', '<span data-live="block">–</span>'], ['Gas price', '<span data-live="gas">–</span>'],
    ['Explorer', `<a href="${chain.explorer}">${chain.explorer.split('.').at(-2)?.replace('https://', '')}</a>`],
  ];
  return `<dl class="facts" data-chain="${chain.id}">${items.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

/** @param {Model} model */
function statTiles({ charts, highlight }) {
  /** @param {Chart} chart @param {string} [label] */
  const tile = (chart, label = chart.title) => ({ label, value: FORMATS[chart.format](latest(totals(chart))), values: totals(chart) });
  return tiles([tile(charts.liquidity, 'Pool liquidity'), tile(charts.v4), { ...highlight, value: usd(latest(highlight.values)) }, tile(charts.stables), tile(charts.native)]);
}

/** @param {Model} model @param {Copy['notes']} notes */
function chartGrid({ days, charts, pairs, fees }, notes) {
  /** @param {keyof Copy['notes']} id */
  const card = (id) => chartCard(id, days, charts[id], notes[id]);
  return `<div class="section-head"><h2 id="trends">Liquidity and supply</h2>${ranges()}</div>
          <div class="cards">
          ${card('liquidity')}
          ${card('v4')}
          ${card('tokens')}
          ${shareCard(pairs, fees)}
          ${card('stables')}
          ${card('native')}
          </div>`;
}

/** @param {Chain} chain @param {Row} row @param {ExchangeRow[]} exchanges @param {string} note Below the exchange table @param {string} method */
function reference(chain, row, exchanges, note, method) {
  return `<div class="cards">
          <section class="card" aria-labelledby="exchanges"><h2 id="exchanges">Exchanges on ${chain.name}</h2>${exchangeTable(exchanges)}${note}<p class="note"><a href="/dex/exchanges">Compare the exchanges of all chains</a>, with pool counts and fee tiers.</p></section>
          <div class="stack">
          <section class="card" aria-labelledby="designs"><h2 id="designs">Tracked pools by design</h2>${designTable(row)}</section>
          <section class="card" aria-labelledby="before"><h2 id="before">Before you trade</h2>
            <ul>${chain.notes.map((note) => `<li>${note}</li>`).join('')}</ul>
            <p>The <a href="https://app.agentswap.co/">AgentSwap app</a> compares routes across exchanges on ${chain.name} and shows the expected output before you sign. Not every exchange is used in every quote. Check the cost with the <a href="/tools/gas-fee-calculator">gas fee calculator</a> and set a limit with the <a href="/tools/slippage-calculator">slippage calculator</a>.${chain.agents ? ' To let an AI agent trade within limits, read the <a href="/guides/agent-wallet">agent wallet guide</a>.' : ''}</p>
          </section>
          ${method}
          </div>
          </div>`;
}

/** @param {string[]} method @param {string} catalogDate @param {boolean} stocks */
function methodCard(method, catalogDate, stocks) {
  const items = [
    ...method,
    catalogNote(catalogDate),
    `A listing is not an endorsement.${stocks ? " Stock tokens may not be available where you live, so check the issuer's terms." : ''}`,
  ];
  return `<section class="card" aria-labelledby="reading"><h2 id="reading">How to read these numbers</h2>
            <ul>
              ${items.map((item) => `<li>${item}</li>`).join('\n              ')}
            </ul>
          </section>`;
}

/** @param {string} path @param {string} heading @param {string} name @param {string} description @param {string} date */
export const dataset = (path, heading, name, description, date) => ({
  '@context': 'https://schema.org', '@type': 'Dataset', name, description, url: `https://agentswap.co${path}`, dateModified: date, isAccessibleForFree: true,
  license: `https://agentswap.co${path}#reuse`, creditText: credit(path, heading, date),
  creator: { '@type': 'Organization', name: 'AgentSwap', url: 'https://agentswap.co/' },
});

/** @param {Chain} chain @param {Row} row @param {string} catalogDate @param {Model} model @param {import('../onchain/sources.mjs').Source} source */
export function dashboardPage(chain, row, catalogDate, model, source) {
  const { days, charts, tokens, pools } = model;
  const copy = copyFor(source, chain.name, model);
  const exchanges = exchangeRows(row, model);
  const stocks = Boolean(source.stockReference);
  const date = days[days.length - 1];
  const path = `/dex/${chain.slug}`;
  const heading = `${chain.name} DEX List and Data`;
  const description = `${exchanges.length} decentralized exchanges on ${chain.name}: ${usd(latest(totals(charts.liquidity)))} of measured pool liquidity by exchange, ${usd(latest(totals(charts.v4)))} measured in Uniswap V4, prices for ${tokens.length} ${stocks ? 'stock ' : ''}tokens and the largest measured pools.`;
  const body = `        ${chainTabs(chain)}
        <p class="lead">${chain.intro}</p>
        <p class="asof">On-chain data from ${longDate(date)}, 00:00 UTC. Changes next to the figures cover 30 days. ${reuseLine}</p>
        ${facts(chain, row, model, exchanges.length)}
        ${statTiles(model)}
        ${chartGrid(model, copy.notes)}
        <section class="wide" aria-labelledby="listed-tokens">
          <div class="section-head"><h2 id="listed-tokens">${copy.tokens}</h2></div>
          ${tokenTable(tokens, stocks)}
        </section>
        <section class="wide" aria-labelledby="largest-pools">
          <div class="section-head"><h2 id="largest-pools">Largest pools</h2></div>
          ${poolTable(pools, POOLS_LISTED)}
          ${poolNote(model.shared, model.listedAt === null ? null : { time: model.listedAt, native: source.native, wrapped: source.wrapped.ticker,
    singletons: model.shared.filter((name) => /Uniswap V4|Infinity/.test(name)), unread: UNREAD[chain.id] })}
        </section>
        ${reference(chain, row, exchanges, exchangeNote(model.shared, copy.counted, 'the pools in the first chart', UNREAD[chain.id]), `${methodCard(copy.method, catalogDate, stocks)}
          ${reuseCard(path, heading, date)}`)}
        ${chartData(days, charts)}`;
  return renderPage({
    path, crumb: `<a href="/dex/">dex</a>/${chain.slug}`, heading, body, description,
    title: `${copy.title} | AgentSwap`,
    summary: `Generated by scripts/dex/dashboard/page.mjs from data/dex: ${chain.name} liquidity, tokens, pools and exchanges.`,
    layout: 'dashboard', styles: ['/css/dex.css'], scripts: ['/js/dex/page.js'],
    jsonLd: dataset(path, heading, `${chain.name} DEX liquidity and ${stocks ? 'stock token' : 'token'} prices`, description, date),
  });
}

/* DEX data hub: the chains side by side, with charts, shared exchanges and the largest pools.
 * Exports: hubPage and the ChainData type. Dependencies: dashboard/, page-shell, tables. */
// @ts-check
import { sparkline } from '../../js/dex/chart.js';
import { compact, percent, price, usd } from '../../js/dex/format.js';
import { escapeHtml, renderPage } from '../page-shell.mjs';
import { chartCard, delta, thin, tiles, totals } from './dashboard/cards.mjs';
import { exchangeRows } from './dashboard/exchanges.mjs';
import { catalogNote, exchangeNote, hubPoolNote, reuseCard, reuseLine } from './dashboard/notes.mjs';
import { chainTabs, chartData, dataset, ranges } from './dashboard/page.mjs';
import { dataTable, exchangeCell, latest, moves, pairCell, ratio, trendCell, valueCell } from './dashboard/rows.mjs';
import { exchangeLink } from './paths.mjs';
import { count, longDate } from './tables.mjs';
import { DESIGNS, UNREAD } from './venues.mjs';

/** @typedef {import('./tables.mjs').Row} Row */
/** @typedef {import('./dashboard/model.mjs').Model} Model */
/** @typedef {{ chain: import('./chains.mjs').Chain, row: Row, model: Model }} ChainData */
/** @typedef {import('../../js/dex/chart.js').Chart} Chart */

const HEADING = 'DEX List by Chain';
const POOLS_LISTED = 40;
/** Ethereum for ETH and BNB Smart Chain for BNB. */
const PRICE_CHAINS = new Set([1, 56]);
const NOTES = {
  liquidity: 'Both sides of every measured pool, outside the exchanges that keep all pools in one contract. Each chain page names the tokens and exchanges covered.',
  v4: 'ETH or BNB, the main stablecoins and listed tokens held by the Uniswap V4 contract on each chain. Other tokens, including other stablecoins, are left out.',
  stables: 'Supply of the main dollar stablecoins that the measured pools trade against, counted at one dollar each. Other stablecoins are left out.',
};

const DESIGN_NOTES = `<section class="card" aria-labelledby="types"><h2 id="types">Pool designs in plain words</h2>
          <ul>
            <li><strong>Constant product.</strong> Liquidity covers every price. Simple, but a large trade moves the price more.</li>
            <li><strong>Concentrated liquidity.</strong> Providers pick a price range, so the same money gives deeper liquidity near the market price.</li>
            <li><strong>Stable and weighted pools.</strong> Tuned for tokens that trade near the same value, or for baskets with fixed weights.</li>
            <li><strong>Liquidity bins.</strong> Liquidity sits in small price steps, so a trade that stays inside one step keeps the same price.</li>
            <li><strong>Oracle-priced.</strong> The pool quotes from an outside price feed instead of only its own balances.</li>
            <li><strong>Proactive market maker.</strong> The pool quotes around a reference price that its owner or its settings set, and keeps most of its depth near that price.</li>
          </ul>
        </section>`;

/** @param {string} catalogDate */
const methodNotes = (catalogDate) => `<section class="card" aria-labelledby="method"><h2 id="method">About this data</h2>
          <ul>
            <li>Balances, supplies and pool rates are read from each chain once a day at 00:00 UTC. Pool liquidity covers pools that pair a listed token with the chain's own coin or a dollar stablecoin, not every pool on the chain.</li>
            <li>${catalogNote(catalogDate)}</li>
            <li>A listing is not an endorsement.</li>
          </ul>
          <p>Download the catalog counts as <a href="/dex/snapshot.json">JSON</a>, or read the live catalog from <a href="https://docs.agentswap.co/services/smart-router/">the Smart Router API</a>.</p>
        </section>`;

/** One series per chain, in page order. @param {ChainData[]} chains @param {string} title @param {(model: Model) => number[]} read @returns {Chart} */
const byChain = (chains, title, read) => ({
  title, mode: 'stack', format: 'usd', series: chains.map(({ chain, model }, index) => ({ name: chain.name, color: `c${index + 1}`, values: read(model) })),
});

/** @param {ChainData[]} chains */
function chainTable(chains) {
  const head = [{ text: 'Chain' }, { text: 'Pool liquidity' }, { text: '30d' }, { text: 'In Uniswap V4' }, { text: '30d' }, { text: 'Stablecoins' }, { text: '30d' },
    { text: 'Largest exchange', left: true }, { text: 'Exchanges' }, { text: 'Tracked pools' }, { text: 'Block time' }, { text: '90-day liquidity', plain: true }];
  const rows = chains.map(({ chain, row, model }) => {
    const [liquidity, v4, stables] = [model.charts.liquidity, model.charts.v4, model.charts.stables].map(totals);
    const measured = [...model.exchanges].map(([name, values]) => ({ name, value: latest(values) })).sort((a, b) => b.value - a.value);
    const exchanges = exchangeRows(row, model).length;
    const share = measured[0].value / measured.reduce((total, { value }) => total + value, 0);
    const figure = (/** @type {number[]} */ values) => [{ html: usd(latest(values)), sort: latest(values) }, { html: delta(values, 30), sort: ratio(values, 30) }];
    return [
      { html: `<a href="/dex/${chain.slug}"><b>${chain.name}</b></a>` }, ...figure(liquidity), ...figure(v4), ...figure(stables),
      { html: `${escapeHtml(measured[0].name)}, ${percent(share)}` },
      { html: String(exchanges), sort: exchanges },
      { html: count(row.pools.total), sort: row.pools.total }, { html: `${model.blockSeconds.toFixed(2)} s`, sort: model.blockSeconds }, { html: sparkline(thin(liquidity)) },
    ];
  });
  return dataTable('chains', head, rows, 'chains');
}

/** Exchanges under one name, added up over the chains. @param {ChainData[]} chains */
function exchangeTotals(chains) {
  /** @type {Map<string, { design: keyof typeof DESIGNS, chains: string[], values: number[] | null }>} */
  const all = new Map();
  for (const { chain, row, model } of chains) {
    for (const { name, design, values } of exchangeRows(row, model)) {
      const entry = all.get(name) ?? { design, chains: [], values: null };
      entry.chains.push(chain.name);
      if (values) entry.values = entry.values ? entry.values.map((value, day) => value + values[day]) : values;
      all.set(name, entry);
    }
  }
  return [...all].sort((a, b) => latest(b[1].values ?? [-1]) - latest(a[1].values ?? [-1]) || a[0].localeCompare(b[0]));
}

/** @param {ReturnType<typeof exchangeTotals>} exchanges */
function exchangeTable(exchanges) {
  const head = [{ text: 'Exchange' }, { text: 'Pool design', left: true }, { text: 'Chains', left: true }, { text: 'Liquidity' }, { text: '7d' }, { text: '30d' }, { text: '90-day liquidity', plain: true }];
  const rows = exchanges.map(([name, { design, chains, values }]) => [
    { html: `<b>${exchangeLink(name)}</b>` }, { html: DESIGNS[design] }, { html: chains.length > 2 ? `${chains.length} chains` : chains.join(', ') },
    ...(values ? [{ html: usd(latest(values)), sort: latest(values) }, ...moves(values), { html: sparkline(thin(values)) }]
      : [{ html: '–', sort: -1 }, { html: '–', sort: -1 }, { html: '–', sort: -1 }, { html: '' }]),
  ]);
  return dataTable('exchange-list', head, rows, 'exchanges');
}

/** @param {ChainData[]} chains */
function poolTable(chains) {
  const head = [{ text: 'Pair' }, { text: 'Chain', left: true }, { text: 'Exchange', left: true }, { text: 'Fee' }, { text: 'Liquidity' }, { text: '7d' }, { text: '30d' }, { text: '90-day liquidity', plain: true }];
  const rows = chains.flatMap(({ chain, model }) => model.pools.map((pool) => ({ ...pool, chain: chain.name })))
    .sort((a, b) => latest(b.value) - latest(a.value)).slice(0, POOLS_LISTED).map((pool) => [
      pairCell(pool), { html: pool.chain }, exchangeCell(pool), { html: pool.fee, sort: Number.parseFloat(pool.fee) || 0 },
      valueCell(pool), ...moves(pool.value), trendCell(pool.value),
    ]);
  return dataTable('pools', head, rows, 'pools');
}

/** @param {ChainData[]} chains @param {string} catalogDate */
export function hubPage(chains, catalogDate) {
  const { days } = chains[0].model;
  const date = days[days.length - 1];
  const charts = {
    liquidity: byChain(chains, 'Pool liquidity by chain', ({ charts: { liquidity } }) => totals(liquidity)),
    v4: byChain(chains, 'Held by Uniswap V4', ({ charts: { v4 } }) => totals(v4)),
    stables: byChain(chains, 'Stablecoin supply', ({ charts: { stables } }) => totals(stables)),
  };
  const exchanges = exchangeTotals(chains);
  const sumOf = (/** @type {Chart} */ chart) => ({ label: chart.title, value: usd(latest(totals(chart))), values: totals(chart) });
  const coins = chains.filter(({ chain }) => PRICE_CHAINS.has(chain.id)).map(({ chain, model }) => {
    const { values } = model.charts.native.series[0];
    return { label: `${chain.gas} price`, value: price(latest(values)), values };
  });
  const shared = [...new Set(chains.flatMap(({ model }) => model.shared))];
  const tracked = chains.reduce((total, { row }) => total + row.pools.total, 0);
  const description = `${exchanges.length} decentralized exchanges on Robinhood Chain, Base, Ethereum, BNB Smart Chain and Arbitrum: ${usd(latest(totals(charts.liquidity)))} of measured pool liquidity, ${usd(latest(totals(charts.v4)))} measured in Uniswap V4, and the largest measured pools.`;
  const card = (/** @type {keyof typeof charts} */ id) => chartCard(id, days, charts[id], NOTES[id]);
  const body = `        ${chainTabs()}
        <p class="lead">Which decentralized exchanges run on each chain, how their pools work, and how much liquidity they hold.</p>
        <p class="asof">On-chain data from ${longDate(date)}, 00:00 UTC. Changes next to the figures cover 30 days. ${compact(tracked)} pools tracked. ${reuseLine}</p>
        ${tiles([{ ...sumOf(charts.liquidity), label: 'Pool liquidity' }, sumOf(charts.v4), sumOf(charts.stables), ...coins])}
        <section class="wide" aria-labelledby="compare">
          <div class="section-head"><h2 id="compare">Chains compared</h2></div>
          ${chainTable(chains)}
          <p class="note">The largest exchange is the one with the most measured liquidity, counting Uniswap V4 and other exchanges that keep all pools in one contract. Its share is of everything measured on the chain.</p>
        </section>
        <div class="section-head"><h2 id="trends">Liquidity and supply</h2>${ranges()}</div>
        <div class="cards three">
          ${card('liquidity')}
          ${card('v4')}
          ${card('stables')}
        </div>
        <section class="wide" aria-labelledby="exchanges">
          <div class="section-head"><h2 id="exchanges">Exchanges</h2></div>
          ${exchangeTable(exchanges)}
          <p class="note"><a href="/dex/exchanges">Compare all exchanges</a>, with their pool counts, the Smart Router's estimates and the fee tiers of their largest pools.</p>
          ${exchangeNote(shared, 'the ETH or BNB, main stablecoins and listed tokens', "pools that pair a listed token with the chain's own coin or a dollar stablecoin", [...new Set(chains.flatMap(({ chain }) => UNREAD[chain.id]))])}
        </section>
        <section class="wide" aria-labelledby="largest-pools">
          <div class="section-head"><h2 id="largest-pools">Largest pools on all chains</h2></div>
          ${poolTable(chains)}
          ${hubPoolNote(shared, chains.some(({ model }) => model.listedAt !== null))}
        </section>
        <div class="cards">
        ${DESIGN_NOTES}
        <div class="stack">
        ${methodNotes(catalogDate)}
        ${reuseCard('/dex/', HEADING, date)}
        </div>
        </div>
        ${chartData(days, charts)}`;
  return renderPage({
    path: '/dex/', crumb: 'dex', heading: HEADING, body, description,
    title: 'DEX List by Chain: Exchanges, Liquidity and Pools | AgentSwap',
    summary: 'Generated by scripts/dex/hub-page.mjs from data/dex and data/dex-snapshot.json: exchanges, liquidity and pools on every chain.',
    layout: 'dashboard', styles: ['/css/dex.css'], scripts: ['/js/dex/page.js'],
    jsonLd: { ...dataset('/dex/', HEADING, 'DEX exchanges, liquidity and pool counts by chain', description, date),
      distribution: { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: 'https://agentswap.co/dex/snapshot.json' } },
  });
}

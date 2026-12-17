/* The exchanges page: every exchange of the DEX pages compared, with pool counts, estimates and measured liquidity by chain,
 * and the fee tiers of the largest pools. Exports: exchangesPage. Dependencies: catalog, dashboard/, page-shell, chains, tables, venues. */
// @ts-check
import { sparkline } from '../../../js/dex/chart.js';
import { percent, usd } from '../../../js/dex/format.js';
import { escapeHtml, renderPage } from '../../page-shell.mjs';
import { CHAINS } from '../chains.mjs';
import { delta, thin } from '../dashboard/cards.mjs';
import { list, listTime, reuseCard, reuseLine } from '../dashboard/notes.mjs';
import { chainTabs, dataset } from '../dashboard/page.mjs';
import { CHANGE_FLOOR, dataTable, latest, pairText, ratio } from '../dashboard/rows.mjs';
import { exchangeLink } from '../paths.mjs';
import { count, longDate } from '../tables.mjs';
import { DESIGNS, UNREAD } from '../venues.mjs';
import { exchangeCatalog, unlisted } from './catalog.mjs';
import { aboutCard, allNote, chainNote, feeNote } from './notes.mjs';

/** @typedef {import('./catalog.mjs').Exchange} Exchange */
/** @typedef {import('./catalog.mjs').ChainInput} ChainInput */
/** @typedef {import('../dashboard/rows.mjs').Cell} Cell */

const PATH = '/dex/exchanges';
const HEADING = 'DEX Comparison';
const FEE_ROWS = 30;
const FEE_POOLS = 3;
const TIERS_SHOWN = 4;
const DASH = { html: '–', sort: -1 };

/** @param {string} name */
const shown = (name) => (name === 'Unnamed fork' ? 'Unnamed forks' : name);
/** @param {number | null} value @returns {Cell} */
const money = (value) => (value === null ? DASH : { html: usd(value), sort: value });
/** @param {number | null} value @returns {Cell} */
const number = (value) => (value === null ? DASH : { html: count(value), sort: value });

/** The design under the name, shorter where the full one would widen the table. @param {Exchange} exchange */
const nameCell = ({ name, design }) => {
  const label = design === 'singleton' ? 'Concentrated liquidity, one contract' : design ? DESIGNS[design] : '';
  return { html: `<b>${name === 'Unnamed fork' ? shown(name) : exchangeLink(name)}</b>${label ? `<span class="id">${label}</span>` : ''}` };
};

/** @param {Exchange} exchange @returns {Cell[]} */
function row(exchange) {
  const { chains, pools, valued, estimate, measured, largest } = exchange;
  const present = chains.map(({ chain }) => chain);
  return [
    nameCell(exchange),
    { html: present.length > 1 ? `<span title="${present.join(', ')}">${present.length} chains</span>` : present.join(''), sort: present.length },
    number(pools), number(valued), valued === 0 ? DASH : money(estimate),
    ...(measured ? [money(latest(measured)), { html: delta(measured, 30, CHANGE_FLOOR), sort: ratio(measured, 30, CHANGE_FLOOR) }, { html: sparkline(thin(measured)) }]
      : [DASH, DASH, { html: '' }]),
    { html: largest ? `<b>${pairText(largest)}</b> <span class="flat">${escapeHtml(largest.chain)}</span>` : '–' },
  ];
}

/** @param {Exchange[]} exchanges */
function allTable(exchanges) {
  const head = [{ text: 'Exchange' }, { text: 'Chains', left: true }, { text: 'Pools' }, { text: 'With a value' },
    { text: 'Estimate' }, { text: 'Measured' }, { text: '30d' }, { text: '90-day measured', plain: true }, { text: 'Largest pool', left: true, plain: true }];
  return dataTable('all-exchanges', head, exchanges.map(row), 'exchanges');
}

/** The estimate where the Smart Router has one, else the liquidity measured here, said so. @param {Exchange[]} exchanges */
function chainTable(exchanges) {
  const totals = CHAINS.map(({ slug }) => exchanges.reduce((sum, { chains }) => sum + (chains.find((figures) => figures.slug === slug)?.estimate ?? 0), 0));
  const head = [{ text: 'Exchange' }, ...CHAINS.map(({ name }) => ({ text: name }))];
  const rows = exchanges.filter(({ estimate, measured }) => estimate || measured).map(({ name, chains }) => [
    { html: `<b>${name === 'Unnamed fork' ? shown(name) : exchangeLink(name)}</b>` },
    ...CHAINS.map(({ slug }, index) => {
      const figures = chains.find((entry) => entry.slug === slug);
      if (figures?.estimate) return { html: `${usd(figures.estimate)}<span class="id">${percent(figures.estimate / totals[index])}</span>`, sort: figures.estimate };
      if (figures?.measured) return { html: `${usd(latest(figures.measured))}<span class="id">measured</span>`, sort: latest(figures.measured) };
      return DASH;
    }),
  ]);
  return dataTable('by-chain', head, rows, 'exchanges');
}

/** @param {Exchange} exchange @returns {Cell[]} */
function feeRow({ name, listed }) {
  const tiers = listed.fees.slice(0, TIERS_SHOWN).map(({ fee, value }) => `${escapeHtml(fee)}: ${percent(value / listed.value)}`);
  const rest = listed.fees.slice(TIERS_SHOWN).reduce((sum, { value }) => sum + value, 0);
  if (rest > 0) tiers.push(`others: ${percent(rest / listed.value)}`);
  return [
    { html: `<b>${name === 'Unnamed fork' ? shown(name) : exchangeLink(name)}</b>` }, { html: count(listed.count), sort: listed.count }, money(listed.value),
    { html: tiers.join(', ') }, listed.hooked === null ? DASH : { html: percent(listed.hooked), sort: listed.hooked },
  ];
}

/** @param {Exchange[]} exchanges */
function feeTable(exchanges) {
  const head = [{ text: 'Exchange' }, { text: 'Listed pools' }, { text: 'Their liquidity' }, { text: 'Fee tiers by liquidity', left: true, plain: true }, { text: 'With a hook' }];
  const rows = exchanges.filter(({ listed }) => listed.count >= FEE_POOLS).sort((a, b) => b.listed.value - a.listed.value).slice(0, FEE_ROWS).map(feeRow);
  return dataTable('fee-tiers', head, rows, 'exchanges');
}

/** @param {{ label: string, value: string, note: string }[]} items */
const facts = (items) => `<dl class="tiles">${items.map(({ label, value, note }) => `
            <div><dt>${label}</dt><dd><strong>${value}</strong></dd><dd>${note}</dd></div>`).join('')}
          </dl>`;

/** Totals over all exchanges. @param {Exchange[]} exchanges */
function summary(exchanges) {
  const sum = (/** @type {(exchange: Exchange) => number | null} */ read) => exchanges.reduce((total, exchange) => total + (read(exchange) ?? 0), 0);
  return {
    named: exchanges.filter(({ name, pools, measured }) => name !== 'Unnamed fork' && (pools || measured)).length,
    pools: sum(({ pools }) => pools), valued: sum(({ valued }) => valued), estimate: sum(({ estimate }) => estimate),
    measured: sum(({ measured }) => (measured ? latest(measured) : null)),
  };
}

/** @param {ChainInput[]} chains @param {number | null} listedAt Unix seconds of the oldest Smart Router list */
export function exchangesPage(chains, listedAt) {
  const { days } = chains[0].model;
  const date = days[days.length - 1];
  const exchanges = exchangeCatalog(chains);
  const total = summary(exchanges);
  const names = list(chains.map(({ chain }) => chain.name));
  const unread = [...new Set(chains.flatMap(({ chain }) => UNREAD[chain.id]))];
  const missing = unlisted(exchanges, shown);
  const listed = listedAt === null ? '' : `Pool counts and estimates from the AgentSwap Smart Router at ${listTime(listedAt)}. `;
  const description = `${total.named} decentralized exchanges on ${names} compared: ${count(total.pools)} pools, ${usd(total.estimate)} of estimated liquidity, ${usd(total.measured)} measured, and the fee tiers of the largest pools.`;
  const body = `        ${chainTabs('exchanges')}
        <p class="lead">Every decentralized exchange that the Smart Router reads or this site measures on ${names}: how many pools it has, how much liquidity they hold, and on which chains.</p>
        <p class="asof">${listed}Measured liquidity from on-chain data from ${longDate(date)}, 00:00 UTC. ${reuseLine}</p>
        ${facts([
          { label: 'Exchanges', value: count(total.named), note: 'with pools or measured liquidity' },
          { label: 'Pools', value: count(total.pools), note: `${count(total.valued)} with a value` },
          { label: 'Estimated liquidity', value: usd(total.estimate), note: 'Smart Router, all pools with a value' },
          { label: 'Measured liquidity', value: usd(total.measured), note: 'read here, pools of listed tokens' },
        ])}
        <section class="wide" aria-labelledby="all">
          <div class="section-head"><h2 id="all">All exchanges</h2></div>
          ${allTable(exchanges)}
          ${allNote(missing, unread)}
        </section>
        <section class="wide" aria-labelledby="chains">
          <div class="section-head"><h2 id="chains">Exchanges on each chain</h2></div>
          ${chainTable(exchanges)}
          ${chainNote}
        </section>
        <section class="wide" aria-labelledby="fees">
          <div class="section-head"><h2 id="fees">Fee tiers of the largest pools</h2></div>
          ${feeTable(exchanges)}
          ${feeNote(FEE_ROWS, FEE_POOLS)}
        </section>
        <div class="cards">
        ${aboutCard}
        ${reuseCard(PATH, HEADING, date)}
        </div>`;
  return renderPage({
    path: PATH, crumb: 'dex', heading: HEADING, body, description,
    title: 'DEX Comparison: Exchanges by Pools, Liquidity and Fee Tiers | AgentSwap',
    summary: 'Generated by scripts/dex/exchanges/page.mjs from data/dex and data/dex-pools: every exchange with its pools, liquidity and fee tiers.',
    layout: 'dashboard', styles: ['/css/dex.css'], scripts: ['/js/dex/page.js'],
    jsonLd: dataset(PATH, HEADING, 'DEX exchanges: pools, liquidity and fee tiers by chain', description, date),
  });
}

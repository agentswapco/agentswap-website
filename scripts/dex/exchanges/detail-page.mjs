/* The page of one exchange: its pool counts, estimates and measured liquidity on each chain, its largest pools and fee tiers.
 * Exports: exchangePage. Dependencies: detail, notes, dashboard/, page-shell, chains, tables, venues, js/dex chart and format. */
// @ts-check
import { percent, usd } from '../../../js/dex/format.js';
import { escapeHtml, renderPage } from '../../page-shell.mjs';
import { chartCard, delta, thin } from '../dashboard/cards.mjs';
import { list, reuseCard, reuseLine } from '../dashboard/notes.mjs';
import { chartData, dataset, ranges } from '../dashboard/page.mjs';
import { CHANGE_FLOOR, dataTable, latest, moves, pairCell, ratio, trendCell, valueCell } from '../dashboard/rows.mjs';
import { sparkline } from '../../../js/dex/chart.js';
import { CHAINS } from '../chains.mjs';
import { count, longDate } from '../tables.mjs';
import { exchangeLink } from '../paths.mjs';
import { DESIGNS } from '../venues.mjs';
import { aboutCard } from './notes.mjs';

/** @typedef {import('./detail.mjs').ExchangeDetail} ExchangeDetail */
/** @typedef {import('./detail.mjs').Presence} Presence */
/** @typedef {import('../../../js/dex/chart.js').Chart} Chart */
/** @typedef {import('../dashboard/rows.mjs').Cell} Cell */

const POOLS_SHOWN = 100;
const TIERS_SHOWN = 6;
const DASH = { html: '–', sort: -1 };
const COLORS = ['c1', 'c2', 'c3', 'c4', 'c5'];

/** @param {number | null} value @param {(value: number) => string} show @returns {Cell} */
const cell = (value, show) => (value === null ? DASH : { html: show(value), sort: value });
/** @param {(number | null)[]} values */
const total = (values) => (values.some((value) => value !== null) ? values.reduce((/** @type {number} */ sum, value) => sum + (value ?? 0), 0) : null);

/** Measured liquidity stacked by chain, in the order of the chain tabs. @param {Presence[]} chains @param {number} days @returns {Chart | null} */
function liquidityChart(chains, days) {
  /** A chain read for fewer days starts with zeros, so that every series ends on the same day. @param {number[]} values */
  const fit = (values) => [...new Array(Math.max(0, days - values.length)).fill(0), ...values.slice(-days)];
  const series = chains.flatMap(({ chain, measured }) => (measured ? [{ name: chain.name, color: COLORS[Math.max(0, CHAINS.findIndex(({ id }) => id === chain.id)) % COLORS.length], values: fit(measured) }] : []));
  return series.length ? { title: 'Measured liquidity by chain', mode: 'stack', format: 'usd', series } : null;
}

/** @param {Presence[]} chains */
function chainTable(chains) {
  const head = [{ text: 'Chain' }, { text: 'Pools' }, { text: 'With a value' }, { text: 'Estimate' }, { text: 'Share of the chain' },
    { text: 'Measured' }, { text: '30d' }, { text: '90-day measured', plain: true }];
  const rows = chains.map(({ chain, pools, valued, estimate, share, measured, together }) => [
    { html: `<a href="/dex/${chain.slug}">${chain.name}</a>${together.length ? `<span class="id">with ${escapeHtml(list(together))}</span>` : ''}` }, cell(pools, count), cell(valued, count),
    valued === 0 ? DASH : cell(estimate, usd), valued === 0 ? DASH : cell(share, percent),
    ...(measured ? [cell(latest(measured), usd), { html: delta(measured, 30, CHANGE_FLOOR), sort: ratio(measured, 30, CHANGE_FLOOR) }, { html: sparkline(thin(measured)) }]
      : [DASH, DASH, { html: '' }]),
  ]);
  return dataTable('chains', head, rows, 'chains');
}

/** @param {ExchangeDetail['pools']} pools */
function poolTable(pools) {
  const head = [{ text: 'Pair' }, { text: 'Chain', left: true }, { text: 'Fee' }, { text: 'Liquidity' }, { text: '7d' }, { text: '30d' }, { text: '90-day liquidity', plain: true }];
  const rows = pools.slice(0, POOLS_SHOWN).map((pool) => {
    const pair = pairCell(pool);
    const joint = pool.exchange.includes(' or ') ? ` <span class="flat">${exchangeLink(pool.exchange)}</span>` : '';
    return [{ html: `${pair.html}${pool.hook ? ' <span class="flat">with hook</span>' : ''}${joint}` }, { html: `<a href="/dex/${pool.chain.slug}">${pool.chain.name}</a>` },
      { html: escapeHtml(pool.fee), sort: Number.parseFloat(pool.fee) || 0 }, valueCell(pool), ...moves(pool.value), trendCell(pool.value)];
  });
  return dataTable('pools', head, rows, 'pools');
}

/** @param {ExchangeDetail['pools']} pools */
function feeTable(pools) {
  /** @type {Map<string, number>} */
  const tiers = new Map();
  for (const { fee, value } of pools) tiers.set(fee, (tiers.get(fee) ?? 0) + latest(value));
  const all = [...tiers.values()].reduce((sum, value) => sum + value, 0);
  const rows = [...tiers].sort((a, b) => b[1] - a[1]).slice(0, TIERS_SHOWN)
    .map(([fee, value]) => `<tr><th scope="row">${escapeHtml(fee)}</th><td>${usd(value)}</td><td>${percent(value / all)}</td></tr>`);
  return all > 0 ? `<table class="mini"><thead><tr><th scope="col">Fee</th><th scope="col">Liquidity</th><th scope="col">Share</th></tr></thead><tbody>${rows.join('')}</tbody></table>` : '';
}

/** Where the Smart Router counts several exchanges as one, and which chains are not read. @param {ExchangeDetail} detail */
function chainNotes({ name, chains }) {
  const together = chains.filter(({ together: others }) => others.length).map(({ chain, together: others }) =>
    `On ${chain.name} the Smart Router counts the pools of ${escapeHtml(list([name, ...others]))} together, so its figures there cover all of them.`);
  const unread = chains.filter(({ unread }) => unread).map(({ chain }) => chain.name);
  return [...together, unread.length ? `Pools of ${escapeHtml(name)} on ${list(unread)} are not read here.` : '',
    'Pools, With a value and Estimate come from the AgentSwap Smart Router; Share of the chain is of its estimates for all exchanges there. Measured is read here and has a daily history. A dash means that a source has no figure.']
    .filter(Boolean).map((text) => `<p class="note">${text}</p>`).join('\n          ');
}

/** @param {ExchangeDetail} detail @param {string[]} days The days shared by all chains */
export function exchangePage(detail, days) {
  const { name, path, design, chains, pools } = detail;
  const date = days[days.length - 1];
  const chart = liquidityChart(chains, days.length);
  const measured = chart ? chart.series[0].values.map((_, day) => chart.series.reduce((sum, { values }) => sum + values[day], 0)) : null;
  const valued = total(chains.map(({ valued: value }) => value));
  const estimate = valued ? total(chains.map(({ estimate: value }) => value)) : null;
  const counted = total(chains.map(({ pools: value }) => value));
  const others = [...new Set(chains.flatMap(({ together }) => together))];
  const jointly = others.length ? ` together with ${list(others)}` : '';
  /** @param {string} value */
  const marked = (value) => (others.length && value !== '–' ? `${value} <span class="flat">with ${escapeHtml(list(others))}</span>` : value);
  const where = list(chains.map(({ chain }) => chain.name));
  const heading = `${name} Pools and Liquidity`;
  const figures = [counted === null ? '' : `${count(counted)} pools counted by the AgentSwap Smart Router${jointly}`, estimate === null ? '' : `${usd(estimate)} estimated`,
    measured ? `${usd(latest(measured))} measured` : ''].filter(Boolean);
  const description = `${name}${where ? ` on ${where}` : ''}: ${figures.length ? `${figures.join(', ')}, and ` : ''}its largest pools and fee tiers.`;
  const facts = [['Pool design', `<a href="/dex/#types">${DESIGNS[design]}</a>`], ['Chains', String(chains.length)], ['Pools', marked(counted === null ? '–' : count(counted))],
    ['With a value', marked(cell(valued, count).html)], ['Estimate', marked(estimate === null ? '–' : usd(estimate))], ['Measured', measured ? usd(latest(measured)) : '–']];
  const body = `        <p class="lead">${escapeHtml(name)} is a decentralized exchange${where ? ` on ${where}` : ''}. This page compares its pools and liquidity on each chain of the <a href="/dex/">DEX pages</a>; <a href="/dex/exchanges">the comparison page</a> puts it next to the other exchanges.</p>
        <p class="asof">On-chain data from ${longDate(date)}, 00:00 UTC. Changes next to the figures cover 30 days. ${reuseLine}</p>
        <dl class="facts fit">${facts.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('')}</dl>
        <section class="wide" aria-labelledby="by-chain">
          <div class="section-head"><h2 id="by-chain">${escapeHtml(name)} by chain</h2>${chart ? ranges() : ''}</div>
          ${chains.length ? chainTable(chains) : `<p class="note">No chain of these pages lists ${escapeHtml(name)} on ${longDate(date)}.</p>`}
          ${chainNotes(detail)}
        </section>
        <div class="cards">
          ${chart ? chartCard('liquidity', days, chart, 'Read here every day at 00:00 UTC: both sides of the pools that pair a listed token with the chain\'s own coin or a dollar stablecoin.') : ''}
          ${pools.length ? `<section class="card" aria-labelledby="fees"><h2 id="fees">Fee tiers of its largest pools</h2>${feeTable(pools)}<p class="note">Liquidity of the pools below by fee${jointly ? `, including those the Smart Router counts${jointly}` : ''}. Variable means that the pool has no fixed fee tier: its fee can change.</p></section>` : ''}
        </div>
        <section class="wide" aria-labelledby="largest-pools">
          <div class="section-head"><h2 id="largest-pools">Largest pools</h2></div>
          ${pools.length ? `${poolTable(pools)}
          <p class="note">Pools read here and those in the Smart Router's daily lists of the 500 largest pools of each chain, valued as on the chain pages. * marks a pool shown at the Smart Router's own estimate. Token names come from the token contracts and are not checked. A change is left out when the pool held less than $${CHANGE_FLOOR.toLocaleString('en-US')} at the time.</p>` : `<p class="note">None of its pools is among the pools read here or the 500 largest of a chain.</p>`}
        </section>
        <div class="cards">
          ${aboutCard}
          ${reuseCard(path, heading, date)}
        </div>
        ${chart ? chartData(days, { liquidity: chart }) : ''}`;
  return renderPage({
    path, heading, body, description, crumb: `<a href="/dex/">dex</a>/<a href="/dex/exchanges">exchanges</a>/${path.split('/').at(-1)}`,
    title: `${name}: DEX Pools, Liquidity and Fee Tiers by Chain | AgentSwap`,
    summary: `Generated by scripts/dex/exchanges/detail-page.mjs from data/dex and data/dex-pools: ${name} on every chain.`,
    layout: 'dashboard', styles: ['/css/dex.css'], scripts: ['/js/dex/page.js'],
    jsonLd: dataset(path, heading, `${name} pools and liquidity by chain`, description, date),
  });
}

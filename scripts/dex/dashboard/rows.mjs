/* Sortable tables of tokens, liquidity pools and exchanges.
 * Exports: dataTable, tokenTable, poolTable, exchangeTable, latest, ratio and the Cell type. Dependencies: cards for changes, chart and format from js/dex, page-shell. */
// @ts-check
import { sparkline } from '../../../js/dex/chart.js';
import { percent, price, usd } from '../../../js/dex/format.js';
import { escapeHtml } from '../../page-shell.mjs';
import { DESIGNS } from '../venues.mjs';
import { delta, thin } from './cards.mjs';

/** @typedef {import('./model.mjs').TokenRow} TokenRow */
/** @typedef {import('./model.mjs').PoolRow} PoolRow */
/** @typedef {import('./exchanges.mjs').ExchangeRow} ExchangeRow */
/** `sort` is the raw number behind a cell. @typedef {{ html: string, sort?: number }} Cell */

const VISIBLE = 20;

/** @param {number[]} values */
export const latest = (values) => values[values.length - 1];

/** Ratio to the reading some days ago, for sorting. @param {number[]} values @param {number} days */
export function ratio(values, days) {
  const before = values[values.length - 1 - days];
  return before ? latest(values) / before : 0;
}

/** Rows past the first twenty stay in the page and are hidden by css/dex.css until the reader opens them.
 * @param {string} id @param {{ text: string, left?: boolean, plain?: boolean }[]} head @param {Cell[][]} rows @param {string} noun */
export function dataTable(id, head, rows, noun) {
  const header = head.map(({ text, left, plain }) =>
    `<th scope="col"${left ? ' class="left"' : ''}>${plain ? text : `<button type="button" data-sort>${text}</button>`}</th>`).join('');
  const body = rows.map(([first, ...rest]) => `<tr><th scope="row">${first.html}</th>${rest.map(({ html, sort }, index) =>
    `<td${head[index + 1].left ? ' class="left"' : ''}${sort === undefined ? '' : ` data-value="${sort}"`}>${html}</td>`).join('')}</tr>`);
  const more = rows.length > VISIBLE
    ? `<button type="button" class="more" aria-controls="${id}" aria-expanded="false" data-less="Show the first ${VISIBLE}">Show all ${rows.length} ${noun}</button>` : '';
  return `<div class="table-scroll"><table class="data collapsed" id="${id}">
              <thead><tr>${header}</tr></thead>
              <tbody>
                ${body.join('\n                ')}
              </tbody>
            </table></div>
            ${more}`;
}

/** @param {TokenRow[]} tokens */
export function tokenTable(tokens) {
  const head = [{ text: 'Token' }, { text: 'Price' }, { text: '7d' }, { text: '30d' }, { text: 'Value on chain' }, { text: 'Pool liquidity' },
    { text: 'In Uniswap V4' }, { text: 'Largest pool', left: true }, { text: '90-day price', plain: true }];
  const rows = tokens.map(({ ticker, name, price: prices, supplyValue, liquidity, v4, main, mainQuote }) => [
    { html: `<b>${escapeHtml(ticker)}</b> <span title="${escapeHtml(name)}">${escapeHtml(name)}</span>` },
    { html: price(latest(prices)), sort: latest(prices) },
    { html: delta(prices, 7), sort: ratio(prices, 7) },
    { html: delta(prices, 30), sort: ratio(prices, 30) },
    { html: usd(supplyValue), sort: supplyValue },
    { html: usd(liquidity), sort: liquidity },
    { html: usd(v4), sort: v4 },
    { html: main ? `${escapeHtml(main.exchange)}, ${escapeHtml(mainQuote)}` : '–' },
    { html: sparkline(thin(prices).map((value) => value || null)) },
  ]);
  return dataTable('tokens', head, rows, 'tokens');
}

/** Shares are of the liquidity in all pools, listed or not. @param {PoolRow[]} pools @param {number} listed */
export function poolTable(pools, listed) {
  const all = pools.reduce((total, { value }) => total + latest(value), 0);
  const head = [{ text: 'Pair' }, { text: 'Exchange', left: true }, { text: 'Fee' }, { text: 'Liquidity' }, { text: 'Share' },
    { text: '7d' }, { text: '30d' }, { text: '90-day liquidity', plain: true }];
  const rows = pools.slice(0, listed).map(({ pair, exchange, fee, value }) => [
    { html: `<b>${escapeHtml(pair)}</b>` },
    { html: escapeHtml(exchange) },
    { html: fee, sort: Number.parseFloat(fee) || 0 },
    { html: usd(latest(value)), sort: latest(value) },
    { html: percent(latest(value) / all), sort: latest(value) },
    { html: delta(value, 7), sort: ratio(value, 7) },
    { html: delta(value, 30), sort: ratio(value, 30) },
    { html: sparkline(thin(value)) },
  ]);
  return dataTable('pools', head, rows, 'pools');
}

/** @param {ExchangeRow[]} exchanges @param {string[]} shared Exchanges that keep all pools in one contract */
export function exchangeTable(exchanges, shared) {
  const rows = exchanges.map(({ name, design, values }) =>
    `<tr><th scope="row">${escapeHtml(name)}</th><td class="left">${DESIGNS[design]}</td><td>${values ? usd(latest(values)) : '–'}</td><td>${values ? delta(values, 30) : '–'}</td></tr>`);
  const names = shared.length > 1 ? `${shared.slice(0, -1).join(', ')} and ${shared[shared.length - 1]}` : shared[0];
  return `<div class="table-scroll"><table class="mini exchanges">
              <thead><tr><th scope="col">Exchange</th><th scope="col" class="left">Pool design</th><th scope="col">Liquidity</th><th scope="col">30d</th></tr></thead>
              <tbody>
                ${rows.join('\n                ')}
              </tbody>
            </table></div>
            <p class="note">The ${names} ${shared.length > 1 ? 'figures cover' : 'figure covers'} all pools there, the others only the pools in the first chart. A dash means the exchange is not measured or has no such pool.</p>`;
}

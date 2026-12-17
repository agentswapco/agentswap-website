/* Sortable tables of tokens, liquidity pools and exchanges.
 * Exports: dataTable, tokenTable, poolTable, pairText, pairCell, exchangeCell, valueCell, trendCell, exchangeTable, latest, ratio, moves,
 * CHANGE_FLOOR and the Cell type. Dependencies: cards for changes, chart and format from js/dex, page-shell. */
// @ts-check
import { sparkline } from '../../../js/dex/chart.js';
import { compact, percent, price, usd } from '../../../js/dex/format.js';
import { escapeHtml } from '../../page-shell.mjs';
import { exchangeLink } from '../paths.mjs';
import { DESIGNS } from '../venues.mjs';
import { delta, thin } from './cards.mjs';

/** @typedef {import('./model.mjs').TokenRow} TokenRow */
/** @typedef {import('./model.mjs').PoolRow} PoolRow */
/** @typedef {{ pair: string, id?: string, sides?: import('../pools/merge.mjs').Side[] }} Pair */
/** @typedef {import('./exchanges.mjs').ExchangeRow} ExchangeRow */
/** `sort` is the raw number behind a cell. @typedef {{ html: string, sort?: number }} Cell */

const VISIBLE = 20;
/** From a few dollars, a change in percent says nothing about a pool. */
export const CHANGE_FLOOR = 1000;

/** @param {number[]} values */
export const latest = (values) => values[values.length - 1];

/** Ratio to the reading some days ago, for sorting. @param {number[]} values @param {number} days @param {number} [floor] */
export function ratio(values, days, floor = 0) {
  const before = values[values.length - 1 - days];
  return before && before >= floor ? latest(values) / before : 0;
}

/** The 7-day and 30-day change of a dollar amount. @param {number[]} values @returns {Cell[]} */
export const moves = (values) => [7, 30].map((days) => ({ html: delta(values, days, CHANGE_FLOOR), sort: ratio(values, days, CHANGE_FLOOR) }));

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

/** Only stock tokens show their value on the chain; the supply of other tokens can include burned ones.
 * @param {TokenRow[]} tokens @param {boolean} stocks */
export function tokenTable(tokens, stocks) {
  const head = [{ text: 'Token' }, { text: 'Price' }, { text: '7d' }, { text: '30d' }, { text: stocks ? 'Value on chain' : 'Pools' }, { text: 'Pool liquidity' },
    { text: 'In Uniswap V4' }, { text: 'Largest pool', left: true }, { text: '90-day price', plain: true }];
  const rows = tokens.map(({ ticker, name, path, price: prices, supplyValue, liquidity, pools, v4, main, mainQuote }) => [
    { html: `<b>${path ? `<a href="${path}">${escapeHtml(ticker)}</a>` : escapeHtml(ticker)}</b> <span title="${escapeHtml(name)}">${escapeHtml(name)}</span>` },
    { html: price(latest(prices)), sort: latest(prices) },
    { html: delta(prices, 7), sort: ratio(prices, 7) },
    { html: delta(prices, 30), sort: ratio(prices, 30) },
    stocks ? { html: usd(supplyValue), sort: supplyValue } : { html: String(pools), sort: pools },
    { html: usd(liquidity), sort: liquidity },
    { html: usd(v4), sort: v4 },
    { html: main ? `${exchangeLink(main.exchange)}, ${escapeHtml(mainQuote)}` : '–' },
    { html: sparkline(thin(prices).map((value) => value || null)) },
  ]);
  return dataTable('tokens', head, rows, 'tokens');
}

/** The tokens of a pair, each linked to its page where it has one. @param {Pair} pool */
export const pairText = ({ pair, sides }) => (sides
  ? sides.map(({ ticker, page }) => (page ? `<a href="${page}">${escapeHtml(ticker)}</a>` : escapeHtml(ticker))).join('/') : escapeHtml(pair));

/** Pair, with the short id of a pool that looks like another. @param {Pair} pool @returns {Cell} */
export const pairCell = (pool) => ({ html: `<b>${pairText(pool)}</b>${pool.id ? ` <span class="id">${escapeHtml(pool.id)}</span>` : ''}` });

/** @param {PoolRow} pool @returns {Cell} */
export const exchangeCell = ({ exchange, hook }) => ({ html: `${exchangeLink(exchange)}${hook ? ' <span class="flat">with hook</span>' : ''}` });

/** An estimate carries a star that the note below the table explains. @param {PoolRow} pool @returns {Cell} */
export const valueCell = ({ value, estimate }) => ({ html: `${usd(latest(value))}${estimate ? '<span class="mark">*</span>' : ''}`, sort: latest(value) });

/** A trend needs two readings or more. @param {number[]} value @returns {Cell} */
export const trendCell = (value) => ({ html: value.length > 1 ? sparkline(thin(value)) : '' });

/** Token amounts; a tiny one is not shown as zero, an unknown one not at all. @param {PoolRow} pool @returns {Cell} */
function heldCell({ held = [] }) {
  const amount = (/** @type {number} */ value) => (value > 0 && value < 0.01 ? 'under 0.01' : compact(value));
  return { html: held.map(({ ticker, amount: value }) => (value === null ? escapeHtml(ticker) : `${amount(value)} ${escapeHtml(ticker)}`)).join(' + ') };
}

/** Shares are of the liquidity in all pools, listed or not. @param {PoolRow[]} pools @param {number} listed */
export function poolTable(pools, listed) {
  const all = pools.reduce((total, { value }) => total + latest(value), 0);
  const head = [{ text: 'Pair' }, { text: 'Exchange', left: true }, { text: 'Fee' }, { text: 'Liquidity' }, { text: 'Share' },
    { text: 'Holdings', left: true, plain: true }, { text: '7d' }, { text: '30d' }, { text: '90-day liquidity', plain: true }];
  const rows = pools.slice(0, listed).map((pool) => [
    pairCell(pool),
    exchangeCell(pool),
    { html: pool.fee, sort: Number.parseFloat(pool.fee) || 0 },
    valueCell(pool),
    { html: percent(latest(pool.value) / all), sort: latest(pool.value) },
    heldCell(pool),
    ...moves(pool.value),
    trendCell(pool.value),
  ]);
  return dataTable('pools', head, rows, 'pools');
}

/** @param {ExchangeRow[]} exchanges */
export function exchangeTable(exchanges) {
  const rows = exchanges.map(({ name, design, values }) =>
    `<tr><th scope="row">${exchangeLink(name)}</th><td class="left">${DESIGNS[design]}</td><td>${values ? usd(latest(values)) : '–'}</td><td>${values ? delta(values, 30, CHANGE_FLOOR) : '–'}</td></tr>`);
  return `<div class="table-scroll"><table class="mini exchanges">
              <thead><tr><th scope="col">Exchange</th><th scope="col" class="left">Pool design</th><th scope="col">Liquidity</th><th scope="col">30d</th></tr></thead>
              <tbody>
                ${rows.join('\n                ')}
              </tbody>
            </table></div>`;
}

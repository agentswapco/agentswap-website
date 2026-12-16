/* Number formatting and tables for the DEX pages.
 * Exports: count, share, rounded, longDate, table, venueTable, designTable, figures and the Row type.
 * Dependencies: page-shell escaping, venue designs. */
// @ts-check
import { escapeHtml } from '../page-shell.mjs';
import { DESIGNS } from './venues.mjs';

/** @typedef {{ chainId: number, pools: Record<'total' | 'concentrated' | 'uniswapV4' | 'infinity' | 'other', number>,
 *   venues: { name: string, design: keyof typeof DESIGNS }[], unnamedForks: number }} Row */

/** @param {number} value */
export const count = (value) => value.toLocaleString('en-US');

/** @param {number} part @param {number} total */
export function share(part, total) {
  const percent = (part / total) * 100;
  return percent > 0 && percent < 1 ? 'under 1%' : `${Math.round(percent)}%`;
}

/** @param {number} value */
export const rounded = (value) => (value >= 1e6 ? `${(value / 1e6).toFixed(1)} million` : count(Math.round(value / 1000) * 1000));

/** @param {string} date */
export const longDate = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });

/** Cells are trusted markup; columns from `numeric` on are right-aligned numbers.
 * @param {string[]} head @param {string[][]} rows @param {number} [numeric] */
export function table(head, rows, numeric = head.length) {
  /** @param {number} index */
  const align = (index) => (index >= numeric ? ' class="num"' : '');
  const header = head.map((cell, index) => `<th scope="col"${align(index)}>${cell}</th>`).join('');
  const body = rows.map(([first, ...rest]) =>
    `<tr><th scope="row">${first}</th>${rest.map((cell, index) => `<td${align(index + 1)}>${cell}</td>`).join('')}</tr>`);
  return `<div class="table-scroll">
            <table>
              <thead><tr>${header}</tr></thead>
              <tbody>
                ${body.join('\n                ')}
              </tbody>
            </table>
          </div>`;
}

/** @param {Row} row */
export function venueTable({ venues, unnamedForks }) {
  const rows = venues.map(({ name, design }) => [escapeHtml(name), DESIGNS[design]]);
  if (unnamedForks) rows.push(['Other forks', `${unnamedForks} ${unnamedForks === 1 ? 'fork' : 'forks'} without an identified brand`]);
  return table(['Exchange', 'Pool design'], rows);
}

/** @param {Row} row */
export function designTable({ pools }) {
  /** @type {[string, number][]} */
  const designs = [
    ['Uniswap V4', pools.uniswapV4],
    ['PancakeSwap Infinity CL', pools.infinity],
    ['Other concentrated liquidity', pools.concentrated],
    ['Constant product and all other designs', pools.other],
  ];
  const rows = designs.filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1])
    .map(([name, value]) => [name, count(value), share(value, pools.total)]);
  return table(['Pool design', 'Pools', 'Share'], rows, 1);
}

/** @param {[string, string | number][]} entries */
export function figures(entries) {
  const rows = entries.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`);
  return `<dl class="figures">
            ${rows.join('\n            ')}
          </dl>`;
}

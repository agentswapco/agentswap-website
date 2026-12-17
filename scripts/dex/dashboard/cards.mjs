/* Chart cards, stat tiles and share bars of a DEX dashboard.
 * Exports: tiles, chartCard, shareCard, totals, thin, delta. Dependencies: chart and format from js/dex, page-shell. */
// @ts-check
import { plot, sparkline } from '../../../js/dex/chart.js';
import { change, FORMATS, percent, usd } from '../../../js/dex/format.js';
import { escapeHtml } from '../../page-shell.mjs';

/** @typedef {import('../../../js/dex/chart.js').Chart} Chart */
/** @typedef {import('./model.mjs').Part} Part */

const MONTH = 30;

/** Change over a number of days as markup; a dash stands for a missing reading or one below `floor`.
 * @param {number[]} values @param {number} days @param {number} [floor] */
export function delta(values, days, floor = 0) {
  const before = values[values.length - 1 - days];
  const result = before >= floor ? change(before, values[values.length - 1]) : null;
  return result ? `<span class="${result.direction}">${result.text}</span>` : '<span class="flat">–</span>';
}

/** Every third reading, ending with the latest; a small trend needs no more. @param {number[]} values */
export const thin = (values) => values.filter((_, index) => (values.length - 1 - index) % 3 === 0);

/** Sum of all series per day. @param {Chart} chart */
export const totals = ({ series }) => series[0].values.map((_, day) => series.reduce((total, { values }) => total + values[day], 0));

/** `floor` leaves out a change from a smaller amount. @param {{ label: string, value: string, values: number[], floor?: number }[]} items */
export function tiles(items) {
  return `<dl class="tiles">${items.map(({ label, value, values, floor }) => `
            <div><dt>${label}</dt><dd><strong>${value}</strong> ${delta(values, MONTH, floor)}</dd><dd>${sparkline(values, 160, 32)}</dd></div>`).join('')}
          </dl>`;
}

/** @param {string} head @param {string[]} rows */
const miniTable = (head, rows) => `<table class="mini"><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table>`;

/** @param {Chart} chart */
function stackTable(chart) {
  const all = totals(chart);
  const now = all[all.length - 1];
  const rows = chart.series.map(({ name, color, values }) => {
    const value = values[values.length - 1];
    return `<tr><th scope="row"><i class="key ${color}"></i>${escapeHtml(name)}</th><td>${usd(value)}</td><td>${percent(value / now)}</td><td>${delta(values, MONTH)}</td></tr>`;
  });
  return miniTable('<th scope="col">Name</th><th scope="col">Value</th><th scope="col">Share</th><th scope="col">30d</th>', rows);
}

/** A zero stands for a day without a reading, so it is not shown as a reading or a low. @param {Chart} chart */
function lineTable({ series: [{ values }], format }) {
  const show = FORMATS[format];
  const now = values[values.length - 1];
  const known = values.filter((value) => value > 0);
  /** @type {[string, number | undefined][]} */
  const readings = [['7 days ago', values[values.length - 8]], ['30 days ago', values[values.length - 31]],
    [`${values.length}-day high`, known.length ? Math.max(...known) : undefined], [`${values.length}-day low`, known.length ? Math.min(...known) : undefined]];
  const rows = readings.flatMap(([name, value]) => (value ? [/** @type {[string, number]} */ ([name, value])] : [])).map(([name, value]) =>
    `<tr><th scope="row">${name}</th><td>${show(value)}</td><td>${delta([value, now], 1)}</td></tr>`);
  return miniTable('<th scope="col">Reading</th><th scope="col">Value</th><th scope="col">Change since</th>', rows);
}

/** @param {string} id @param {string[]} days @param {Chart} chart @param {string} note */
export function chartCard(id, days, chart, note) {
  const all = totals(chart);
  const title = escapeHtml(chart.title);
  const label = `${title}, ${days.length} daily readings. Latest values are in the table below.`;
  return `<section class="card" aria-labelledby="chart-${id}">
            <h3 id="chart-${id}">${title}</h3>
            <p class="headline"><strong>${FORMATS[chart.format](all[all.length - 1])}</strong> ${delta(all, MONTH)} <span class="flat">30d</span></p>
            <div class="plot" data-chart="${id}" role="img" aria-label="${label}" tabindex="0">${plot(days, chart)}</div>
            ${chart.mode === 'stack' ? stackTable(chart) : lineTable(chart)}
            <p class="note">${note}</p>
          </section>`;
}

/** A single bar split by share, with its figures below. @param {string} title @param {Part[]} parts */
function shareBar(title, parts) {
  const all = parts.reduce((total, { value }) => total + value, 0);
  const listed = parts.filter(({ value }) => value / all >= 0.0005);
  const segments = listed.map(({ name, value }, index) =>
    `<i class="c${index + 1}" style="flex-grow:${((value / all) * 100).toFixed(2)}" title="${escapeHtml(name)}: ${percent(value / all)}"></i>`).join('');
  const rows = listed.map(({ name, value }, index) =>
    `<tr><th scope="row"><i class="key c${index + 1}"></i>${escapeHtml(name)}</th><td>${usd(value)}</td><td>${percent(value / all)}</td></tr>`);
  return `<h4>${title}</h4>
            <div class="share" aria-hidden="true">${segments}</div>
            ${miniTable('<th scope="col">Name</th><th scope="col">Value</th><th scope="col">Share</th>', rows)}`;
}

/** @param {Part[]} pairs @param {Part[]} fees */
export function shareCard(pairs, fees) {
  return `<section class="card" aria-labelledby="split">
            <h3 id="split">Where the liquidity sits</h3>
            ${shareBar('By pair', pairs)}
            ${shareBar('By pool fee', fees)}
            <p class="note">Variable stands for fees or spreads that change with trading or by vote, or that are set pool by pool.</p>
          </section>`;
}

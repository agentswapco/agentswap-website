/* Draws time-series plots as HTML and SVG text, so the build and the browser share one renderer.
 * Exports: plot, sparkline, scale and the Chart type. Dependencies: format. */
// @ts-check
import { axisValue, FORMATS, shortDate } from './format.js';

/** `color` is a palette slot name from css/dex.css.
 * @typedef {{ name: string, color: string, values: number[] }} Series */
/** A stack starts at zero; lines use the range of their data.
 * @typedef {{ title: string, mode: 'stack' | 'line', format: keyof typeof FORMATS, series: Series[] }} Chart */

const WIDTH = 600;
const HEIGHT = 180;
const TICKS = 4;

/** Round axis steps that cover the data. @param {number} low @param {number} high @param {number} [count] */
export function scale(low, high, count = TICKS) {
  const span = high - low || Math.abs(high) || 1;
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * (/** @type {number} */ ([1, 2, 2.5, 5, 10].find((factor) => factor * power >= rough * 0.999)));
  const start = Math.floor(low / step + 1e-9);
  const end = Math.max(start + 1, Math.ceil(high / step - 1e-9));
  return Array.from({ length: end - start + 1 }, (_, index) => (start + index) * step);
}

/** Running totals per day; the first entry is the zero baseline. @param {Series[]} series @param {number} days */
function stack(series, days) {
  const levels = [new Array(days).fill(0)];
  for (const { values } of series) {
    const below = levels[levels.length - 1];
    levels.push(values.map((value, day) => below[day] + value));
  }
  return levels;
}

/** @param {number[]} ticks @param {number} days */
function project(ticks, days) {
  const low = ticks[0];
  const span = ticks[ticks.length - 1] - low;
  return {
    /** @param {number} day */
    x: (day) => (days > 1 ? (day / (days - 1)) * WIDTH : 0),
    /** @param {number} value */
    y: (value) => HEIGHT - ((value - low) / span) * HEIGHT,
  };
}

/** @param {number[]} values @param {ReturnType<typeof project>} to */
const points = (values, to) => values.map((value, day) => `${to.x(day).toFixed(1)},${to.y(value).toFixed(1)}`);

/** @param {Chart} chart @param {number[][]} levels @param {ReturnType<typeof project>} to */
function marks({ mode, series }, levels, to) {
  if (mode === 'line') {
    return series.map(({ color, values }) => `<polyline class="line ${color}" points="${points(values, to).join(' ')}"/>`).join('');
  }
  return series.map(({ color }, index) => {
    const top = points(levels[index + 1], to);
    const bottom = points(levels[index], to).reverse();
    return `<polygon class="area ${color}" points="${[...top, ...bottom].join(' ')}"/><polyline class="edge ${color}" points="${top.join(' ')}"/>`;
  }).join('');
}

/** First, last and evenly spaced days between them. @param {string[]} days */
function dateLabels(days) {
  const count = Math.min(5, days.length);
  return Array.from({ length: count }, (_, index) => days[Math.round((index / Math.max(1, count - 1)) * (days.length - 1))]);
}

/** @param {string[]} days @param {Chart} chart */
export function plot(days, chart) {
  const levels = stack(chart.series, days.length);
  const all = chart.mode === 'stack' ? [0, ...levels[levels.length - 1]] : chart.series.flatMap(({ values }) => values);
  const ticks = scale(Math.min(...all), Math.max(...all));
  const to = project(ticks, days.length);
  const grid = ticks.map((tick) => `<line class="grid" x1="0" x2="${WIDTH}" y1="${to.y(tick).toFixed(1)}" y2="${to.y(tick).toFixed(1)}"/>`).join('');
  const values = ticks.map((tick) => `<span style="top:${((to.y(tick) / HEIGHT) * 100).toFixed(1)}%">${axisValue(FORMATS[chart.format](tick))}</span>`).join('');
  return `<div class="plot-y" aria-hidden="true">${values}</div>`
    + `<div class="plot-area"><svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">${grid}${marks(chart, levels, to)}</svg></div>`
    + `<div class="plot-x" aria-hidden="true">${dateLabels(days).map((day) => `<span>${shortDate(day)}</span>`).join('')}</div>`;
}

/** A small trend without axes. @param {(number | null)[]} values @param {number} [width] @param {number} [height] */
export function sparkline(values, width = 96, height = 24) {
  const known = values.flatMap((value, index) => (value === null ? [] : [{ value, index }]));
  if (known.length < 2) return '';
  const low = Math.min(...known.map(({ value }) => value));
  const span = Math.max(...known.map(({ value }) => value)) - low || 1;
  const line = known.map(({ value, index }) =>
    `${((index / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((value - low) / span) * (height - 4)).toFixed(1)}`);
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line.join(' ')}"/></svg>`;
}

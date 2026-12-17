/* Browser behavior of the DEX dashboards: chart range, hover readout, live facts, sorting and row expansion.
 * Exports: none; binds the page on load. Dependencies: chart, hover, live, tables; DOM. */
// @ts-check
import { plot } from './chart.js';
import { bindHover } from './hover.js';
import { showLiveFacts } from './live.js';
import { bindTables } from './tables.js';

/** @typedef {import('./chart.js').Chart} Chart */
/** @typedef {{ days: string[], charts: Record<string, Chart> }} PageData */

/** @param {PageData} data @param {number} range @returns {PageData} */
function slice({ days, charts }, range) {
  const cut = Object.entries(charts).map(([id, chart]) =>
    [id, { ...chart, series: chart.series.map((series) => ({ ...series, values: series.values.slice(-range) })) }]);
  return { days: days.slice(-range), charts: Object.fromEntries(cut) };
}

/** Tables work on every page; charts and live facts only where the page has them. */
function start() {
  bindTables();
  void showLiveFacts();
  const source = document.getElementById('chart-data')?.textContent;
  if (!source) return;
  /** @type {PageData} */
  const data = JSON.parse(source);
  let shown = data;
  const plots = [...document.querySelectorAll('[data-chart]')].map((element) => /** @type {HTMLElement} */ (element));
  for (const element of plots) bindHover(element, () => ({ days: shown.days, chart: shown.charts[element.dataset.chart ?? ''] }));

  const controls = document.querySelector('.ranges');
  controls?.removeAttribute('hidden');
  const buttons = [...document.querySelectorAll('button[data-range]')].map((element) => /** @type {HTMLButtonElement} */ (element));
  for (const button of buttons) {
    button.addEventListener('click', () => {
      shown = slice(data, Number(button.dataset.range));
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
      for (const element of plots) element.innerHTML = plot(shown.days, shown.charts[element.dataset.chart ?? '']);
    });
  }
}

start();

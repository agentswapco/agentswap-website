/* Crosshair and value readout for a time-series plot, for pointer and keyboard.
 * Exports: bindHover. Dependencies: format; DOM. */
// @ts-check
import { FORMATS, shortDate } from './format.js';

/** @typedef {import('./chart.js').Chart} Chart */

/** @param {string} tag @param {string} className @param {string} [text] */
function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** @param {string} day @param {Chart} chart @param {number} index */
function readout(day, chart, index) {
  const show = FORMATS[chart.format];
  const box = element('div', 'readout');
  box.append(element('p', '', shortDate(day)));
  for (const { name, color, values } of chart.series) {
    const row = element('div', '');
    row.append(element('i', `key ${color}`), element('span', '', name), element('b', '', show(values[index])));
    box.append(row);
  }
  if (chart.series.length > 1) {
    const row = element('div', 'total');
    row.append(element('i', 'key'), element('span', '', 'Total'), element('b', '', show(chart.series.reduce((sum, { values }) => sum + values[index], 0))));
    box.append(row);
  }
  return box;
}

/** @param {HTMLElement} plot @param {() => { days: string[], chart: Chart }} current */
export function bindHover(plot, current) {
  let index = -1;
  const clear = () => plot.querySelectorAll('.crosshair, .readout').forEach((node) => node.remove());

  /** @param {number} next */
  const show = (next) => {
    const { days, chart } = current();
    index = Math.min(days.length - 1, Math.max(0, next));
    clear();
    const area = plot.querySelector('.plot-area');
    const position = index / (days.length - 1);
    const line = element('div', 'crosshair');
    line.style.left = `${position * 100}%`;
    const box = readout(days[index], chart, index);
    if (position > 0.5) box.style.right = `calc(${(1 - position) * 100}% + 12px)`; else box.style.left = `calc(${position * 100}% + 12px)`;
    area?.append(line, box);
  };

  plot.addEventListener('pointermove', (event) => {
    const box = plot.querySelector('.plot-area')?.getBoundingClientRect();
    if (box) show(Math.round(((event.clientX - box.left) / box.width) * (current().days.length - 1)));
  });
  plot.addEventListener('pointerleave', clear);
  plot.addEventListener('focus', () => { if (plot.matches(':focus-visible')) show(current().days.length - 1); });
  plot.addEventListener('blur', clear);
  plot.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step) { event.preventDefault(); show(index + step); }
    if (event.key === 'Escape') clear();
  });
}

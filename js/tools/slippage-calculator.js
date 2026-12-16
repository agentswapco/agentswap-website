/* Slippage calculator: minimum received, realised slippage, and basis points to percent.
 * Exports: none; binds the three forms on load. Dependencies: fields, format and slippage-math modules, DOM. */
// @ts-check
import { input, readFields } from './fields.js';
import { formatNumber, formatUsd, setText } from './format.js';
import { bpsToPercent, minimumReceived, percentToBps, slippagePercent } from './slippage-math.js';

const DIGITS = 9;

function renderMinimum() {
  const [expected, tolerance, price] = readFields(['expected', 'tolerance', 'price'], 'minimum-error');
  if (tolerance !== null && tolerance > 100) setText('minimum-error', 'A tolerance cannot be above 100%.');
  const minimum = expected === null || tolerance === null ? null : minimumReceived(expected, tolerance);
  if (expected === null || minimum === null) {
    for (const id of ['minimum', 'shortfall', 'shortfall-usd']) setText(id, '—');
    return;
  }
  setText('minimum', formatNumber(minimum, DIGITS));
  setText('shortfall', formatNumber(expected - minimum, DIGITS));
  setText('shortfall-usd', price === null ? '—' : formatUsd((expected - minimum) * price));
}

function renderRealised() {
  const [expected, received] = readFields(['quoted', 'received'], 'realised-error');
  const percent = expected === null || received === null ? null : slippagePercent(expected, received);
  if (percent === null) {
    setText('realised', '—');
    return;
  }
  const size = `${formatNumber(Math.abs(percent), 4)}% (${formatNumber(Math.abs(percentToBps(percent)), 4)} bps)`;
  setText('realised', percent < 0 ? `${size} better than quoted` : size);
}

/** @param {string} from @param {string} to @param {(value: number) => number} convert */
function link(from, to, convert) {
  input(from).addEventListener('input', () => {
    input(to).removeAttribute('aria-invalid');
    const [value] = readFields([from], 'bps-error');
    input(to).value = value === null ? '' : formatNumber(convert(value), 12).replaceAll(',', '');
  });
}

for (const id of ['expected', 'tolerance', 'price']) input(id).addEventListener('input', renderMinimum);
for (const id of ['quoted', 'received']) input(id).addEventListener('input', renderRealised);
for (const button of document.querySelectorAll('[data-tolerance]')) {
  button.addEventListener('click', () => {
    input('tolerance').value = button.getAttribute('data-tolerance') ?? '';
    renderMinimum();
  });
}
link('bps', 'percent', bpsToPercent);
link('percent', 'bps', percentToBps);
renderMinimum();
renderRealised();

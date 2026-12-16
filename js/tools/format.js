/* Number parsing and display shared by the calculators.
 * Exports: cleanNumber, parseNumber, formatNumber, formatUsd, setText. Dependencies: DOM for setText. */
// @ts-check

const PLAIN = /^(?:\d+\.?\d*|\.\d+)$/;
const GROUPED = /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d*)?$/;

/** Digits with an optional decimal point. Commas count only as complete thousands groups, so a
 * decimal comma such as "0,5" is refused instead of being read as 5.
 * @param {string} text @returns {string | null} */
export function cleanNumber(text) {
  const trimmed = text.trim();
  if (GROUPED.test(trimmed)) return trimmed.replaceAll(',', '');
  return PLAIN.test(trimmed) ? trimmed : null;
}

/** @param {string} text @returns {number | null} */
export function parseNumber(text) {
  const clean = cleanNumber(text);
  return clean !== null && Number.isFinite(Number(clean)) ? Number(clean) : null;
}

/** Plain decimal text without exponents, keeping `digits` significant digits below one.
 * @param {number} value @param {number} [digits] @returns {string} */
export function formatNumber(value, digits = 6) {
  if (value === 0) return '0';
  const magnitude = Math.floor(Math.log10(Math.abs(value)));
  const decimals = Math.min(20, Math.max(0, digits - 1 - magnitude));
  return value.toLocaleString('en-US', { maximumFractionDigits: decimals });
}

/** Dollar text that stays readable for fees far below one cent.
 * @param {number} value @returns {string} */
export function formatUsd(value) {
  if (value === 0 || Math.abs(value) >= 0.01) {
    return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  }
  return `$${formatNumber(value, 2)}`;
}

/** Skips unchanged text so screen readers are not told the same thing twice.
 * @param {string} id @param {string} text */
export function setText(id, text) {
  const element = document.getElementById(id);
  if (element && element.textContent !== text) element.textContent = text;
}

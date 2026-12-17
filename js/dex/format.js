/* Compact number, change and date text for the DEX dashboards, shared by the build and the browser.
 * Exports: compact, usd, price, percent, change, axisValue, shortDate and FORMATS. Dependencies: none. */
// @ts-check

const UNITS = /** @type {const} */ ([[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]);

/** Three significant digits with a unit from one thousand on. @param {number} value */
export function compact(value) {
  for (const [size, unit] of UNITS) {
    if (Math.abs(value) >= size * 0.9995) {
      const scaled = value / size;
      return `${scaled.toFixed(Math.abs(scaled) >= 99.95 ? 0 : Math.abs(scaled) >= 9.995 ? 1 : 2)}${unit}`;
    }
  }
  return value.toLocaleString('en-US', { maximumFractionDigits: Math.abs(value) < 10 ? 2 : 0 });
}

/** @param {number} value */
export const usd = (value) => `$${compact(value)}`;

/** A unit price with cents; below one cent it keeps four digits. @param {number} value */
export const price = (value) => `$${value.toLocaleString('en-US', value > 0 && value < 0.01
  ? { maximumSignificantDigits: 4 } : { minimumFractionDigits: 2, maximumFractionDigits: value < 1 ? 4 : 2 })}`;

/** @param {number} ratio */
export function percent(ratio) {
  const value = ratio * 100;
  return value > 0 && value < 0.1 ? 'under 0.1%' : `${value.toFixed(1)}%`;
}

/** Signed change between two readings, or null when either is missing.
 * @param {number | null | undefined} from @param {number | null | undefined} to */
export function change(from, to) {
  if (!from || to === null || to === undefined) return null;
  const points = (to / from - 1) * 100;
  const size = Math.abs(points);
  const text = `${size.toLocaleString('en-US', { minimumFractionDigits: size < 1000 ? 1 : 0, maximumFractionDigits: size < 1000 ? 1 : 0 })}%`;
  if (size < 0.05) return { text: '0.0%', direction: 'flat' };
  return points > 0 ? { text: `+${text}`, direction: 'up' } : { text: `−${text}`, direction: 'down' };
}

/** @param {string} date ISO day */
export const shortDate = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Axis steps are round numbers, so trailing zeros only add width. @param {string} text */
export const axisValue = (text) => text.replace(/\.0+(?=\D|$)|(\.\d*?)0+(?=\D|$)/, '$1');

/** Value formats a chart can name in its data. */
export const FORMATS = { usd, price, compact };

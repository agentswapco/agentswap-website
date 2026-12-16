/* Exact conversion between decimal token amounts and integer base units.
 * Exports: toBaseUnits, fromBaseUnits. Dependencies: format module; BigInt keeps every digit. */
// @ts-check
import { cleanNumber } from './format.js';

/** Returns null for text that is not a number or has more decimals than the token.
 * @param {string} text @param {number} decimals @returns {bigint | null} */
export function toBaseUnits(text, decimals) {
  const clean = cleanNumber(text);
  if (clean === null) return null;
  const [whole, digits = ''] = clean.split('.');
  const fraction = digits.replace(/0+$/, '');
  if (fraction.length > decimals) return null;
  return BigInt((whole || '0') + fraction.padEnd(decimals, '0'));
}

/** @param {bigint} units @param {number} decimals @returns {string} */
export function fromBaseUnits(units, decimals) {
  if (decimals === 0) return units.toString();
  const digits = units.toString().padStart(decimals + 1, '0');
  const fraction = digits.slice(-decimals).replace(/0+$/, '');
  const whole = digits.slice(0, -decimals);
  return fraction ? `${whole}.${fraction}` : whole;
}

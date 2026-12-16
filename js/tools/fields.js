/* Reads number fields, marks the ones that are not numbers and explains the format.
 * Exports: FORMAT_HINT, input, readFields. Dependencies: format module, DOM. */
// @ts-check
import { parseNumber, setText } from './format.js';

export const FORMAT_HINT = 'Use digits and a decimal point, for example 0.5.';

/** @param {string} id */
export const input = (id) => /** @type {HTMLInputElement} */ (document.getElementById(id));

/** An empty field is missing, not wrong. @param {string[]} ids @param {string} errorId @returns {(number | null)[]} */
export function readFields(ids, errorId) {
  let wrong = false;
  const values = ids.map((id) => {
    const value = parseNumber(input(id).value);
    const bad = value === null && input(id).value.trim() !== '';
    input(id).setAttribute('aria-invalid', String(bad));
    wrong ||= bad;
    return value;
  });
  setText(errorId, wrong ? FORMAT_HINT : '');
  return values;
}

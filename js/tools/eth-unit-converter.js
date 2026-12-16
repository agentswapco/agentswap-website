/* Wei, gwei and ETH converter, plus raw units for any token. Every field edits the others.
 * Exports: none; binds #eth-units and #token-units. Dependencies: fields and unit-math modules, DOM. */
// @ts-check
import { FORMAT_HINT, input } from './fields.js';
import { fromBaseUnits, toBaseUnits } from './unit-math.js';

const MAX_DECIMALS = 36;

/** The token field typed into last; new decimals convert from it. @type {'amount' | 'raw'} */
let lastTyped = 'amount';

/** @param {number} decimals */
const amountRule = (decimals) =>
  (decimals === 0 ? 'Enter a whole number, without decimals.' : `${FORMAT_HINT} At most ${decimals} decimals.`);

/** @param {HTMLInputElement} source @param {boolean} valid @param {string} errorId @param {string} message */
function showValidity(source, valid, errorId, message) {
  source.setAttribute('aria-invalid', String(!valid));
  const error = document.getElementById(errorId);
  if (error) error.textContent = valid ? '' : message;
}

function bindEthUnits() {
  const fields = [...document.querySelectorAll('#eth-units input')].filter((node) => node instanceof HTMLInputElement);
  for (const source of fields) {
    source.addEventListener('input', () => {
      const decimals = Number(source.dataset.decimals);
      const wei = toBaseUnits(source.value, decimals);
      const empty = source.value.trim() === '';
      for (const other of fields) {
        other.removeAttribute('aria-invalid');
        if (other !== source) other.value = wei === null ? '' : fromBaseUnits(wei, Number(other.dataset.decimals));
      }
      showValidity(source, empty || wei !== null, 'eth-error', amountRule(decimals));
    });
  }
}

/** @param {'amount' | 'raw'} from */
function convertToken(from) {
  lastTyped = from;
  const source = input(from === 'amount' ? 'token-amount' : 'token-raw');
  const target = input(from === 'amount' ? 'token-raw' : 'token-amount');
  const decimals = Number(input('token-decimals').value);
  const usable = Number.isInteger(decimals) && decimals >= 0 && decimals <= MAX_DECIMALS && input('token-decimals').value !== '';
  showValidity(input('token-decimals'), usable, 'token-error', `Decimals must be a whole number from 0 to ${MAX_DECIMALS}.`);
  if (!usable) {
    target.value = '';
    return;
  }
  const units = toBaseUnits(source.value, from === 'amount' ? decimals : 0);
  target.removeAttribute('aria-invalid');
  target.value = units === null ? '' : fromBaseUnits(units, from === 'amount' ? 0 : decimals);
  showValidity(source, units !== null || source.value.trim() === '', 'token-error', amountRule(from === 'amount' ? decimals : 0));
}

bindEthUnits();
input('token-amount').addEventListener('input', () => convertToken('amount'));
input('token-decimals').addEventListener('input', () => convertToken(lastTyped));
input('token-raw').addEventListener('input', () => convertToken('raw'));

/* Latest block and gas price in the facts row; a failed read leaves the dash in place.
 * Exports: showLiveFacts. Dependencies: gas price reader and network list from js/tools; DOM. */
// @ts-check
import { formatNumber } from '../tools/format.js';
import { fetchBlockNumber, fetchGasPriceGwei } from '../tools/live-data.js';
import { NETWORKS } from '../tools/networks.js';

/** @param {string} name @param {string} text */
function fill(name, text) {
  const target = document.querySelector(`[data-live="${name}"]`);
  if (target) target.textContent = text;
}

export async function showLiveFacts() {
  const facts = /** @type {HTMLElement | null} */ (document.querySelector('.facts'));
  const network = NETWORKS.find(({ id }) => id === Number(facts?.dataset.chain));
  if (!network) return;
  const [block, gwei] = await Promise.all([fetchBlockNumber(network), fetchGasPriceGwei(network)]);
  if (block !== null) fill('block', block.toLocaleString('en-US'));
  if (gwei !== null) fill('gas', `${formatNumber(gwei, 3)} gwei`);
}

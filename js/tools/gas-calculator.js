/* Gas fee calculator: live gas prices fill the form, and every field can be typed by hand.
 * Exports: none; binds #gas-form on load. Dependencies: fields, format, live-data and networks modules, DOM. */
// @ts-check
import { readFields } from './fields.js';
import { formatNumber, formatUsd, parseNumber, setText } from './format.js';
import { fetchGasPriceGwei, fetchNativeUsd, forgetAnswers } from './live-data.js';
import { NETWORKS } from './networks.js';

/** @typedef {{ gwei: number | null, usd: number | null, done: boolean }} Live */

const GWEI_PER_TOKEN = 1e9;
/** @type {Map<number, Live>} */
const live = new Map();
/** Fields the visitor typed into; live data never overwrites them. @type {Set<string>} */
const typed = new Set();

/** @param {string} id */
const field = (id) => /** @type {HTMLInputElement | HTMLSelectElement} */ (document.getElementById(id));
const selected = () => NETWORKS.find((network) => network.id === Number(field('network').value)) ?? NETWORKS[0];

/** @param {number | null} gas @param {number | null} gwei */
const feeInToken = (gas, gwei) => (gas === null || gwei === null ? null : (gas * gwei) / GWEI_PER_TOKEN);

function renderResult() {
  const network = selected();
  const [gas, gwei, usd] = readFields(['gas-units', 'gas-price', 'token-price'], 'gas-error');
  const fee = feeInToken(gas, gwei);
  setText('fee-native', fee === null ? '—' : `${formatNumber(fee)} ${network.symbol}`);
  setText('fee-usd', fee === null || usd === null ? '—' : formatUsd(fee * usd));
  setText('network-note', network.note);
  setText('token-price-label', `${network.symbol} price (USD)`);
}

function renderComparison() {
  const gas = parseNumber(field('gas-units').value);
  for (const network of NETWORKS) {
    const data = live.get(network.id);
    const fee = feeInToken(gas, data?.gwei ?? null);
    const waiting = data?.done ? 'unavailable' : 'loading';
    setText(`gwei-${network.id}`, data?.gwei ? formatNumber(data.gwei, 3) : waiting);
    setText(`native-${network.id}`, fee === null ? '—' : `${formatNumber(fee, 3)} ${network.symbol}`);
    setText(`usd-${network.id}`, fee === null || !data?.usd ? '—' : formatUsd(fee * data.usd));
  }
}

function fillFromLive() {
  const data = live.get(selected().id);
  if (!typed.has('gas-price')) field('gas-price').value = data?.gwei ? plain(data.gwei) : '';
  if (!typed.has('token-price')) field('token-price').value = data?.usd ? plain(data.usd) : '';
  if (!data?.done) setText('live-status', 'Reading live prices…');
  else if (data.gwei && data.usd) setText('live-status', 'Live prices loaded. You can change any field.');
  else setText('live-status', 'A live price is unavailable. Type it in to get a result.');
}

/** @param {number} value */
const plain = (value) => formatNumber(value).replaceAll(',', '');

/** @param {import('./networks.js').Network} network */
async function loadNetwork(network) {
  live.set(network.id, { gwei: null, usd: null, done: false });
  const [gwei, usd] = await Promise.all([fetchGasPriceGwei(network), fetchNativeUsd(network)]);
  live.set(network.id, { gwei, usd, done: true });
  render();
}

function render() {
  fillFromLive();
  renderResult();
  renderComparison();
}

async function loadAll() {
  const button = /** @type {HTMLButtonElement} */ (document.getElementById('refresh'));
  button.disabled = true;
  typed.clear();
  const loads = NETWORKS.map(loadNetwork);
  render();
  await Promise.all(loads);
  button.disabled = false;
}

function bind() {
  for (const id of ['gas-price', 'token-price']) {
    field(id).addEventListener('input', () => { typed.add(id); renderResult(); });
  }
  field('gas-units').addEventListener('input', () => {
    field('tx-type').value = 'custom';
    renderResult();
    renderComparison();
  });
  field('tx-type').addEventListener('change', () => {
    const units = field('tx-type').value;
    if (units !== 'custom') field('gas-units').value = units;
    render();
  });
  field('network').addEventListener('change', () => { typed.clear(); render(); });
  for (const link of document.querySelectorAll('[data-network]')) {
    link.addEventListener('click', () => {
      field('network').value = link.getAttribute('data-network') ?? '';
      typed.clear();
      render();
    });
  }
  document.getElementById('refresh')?.addEventListener('click', () => { forgetAnswers(); void loadAll(); });
  document.getElementById('gas-form')?.addEventListener('submit', (event) => event.preventDefault());
}

bind();
void loadAll();

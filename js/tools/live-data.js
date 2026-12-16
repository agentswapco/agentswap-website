/* Browser reads of block numbers, gas prices and native token prices; every failure resolves to null.
 * Answers are reused for 30 seconds in the same tab, so moving between pages does not repeat a request.
 * Exports: fetchBlockNumber, fetchGasPriceGwei, fetchNativeUsd, forgetAnswers. Dependencies: fetch, public RPCs, the AgentSwap price API. */
// @ts-check

const TIMEOUT_MS = 5000;
const NATIVE = '0x0000000000000000000000000000000000000000';
const MAX_GWEI = 1_000_000;
const FRESH_MS = 30_000;
const SAVED = 'live:';

/** @typedef {import('./networks.js').Network} Network */

/** Storage can be blocked or full; the read then simply runs again.
 * @param {string} key @param {() => Promise<number | null>} read @returns {Promise<number | null>} */
async function reuse(key, read) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SAVED + key) ?? 'null');
    if (saved && Date.now() - saved.time < FRESH_MS) return saved.value;
  } catch { /* read again */ }
  const value = await read();
  try {
    if (value !== null) sessionStorage.setItem(SAVED + key, JSON.stringify({ time: Date.now(), value }));
  } catch { /* not saved */ }
  return value;
}

/** Makes the next reads ask again, for a reader who wants new values now. */
export function forgetAnswers() {
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(SAVED)) sessionStorage.removeItem(key);
  } catch { /* nothing was saved */ }
}

/** @param {string} rpc @param {string} method @returns {Promise<number | null>} */
async function readQuantity(rpc, method) {
  try {
    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { result } = await response.json();
    return typeof result === 'string' && /^0x[0-9a-f]+$/i.test(result) ? Number(BigInt(result)) : null;
  } catch {
    return null;
  }
}

/** Tries each endpoint in order. @param {Network} network @returns {Promise<number | null>} */
export function fetchGasPriceGwei(network) {
  return reuse(`gas:${network.id}`, async () => {
    for (const rpc of network.rpcs) {
      const wei = await readQuantity(rpc, 'eth_gasPrice');
      if (wei && wei / 1e9 < MAX_GWEI) return wei / 1e9;
    }
    return null;
  });
}

/** Tries each endpoint in order. @param {Network} network @returns {Promise<number | null>} */
export function fetchBlockNumber(network) {
  return reuse(`block:${network.id}`, async () => {
    for (const rpc of network.rpcs) {
      const block = await readQuantity(rpc, 'eth_blockNumber');
      if (block) return block;
    }
    return null;
  });
}

/** @param {number} chainId @returns {Promise<number | null>} */
async function readNativeUsd(chainId) {
  try {
    const url = `https://app.agentswap.co/api/prices?chainId=${chainId}&addresses=${NATIVE}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const price = (await response.json())?.prices?.[NATIVE]?.priceUsd;
    return typeof price === 'number' && price > 0 ? price : null;
  } catch {
    return null;
  }
}

/** @param {Network} network @returns {Promise<number | null>} */
export async function fetchNativeUsd(network) {
  if (network.fixedUsd !== undefined) return network.fixedUsd;
  return reuse(`usd:${network.id}`, () => readNativeUsd(network.id));
}

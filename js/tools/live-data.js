/* Browser reads of gas prices and native token prices; every failure resolves to null.
 * Exports: fetchGasPriceGwei, fetchNativeUsd. Dependencies: fetch, public RPCs, the AgentSwap price API. */
// @ts-check

const TIMEOUT_MS = 5000;
const NATIVE = '0x0000000000000000000000000000000000000000';
const MAX_GWEI = 1_000_000;

/** @param {string} rpc @returns {Promise<number | null>} */
async function readGasPrice(rpc) {
  try {
    const response = await fetch(rpc, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_gasPrice', params: [] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { result } = await response.json();
    if (typeof result !== 'string' || !/^0x[0-9a-f]+$/i.test(result)) return null;
    const gwei = Number(BigInt(result)) / 1e9;
    return gwei > 0 && gwei < MAX_GWEI ? gwei : null;
  } catch {
    return null;
  }
}

/** Tries each endpoint in order. @param {import('./networks.js').Network} network @returns {Promise<number | null>} */
export async function fetchGasPriceGwei(network) {
  for (const rpc of network.rpcs) {
    const gwei = await readGasPrice(rpc);
    if (gwei !== null) return gwei;
  }
  return null;
}

/** @param {import('./networks.js').Network} network @returns {Promise<number | null>} */
export async function fetchNativeUsd(network) {
  if (network.fixedUsd !== undefined) return network.fixedUsd;
  try {
    const url = `https://app.agentswap.co/api/prices?chainId=${network.id}&addresses=${NATIVE}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const price = (await response.json())?.prices?.[NATIVE]?.priceUsd;
    return typeof price === 'number' && price > 0 ? price : null;
  } catch {
    return null;
  }
}

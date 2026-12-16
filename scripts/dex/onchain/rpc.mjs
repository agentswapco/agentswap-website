/* Read-only JSON-RPC with Multicall3 batching and minimal ABI decoding.
 * Exports: MULTICALL3, usage, rpc, multicall, word, wordAddress, text, pad, blockBefore and the Call type. Dependencies: fetch. */
// @ts-check

/** @typedef {{ to: string, data: string }} Call */

export const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const AGGREGATE3 = '0x82ad56cb';
const BATCH = 400;
const PARALLEL = 3;
const ATTEMPTS = 7;

/** Requests sent in this run, retries included. */
export const usage = { requests: 0 };

/** @param {number} ms */
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** Moves to the next endpoint after a failure. @param {string[]} urls @param {string} method @param {unknown[]} params @returns {Promise<any>} */
export async function rpc(urls, method, params) {
  for (let attempt = 1; ; attempt += 1) {
    usage.requests += 1;
    try {
      const response = await fetch(urls[(attempt - 1) % urls.length], {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(30_000),
      });
      const body = await response.json();
      if (body.error) throw new Error(`${method}: ${body.error.message}`);
      return body.result;
    } catch (error) {
      if (attempt === ATTEMPTS) throw error;
      await sleep(400 * 2 ** attempt);
    }
  }
}

/** One 32-byte argument. @param {string | number | bigint | boolean} value */
export function pad(value) {
  const hex = typeof value === 'string' ? value.slice(2).toLowerCase() : BigInt(value).toString(16);
  return hex.padStart(64, '0');
}

/** @param {string | null} hex @param {number} [index] @returns {bigint | null} */
export function word(hex, index = 0) {
  const start = 2 + index * 64;
  return hex && hex.length >= start + 64 ? BigInt(`0x${hex.slice(start, start + 64)}`) : null;
}

/** @param {string | null} hex @param {number} [index] @returns {string | null} Null for the zero address. */
export function wordAddress(hex, index = 0) {
  const value = word(hex, index);
  return value ? `0x${value.toString(16).padStart(40, '0')}` : null;
}

/** @param {string | null} hex @returns {string} */
export function text(hex) {
  const length = Number(word(hex, 1) ?? 0n);
  return hex && length ? Buffer.from(hex.slice(130, 130 + length * 2), 'hex').toString('utf8') : '';
}

/** @param {Call[]} calls */
function encode(calls) {
  let heads = '';
  let tails = '';
  for (const { to, data } of calls) {
    const bytes = data.slice(2);
    heads += pad(calls.length * 32 + tails.length / 2);
    tails += pad(to) + pad(1) + pad(96) + pad(bytes.length / 2) + bytes.padEnd(Math.ceil(bytes.length / 64) * 64, '0');
  }
  return AGGREGATE3 + pad(32) + pad(calls.length) + heads + tails;
}

/** A failed call becomes null. @param {string} result @returns {(string | null)[]} */
function decode(result) {
  const hex = result.slice(2);
  /** @param {number} offset */
  const at = (offset) => Number(BigInt(`0x${hex.slice(offset * 2, offset * 2 + 64)}`));
  return Array.from({ length: at(32) }, (_, index) => {
    const entry = 64 + at(64 + index * 32);
    const bytes = entry + at(entry + 32);
    return at(entry) ? `0x${hex.slice((bytes + 32) * 2, (bytes + 32 + at(bytes)) * 2)}` : null;
  });
}

/** @param {string[]} urls @param {Call[]} calls @param {string} [block] @returns {Promise<(string | null)[]>} */
export async function multicall(urls, calls, block = 'latest') {
  const starts = Array.from({ length: Math.ceil(calls.length / BATCH) }, (_, index) => index * BATCH);
  /** @type {(string | null)[]} */
  const results = new Array(calls.length).fill(null);
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let start = starts.shift(); start !== undefined; start = starts.shift()) {
      const data = encode(calls.slice(start, start + BATCH));
      const decoded = decode(await rpc(urls, 'eth_call', [{ to: MULTICALL3, data }, block]));
      decoded.forEach((value, index) => { results[start + index] = value; });
    }
  }));
  return results;
}

/** @param {string[]} urls @param {number | 'latest'} number @returns {Promise<{ number: number, time: number }>} */
async function header(urls, number) {
  const tag = number === 'latest' ? number : `0x${number.toString(16)}`;
  const block = await rpc(urls, 'eth_getBlockByNumber', [tag, false]);
  return { number: Number(block.number), time: Number(block.timestamp) };
}

/** Last block before a time. Block times are steady, so guessing between two known blocks needs a handful of
 * reads where halving the range needs about 27. @param {string[]} urls @param {number} time Unix seconds @param {number} [known] An earlier block */
export async function blockBefore(urls, time, known = 1) {
  let low = await header(urls, known);
  let high = await header(urls, 'latest');
  if (low.time >= time || high.time < time) throw new Error(`No block range around ${new Date(time * 1000).toISOString()}`);
  for (let step = 0; high.number - low.number > 1; step += 1) {
    const share = step % 4 === 3 ? 0.5 : (time - low.time) / (high.time - low.time);
    const guess = Math.round(low.number + share * (high.number - low.number));
    const block = await header(urls, Math.min(high.number - 1, Math.max(low.number + 1, guess)));
    if (block.time < time) low = block; else high = block;
  }
  return low.number;
}

/* A small in-memory chain that answers the JSON-RPC requests of the on-chain reader.
 * Exports: fakeChain, A, ADDRESSES. Dependencies: none. */

export const A = (digit) => `0x${String(digit).repeat(40)}`;
export const ADDRESSES = { token: A(1), weth: A(2), usd: A(3), factory: A(4), vault: A(5), pool: A(6), late: A(7), native: A(8), brief: A(9) };
const MULTICALL3 = '0xca11bde05977b3631167028862be2a173976ca11';
const hex = (value) => BigInt(value).toString(16).padStart(64, '0');

/** Reads the calls out of an aggregate3 request. */
function callsIn(data) {
  const words = data.slice(10);
  const at = (offset) => Number(BigInt(`0x${words.slice(offset * 2, offset * 2 + 64)}`));
  return Array.from({ length: at(32) }, (_, index) => {
    const entry = 64 + at(64 + index * 32);
    const length = at(entry + 96);
    return { to: `0x${words.slice(entry * 2 + 24, entry * 2 + 64)}`, data: `0x${words.slice((entry + 128) * 2, (entry + 128 + length) * 2)}` };
  });
}

/** One answer per call, a word or a list of words; undefined stands for a call that failed. */
function answersOf(values) {
  let heads = '';
  let tails = '';
  for (const value of values) {
    heads += hex(values.length * 32 + tails.length / 2);
    const words = value === undefined ? [] : [value].flat();
    tails += hex(value === undefined ? 0 : 1) + hex(64) + hex(words.length * 32) + words.map(hex).join('');
  }
  return `0x${hex(32)}${hex(values.length)}${heads}${tails}`;
}

/** `state(block)` returns { pairs: { 'token/quote': pool }, curve: { 'token/quote': pool }, numbered: [{ address, sides }], balances: { 'token@holder': amount }, supplies: { token: amount } };
 * blocks are `spacing` seconds apart. `fail(method, block)` can throw. */
export function fakeChain({ latest, spacing, state, fail = () => {} }) {
  const answer = (block, { to, data }) => {
    const { pairs = {}, curve = {}, numbered = [], balances = {}, supplies = {} } = state(block);
    const argument = (index) => `0x${data.slice(10 + index * 64 + 24, 10 + index * 64 + 64)}`;
    if (data.startsWith('0xe6a43905')) return pairs[`${argument(0)}/${argument(1)}`] ?? 0;
    if (data.startsWith('0x810d36d9')) return numbered.length + 1;
    if (data.startsWith('0x158b67fa')) return numbered[Number(BigInt(`0x${data.slice(10)}`)) - 1].address;
    if (data.startsWith('0xbcdb4dad')) return [0, ...numbered.find(({ address }) => address === to).sides];
    if (data.startsWith('0xa064072b')) return [32, 1, curve[`${argument(0)}/${argument(1)}`] ?? 0];
    if (data.startsWith('0x70a08231')) return balances[`${to}@${argument(0)}`];
    if (data.startsWith('0x18160ddd')) return supplies[to];
    if (data.startsWith('0x4d2301cc') && to === MULTICALL3) return balances[`native@${argument(0)}`] ?? 0;
    return undefined;
  };
  return async (_, { body }) => {
    const { method, params } = JSON.parse(body);
    const numberOf = (tag) => (tag === 'latest' ? latest : Number(tag));
    const block = numberOf(params[method === 'eth_getBlockByNumber' ? 0 : 1]);
    fail(method, block);
    const result = {
      eth_getCode: () => '0x60',
      eth_getBlockByNumber: () => ({ number: `0x${block.toString(16)}`, timestamp: `0x${(block * spacing).toString(16)}` }),
      eth_call: () => answersOf(callsIn(params[0].data).map((call) => answer(block, call))),
    }[method]();
    return { json: async () => ({ result }) };
  };
}

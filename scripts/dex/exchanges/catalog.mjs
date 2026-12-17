/* Every exchange of the DEX pages side by side: the Smart Router's pool counts and estimates on each chain, joined with the
 * liquidity measured here and with the largest pools of each chain.
 * Exports: exchangeCatalog, rankOf, unlisted and the Exchange, OnChain, ChainInput types. Dependencies: venues, dashboard/exchanges, dashboard/rows. */
// @ts-check
import { exchangeRows } from '../dashboard/exchanges.mjs';
import { latest } from '../dashboard/rows.mjs';
import { designOf, venueNames } from '../venues.mjs';

/** @typedef {import('../dashboard/model.mjs').PoolRow} PoolRow */
/** @typedef {import('../venues.mjs').Design} Design */
/** A chain of the hub with the exchanges of its Smart Router list, null without a list.
 * @typedef {import('../hub-page.mjs').ChainData & { venues: import('../pools/list.mjs').ListVenue[] | null }} ChainInput */
/** One exchange on one chain. `pools`, `valued` and `estimate` come from the Smart Router and are null where it lists none;
 * `measured` is the daily liquidity read here, null where no pool is read.
 * @typedef {{ chain: string, slug: string, pools: number | null, valued: number | null, estimate: number | null, measured: number[] | null }} OnChain */
/** `listed` covers the pools of the exchange in the tables of the largest pools of each chain; `hooked` is the share of
 * their liquidity in pools with a hook, for exchanges that keep all pools in one contract.
 * @typedef {{ count: number, value: number, fees: { fee: string, value: number }[], hooked: number | null }} Listed */
/** @typedef {{ name: string, design: Design | null, chains: OnChain[], pools: number | null, valued: number | null, estimate: number | null,
 *   measured: number[] | null, largest: (PoolRow & { chain: string }) | null, listed: Listed }} Exchange */

const OR = ' or ';

/** @param {number | null} total @param {number | null} part */
const plus = (total, part) => (part === null ? total : (total ?? 0) + part);
/** @param {number[] | null} total @param {number[] | null} part */
const addUp = (total, part) => (part === null ? total : total ? total.map((value, day) => value + part[day]) : [...part]);

/** One design for all names of a row, or null. @param {string} key @returns {Design | null} */
function designFor(key) {
  const designs = key.split(OR).map((name) => {
    try {
      return designOf(name);
    } catch {
      return null;
    }
  });
  return designs.every((design) => design === designs[0]) ? designs[0] : null;
}

/** Exchanges that share an id on a chain share one row there, because the Smart Router counts their pools together.
 * @param {ChainInput} input @returns {(name: string) => string} */
function keysOf({ chain, venues }) {
  /** @type {Map<string, string>} */
  const keys = new Map();
  for (const { dex } of venues ?? []) {
    const names = venueNames(chain.id, dex);
    if (names.length > 1) for (const name of names) keys.set(name, names.join(OR));
  }
  return (name) => keys.get(name) ?? name;
}

/** @param {ChainInput} input @param {(name: string) => string} keyOf @returns {Map<string, OnChain>} */
function figuresOf(input, keyOf) {
  /** @type {Map<string, OnChain>} */
  const here = new Map();
  /** @param {string} key */
  const on = (key) => here.get(key) ?? here.set(key, { chain: input.chain.name, slug: input.chain.slug, pools: null, valued: null, estimate: null, measured: null }).get(key);
  for (const { dex, pools, pools_valued: valued, liquidity_usd: estimate } of input.venues ?? []) {
    const figures = /** @type {OnChain} */ (on(venueNames(input.chain.id, dex).join(OR)));
    Object.assign(figures, { pools: plus(figures.pools, pools), valued: plus(figures.valued, valued), estimate: plus(figures.estimate, estimate) });
  }
  for (const { name, values } of exchangeRows(input.row, input.model)) {
    const figures = /** @type {OnChain} */ (on(keyOf(name)));
    figures.measured = addUp(figures.measured, values);
  }
  return here;
}

/** @param {Exchange} exchange @param {PoolRow} pool @param {string} chain */
function addPool({ listed, largest }, pool, chain) {
  const value = latest(pool.value);
  listed.count += 1;
  listed.value += value;
  const tier = listed.fees.find(({ fee }) => fee === pool.fee);
  if (tier) tier.value += value;
  else listed.fees.push({ fee: pool.fee, value });
  if (pool.hook) listed.hooked = (listed.hooked ?? 0) + value;
  return !largest || value > latest(largest.value) ? { ...pool, chain } : largest;
}

/** @param {Exchange} exchange */
function finish(exchange) {
  const { listed, design } = exchange;
  listed.fees.sort((a, b) => b.value - a.value);
  listed.hooked = design === 'singleton' && listed.value > 0 ? (listed.hooked ?? 0) / listed.value : null;
  return exchange;
}

/** On a chain, the Smart Router's estimate, or the liquidity measured here where it has none. @param {Exchange} exchange */
export const rankOf = ({ chains }) => chains.reduce((total, { estimate, measured }) => total + (estimate ?? (measured ? latest(measured) : 0)), 0);

/** Exchanges, or exchanges on a chain, measured here that the Smart Router has no figure for. @param {Exchange[]} exchanges @param {(name: string) => string} shown */
export const unlisted = (exchanges, shown) => exchanges.flatMap(({ name, estimate, chains }) => (estimate === null
  ? (chains.some(({ measured }) => measured) ? [shown(name)] : [])
  : chains.filter((figures) => figures.estimate === null && figures.measured).map(({ chain }) => `${shown(name)} on ${chain}`)));

/** Largest first by `rankOf`, then by name. @param {ChainInput[]} chains @returns {Exchange[]} */
export function exchangeCatalog(chains) {
  /** @type {Map<string, Exchange>} */
  const all = new Map();
  /** @param {string} name @returns {Exchange} */
  const entry = (name) => all.get(name) ?? /** @type {Exchange} */ (all.set(name, { name, design: designFor(name), chains: [], pools: null, valued: null, estimate: null,
    measured: null, largest: null, listed: { count: 0, value: 0, fees: [], hooked: null } }).get(name));
  for (const input of chains) {
    const keyOf = keysOf(input);
    for (const [key, figures] of figuresOf(input, keyOf)) {
      const exchange = entry(key);
      exchange.chains.push(figures);
      Object.assign(exchange, { pools: plus(exchange.pools, figures.pools), valued: plus(exchange.valued, figures.valued),
        estimate: plus(exchange.estimate, figures.estimate), measured: addUp(exchange.measured, figures.measured) });
    }
    for (const pool of input.model.pools) {
      const exchange = entry(keyOf(pool.exchange));
      exchange.largest = addPool(exchange, pool, input.chain.name);
    }
  }
  return [...all.values()].map(finish).sort((a, b) => rankOf(b) - rankOf(a) || a.name.localeCompare(b.name));
}

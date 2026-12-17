/* The figures of one exchange on every chain for its own page: the Smart Router's pool counts and estimates, the liquidity
 * measured here and its pools in the tables of the largest pools. Exports: exchangeDetails and the ExchangeDetail and Presence types.
 * Dependencies: paths, venues, dashboard/rows. */
// @ts-check
import { latest } from '../dashboard/rows.mjs';
import { EXCHANGE_NAMES, exchangePath } from '../paths.mjs';
import { designOf, UNREAD, venueNames } from '../venues.mjs';

/** @typedef {import('./catalog.mjs').ChainInput} ChainInput */
/** @typedef {import('../chains.mjs').Chain} Chain */
/** @typedef {import('../dashboard/model.mjs').PoolRow} PoolRow */
/** Smart Router figures are null where it lists none; `together` names exchanges whose pools it counts with these.
 * `share` is of all its estimates on the chain. `measured` is null where no pool is read; `unread` marks a known exchange not read here.
 * @typedef {{ chain: Chain, pools: number | null, valued: number | null, estimate: number | null, share: number | null,
 *   together: string[], measured: number[] | null, unread: boolean }} Presence */
/** @typedef {{ name: string, path: string, design: import('../venues.mjs').Design, chains: Presence[], pools: (PoolRow & { chain: Chain })[] }} ExchangeDetail */

/** @param {string} name @param {ChainInput} input @returns {Presence[]} */
function presence(name, { chain, row, model, venues }) {
  const mine = (venues ?? []).filter(({ dex }) => venueNames(chain.id, dex).includes(name));
  const all = (venues ?? []).reduce((total, { liquidity_usd: value }) => total + value, 0);
  /** @param {'pools' | 'pools_valued' | 'liquidity_usd'} key */
  const add = (key) => (mine.length ? mine.reduce((total, venue) => total + venue[key], 0) : null);
  const estimate = add('liquidity_usd');
  const measured = model.exchanges.get(name) ?? null;
  const unread = UNREAD[chain.id].includes(name);
  if (!mine.length && !measured && !unread && !row.venues.some((venue) => venue.name === name)) return [];
  return [{ chain, pools: add('pools'), valued: add('pools_valued'), estimate, share: estimate !== null && all > 0 ? estimate / all : null,
    together: [...new Set(mine.flatMap(({ dex }) => venueNames(chain.id, dex)))].filter((other) => other !== name), measured, unread }];
}

/** One entry for every exchange with a public name, in alphabetical order. @param {ChainInput[]} inputs @returns {ExchangeDetail[]} */
export function exchangeDetails(inputs) {
  return EXCHANGE_NAMES.map((name) => ({
    name, path: /** @type {string} */ (exchangePath(name)), design: designOf(name),
    chains: inputs.flatMap((input) => presence(name, input)),
    pools: inputs.flatMap(({ chain, model }) => model.pools.filter(({ exchange }) => exchange.split(' or ').includes(name)).map((pool) => ({ ...pool, chain })))
      .sort((a, b) => latest(b.value) - latest(a.value)),
  }));
}

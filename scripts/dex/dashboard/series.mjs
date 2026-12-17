/* Daily series grouped for the chain, token and exchange pages: totals by a key, the largest groups as chart series, pool fee labels.
 * Exports: COUNTED_POOL, totalsBy, topSeries, feeLabel. Dependencies: onchain/prices. */
// @ts-check
import { latest, sum } from '../onchain/prices.mjs';

/** @typedef {import('../../../js/dex/chart.js').Chart} Chart */
/** @typedef {import('../onchain/store.mjs').StoredPool} StoredPool */
/** @typedef {import('../onchain/prices.mjs').Valued['pools'][number]} ValuedPool */

const SLOTS = ['c1', 'c2', 'c3', 'c4', 'c5'];
const OTHER = 'c0';
/** A pool holding less than this many dollars is not counted as one of a token's pools. */
export const COUNTED_POOL = 50;

/** @template T @param {T[]} items @param {(item: T) => string} key @returns {Map<string, T[]>} */
function groupBy(items, key) {
  /** @type {Map<string, T[]>} */
  const groups = new Map();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item); else groups.set(key(item), [item]);
  }
  return groups;
}

/** The largest groups keep a color each; the rest share the neutral one.
 * @param {Iterable<[string, number[]]>} groups @param {number} days @param {string} rest @returns {Chart['series']} */
export function topSeries(groups, days, rest) {
  const ranked = [...groups].sort((a, b) => latest(b[1]) - latest(a[1]));
  const series = ranked.slice(0, SLOTS.length).map(([name, values], index) => ({ name, color: SLOTS[index], values }));
  const others = ranked.slice(SLOTS.length).map(([, values]) => values);
  return others.length ? [...series, { name: rest, color: OTHER, values: sum(others, days) }] : series;
}

/** @param {ValuedPool[]} pools @param {(pool: StoredPool) => string} key @param {number} days @returns {Map<string, number[]>} */
export const totalsBy = (pools, key, days) => new Map([...groupBy(pools, ({ pool }) => key(pool))]
  .map(([name, group]) => [name, sum(group.map(({ total }) => total), days)]));

/** A rate set per swap, by vote or per pool has no fixed figure. @param {StoredPool} pool */
export const feeLabel = ({ fee }) => (fee === null ? 'Variable' : `${fee}%`);

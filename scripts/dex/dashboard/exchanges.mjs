/* The exchanges of one chain: the Smart Router catalog, the measured pools and known exchanges that are not read.
 * Exports: exchangeRows and the ExchangeRow type. Dependencies: model, venue designs. */
// @ts-check
import { designOf, UNREAD } from '../venues.mjs';

/** `values` is null for an exchange without a measured pool.
 * @typedef {{ name: string, design: import('../venues.mjs').Design, values: number[] | null }} ExchangeRow */

/** Largest first, then by name. @param {Pick<import('../tables.mjs').Row, 'chainId' | 'venues'>} row @param {import('./model.mjs').Model} model @returns {ExchangeRow[]} */
export function exchangeRows({ chainId, venues }, { exchanges }) {
  const names = new Set([...venues.map(({ name }) => name), ...exchanges.keys(), ...UNREAD[chainId]]);
  return [...names].map((name) => ({ name, design: designOf(name), values: exchanges.get(name) ?? null }))
    .sort((a, b) => (b.values?.at(-1) ?? -1) - (a.values?.at(-1) ?? -1) || a.name.localeCompare(b.name));
}

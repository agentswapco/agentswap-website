/* The exchanges of one chain, from the Smart Router catalog and the measured pools together.
 * Exports: exchangeRows and the ExchangeRow type. Dependencies: model, venue designs. */
// @ts-check
import { designOf } from '../venues.mjs';

/** `values` is null for an exchange without a measured pool.
 * @typedef {{ name: string, design: import('../venues.mjs').Design, values: number[] | null }} ExchangeRow */

/** Largest first, then by name. @param {import('../tables.mjs').Row['venues']} venues @param {import('./model.mjs').Model} model @returns {ExchangeRow[]} */
export function exchangeRows(venues, { exchanges }) {
  const names = new Set([...venues.map(({ name }) => name), ...exchanges.keys()]);
  return [...names].map((name) => ({ name, design: designOf(name), values: exchanges.get(name) ?? null }))
    .sort((a, b) => (b.values?.at(-1) ?? -1) - (a.values?.at(-1) ?? -1) || a.name.localeCompare(b.name));
}

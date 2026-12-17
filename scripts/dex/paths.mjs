/* Addresses of the DEX pages of single tokens and exchanges, and links to them.
 * Exports: slugOf, tokenPaths, exchangePath, exchangeLink, EXCHANGE_NAMES. Dependencies: venues, page-shell. */
// @ts-check
import { escapeHtml } from '../page-shell.mjs';
import { publicNames } from './venues.mjs';

/** Lower-case letters and digits joined by hyphens; empty for a name without either. @param {string} text */
export const slugOf = (text) => text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Every exchange with a public name has a page; forks without one do not. */
export const EXCHANGE_NAMES = publicNames();

/** @param {string} name @returns {string | null} */
export const exchangePath = (name) => (EXCHANGE_NAMES.includes(name) ? `/dex/exchanges/${slugOf(name)}` : null);

/** A name, or names joined by "or", each linked to its page where it has one. @param {string} label */
export const exchangeLink = (label) => label.split(' or ').map((name) => {
  const path = exchangePath(name);
  return path ? `<a href="${path}">${escapeHtml(name)}</a>` : escapeHtml(name);
}).join(' or ');

/** The page of every token of a chain, by token address. Tickers that give the same slug, or the slug "index" that a static host
 * serves as the folder, add the start of the address; a ticker without letters or digits gets no page. @param {string} chain Chain slug @param {{ address: string, ticker: string }[]} tokens
 * @returns {Map<string, string>} */
export function tokenPaths(chain, tokens) {
  /** @type {Map<string, number>} */
  const uses = new Map();
  for (const { ticker } of tokens) uses.set(slugOf(ticker), (uses.get(slugOf(ticker)) ?? 0) + 1);
  return new Map(tokens.flatMap(({ address, ticker }) => {
    const slug = slugOf(ticker);
    if (!slug) return [];
    return [/** @type {[string, string]} */ ([address, `/dex/${chain}/${(uses.get(slug) ?? 0) > 1 || slug === 'index' ? `${slug}-${address.slice(2, 8).toLowerCase()}` : slug}`])];
  }));
}

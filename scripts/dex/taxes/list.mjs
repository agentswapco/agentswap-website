/* The Smart Router's daily file of token transfer taxes of each chain, as kept in data/dex-taxes: checks, loading, import.
 * Exports: checkTaxes, loadTaxes, importTaxes, SHOWN and the TaxRow and TaxList types. Dependencies: onchain/sources.
 * Only measurements a page may show are kept; estimates, records without evidence and failed transfers are only counted. */
// @ts-check
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { SOURCES } from '../onchain/sources.mjs';

/** How a rate was learned, for the rates a page shows: a simulated transfer, the token contract's own figure, or swaps on chain. */
export const SHOWN = /** @type {const} */ (['simulated', 'token_getter', 'observed_swap']);
const KNOWN = new Set([...SHOWN, 'fee_getter_estimate', 'transfer_reverted', 'unknown']);
/** `tax_bps` is the most that a pool received less than was sent to it, over the probed pools; `measured_at` is in unix seconds.
 * @typedef {{ token: string, symbol: string | null, tax_bps: number, evidence: typeof SHOWN[number], measured_at: number, applies_all_pools: boolean, taxed_pools: number, pools: number }} TaxRow */
/** `listed` counts every token of the Smart Router's file, shown or not. @typedef {{ chain_id: number, generated_at: number, listed: number, tokens: TaxRow[] }} TaxList */

const DATA = new URL('../../../data/dex-taxes/', import.meta.url);
const ADDRESS = /^0x[0-9a-f]{40}$/;
const MAX_TOKENS = 500_000;
/** November 2023: no file or measurement is older. */
const EARLIEST = 1_700_000_000;
const HOUR = 3600;
const SYMBOL = 64;

/** @param {unknown} value @returns {value is Record<string, any>} */
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** @param {unknown} value */
const isCount = (value) => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 1_000_000;

/** @param {Record<string, any>} row @param {number} time Time of the file @returns {TaxRow | null | undefined} The row, null for one not shown, undefined for a broken one. */
function rowOf(row, time) {
  if (!ADDRESS.test(row.token) || !Number.isInteger(row.tax_bps) || row.tax_bps < 0 || row.tax_bps > 10_000 || !KNOWN.has(row.evidence)) return undefined;
  if (!SHOWN.includes(row.evidence)) return null;
  const fits = (row.symbol === null || typeof row.symbol === 'string') && Number.isInteger(row.measured_at) && row.measured_at >= EARLIEST
    && row.measured_at <= time + HOUR && typeof row.applies_all_pools === 'boolean' && isCount(row.taxed_pools) && isCount(row.pools);
  if (!fits) return undefined;
  return { token: row.token, symbol: row.symbol === null ? null : row.symbol.slice(0, SYMBOL), tax_bps: row.tax_bps, evidence: row.evidence,
    measured_at: row.measured_at, applies_all_pools: row.applies_all_pools, taxed_pools: row.taxed_pools, pools: row.pools };
}

/** Checks a file of the Smart Router, or a saved one; any broken row rejects the file. @param {unknown} file @param {number} chainId
 * @returns {{ list: TaxList | null, problems: string[] }} */
export function checkTaxes(file, chainId) {
  if (!isObject(file) || file.chain_id !== chainId) return { list: null, problems: [`not a tax file of chain ${chainId}`] };
  const time = file.generated_at;
  if (!Number.isInteger(time) || time < EARLIEST) return { list: null, problems: ['the time of the file cannot be used'] };
  if (!Array.isArray(file.tokens) || file.tokens.length > MAX_TOKENS) return { list: null, problems: ['the tokens cannot be used'] };
  /** @type {TaxRow[]} */
  const kept = [];
  const seen = new Set();
  let broken = 0;
  for (const entry of file.tokens) {
    const row = isObject(entry) && !seen.has(entry.token) ? rowOf(entry, time) : undefined;
    if (isObject(entry)) seen.add(entry.token);
    if (row === undefined) broken += 1;
    else if (row) kept.push(row);
  }
  if (broken) return { list: null, problems: [`${broken} of ${file.tokens.length} tokens cannot be used`] };
  const listed = file.listed === undefined ? file.tokens.length : file.listed;
  if (!isCount(listed) || listed < kept.length) return { list: null, problems: ['the number of listed tokens cannot be used'] };
  kept.sort((a, b) => (a.token < b.token ? -1 : 1));
  return { list: { chain_id: chainId, generated_at: time, listed, tokens: kept }, problems: [] };
}

/** @param {string} slug @param {URL} root */
const pathOf = (slug, root) => new URL(`${slug}.json`, root);

/** The saved taxes of a chain, or null without them. A saved file that fails the checks stops the build.
 * @param {string} slug @param {number} chainId @param {URL} [root] @returns {Promise<TaxList | null>} */
export async function loadTaxes(slug, chainId, root = DATA) {
  let text;
  try {
    text = await readFile(pathOf(slug, root), 'utf8');
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') return null;
    throw error;
  }
  const { list, problems } = checkTaxes(JSON.parse(text), chainId);
  if (!list) throw new Error(`data/dex-taxes/${slug}.json: ${problems.join('; ')}`);
  return list;
}

/** One token per line keeps diffs small. @param {TaxList} list */
const format = ({ chain_id: chainId, generated_at: time, listed, tokens }) =>
  `{"chain_id":${chainId},"generated_at":${time},"listed":${listed},"tokens":[\n${tokens.map((row) => JSON.stringify(row)).join(',\n')}\n]}\n`;

/** Saves the files in `<dir>/<chain id>/token_taxes.json` that are newer than the saved ones and pass the checks.
 * @param {string} dir @param {URL} [root] @returns {Promise<string[]>} Problems; a file that is not newer is none. */
export async function importTaxes(dir, root = DATA) {
  /** @type {string[]} */
  const problems = [];
  await mkdir(root, { recursive: true });
  for (const { slug, chainId } of SOURCES) {
    const name = join(dir, String(chainId), 'token_taxes.json');
    let file;
    try {
      file = JSON.parse(await readFile(name, 'utf8'));
    } catch (error) {
      problems.push(`${slug}: ${name} cannot be read (${/** @type {Error} */ (error).message})`);
      continue;
    }
    const saved = await loadTaxes(slug, chainId, root).catch(() => null);
    if (saved && isObject(file) && Number.isInteger(file.generated_at) && file.generated_at <= saved.generated_at) {
      console.log(`${slug}: kept the taxes of ${new Date(saved.generated_at * 1000).toISOString()}`);
      continue;
    }
    const { list, problems: found } = checkTaxes(file, chainId);
    if (!list) {
      problems.push(`${slug} taxes: ${found.join('; ')}`);
      continue;
    }
    const target = pathOf(slug, root);
    const draft = new URL(`${target.href}.part`);
    await writeFile(draft, format(list));
    await rename(draft, target);
    console.log(`${slug}: ${list.tokens.length} of ${list.listed} taxes of ${new Date(list.generated_at * 1000).toISOString()}`);
  }
  return problems;
}

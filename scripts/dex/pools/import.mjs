/* Saves the Smart Router's daily lists of the largest pools in data/dex-pools and its token taxes in data/dex-taxes after
 * checking them; pages are built from there. Usage: node scripts/dex/pools/import.mjs <dir>, with <dir>/<chain id>/dex_snapshot.json
 * and token_taxes.json. Exit 1 when a file was not usable; the saved one of that chain stays. Dependencies: pools/list, taxes/list. */
// @ts-check
import { importTaxes } from '../taxes/list.mjs';
import { importLists } from './list.mjs';

const [dir] = process.argv.slice(2);
if (!dir) throw new Error('Usage: node scripts/dex/pools/import.mjs <dir>');
const problems = [...await importLists(dir), ...await importTaxes(dir)];
for (const problem of problems) console.error(problem);
process.exitCode = problems.length ? 1 : 0;

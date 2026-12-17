/* Saves the Smart Router's daily lists of the largest pools in data/dex-pools after checking them; pages are built from there.
 * Usage: node scripts/dex/pools/import.mjs <dir>, with <dir>/<chain id>/dex_snapshot.json. Exit 1 when a list was not usable;
 * the saved list of that chain stays. Dependencies: pools/list. */
// @ts-check
import { importLists } from './list.mjs';

const [dir] = process.argv.slice(2);
if (!dir) throw new Error('Usage: node scripts/dex/pools/import.mjs <dir>');
const problems = await importLists(dir);
for (const problem of problems) console.error(problem);
process.exitCode = problems.length ? 1 : 0;

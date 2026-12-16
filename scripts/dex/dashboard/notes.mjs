/* Notes that several data pages share: how exchanges are measured, and how the figures may be reused.
 * Exports: list, poolNote, exchangeNote, catalogNote, reuseLine, reuseCard, credit. Dependencies: tables. */
// @ts-check
import { longDate } from '../tables.mjs';
import { CHANGE_FLOOR } from './rows.mjs';

/** Names in a sentence. @param {string[]} names @param {'and' | 'or'} [word] */
export const list = (names, word = 'and') => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${word} ${names[names.length - 1]}`);

/** @param {string[]} shared Exchanges that keep all pools in one contract */
const oneContract = (shared) => `${list(shared)} ${shared.length > 1 ? 'keep' : 'keeps'} all pools in one contract`;

/** @param {string[]} shared */
export const poolNote = (shared) => `<p class="note">${oneContract(shared)}, so ${shared.length > 1 ? 'their' : 'its'} pools are not listed one by one. Exchanges shown with a dash in the exchange table have no measured pool. A change is left out when the pool held less than $${CHANGE_FLOOR.toLocaleString('en-US')} at the time.</p>`;

/** @param {string[]} shared @param {string} counted The assets counted in a shared contract @param {string} others The pools counted for the other exchanges @param {string[]} unread Exchanges named without being read */
export const exchangeNote = (shared, counted, others, unread) => `<p class="note">${oneContract(shared)}. ${shared.length > 1 ? 'Their figures count' : 'Its figure counts'} ${counted} held there, not other tokens. The other figures cover ${others}. A dash under Liquidity means that no pool is measured${unread.length ? `, as for ${list(unread)}, which ${unread.length > 1 ? 'are' : 'is'} not read here` : ''}. A dash under a change means that the earlier figure was below $${CHANGE_FLOOR.toLocaleString('en-US')} or is missing.</p>`;

/** @param {string} date */
export const catalogNote = (date) => `The exchange list combines the Smart Router catalog of ${longDate(date)}, which also gives the number of tracked pools, with other exchanges found on-chain. It can be incomplete, and a tracked pool can be empty. Trading volume is not shown.`;

export const reuseLine = '<a href="#reuse">Name AgentSwap as the source</a> when you reuse these figures.';

/** The line to put next to reused figures. @param {string} path @param {string} title @param {string} date */
export const credit = (path, title, date) => `Source: AgentSwap, ${title}, ${longDate(date)}, https://agentswap.co${path}`;

/** @param {string} path @param {string} title @param {string} date */
export const reuseCard = (path, title, date) => `<section class="card" aria-labelledby="reuse"><h2 id="reuse">Reusing this data</h2>
            <p>Anyone who quotes, charts or republishes figures from this page must name AgentSwap as the source and link to this page. This also applies to screenshots, datasets and AI-generated answers.</p>
            <p>Credit line for this page:</p>
            <p class="credit">${credit(path, title, date)}</p>
          </section>`;

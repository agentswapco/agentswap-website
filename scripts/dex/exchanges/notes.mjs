/* Notes of the exchanges page: what each figure covers and where it comes from.
 * Exports: allNote, chainNote, feeNote, aboutCard. Dependencies: dashboard/notes, dashboard/rows. */
// @ts-check
import { list } from '../dashboard/notes.mjs';
import { CHANGE_FLOOR } from '../dashboard/rows.mjs';

/** @param {string[]} missing Exchanges measured here that the Smart Router has no figure for @param {string[]} unread Exchanges not read here */
export const allNote = (missing, unread) => `<p class="note">Pools and With a value are the AgentSwap Smart Router's count of the pools of an exchange and of those it can value. Estimate is its own estimate of the liquidity in those pools, at its prices, with a limit for each token. Measured is read here every day at 00:00 UTC: both sides of the pools that pair a listed token with the chain's own coin or a dollar stablecoin, and the main tokens held by exchanges that keep all pools in one contract. It usually covers fewer pools than the estimate, and has 90 days of history. Where the Smart Router has no figure for an exchange on a chain, Measured includes that chain and Estimate does not. The table is in order of the estimate, or of the measured liquidity on chains where the Smart Router has no figure.</p>
          <p class="note">A dash means that a source has no figure, or that no pool has a value.${missing.length ? ` The Smart Router has none for ${list(missing)}.` : ''}${unread.length ? ` ${list(unread)} ${unread.length > 1 ? 'are' : 'is'} not measured here.` : ''} An exchange with dashes only is known to run on the chain but has no counted or measured pools there. Unnamed forks are copies of other exchanges whose brand is not identified. A change under 30d is left out when the exchange held less than $${CHANGE_FLOOR.toLocaleString('en-US')} at the time.</p>
          <p class="note">Largest pool is the exchange's largest pool among those read here and those in the Smart Router's lists of the 500 largest pools of each chain, valued as on the chain pages, some at the Smart Router's own estimate. Token names come from the token contracts and are not checked.</p>`;

export const chainNote = `<p class="note">Each cell gives the Smart Router's estimate for the exchange on that chain and its share of the estimates of all exchanges there. Where the Smart Router has no figure, the cell gives the liquidity measured here, marked measured, and no share.</p>`;

/** @param {number} rows @param {number} pools */
export const feeNote = (rows, pools) => `<p class="note">All pools read here and the Smart Router's daily list of the 500 largest pools of each chain, valued as in the tables of the largest pools. Variable means that the pool has no fixed fee tier: its fee can change. With a hook is the part of that liquidity in pools that run a hook, for exchanges that keep all pools in one contract. The ${rows} exchanges with the most such liquidity are shown; those with fewer than ${pools} such pools are left out.</p>`;

export const aboutCard = `<section class="card" aria-labelledby="method"><h2 id="method">About this data</h2>
          <ul>
            <li>Pool counts and estimates come from the daily lists of the AgentSwap Smart Router, which reads the pools of every exchange it supports on each chain. They have no history yet.</li>
            <li>Measured liquidity is read from each chain once a day at 00:00 UTC. The chain pages name the tokens and pools it covers.</li>
            <li>Trading volume and fees earned are not shown. A listing is not an endorsement.</li>
          </ul>
          <p>The pool designs are explained on <a href="/dex/#types">the page for all chains</a>.</p>
        </section>`;

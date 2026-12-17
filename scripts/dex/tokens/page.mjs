/* The page of one token on one chain: price, pool liquidity by exchange, holdings of shared contracts and its pools.
 * Exports: tokenPage, indexed, plain. Dependencies: data, dashboard/, page-shell, paths, pools/merge, tables, js/dex format. */
// @ts-check
import { compact, percent, price as priceText, usd } from '../../../js/dex/format.js';
import { escapeHtml, renderPage } from '../../page-shell.mjs';
import { chartCard, delta, tiles } from '../dashboard/cards.mjs';
import { list, reuseCard, reuseLine } from '../dashboard/notes.mjs';
import { chartData, dataset, ranges } from '../dashboard/page.mjs';
import { CHANGE_FLOOR, dataTable, latest, moves, pairCell, pairText, trendCell } from '../dashboard/rows.mjs';
import { COUNTED_POOL } from '../dashboard/series.mjs';
import { exchangeLink, slugOf } from '../paths.mjs';
import { shortId } from '../pools/merge.mjs';
import { longDate } from '../tables.mjs';

/** @typedef {import('./data.mjs').TokenDetail} TokenDetail */
/** @typedef {import('../chains.mjs').Chain} Chain */
/** @typedef {import('../onchain/sources.mjs').Source} Source */
/** @typedef {import('../../../js/dex/chart.js').Chart} Chart */
/** `others` are the pages of tokens with the same ticker on other chains.
 * `tax` is the fact of a measured transfer tax, null without a measurement.
 * @typedef {{ chain: Chain, source: Source, detail: TokenDetail, days: string[], others: { chain: Chain, path: string }[], tax?: string | null }} TokenInput */

const POOLS_SHOWN = 100;

/** A page without a price reading for the token on the last day has little to show, so search engines are asked to leave it out.
 * @param {TokenDetail} detail */
export const indexed = ({ price, fresh }) => fresh && latest(price) > 0;

/** Text for structured data and chart data, which must not hold markup. @param {string} text */
export const plain = (text) => text.replace(/[<>]/g, '');

/** @param {Chart} chart @param {number} days */
const sumOf = ({ series }, days) => Array.from({ length: days }, (_, day) => series.reduce((total, { values }) => total + values[day], 0));
/** @param {number[]} values @param {number} start */
const from = (values, start) => values.slice(start);
/** @param {Map<string, number[]>} held @param {number} days */
const heldTotal = (held, days) => Array.from({ length: days }, (_, day) => [...held.values()].reduce((total, values) => total + values[day], 0));

/** Tiles cover the same days as the charts. @param {TokenInput} input @param {{ liquidity: number[], held: number[] }} totals @param {boolean} stock @param {number} start */
function topTiles({ detail }, { liquidity, held }, stock, start) {
  const { price: prices, supply } = detail;
  const price = from(prices, start);
  const items = [
    { label: 'Price', value: indexed(detail) ? priceText(latest(price)) : '–', values: price, floor: indexed(detail) ? 0 : Number.POSITIVE_INFINITY },
    { label: 'Pool liquidity', value: usd(latest(liquidity)), values: from(liquidity, start), floor: CHANGE_FLOOR },
  ];
  if (latest(held) > 0) items.push({ label: 'Held by shared contracts', value: usd(latest(held)), values: from(held, start), floor: CHANGE_FLOOR });
  if (stock && indexed(detail)) {
    const value = supply.map((amount, day) => amount * prices[day]);
    items.push({ label: 'Value on chain', value: usd(latest(value)), values: from(value, start), floor: CHANGE_FLOOR });
  }
  return tiles(items).replace('class="tiles"', 'class="tiles fit"');
}

/** @param {TokenInput} input @param {number} counted */
function facts({ chain, detail: { address, name, supply, pools }, tax }, counted) {
  const largest = pools[0];
  const items = [
    ['Chain', `<a href="/dex/${chain.slug}">${chain.name}</a>`], ['Contract', `<span title="Start and end of the address">${shortId(address)}</span>`],
    ['Name in contract', escapeHtml(name)], ['Supply', compact(latest(supply))], ['Pools from $' + COUNTED_POOL, String(counted)],
    ['Largest pool', largest ? `${pairText(largest)}, ${exchangeLink(largest.exchange)}` : '–'], ...(tax ? [['Transfer tax', tax]] : []),
  ];
  return `<dl class="facts fit">${items.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

/** @param {TokenDetail} detail @param {number} total */
function poolTable({ pools }, total) {
  const head = [{ text: 'Pair' }, { text: 'Exchange', left: true }, { text: 'Fee' }, { text: 'Liquidity' }, { text: 'Share' },
    { text: '7d' }, { text: '30d' }, { text: '90-day liquidity', plain: true }];
  const rows = pools.filter(({ value }) => latest(value) >= COUNTED_POOL).slice(0, POOLS_SHOWN).map((pool) => [
    pairCell(pool), { html: exchangeLink(pool.exchange) },
    { html: pool.fee, sort: Number.parseFloat(pool.fee) || 0 }, { html: usd(latest(pool.value)), sort: latest(pool.value) },
    { html: percent(latest(pool.value) / total), sort: latest(pool.value) }, ...moves(pool.value), trendCell(pool.value),
  ]);
  return rows.length ? dataTable('pools', head, rows, 'pools') : '';
}

/** @param {string} ticker @param {TokenInput['others']} others */
const elsewhere = (ticker, others) => (others.length ? `<p class="note">Tokens named ${escapeHtml(ticker)} on other chains: ${others.map(({ chain, path }) => `<a href="${path}">${chain.name}</a>`).join(', ')}. Each is a separate contract with its own price.</p>` : '');

/** @param {Map<string, number[]>} held */
function heldTable(held) {
  const rows = [...held].filter(([, values]) => latest(values) > 0).sort((a, b) => latest(b[1]) - latest(a[1])).map(([exchange, values]) =>
    `<tr><th scope="row">${exchangeLink(exchange)}</th><td>${usd(latest(values))}</td><td>${delta(values, 30, CHANGE_FLOOR)}</td></tr>`);
  return rows.length ? `<table class="mini"><thead><tr><th scope="col">Exchange</th><th scope="col">Held</th><th scope="col">30d</th></tr></thead><tbody>${rows.join('')}</tbody></table>` : '';
}

/** @param {TokenInput} input @param {boolean} stock @param {number} shown @param {number} counted Pools holding at least COUNTED_POOL */
function readingCard({ chain, source, detail: { ticker, address, dollar } }, stock, shown, counted) {
  const priced = dollar ? `${escapeHtml(ticker)} counts as one dollar on these pages.`
    : `The price comes from the pool with the most ${source.native} or stablecoins on its other side, among constant-product pools and concentrated pools with liquidity at the current price, once that side holds at least $1,000.${stock ? ' It can differ from the stock market price.' : ''}`;
  const items = [
    `Balances, supplies and pool rates are read from ${chain.name} once a day at 00:00 UTC. ${priced}`,
    `Pool liquidity counts both sides of the measured pools that hold ${escapeHtml(ticker)}: pools that pair a listed token with ${list([source.wrapped.ticker, ...source.dollars.map(({ ticker: coin }) => coin)], 'or')}. Exchanges that keep all pools in one contract are counted apart, as held by shared contracts.`,
    `${shown < counted ? `The table lists the ${shown} largest of the ${counted} measured pools that hold at least $${COUNTED_POOL}. ` : ''}A change is left out when the pool held less than $${CHANGE_FLOOR.toLocaleString('en-US')} at the time.`,
    `This page covers one contract on ${chain.name}, ${shortId(address)}. A token with the same ticker on another chain, or the coin of another blockchain, is a different asset with its own price. The name and ticker come from the token contract and are not checked.`,
    `A listing is not an endorsement.${stock ? " Stock tokens may not be available where you live, so check the issuer's terms." : ''}`,
  ];
  return `<section class="card" aria-labelledby="reading"><h2 id="reading">How to read these numbers</h2><ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul></section>`;
}

/** @param {TokenInput} input */
export function tokenPage(input) {
  const { chain, source, detail, days, others } = input;
  const { ticker, address, path, price, liquidity, held, pools } = detail;
  const stock = Boolean(source.stockReference) && address !== source.wrapped.address && !detail.dollar;
  const date = days[days.length - 1];
  const totals = { liquidity: sumOf(liquidity, days.length), held: heldTotal(held, days.length) };
  const start = Math.max(0, Math.min(...[price, totals.liquidity].map((values) => values.findIndex((value) => value > 0)).filter((index) => index >= 0), days.length - 1));
  const counted = pools.filter(({ value }) => latest(value) >= COUNTED_POOL).length;
  const shown = Math.min(POOLS_SHOWN, counted);
  const name = plain(ticker);
  const clash = !path.endsWith(`/${slugOf(ticker)}`);
  const marked = clash ? ` (${shortId(address)})` : '';
  const heading = `${name} Price and Liquidity on ${chain.name}${marked}`;
  /** @type {Record<string, Chart>} */
  const charts = { price: { title: `${name} price`, mode: 'line', format: 'price', series: [{ name: `${name} price`, color: 'c1', values: from(price, start) }] } };
  if (pools.length) charts.liquidity = { ...liquidity, series: liquidity.series.map((series) => ({ ...series, values: from(series.values, start) })) };
  const window = days.slice(start);
  const plotted = window.length > 1 && latest(totals.liquidity) + latest(price) > 0;
  const now = indexed(detail) ? `${priceText(latest(price))} on ${longDate(date)}` : `no price on ${longDate(date)}`;
  const description = `${name}${stock ? ' stock token' : ''} on ${chain.name}${marked}: ${now}, ${usd(latest(totals.liquidity))} in ${counted} measured pools${plotted ? `, and ${window.length} days of price and pool liquidity from on-chain data` : ''}.`;
  const body = `        <p class="lead">${escapeHtml(ticker)} is ${stock ? 'a stock token' : 'a token'} on <a href="/dex/${chain.slug}">${chain.name}</a>. This page shows its price from on-chain pools, where its liquidity sits and the pools that hold it.</p>
        <p class="asof">On-chain data from ${longDate(date)}, 00:00 UTC. Changes next to the figures cover 30 days. ${reuseLine}</p>
        ${facts(input, counted)}
        ${topTiles(input, totals, stock, start)}
        ${plotted ? `<div class="section-head"><h2 id="trends">Price and liquidity</h2>${ranges()}</div>
          <div class="cards">
          ${latest(price) > 0 ? chartCard('price', window, charts.price, `From the pool that sets the price each day. A day without a deep enough pool shows the last price for up to a week, then zero.`) : ''}
          ${charts.liquidity ? chartCard('liquidity', window, charts.liquidity, 'Both sides of the measured pools that hold the token, grouped by exchange.') : ''}
          </div>` : ''}
        <section class="wide" aria-labelledby="token-pools">
          <div class="section-head"><h2 id="token-pools">Pools with ${escapeHtml(ticker)}</h2></div>
          ${poolTable(detail, latest(totals.liquidity)) || `<p class="note">No measured pool held $${COUNTED_POOL} or more of ${escapeHtml(ticker)} on ${longDate(date)}.</p>`}
          ${elsewhere(ticker, others)}
        </section>
        <div class="cards">
          <div class="stack">
          ${heldTable(held) ? `<section class="card" aria-labelledby="held"><h2 id="held">Held by shared contracts</h2>${heldTable(held)}<p class="note">These exchanges keep all pools in one contract. The figure is the part of ${escapeHtml(ticker)} that contract holds, not split by pool.</p></section>` : ''}
          ${readingCard(input, stock, shown, counted)}
          </div>
          ${reuseCard(path, heading, date)}
        </div>
        ${plotted ? chartData(window, charts) : ''}`;
  return renderPage({
    path, heading, body, description, crumb: `<a href="/dex/">dex</a>/<a href="/dex/${chain.slug}">${chain.slug}</a>/${path.split('/').at(-1)}`,
    title: `${name}${stock ? ' Stock Token' : ''} Price on ${chain.name}${marked}: DEX Pools and Liquidity | AgentSwap`,
    summary: `Generated by scripts/dex/tokens/page.mjs from data/dex: ${name} on ${chain.name}.`,
    layout: 'dashboard', styles: ['/css/dex.css'], scripts: ['/js/dex/page.js'], noindex: !indexed(detail),
    jsonLd: dataset(path, heading, `${name} price and DEX liquidity on ${chain.name}`, description, date),
  });
}

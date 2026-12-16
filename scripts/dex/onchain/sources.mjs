/* The chains whose on-chain state is saved daily, and the shape of their settings.
 * Exports: SOURCES and the Asset, Factory, Vault and Source types. Dependencies: chains/. */
// @ts-check
import { arbitrum } from './chains/arbitrum.mjs';
import { base } from './chains/base.mjs';
import { bnbSmartChain } from './chains/bnb-smart-chain.mjs';
import { ethereum } from './chains/ethereum.mjs';
import { robinhoodChain } from './chains/robinhood-chain.mjs';

/** `pegged` marks a listed token that aims to be worth one dollar; its price still comes from its pools.
 * @typedef {{ ticker: string, address: string, decimals: number, name?: string, pegged?: boolean }} Asset */
/** How a factory is asked for pools. `params` are fee tiers (v3), tick spacings (slipstream), the stable flag
 * (solidly); others take none. A solidly-split exchange has one factory per flag; a numbered
 * one lists its pools by number, not by pair. `fee` is a fixed percentage.
 * @typedef {'v3' | 'slipstream' | 'algebra' | 'v2' | 'solidly' | 'solidly-pair' | 'solidly-split' | 'bins' | 'maverick' | 'curve' | 'numbered'} Kind */
/** @typedef {{ exchange: string, kind: Kind, address: string, params: number[], fee?: number, variableFee?: boolean }} Factory */
/** An exchange that keeps the tokens of all its pools in one contract. @typedef {{ exchange: string, address: string }} Vault */
/** `current` endpoints answer for the latest state, `archive` endpoints also for past blocks. Pools pair a token with the
 * wrapped native token or a dollar stablecoin. With `stockReference` the token list is found on-chain instead.
 * @typedef {{ chainId: number, slug: string, current: string[], archive: string[], native: string, wrapped: Asset,
 *   dollars: Asset[], stockReference?: string, tokens: Asset[], vaults: Vault[], factories: Factory[] }} Source */

/** @type {Source[]} */
export const SOURCES = [robinhoodChain, base, ethereum, bnbSmartChain, arbitrum];

/* Public names and pool designs for the exchange ids returned by the Smart Router catalog.
 * Exports: DESIGNS, UNREAD, designOf, publicNames, describeVenues, venueName, venueNames. Dependencies: none; an unknown id stops the snapshot. */
// @ts-check

export const DESIGNS = {
  product: 'Constant product',
  mixed: 'Constant product and stable',
  concentrated: 'Concentrated liquidity',
  singleton: 'Concentrated liquidity, one shared contract with hooks',
  bins: 'Liquidity bins',
  weighted: 'Weighted and stable pools',
  curve: 'StableSwap and CryptoSwap',
  oracle: 'Oracle-priced',
  pmm: 'Proactive market maker',
};

/** @typedef {keyof typeof DESIGNS} Design */

/** @type {Record<string, [name: string, design: Design]>} */
const VENUES = {
  UniswapV2: ['Uniswap V2', 'product'], UniswapV3: ['Uniswap V3', 'concentrated'], UniswapV4: ['Uniswap V4', 'singleton'],
  SushiswapV2: ['SushiSwap V2', 'product'], SushiswapV3: ['SushiSwap V3', 'concentrated'],
  PancakeswapV2: ['PancakeSwap V2', 'product'], PancakeswapV3: ['PancakeSwap V3', 'concentrated'],
  PancakeswapInfinityCL: ['PancakeSwap Infinity CL', 'singleton'],
  Balancer: ['Balancer', 'weighted'], Curve: ['Curve', 'curve'], CurveTricrypto: ['Curve', 'curve'], CurveTwoCrypto: ['Curve', 'curve'],
  MaverickV2: ['Maverick V2', 'bins'], TraderJoeLB: ['LFJ Liquidity Book', 'bins'],
  AeroCL: ['Aero CL', 'concentrated'], AeroV2: ['Aero V2', 'mixed'],
  AerodromeSlipstream: ['Aerodrome Slipstream', 'concentrated'], AerodromeV2: ['Aerodrome V2', 'mixed'],
  ShibaSwapV1: ['ShibaSwap V1', 'product'], CroDefiSwap: ['Crypto.com DeFi Swap', 'product'],
  ListaV3: ['Lista V3', 'concentrated'], TopazSlipstream: ['Topaz Slipstream', 'concentrated'],
  SheepDexV3: ['SheepDex V3', 'concentrated'], ThenaAlgebra: ['THENA (Algebra)', 'concentrated'],
  BiswapV2: ['Biswap V2', 'product'], NomiswapV2: ['Nomiswap V2', 'product'], FstswapV2: ['FstSwap V2', 'product'],
  DefinixV2: ['Definix V2', 'product'], DinosaurEggsV2: ['Dinosaur Eggs V2', 'product'], ApeSwapV2: ['ApeSwap V2', 'product'],
  BabySwapV2: ['BabySwap V2', 'product'], MdexV2: ['MDEX V2', 'product'], SquadSwapV2: ['SquadSwap V2', 'product'],
  GigaV3: ['SushiSwap V3', 'concentrated'], GigaDexCl: ['Giga DEX CL', 'concentrated'], UpV2: ['up V2', 'mixed'],
  RobinhoodSlipstream: ['CurrentX', 'concentrated'], SwapHoodV3: ['SwapHood V3', 'concentrated'],
  RobinSwapV3: ['RobinSwap V3', 'concentrated'], SheriffAlgebra: ['Sheriff (Algebra)', 'concentrated'],
  AeonAlgebra: ['AEON (Algebra)', 'concentrated'], RamsesV3: ['Ramses V3', 'concentrated'], RamsesCL: ['Ramses CL', 'concentrated'],
  ElfomoFi: ['ElfomoFi', 'oracle'], MantaProp: ['MantaAMM', 'oracle'], TesseraProp: ['Tessera', 'oracle'],
  WasabiPropSwap: ['Wasabi PropSwap', 'oracle'], WOOFi: ['WOOFi', 'oracle'],
  BaseSwapV2: ['BaseSwap V2', 'product'], BaseSwapV3: ['BaseSwap V3', 'concentrated'],
  AlienBaseV2: ['Alien Base V2', 'product'], AlienBaseV3: ['Alien Base V3', 'concentrated'],
  RocketSwapV2: ['RocketSwap V2', 'product'], DackieSwapV3: ['DackieSwap V3', 'concentrated'],
  SwapBasedV2: ['SwapBased V2', 'product'], SwapBasedV3: ['SwapBased V3', 'concentrated'],
  QuickSwapV4: ['QuickSwap V4 (Algebra)', 'concentrated'], HydrexIntegral: ['Hydrex (Algebra)', 'concentrated'],
  SolidlyV3: ['Solidly V3', 'concentrated'], SynthSwapV2: ['SynthSwap V2', 'product'], SharkSwapV2: ['SharkSwap V2', 'product'],
  KinetixV2: ['Kinetix V2', 'product'], ScaleV2: ['Scale V2', 'mixed'],
  Camelot: ['Camelot V3', 'concentrated'], CamelotV4: ['Camelot V4 (Algebra)', 'concentrated'], CamelotV2: ['Camelot V2', 'mixed'],
  ChronosV2: ['Chronos V2', 'mixed'], Zyberswap: ['Zyberswap V3 (Algebra)', 'concentrated'], DeltaSwap: ['DeltaSwap V2', 'product'],
  DODO: ['DODO', 'pmm'], Ambient: ['Ambient', 'concentrated'], FluidDex: ['Fluid', 'concentrated'],
};

/** Exchanges that are measured or known to run on a chain but have no id in the catalog.
 * @type {[name: string, design: Design][]} */
const UNLISTED = [['Metric', 'oracle'], ['Fluid', 'concentrated'], ['Ekubo', 'concentrated']];

/** Exchanges of `UNLISTED` whose pools are not read, by chain. @type {Record<number, string[]>} */
export const UNREAD = { 1: ['Fluid', 'Ekubo'], 56: [], 4663: [], 8453: ['Fluid'], 42161: ['Fluid'] };

/** One id can stand for another exchange, or for several, on a given chain.
 * @type {Record<number, Record<string, [name: string, design: Design][]>>} */
const CHAIN_VENUES = {
  4663: { AerodromeSlipstream: [['up V3', 'concentrated']] },
  8453: { AerodromeSlipstream: [['Aerodrome Slipstream', 'concentrated'], ['WindSwap V3', 'concentrated']] },
};

/** Pool design behind a public name. @param {string} name @returns {Design} */
export function designOf(name) {
  const venue = [...Object.values(VENUES), ...UNLISTED, ...Object.values(CHAIN_VENUES).flatMap((ids) => Object.values(ids).flat())].find(([known]) => known === name);
  if (!venue) throw new Error(`No pool design for ${name}`);
  return venue[1];
}

/** Every public name, in alphabetical order. @returns {string[]} */
export const publicNames = () => [...new Set([...Object.values(VENUES), ...UNLISTED, ...Object.values(CHAIN_VENUES).flatMap((ids) => Object.values(ids).flat())]
  .map(([name]) => name))].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));

/** Forks whose brand is not identified; they are counted, not named. */
const UNNAMED = new Set(['BscV2Clone', 'BscV2Dd538e', 'UniV3ForkBase']);

/** The public names an id can stand for on a chain: several where forks share it, an unknown id itself.
 * @param {number} chainId @param {string} id @returns {string[]} */
export function venueNames(chainId, id) {
  if (UNNAMED.has(id)) return ['Unnamed fork'];
  const venues = CHAIN_VENUES[chainId]?.[id] ?? (VENUES[id] && [VENUES[id]]);
  return venues ? venues.map(([name]) => name) : [id];
}

/** The public name of the exchange of one pool. @param {number} chainId @param {string} id */
export const venueName = (chainId, id) => venueNames(chainId, id).join(' or ');

/** Deduplicates catalog ids into named exchanges, in alphabetical order.
 * @param {number} chainId @param {string[]} ids @returns {{ venues: { name: string, design: Design }[], unnamedForks: number }} */
export function describeVenues(chainId, ids) {
  /** @type {Map<string, Design>} */
  const found = new Map();
  let unnamedForks = 0;
  for (const id of ids) {
    if (UNNAMED.has(id)) {
      unnamedForks += 1;
      continue;
    }
    const venues = CHAIN_VENUES[chainId]?.[id] ?? (VENUES[id] && [VENUES[id]]);
    if (!venues) throw new Error(`Unknown exchange id ${id}: add its public name to venues.mjs`);
    for (const [name, design] of venues) found.set(name, design);
  }
  const venues = [...found].map(([name, design]) => ({ name, design }));
  venues.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  return { venues, unnamedForks };
}

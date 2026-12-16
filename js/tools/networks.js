/* Networks in the gas fee calculator, with public RPC endpoints that accept browser reads.
 * Exports: NETWORKS and the Network type. Dependencies: none. */
// @ts-check

/** @typedef {{ id: number, name: string, symbol: string, rpcs: string[], fixedUsd?: number, note: string }} Network */

const ROLLUP_DATA_FEE = 'This network adds a small data fee on top of this amount.';
const DATA_IN_GAS = 'This network charges data costs as extra gas units, so real usage is slightly higher than the typical figure.';

/** @type {Network[]} */
export const NETWORKS = [
  { id: 1, name: 'Ethereum', symbol: 'ETH', rpcs: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'], note: '' },
  { id: 8453, name: 'Base', symbol: 'ETH', rpcs: ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'], note: ROLLUP_DATA_FEE },
  { id: 42161, name: 'Arbitrum One', symbol: 'ETH', rpcs: ['https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com'], note: DATA_IN_GAS },
  { id: 10, name: 'Optimism', symbol: 'ETH', rpcs: ['https://mainnet.optimism.io', 'https://optimism-rpc.publicnode.com'], note: ROLLUP_DATA_FEE },
  { id: 4663, name: 'Robinhood Chain', symbol: 'ETH', rpcs: ['https://rpc.mainnet.chain.robinhood.com', 'https://robinhood-rpc.publicnode.com'], note: DATA_IN_GAS },
  { id: 56, name: 'BNB Smart Chain', symbol: 'BNB', rpcs: ['https://bsc-dataseed.binance.org', 'https://bsc-rpc.publicnode.com'], note: '' },
  { id: 137, name: 'Polygon', symbol: 'POL', rpcs: ['https://polygon.drpc.org', 'https://polygon-bor-rpc.publicnode.com'], note: '' },
  { id: 43114, name: 'Avalanche', symbol: 'AVAX', rpcs: ['https://api.avax.network/ext/bc/C/rpc', 'https://avalanche-c-chain-rpc.publicnode.com'], note: '' },
  { id: 5042, name: 'Arc', symbol: 'USDC', rpcs: ['https://rpc.mainnet.arc.io', 'https://rpc.blockdaemon.mainnet.arc.io'], fixedUsd: 1, note: 'Arc charges gas in USDC, counted here at one dollar.' },
];

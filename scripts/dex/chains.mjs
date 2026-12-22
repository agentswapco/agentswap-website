/* Network facts and reader notes for the DEX pages, in display order.
 * Exports: CHAINS. Dependencies: none; counts come from the snapshot, not from here. */
// @ts-check

/** @typedef {{ id: number, slug: string, name: string, gas: string, explorer: string, rpc: string,
 *   intro: string, notes: string[], agents: boolean }} Chain */

/** @type {Chain[]} */
export const CHAINS = [
  {
    id: 4663, slug: 'robinhood-chain', name: 'Robinhood Chain', gas: 'ETH', agents: true,
    explorer: 'https://robinhoodchain.blockscout.com', rpc: 'https://rpc.mainnet.chain.robinhood.com',
    intro: 'Robinhood Chain is an Ethereum layer 2 that uses ETH for gas. Wallets that support custom EVM networks can connect to it and trade on its decentralized exchanges.',
    notes: [
      'New to this chain? <a href="/guides/robinhood-chain">How to trade on Robinhood Chain</a> covers the network settings, bridges and a first swap.',
      'The main tokens to trade against are WETH and USDG, a dollar stablecoin.',
      'Check the token address before buying. Dozens of tokens use the symbol USDG on this chain, and only one of them is the stablecoin.',
      'Keep some ETH on Robinhood Chain for gas. ETH held on Ethereum or Base cannot pay for transactions here.',
    ],
  },
  {
    id: 8453, slug: 'base', name: 'Base', gas: 'ETH', agents: true,
    explorer: 'https://basescan.org', rpc: 'https://mainnet.base.org',
    intro: 'Base is an Ethereum layer 2 that uses ETH for gas. Its exchanges range from Uniswap and Aerodrome to oracle-priced pools that quote from an outside price feed.',
    notes: [
      'Two USDC tokens trade on Base: USDC, issued natively by Circle, and USDbC, the older bridged version. They are different contracts.',
      'Anyone can open a pool, so a high pool count includes many tokens with almost no liquidity.',
      'A total fee on Base includes a small data fee on top of the gas price.',
    ],
  },
  {
    id: 1, slug: 'ethereum', name: 'Ethereum', gas: 'ETH', agents: false,
    explorer: 'https://etherscan.io', rpc: 'https://ethereum-rpc.publicnode.com',
    intro: 'Ethereum mainnet is where Uniswap, SushiSwap and Balancer started. Unlike on Base or Robinhood Chain, most pools tracked here use the constant-product design of Uniswap V2.',
    notes: [
      'Gas is paid in ETH, and a route through several pools costs more gas than a direct swap. On a small trade the fee can outweigh a better price.',
      'Old pools stay on-chain after traders leave. Check liquidity, not only whether a pool exists.',
    ],
  },
  {
    id: 56, slug: 'bnb-smart-chain', name: 'BNB Smart Chain', gas: 'BNB', agents: true,
    explorer: 'https://bscscan.com', rpc: 'https://bsc-rpc.publicnode.com',
    intro: 'BNB Smart Chain uses BNB for gas. PancakeSwap runs V2, V3 and Infinity pools here, next to a long list of Uniswap V2 forks.',
    notes: [
      'USDT and USDC on BNB Smart Chain use 18 decimals, not the 6 used on Ethereum. This matters when an amount is entered in raw units.',
      'Some tokens charge a fee on every transfer, so the amount received can be lower than the quoted price suggests.',
    ],
  },
  {
    id: 42161, slug: 'arbitrum', name: 'Arbitrum One', gas: 'ETH', agents: true,
    explorer: 'https://arbiscan.io', rpc: 'https://arb1.arbitrum.io/rpc',
    intro: 'Arbitrum One is an Ethereum layer 2 that uses ETH for gas. Its exchanges include Uniswap, Camelot, Curve, Balancer and the bin-based Liquidity Book.',
    notes: [
      'Two USDC tokens trade on Arbitrum: USDC, issued natively by Circle, and USDC.e, the bridged version. Some wallets show both as USDC, so compare the addresses.',
      'Data costs are charged as extra gas units, so a plain transfer uses slightly more than 21,000 gas.',
    ],
  },
];

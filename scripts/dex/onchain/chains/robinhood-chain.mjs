/* Contracts read for the Robinhood Chain page: quote tokens, pool factories and single-contract exchanges.
 * Exports: robinhoodChain. Dependencies: none; search.mjs checks that each factory has code. */
// @ts-check

/** @type {import('../sources.mjs').Source} */
export const robinhoodChain = {
  chainId: 4663,
  slug: 'robinhood-chain',
  current: ['https://rpc.mainnet.chain.robinhood.com'],
  archive: ['https://robinhood.drpc.org'],
  native: 'ETH',
  wrapped: { ticker: 'WETH', address: '0x0bd7d308f8e1639fab988df18a8011f41eacad73', decimals: 18, name: 'WETH' },
  dollars: [
    { ticker: 'USDG', address: '0x5fc5360d0400a0fd4f2af552add042d716f1d168', decimals: 6, name: 'Global Dollar' },
  ],
  stockReference: '0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec',
  tokens: [],
  vaults: [
    { exchange: 'Uniswap V4', address: '0x8366a39cc670b4001a1121b8f6a443a643e40951' },
  ],
  factories: [
    { exchange: 'Ramses V3', kind: 'slipstream', address: '0xe0c4ceb92d08ca985bb70fe0a22feb121a9854a8', params: [1, 5, 10, 50, 60, 100, 200, 2000] },
    { exchange: 'Aero CL', kind: 'slipstream', address: '0xc63d7338c178e805c544b8f897066bd3bbcbe136', params: [1, 10, 50, 100, 150, 200, 250] },
    { exchange: 'Uniswap V2', kind: 'v2', address: '0x8bceaa40b9acdfaedf85adf4ff01f5ad6517937f', params: [0], fee: 0.3 },
    { exchange: 'Uniswap V3', kind: 'v3', address: '0x1f7d7550b1b028f7571e69a784071f0205fd2efa', params: [100, 500, 3000, 10000] },
    { exchange: 'up V3', kind: 'slipstream', address: '0x1ac9db4a2608ba45d6127b1737949b51bb54b7f3', params: [1, 10, 50, 60, 100, 200, 2000] },
    { exchange: 'PancakeSwap V3', kind: 'v3', address: '0x0bfbcf9fa4f9c56b0f40a671ad40e0805a091865', params: [100, 500, 2500, 10000] },
    { exchange: 'PancakeSwap V2', kind: 'v2', address: '0x02a84c1b3bbd7401a5f7fa98a384ebc70bb5749e', params: [0], fee: 0.25 },
    { exchange: 'SushiSwap V3', kind: 'v3', address: '0xe51960f1b45f1c9fb6d166e6a884f866fc70433b', params: [500, 3000, 10000] },
    { exchange: 'up V2', kind: 'solidly', address: '0xfa5429aeba338bea2bfcc1b9a889862ee395bc28', params: [0, 1] },
    { exchange: 'Giga DEX CL', kind: 'v3', address: '0xece6ecd61177336ea6fb9b17937ac439d85ee20b', params: [50, 100, 200, 500, 1000, 2000, 3000, 10000, 20000, 30000, 50000] },
    { exchange: 'CurrentX', kind: 'slipstream', address: '0xf4e9c6533285377e45125baf1e38170d4a4bf6f7', params: [1, 50, 100, 200, 2000] },
    { exchange: 'AEON (Algebra)', kind: 'algebra', address: '0x28a57a4000049ccb5a2f272dcb5483bc692f304e', params: [0] },
    { exchange: 'SwapHood V3', kind: 'v3', address: '0x0ec554f0bff0be6c99d1e95c8015bb0950f6a2c7', params: [80, 100, 500, 1800, 2500, 10000] },
    { exchange: 'RobinSwap V3', kind: 'v3', address: '0xea561e058313b96011e5070ca7d0f027a44e3748', params: [100, 500, 2500, 3000, 10000] },
    { exchange: 'Sheriff (Algebra)', kind: 'algebra', address: '0x21fd9ab06cc927e66013e89b045c26b3ede7bb20', params: [0] },
    { exchange: 'Metric', kind: 'numbered', address: '0x2a53833cc95548cf52c7b159110e22d3a9018f32', params: [0] },
  ],
};

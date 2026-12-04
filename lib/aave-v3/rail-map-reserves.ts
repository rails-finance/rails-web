// The Aave V3 rail map's reserves, market by market (ui-jobs 963): the
// groups its overview gathers into each market's stub until the rail answer
// serves each market's reserve list. Every reserve whose collateral settings
// Rails' store holds a configurator event for, to block 26,293,356 (the
// capture in scripts/verify/fixtures/aave-config-changes.json), named where
// the app already names the token (the asset catalog, TOKEN_ADDRESSES, the
// token icons' sources), with GHO, Core's borrow-only reserve, which has no
// collateral settings. A reserve the answer names that is not here joins
// its market's list (`aaveRailReserves`). Pure: imports nothing.

/** [symbol, lower-cased underlying address], by market. */
export const AAVE_V3_RAIL_SEED: Record<"core" | "prime" | "etherfi", readonly (readonly [string, string])[]> = {
  core: [
    ["WETH", "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"],
    ["wstETH", "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0"],
    ["WBTC", "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599"],
    ["USDC", "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"],
    ["DAI", "0x6b175474e89094c44da98b954eedeac495271d0f"],
    ["LINK", "0x514910771af9ca656af840dff83e8264ecf986ca"],
    ["AAVE", "0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9"],
    ["cbETH", "0xbe9895146f7af43049ca1c1ae358b0541ea49704"],
    ["rETH", "0xae78736cd615f374d3085123a210448e74fc6393"],
    ["CRV", "0xd533a949740bb3306d119cc777fa900ba034cd52"],
    ["MKR", "0x9f8f72aa9304c8b593d555f12ef6589cc3a579a2"],
    ["SNX", "0xc011a73ee8576fb46f5e1c5751ca3b9fe0af2a6f"],
    ["BAL", "0xba100000625a3754423978a60c9317c58a424e3d"],
    ["UNI", "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984"],
    ["LDO", "0x5a98fcbea516cf06857215779fd812ca3bef1b32"],
    ["ENS", "0xc18360217d8f7ab5e7c516566761ea12ce7f9d72"],
    ["1INCH", "0x111111111117dc0aa78b770fa6a738034120c302"],
    ["FRAX", "0x853d955acef822db058eb8505911ed77f175b99e"],
    ["RPL", "0xd33526068d116ce69f19a9ee46f0bd304f21a51f"],
    ["USDT", "0xdac17f958d2ee523a2206206994597c13d831ec7"],
    ["LUSD", "0x5f98805a4e8be255a32880fdec7f6728c6568ba0"],
    ["sDAI", "0x83f20f44975d03b1b09e64809b757c47f942beea"],
    ["STG", "0xaf5191b0de278c7286d6c7cc6ab6bb8a73ba2cd6"],
    ["KNC", "0xdefa4e8a7bcba345f687a2f1456f5edd9ce97202"],
    ["FXS", "0x3432b6a60d23ca0dfca7761b7ab56459d9c964d0"],
    ["crvUSD", "0xf939e0a03fb07f59a73314e73794be0e57ac1b4e"],
    ["PYUSD", "0x6c3ea9036406852006290770bedfcaba0e23a0e8"],
    ["weETH", "0xcd5fe23c85820f7b72d0926fc9b05b43e359b7ee"],
    ["osETH", "0xf1c9acdc66974dfb6decb12aa385b9cd01190e38"],
    ["USDe", "0x4c9edd5852cd905f086c759e8383e09bff1e68b3"],
    ["ETHx", "0xa35b1b31ce002fbf2058d22f30f95d405200a15b"],
    ["sUSDe", "0x9d39a5de30e57443bff2a8307a4256c8797a3497"],
    ["tBTC", "0x18084fba666a33d37592fa2633fd49a74dd93a88"],
    ["cbBTC", "0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf"],
    ["USDS", "0xdc035d45d973e3ec169d2276ddab16f1e407384f"],
    ["rsETH", "0xa1290d69c65a6fe4df752f95823fae25cb99e5a7"],
    ["LBTC", "0x8236a87084f8b84306f72007f36f2618a5634494"],
    ["eBTC", "0x657e8c867d8b37dcc18fa4caead9c45eb088c642"],
    ["eUSDe", "0x90d2af7d622ca3141efa4d8f1f24d86e5974cc8f"],
    ["FBTC", "0xc96de26018a54d51c097160568752c4e3bd6c364"],
    ["EURC", "0x1abaea1f7c830bd89acc67ec4af516284b1bc33c"],
    ["USDtb", "0xc139190f447e929f090edeb554d95abb8b18ac1c"],
    ["tETH", "0xd11c452fc99cf405034ee446803b6f6c1f6d5ed8"],
    ["ezETH", "0xbf5495efe5db9ce00f80364c8b423567e58d2110"],
    ["XAUt", "0x68749665ff8d2d112fa859aa293f07a622782f38"],
    ["ENJ", "0xe6a934089bbee34f832060ce98848359883749b3"],
    ["PT-sUSDE", "0x3de0ff76e8b528c092d47b9dac775931cef80f49"],
    ["BTC.b", "0xb0f70c0bd6fd87dbeb7c10dc692a2a6106817072"],
    ["GHO", "0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f"],
  ],
  prime: [
    ["wstETH", "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0"],
    ["WETH", "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2"],
    ["USDS", "0xdc035d45d973e3ec169d2276ddab16f1e407384f"],
    ["USDC", "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"],
    ["ezETH", "0xbf5495efe5db9ce00f80364c8b423567e58d2110"],
    ["sUSDe", "0x9d39a5de30e57443bff2a8307a4256c8797a3497"],
    ["GHO", "0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f"],
    ["rsETH", "0xa1290d69c65a6fe4df752f95823fae25cb99e5a7"],
    ["tETH", "0xd11c452fc99cf405034ee446803b6f6c1f6d5ed8"],
  ],
  etherfi: [
    ["weETH", "0xcd5fe23c85820f7b72d0926fc9b05b43e359b7ee"],
    ["USDC", "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"],
    ["PYUSD", "0x6c3ea9036406852006290770bedfcaba0e23a0e8"],
    ["FRAX", "0x853d955acef822db058eb8505911ed77f175b99e"],
  ],
};

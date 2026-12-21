// The pooled lending shape's fixture: a made-up Aave V3 wallet in two
// markets: in Core four reserves supplied as collateral under a USDC debt,
// WBTC supplied with collateral off, E-Mode on, a credit delegate and a
// liquidation; in Prime wstETH supplied and no debt, so it rides Supply.
// Pure, and imports only types.

import type { RailShapeFixture } from "./fixture";

export const POOLED_FIXTURE: RailShapeFixture = {
  key: "pooled",
  name: "Pooled lending · Aave V3",
  words:
    "Two markets; in Core WETH, wstETH, USDC and LINK supplied as collateral under a USDC debt, WBTC switched off as collateral, E-Mode on, a credit delegate and a liquidation; wstETH supplied in Prime, with no debt.",
  address: "0x9630000000000000000000000000000000000002",
  facts: {
    protocol: "aave-v3",
    protocolName: "Aave",
    chainId: 1,
    trunks: [
      { id: "treasury", label: "Treasury", role: "sink" },
      { id: "umbrella", label: "Umbrella", role: "cover" },
      { id: "liquidators", label: "Liquidators", role: "actor" },
      { id: "rewards", label: "Rewards", role: "rewards", dotted: true },
    ],
    sections: [
      {
        shape: "pooled",
        heading: "Markets",
        trunks: ["treasury", "umbrella", "liquidators", "rewards"],
        bands: [
          {
            key: "core",
            symbol: "WETH",
            name: "Core",
            used: true,
            routes: [
              { kind: "supply", used: true, assets: { collateral: ["WBTC"] } },
              {
                kind: "borrow",
                used: true,
                assets: { collateral: ["WETH", "wstETH", "USDC", "LINK"], debt: ["USDC"] },
              },
              { kind: "repay-atokens", used: true },
            ],
            acts: [{ actor: "liquidator", station: "supply", assets: ["WETH"] }],
            marks: [
              { setting: "E-Mode", station: "supply", on: true },
              { setting: "Collateral switch", station: "supply", on: true, asset: "WETH" },
              { setting: "Collateral switch", station: "supply", on: false, asset: "WBTC" },
            ],
            parties: [
              {
                role: "Credit delegate",
                station: "debt",
                counted: true,
                does: "borrows against this address's supply",
              },
            ],
          },
          {
            key: "prime",
            symbol: "wstETH",
            name: "Prime",
            used: true,
            routes: [
              { kind: "supply", used: true, assets: { collateral: ["wstETH"] } },
              { kind: "borrow", used: false },
              { kind: "repay-atokens", used: false },
            ],
            marks: [{ setting: "E-Mode", station: "supply", on: false }],
          },
        ],
      },
    ],
    outside: {
      transfers: { kind: "transfers", used: true, assets: { own: ["aEthWETH"] } },
      // Flash loans and liquidating others (AAVE_NOT_COUNTED).
      uncounted: "Flash loans and liquidating others",
    },
    timeline: "/dev/map-shapes?shape=pooled",
  },
  answer: {
    holds: [
      "WETH, wstETH, USDC and LINK as collateral under a USDC debt, and WBTC supplied with collateral off, in Core",
      "wstETH supplied in Prime, with no debt",
    ],
    did: [
      "supplied WETH, wstETH, USDC and LINK as collateral and WBTC in Core, and wstETH in Prime",
      "borrowed USDC in Core",
      "repaid USDC debt with its USDC aTokens",
      "turned E-Mode on in Core and off in Prime",
      "switched WETH on as collateral and WBTC off",
      "sent aTokens to another address",
    ],
    others: [
      "a liquidator liquidated the Core account, seizing WETH",
      "a credit delegate borrows against this address's supply",
    ],
  },
};

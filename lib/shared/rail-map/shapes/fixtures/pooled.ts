// The pooled lending shape's fixture: a made-up Aave V3 wallet in two
// markets, E-Mode on in Core, a credit delegate and a liquidation. Pure, and
// imports only types.

import type { RailShapeFixture } from "./fixture";

export const POOLED_FIXTURE: RailShapeFixture = {
  key: "pooled",
  name: "Pooled lending · Aave V3",
  words:
    "Two markets; four reserves supplied in Core, E-Mode on there, a collateral switch on WETH, a credit delegate and a liquidation in Core.",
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
              { kind: "supply", used: true, assets: { collateral: ["WETH", "wstETH", "USDC", "WBTC"] } },
              { kind: "borrow", used: true, assets: { debt: ["USDC"] } },
              { kind: "repay-atokens", used: true },
            ],
            acts: [{ actor: "liquidator", station: "supply", assets: ["WETH"] }],
            marks: [
              { setting: "E-Mode", station: "supply", on: true },
              { setting: "Collateral switch", station: "supply", on: true, asset: "WETH" },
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
            routes: [{ kind: "supply", used: true, assets: { collateral: ["wstETH"] } }],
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
    holds: ["WETH, wstETH, USDC and WBTC supplied and a USDC debt in Core", "wstETH supplied in Prime"],
    did: [
      "supplied four reserves in Core and wstETH in Prime",
      "borrowed USDC in Core",
      "repaid with aTokens",
      "turned E-Mode on in Core and off in Prime",
      "switched WETH on as collateral",
      "sent aTokens to another address",
    ],
    others: [
      "a liquidator liquidated the Core account, seizing WETH",
      "a credit delegate borrows against this address's supply",
    ],
  },
};

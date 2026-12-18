// The pooled lending shape's fixture: a made-up Aave V3 wallet in two
// markets, E-Mode on in Core, a credit delegate and a liquidation. Pure, and
// imports only types.

import type { RailShapeFixture } from "./fixture";

export const POOLED_FIXTURE: RailShapeFixture = {
  key: "pooled",
  name: "Pooled lending · Aave V3",
  words: "Two markets; E-Mode on in Core, a collateral switch on WETH, a credit delegate and a liquidation in Core.",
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
              { kind: "supply", n: 4 },
              { kind: "borrow", n: 2 },
              { kind: "repay-atokens", n: 1 },
            ],
            acts: [{ actor: "liquidator", station: "supply", n: 1 }],
            marks: [
              { setting: "E-Mode", station: "band", on: true, changes: 1 },
              { setting: "Collateral", station: "supply", on: true, changes: 1, asset: "WETH" },
            ],
            parties: [
              { role: "Credit delegate", station: "debt", n: 3, does: "borrows against this address's supply" },
            ],
          },
          {
            key: "prime",
            symbol: "wstETH",
            name: "Prime",
            used: true,
            routes: [{ kind: "supply", n: 1 }],
            marks: [{ setting: "E-Mode", station: "band", on: false, changes: 0 }],
          },
        ],
      },
    ],
    outside: { transfers: { kind: "transfers", n: 1 } },
  },
  answer: {
    holds: ["a supply and a debt in Core", "a supply in Prime"],
    did: [
      "supplied in Core 4 times and in Prime once",
      "borrowed in Core twice",
      "repaid with aTokens once",
      "turned E-Mode on in Core",
      "switched WETH's collateral once",
      "sent aTokens to another address once",
    ],
    others: ["a liquidator liquidated the Core account once", "a credit delegate borrowed 3 times"],
  },
};

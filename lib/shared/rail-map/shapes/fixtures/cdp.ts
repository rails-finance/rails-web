// The CDP shape's fixture: a made-up Liquity V2 wallet with three
// branches, one unused, a redemption against it, a liquidation that took the
// liquidation reserve, a rate delegate and a batch manager. Pure, and
// imports only types.

import type { RailShapeFixture } from "./fixture";

export const CDP_FIXTURE: RailShapeFixture = {
  key: "cdp",
  name: "CDP · Liquity V2",
  words:
    "Three branches, rETH unused; a redemption on WETH, a liquidation on wstETH that took its liquidation reserve, a rate delegate on WETH, a batch manager on wstETH.",
  address: "0x9630000000000000000000000000000000000001",
  facts: {
    protocol: "liquity",
    protocolName: "Liquity",
    chainId: 1,
    trunks: [
      { id: "fees", label: "PIL", role: "sink" },
      { id: "gas-pool", label: "Gas pool", role: "sink" },
      { id: "redemptions", label: "Redemptions", role: "actor" },
      { id: "liquidators", label: "Liquidators", role: "actor" },
    ],
    sections: [
      {
        shape: "cdp",
        heading: "Branches",
        trunks: ["fees", "gas-pool", "redemptions", "liquidators"],
        redeem: { kind: "redeem", used: false },
        bands: [
          {
            key: "weth",
            symbol: "WETH",
            used: true,
            routes: [
              { kind: "borrow", used: true, assets: { collateral: ["WETH"], debt: ["BOLD"] } },
              { kind: "earn", used: true, assets: { collateral: ["WETH"], "paid-in": ["BOLD"] } },
              // Liquity's surplus claims are never counted (liquityNotCounted).
              { kind: "claim", used: false, counted: "not-counted" },
            ],
            acts: [{ actor: "redeemer", station: "position", assets: ["WETH"] }],
            marks: [{ setting: "Interest rate", station: "position", on: true }],
            services: [{ kind: "reserve", used: true, assets: ["WETH"] }],
            parties: [
              {
                role: "Rate delegate",
                station: "position",
                counted: true,
                does: "sets this Trove's interest rate",
                setting: "Interest rate",
              },
            ],
          },
          {
            key: "wsteth",
            symbol: "wstETH",
            used: true,
            routes: [
              { kind: "borrow", used: true, assets: { collateral: ["wstETH"], debt: ["BOLD"] } },
              { kind: "claim", used: false, counted: "not-counted" },
            ],
            acts: [{ actor: "liquidator", station: "position", assets: ["wstETH"] }],
            marks: [{ setting: "Interest rate", station: "position", on: true }],
            services: [{ kind: "reserve", used: true, assets: ["WETH"] }],
            // Rails stores no batch rate change ("rate-delegate:batch").
            parties: [
              {
                role: "Batch manager",
                station: "position",
                counted: false,
                does: "sets the interest rate of the Troves in its batch",
              },
            ],
          },
          {
            key: "reth",
            symbol: "rETH",
            used: false,
            routes: [{ kind: "claim", used: false, counted: "not-counted" }],
          },
        ],
      },
    ],
    outside: {
      transfers: { kind: "transfers", used: true, assets: { own: ["BOLD"] } },
      // Staking and votes, pools and DEX swaps (liquityNotCounted).
      uncounted: "LQTY staking, pools and DEX swaps",
    },
    timeline: "/dev/map-shapes?shape=cdp",
  },
  answer: {
    holds: ["a Trove on the WETH branch", "a Trove on the wstETH branch", "a Stability Pool deposit on WETH"],
    did: [
      "borrowed BOLD against WETH and against wstETH",
      "deposited BOLD in WETH's Stability Pool, its gains in WETH",
      "claimed wstETH collateral surplus (not counted)",
      "set an interest rate on both Troves",
      "put up a WETH liquidation reserve on both Troves",
      "sent BOLD to other addresses",
    ],
    others: [
      "a redeemer redeemed against the WETH Trove",
      "a liquidator liquidated the wstETH Trove, taking its liquidation reserve and a share of its wstETH as compensation",
      "a rate delegate sets the WETH Trove's rate",
      "a batch manager sets the wstETH Trove's rate (not counted)",
    ],
  },
};

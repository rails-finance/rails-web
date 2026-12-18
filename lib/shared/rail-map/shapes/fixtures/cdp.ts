// The CDP shape's fixture: a made-up Liquity V2 wallet with three
// branches, one unused, a redemption against it, a liquidation and a rate
// delegate. Pure, and imports only types.

import type { RailShapeFixture } from "./fixture";

export const CDP_FIXTURE: RailShapeFixture = {
  key: "cdp",
  name: "CDP · Liquity V2",
  words: "Three branches, rETH unused; a redemption on WETH, a liquidation on wstETH, a rate delegate on WETH.",
  address: "0x9630000000000000000000000000000000000001",
  facts: {
    protocol: "liquity",
    protocolName: "Liquity",
    chainId: 1,
    trunks: [
      { id: "fees", label: "PIL", role: "sink" },
      { id: "redemptions", label: "Redemptions", role: "actor" },
      { id: "liquidators", label: "Liquidators", role: "actor" },
    ],
    sections: [
      {
        shape: "cdp",
        heading: "Branches",
        trunks: ["fees", "redemptions", "liquidators"],
        redeem: { kind: "redeem", used: false },
        bands: [
          {
            key: "weth",
            symbol: "WETH",
            used: true,
            routes: [
              { kind: "borrow", used: true, assets: { collateral: ["WETH"], debt: ["BOLD"] } },
              { kind: "earn", used: true, assets: { collateral: ["WETH"], "paid-in": ["BOLD"] } },
            ],
            acts: [{ actor: "redeemer", station: "position" }],
            marks: [{ setting: "Interest rate", station: "position", on: true }],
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
              { kind: "claim", used: true, assets: { collateral: ["wstETH"] } },
            ],
            acts: [{ actor: "liquidator", station: "position" }],
            marks: [{ setting: "Interest rate", station: "position", on: true }],
          },
          { key: "reth", symbol: "rETH", used: false, routes: [] },
        ],
      },
    ],
    outside: { transfers: { kind: "transfers", used: true } },
    timeline: "/dev/map-shapes?shape=cdp",
  },
  answer: {
    holds: ["a Trove on the WETH branch", "a Trove on the wstETH branch", "a Stability Pool deposit on WETH"],
    did: [
      "borrowed BOLD against WETH and against wstETH",
      "deposited BOLD in WETH's Stability Pool, its gains in WETH",
      "claimed wstETH collateral surplus",
      "set an interest rate on both Troves",
      "sent BOLD to other addresses",
    ],
    others: [
      "a redeemer redeemed against the WETH Trove",
      "a liquidator liquidated the wstETH Trove",
      "a rate delegate sets the WETH Trove's rate",
    ],
  },
};

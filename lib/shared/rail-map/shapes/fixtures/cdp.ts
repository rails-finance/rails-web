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
        redeem: { kind: "redeem", n: 0 },
        bands: [
          {
            key: "weth",
            symbol: "WETH",
            used: true,
            routes: [
              { kind: "borrow", n: 3 },
              { kind: "earn", n: 2 },
            ],
            acts: [{ actor: "redeemer", station: "position", n: 1 }],
            marks: [{ setting: "Interest rate", station: "position", on: true, changes: 2 }],
            parties: [
              {
                role: "Rate delegate",
                station: "position",
                n: 4,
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
              { kind: "borrow", n: 2 },
              { kind: "claim", n: 1 },
            ],
            acts: [{ actor: "liquidator", station: "position", n: 1 }],
            marks: [{ setting: "Interest rate", station: "position", on: true, changes: 1 }],
          },
          { key: "reth", symbol: "rETH", used: false, routes: [] },
        ],
      },
    ],
    outside: { transfers: { kind: "transfers", n: 2 } },
  },
  answer: {
    holds: ["a Trove on the WETH branch", "a Trove on the wstETH branch", "a Stability Pool deposit on WETH"],
    did: [
      "borrowed on WETH 3 times and on wstETH twice",
      "deposited in WETH's Stability Pool twice",
      "claimed wstETH collateral surplus once",
      "changed its interest rate 3 times",
      "sent BOLD to other addresses twice",
    ],
    others: [
      "a redeemer redeemed against the WETH Trove once",
      "a liquidator liquidated the wstETH Trove once",
      "a rate delegate changed the WETH Trove's rate 4 times",
    ],
  },
};

// The savings vaults shape's fixture: a made-up Morpho vaults wallet with
// three vaults, one unused, a queued withdrawal. Pure, and imports only
// types.

import type { RailShapeFixture } from "./fixture";

export const VAULTS_FIXTURE: RailShapeFixture = {
  key: "vaults",
  name: "Savings vaults · Morpho",
  words: "Three vaults, the USDT one unused; a withdrawal queued in the WETH vault.",
  address: "0x9630000000000000000000000000000000000004",
  facts: {
    protocol: "morpho",
    protocolName: "Morpho",
    chainId: 1,
    trunks: [],
    sections: [
      {
        shape: "vaults",
        heading: "Vaults",
        trunks: [],
        bands: [
          {
            key: "steak-usdc",
            symbol: "USDC",
            name: "Steakhouse USDC",
            used: true,
            routes: [{ kind: "deposit", used: true, assets: { collateral: ["USDC"] } }],
          },
          {
            key: "prime-weth",
            symbol: "WETH",
            name: "Gauntlet WETH Prime",
            used: true,
            routes: [{ kind: "deposit", used: true, assets: { collateral: ["WETH"] } }],
            marks: [{ setting: "Queued withdrawal", station: "shares", on: true }],
          },
          { key: "re7-usdt", symbol: "USDT", name: "Re7 USDT", used: false, routes: [] },
        ],
      },
    ],
    // Vault share transfers and flash loans are not counted (MORPHO_NOT_COUNTED).
    outside: { transfers: { kind: "transfers", used: false, counted: "not-counted" }, uncounted: "Flash loans" },
    timeline: "/dev/map-shapes?shape=vaults",
  },
  answer: {
    holds: ["shares in Steakhouse USDC", "shares in Gauntlet WETH Prime"],
    did: ["deposited USDC in Steakhouse USDC", "deposited WETH in Gauntlet WETH Prime", "queued a withdrawal there"],
    others: ["no other address acted on these vaults"],
  },
};

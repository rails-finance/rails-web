// The isolated markets shape's fixture: a made-up Compound V3 wallet in two
// Comets, two collateral assets in one, an absorb. Pure, and imports only
// types.

import type { RailShapeFixture } from "./fixture";

export const ISOLATED_FIXTURE: RailShapeFixture = {
  key: "isolated",
  name: "Isolated markets · Compound V3",
  words: "Two Comets; WETH and wstETH collateral in cUSDCv3, absorbed; a supply in cWETHv3.",
  address: "0x9630000000000000000000000000000000000003",
  facts: {
    protocol: "compound",
    protocolName: "Compound",
    chainId: 1,
    trunks: [
      { id: "absorbers", label: "Absorbers", role: "actor" },
      // Reward claims are not counted (COMPOUND_NOT_COUNTED): dotted.
      { id: "rewards", label: "Rewards", role: "rewards", dotted: true },
    ],
    sections: [
      {
        shape: "isolated",
        heading: "Ethereum",
        trunks: ["absorbers", "rewards"],
        bands: [
          {
            key: "cusdcv3",
            symbol: "USDC",
            name: "cUSDCv3",
            used: true,
            assets: [
              { key: "weth", symbol: "WETH" },
              { key: "wsteth", symbol: "wstETH" },
            ],
            routes: [
              { kind: "collateral-weth", used: true, assets: { collateral: ["WETH"] } },
              { kind: "collateral-wsteth", used: true, assets: { collateral: ["wstETH"] } },
              { kind: "borrow", used: true, assets: { debt: ["USDC"] } },
            ],
            acts: [{ actor: "absorber", station: "coll-weth" }],
          },
          {
            key: "cwethv3",
            symbol: "WETH",
            name: "cWETHv3",
            used: true,
            assets: [{ key: "wsteth", symbol: "wstETH" }],
            routes: [{ kind: "supply", used: true, assets: { collateral: ["WETH"] } }],
          },
        ],
      },
    ],
    outside: {
      transfers: { kind: "transfers", used: false },
      // Absorbing other accounts (COMPOUND_NOT_COUNTED).
      uncounted: "Absorbing other accounts",
    },
    timeline: "/dev/map-shapes?shape=isolated",
  },
  answer: {
    holds: ["WETH and wstETH collateral and a USDC debt in cUSDCv3", "a WETH supply in cWETHv3"],
    did: ["added WETH and wstETH collateral in cUSDCv3", "borrowed USDC", "supplied WETH in cWETHv3"],
    others: ["an absorber absorbed the cUSDCv3 position, taking the WETH collateral into reserves"],
  },
};

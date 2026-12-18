// Morpho's stacked map (MARKETS above VAULTS, standard section 5) and a
// Lido Lend wallet in the isolated markets shape: made-up wallets. Pure, and
// imports only types.

import type { RailShapeFixture } from "./fixture";

export const MORPHO_FIXTURE: RailShapeFixture = {
  key: "morpho",
  name: "Morpho · markets and vaults",
  words: "A wstETH / WETH market liquidated once, an authorization Rails does not count, and a USDC vault.",
  address: "0x9630000000000000000000000000000000000007",
  facts: {
    protocol: "morpho",
    protocolName: "Morpho",
    chainId: 1,
    trunks: [{ id: "liquidators", label: "Liquidators", role: "actor" }],
    sections: [
      {
        shape: "isolated",
        heading: "Markets",
        trunks: ["liquidators"],
        bands: [
          {
            key: "wsteth-weth",
            symbol: "WETH",
            name: "wstETH / WETH",
            used: true,
            assets: [{ key: "wsteth", symbol: "wstETH" }],
            routes: [
              { kind: "collateral-wsteth", n: 1 },
              { kind: "borrow", n: 2 },
            ],
            acts: [{ actor: "liquidator", station: "coll-wsteth", n: 1 }],
            parties: [
              { role: "Authorized address", station: "debt", does: "can borrow and withdraw for this address" },
            ],
          },
          {
            key: "cbbtc-usdc",
            symbol: "USDC",
            name: "cbBTC / USDC",
            used: false,
            assets: [{ key: "cbbtc", symbol: "cbBTC" }],
            routes: [],
          },
        ],
      },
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
            routes: [{ kind: "deposit", n: 2 }],
          },
          { key: "other-vaults", symbol: "WETH", name: "12 other vaults", used: false, routes: [] },
        ],
      },
    ],
    outside: { transfers: { kind: "transfers", n: 1 } },
  },
  answer: {
    holds: ["wstETH collateral and a WETH debt in wstETH / WETH", "shares in Steakhouse USDC"],
    did: [
      "added wstETH collateral once",
      "borrowed WETH twice",
      "deposited in Steakhouse USDC twice",
      "sent vault shares to another address once",
    ],
    others: ["a liquidator liquidated the wstETH / WETH position once", "an authorized address (not counted)"],
  },
};

export const LIDO_LEND_FIXTURE: RailShapeFixture = {
  key: "lido-lend",
  name: "Lido Lend",
  words: "A WETH / wstETH market: supplied, wstETH collateral, borrowed; no other address acted.",
  address: "0x9630000000000000000000000000000000000008",
  facts: {
    protocol: "lido-lend",
    protocolName: "Lido Lend",
    chainId: 1,
    trunks: [{ id: "liquidators", label: "Liquidators", role: "actor" }],
    sections: [
      {
        shape: "isolated",
        heading: "Markets",
        trunks: ["liquidators"],
        bands: [
          {
            key: "weth-wsteth",
            symbol: "WETH",
            name: "wstETH / WETH",
            used: true,
            assets: [{ key: "wsteth", symbol: "wstETH" }],
            routes: [
              { kind: "supply", n: 1 },
              { kind: "collateral-wsteth", n: 2 },
              { kind: "borrow", n: 1 },
            ],
          },
        ],
      },
    ],
  },
  answer: {
    holds: ["a WETH supply, wstETH collateral and a WETH debt in one market"],
    did: ["supplied WETH once", "added wstETH collateral twice", "borrowed WETH once"],
    others: ["no other address acted"],
  },
};

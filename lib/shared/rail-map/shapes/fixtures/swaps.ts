// The swaps shape's fixture and the CoW wallet: made-up CoW traders, the
// first using every path (direct trades, ETH sells, trades for Aave), the
// second one token's direct trades and an ETH sell. Pure, and imports only
// types.

import type { RailShapeFixture } from "./fixture";
import type { RailShapeFacts } from "../types";

const COW: Omit<RailShapeFacts, "sections"> = {
  protocol: "cow",
  protocolName: "CoW",
  chainId: 1,
  trunks: [
    { id: "settlement", label: "Settlement", role: "sink" },
    { id: "solvers", label: "Solvers", role: "actor", dotted: true },
  ],
  // An order paying another address (COW_NOT_COUNTED "to-other-direct").
  outside: { uncounted: "Pools, DEX swaps and orders paying another address" },
};

export const SWAPS_FIXTURE: RailShapeFixture = {
  key: "swaps",
  name: "Swaps · CoW",
  words: "Direct trades in two tokens, ETH sells, and a trade for Aave in USDC.",
  address: "0x9630000000000000000000000000000000000005",
  facts: {
    ...COW,
    sections: [
      {
        shape: "swaps",
        heading: "Tokens",
        trunks: ["settlement", "solvers"],
        bands: [
          {
            key: "weth",
            symbol: "WETH",
            used: true,
            stations: ["direct", "eth-flow"],
            routes: [
              { kind: "trade-direct", used: true, assets: { own: ["WETH"] } },
              { kind: "trade-eth-flow", used: true, assets: { own: ["ETH"] } },
            ],
          },
          {
            key: "usdc",
            symbol: "USDC",
            used: true,
            stations: ["direct", "aave"],
            routes: [
              { kind: "trade-direct", used: true, assets: { own: ["USDC"] } },
              // Aave V4's swap contracts own their orders (COW_NOT_COUNTED "aave-v4").
              { kind: "trade-aave", used: false, counted: "not-counted" },
            ],
          },
        ],
      },
    ],
    timeline: "/dev/map-shapes?shape=swaps",
  },
  answer: {
    holds: ["nothing between trades"],
    did: ["traded WETH directly", "sold ETH", "traded USDC directly", "traded USDC for Aave (not counted)"],
    others: ["solvers settled every trade (not counted)"],
  },
};

export const COW_FIXTURE: RailShapeFixture = {
  key: "cow",
  name: "CoW",
  words: "A wallet that sold ETH and traded wstETH directly.",
  address: "0x9630000000000000000000000000000000000006",
  facts: {
    ...COW,
    sections: [
      {
        shape: "swaps",
        heading: "Tokens",
        trunks: ["settlement", "solvers"],
        bands: [
          {
            key: "weth",
            symbol: "WETH",
            used: true,
            stations: ["direct", "eth-flow"],
            routes: [{ kind: "trade-eth-flow", used: true, assets: { own: ["ETH"] } }],
          },
          {
            key: "wsteth",
            symbol: "wstETH",
            used: true,
            stations: ["direct"],
            routes: [{ kind: "trade-direct", used: true, assets: { own: ["wstETH"] } }],
          },
        ],
      },
    ],
    timeline: "/dev/map-shapes?shape=cow",
  },
  answer: {
    holds: ["nothing between trades"],
    did: ["sold ETH", "traded wstETH directly"],
    others: ["solvers settled every trade (not counted)"],
  },
};

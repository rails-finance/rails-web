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
  outside: { uncounted: "Pools and DEX swaps" },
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
              { kind: "trade-direct", n: 3 },
              { kind: "trade-eth-flow", n: 2 },
            ],
          },
          {
            key: "usdc",
            symbol: "USDC",
            used: true,
            stations: ["direct", "aave"],
            routes: [
              { kind: "trade-direct", n: 2 },
              { kind: "trade-aave", n: 1 },
            ],
          },
        ],
      },
    ],
  },
  answer: {
    holds: ["nothing between trades"],
    did: ["traded WETH directly 3 times", "sold ETH twice", "traded USDC directly twice", "traded USDC for Aave once"],
    others: ["solvers settled every trade (not counted)"],
  },
};

export const COW_FIXTURE: RailShapeFixture = {
  key: "cow",
  name: "CoW",
  words: "A wallet that sold ETH once and traded wstETH directly.",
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
            routes: [{ kind: "trade-eth-flow", n: 1 }],
          },
          {
            key: "wsteth",
            symbol: "wstETH",
            used: true,
            stations: ["direct"],
            routes: [{ kind: "trade-direct", n: 4 }],
          },
        ],
      },
    ],
  },
  answer: {
    holds: ["nothing between trades"],
    did: ["sold ETH once", "traded wstETH directly 4 times"],
    others: ["solvers settled every trade (not counted)"],
  },
};

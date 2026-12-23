// Run by scripts/test/aave-v4-position-page.test.mjs through tsx (the notice
// is .tsx and imports through `@/`): the notice over one position under each
// live read, rendered on the server and printed as JSON.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";

// The strings files, parsed as the app's loader parses them.
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};

const { AaveV4PositionNotice } = await import("../../components/protocol/aave-v4/aave-v4-position-notice.tsx");

const { chain } = JSON.parse(
  readFileSync(new URL("../fixtures/aave-v4-position-page/past-line.json", import.meta.url), "utf8"),
);
const spoke = (over = {}) => ({
  name: "Main",
  owes: true,
  isClosed: false,
  openUnknown: false,
  healthFactor: 1.4,
  healthFactorBasis: "chain",
  supplyBreakdown: { collateralSymbols: ["WETH"], collateralUsd: 25000 },
  assetLiqPrices: [{ symbol: "WETH", currentPrice: 2776, liqPrice: 1980 }],
  debtLegs: [{ symbol: "USDC", amount: 12000, price: 1 }],
  supplyLegs: [{ symbol: "WETH", amount: 9, price: 2776, collateralEnabled: true }],
  totalSupplyUsd: 25000,
  totalDebtUsd: 12000,
  borrowingPowerUsd: 5200,
  supplyingSymbols: ["WETH"],
  borrowingSymbols: ["USDC"],
  oracleRead: { prices: {}, blockNumber: 1, blockTimestamp: null },
  interestPnl: null,
  heldReserves: [],
  ...over,
});
const none = { external: 0, total: 4, actors: [] };
// React splits a text node at each inserted value with a comment.
const render = (s, live = chain, externalActivity = none) =>
  renderToString(h(AaveV4PositionNotice, { spokeName: "Main", spoke: s, live, externalActivity })).replaceAll(
    "<!-- -->",
    "",
  );
const bonus = (...bps) => ({
  healthFactor: 0.975,
  borrowingPowerUsd: 0,
  heldReserves: bps.map((b) => ({ collateral: true, maxLiquidationBonusBps: b })),
});
const lends = { owes: false, healthFactor: null, debtLegs: [], borrowingSymbols: [], totalDebtUsd: 0 };
process.stdout.write(
  JSON.stringify({
    room: render(spoke()),
    waiting: render(spoke(), null),
    failed: render(spoke(), "failed"),
    stale: render(spoke(), { ...chain, chainStale: true }),
    failedNoDebt: render(spoke(lends), "failed"),
    past: render(spoke(bonus(10555))),
    pastRange: render(spoke(bonus(10400, 10700))),
    pastNoBonus: render(spoke(bonus(undefined))),
    atOne: render(spoke({ healthFactor: 1, borrowingPowerUsd: 0 })),
    lends: render(spoke(lends)),
    debtUnpriced: render(spoke({ unpricedHoldings: [{ side: "debt", symbol: "USDC" }] })),
    acted: render(spoke(), chain, {
      external: 2,
      total: 4,
      actors: [{ address: "0x5555555555555555555555555555555555555555", count: 2 }],
    }),
    closed: render(spoke({ isClosed: true }), "failed"),
    unknown: render(spoke({ openUnknown: true }), "failed"),
    none: render(undefined),
  }),
);

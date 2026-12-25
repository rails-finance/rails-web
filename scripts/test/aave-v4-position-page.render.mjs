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

// One token held on two hubs: the ledger's rows, the chart's live figures and
// the overview's from one chain read.
const { patchReservesWithChain, patchSpokeCardWithChain } = await import("../../lib/aave-v4/apply-chain-truth.ts");
const { buildAaveV4SpokeCards, groupBySpoke } = await import("../../lib/aave-v4/spoke-cards.ts");
const { computeAaveLifetimeTotals } = await import("../../lib/aave-v4/lifetime-totals.ts");
const { aaveV4FlowLive } = await import("../../lib/aave-v4/flows-timeline.ts");
const { resolvePrice } = await import("../../lib/aave/prices.ts");
const hubs = JSON.parse(
  readFileSync(new URL("../fixtures/aave-v4-position-page/two-hubs.json", import.meta.url), "utf8"),
);
const twoHubs = (() => {
  const prices = Object.fromEntries(Object.entries(hubs.oracle.prices).map(([a, p]) => [a, p.usd]));
  const events = hubs.timeline.events;
  const group = groupBySpoke(events, undefined, prices)[0];
  const reserves = patchReservesWithChain(group.result.reserves, hubs.chain);
  const card = patchSpokeCardWithChain(buildAaveV4SpokeCards(events, undefined, prices)[0], hubs.chain, prices);
  const totals = computeAaveLifetimeTotals(reserves, prices);
  const live = aaveV4FlowLive(totals, reserves, (x) => resolvePrice(x, prices), 1);
  // A reserve the events do not name is added once, summed.
  const unlisted = patchReservesWithChain([], hubs.chain);
  return {
    rows: reserves.map((r) => [r.symbol, r.currentSupplied, r.currentBorrowed, r.lt]),
    unlisted: unlisted.map((r) => [r.symbol, r.currentSupplied, r.currentBorrowed]),
    owedInChart: live.assets.filter((a) => a.side === "debt").reduce((n, a) => n + a.usd, 0),
    owedTotal: live.debtUsd,
    card: { debt: card.totalDebtUsd, supply: card.totalSupplyUsd, hf: card.healthFactor, liq: card.assetLiqPrices },
  };
})();
// The count line of a page whose api left events out uncounted.
const { eventCountLine } = await import("../../components/shared/timeline-toolbar.tsx");
const { aaveV4SpokeShareCardModel } = await import("../../lib/aave-v4/share-card.ts");
const uncounted = JSON.parse(
  readFileSync(new URL("../fixtures/aave-v4-position-page/uncounted.json", import.meta.url), "utf8"),
);
const rows = uncounted.timeline.events;
const counted = (olderCountIsFloor) =>
  eventCountLine({
    historyWindow: { state: "whole" },
    olderCount: 0,
    olderCountIsFloor,
    totalCount: rows.length,
    servedEventCount: rows.length,
    filteredCount: rows.length,
    sortedEvents: rows,
  });
const shared = (leftOutUnknown) =>
  aaveV4SpokeShareCardModel(
    { chain: null, events: rows, spokeTotalEvents: rows.length, leftOutUnknown, servedStatus: null },
    uncounted.wallet,
    { spokeName: "Main", market: "Main" },
  );
process.stdout.write(
  JSON.stringify({
    twoHubs,
    counted: { whole: counted(false), floor: counted(true) },
    shared: { whole: shared(false), unknown: shared(true) },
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

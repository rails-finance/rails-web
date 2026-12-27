// The Chart's and the Flows tab's supply side on Aave V3 and SparkLend counts
// every supply, collateral or not, so both name it "Supplied". Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { computeAaveV3Economics } = await import("../../lib/aave-v3/chain-truth-tower.ts");
const { computeSparkEconomics } = await import("../../lib/spark/economics.ts");
const { aaveV3FlowLive, aaveV3FlowSeriesTimeline } = await import("../../lib/aave-v3/flows-timeline.ts");
const { sparkFlowSeriesTimeline } = await import("../../lib/spark/flows-timeline.ts");

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const view = {
  wallet: "0x0000000000000000000000000000000000000003",
  market: "core",
  status: "open",
  supplies: [{ symbol: "WETH", address: WETH, decimals: 18, amount: 1, amountRaw: "1000000000000000000" }],
  borrows: [],
  peakSupplies: [],
  peakBorrows: [],
  priceByAddress: { [WETH]: 3000 },
  healthFactor: null,
};
const series = {
  buckets: ["deposited"],
  assets: { [WETH]: { symbol: "WETH" } },
  days: [[20000, 1, "collateral", [3000], [["collateral", WETH, 1]], [[WETH, 3000, 1728000000]]]],
  prices: { [WETH]: { obs: [[20000, 3000]] } },
  live: { collateralUsd: 3000, debtUsd: 0 },
  today: 20001,
  totalEvents: 1,
};

test("the Flows tab's supply side is Supplied", () => {
  for (const data of [computeAaveV3Economics(view, []), computeSparkEconomics(view, [])]) {
    assert.equal(data.collateralTitle, "Supplied");
    assert.equal(data.collateralEmptyLabel, "Nothing supplied");
  }
});

test("the Chart's supply side is Supplied", () => {
  for (const timeline of [aaveV3FlowSeriesTimeline, sparkFlowSeriesTimeline])
    assert.deepEqual(timeline(series, null, undefined).labels, { collateral: "Supplied", debt: "Debt" });
});

test("a supply that is no collateral counts in full in today's figure", () => {
  const supply = { ...view.supplies[0], isCollateral: false };
  const live = aaveV3FlowLive(computeAaveV3Economics({ ...view, supplies: [supply] }, []));
  assert.equal(live.collateralUsd, 3000);
  assert.deepEqual(
    live.assets.map((a) => [a.side, a.symbol, a.amount]),
    [["collateral", "WETH", 1]],
  );
});

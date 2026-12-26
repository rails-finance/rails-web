// The chart's mark on a debt line that leaves out a debt the events do not show,
// rendered for unseen-debt-days.test.mjs. Prints JSON.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { CombinedFlows } = await import("@/components/shared/lifetime-flows-combined");
const { binInputFromTimeline, binSeries } = await import("@/lib/shared/flows-series");
const { buildFlowModel, withUnseenDebt } = await import("@/lib/shared/flows-timeline");

const D = 20_000;
const row = (day, coll, debt) => ({
  day,
  events: 1,
  tick: "neutral",
  cum: { in: coll, borrowed: debt },
  balances: [
    { asset: "weth", symbol: "WETH", side: "collateral", amount: coll / 2000 },
    { asset: "usdc", symbol: "USDC", side: "debt", amount: debt },
  ],
  prices: [
    { asset: "weth", usd: 2000, ts: day * 86_400 },
    { asset: "usdc", usd: 1, ts: day * 86_400 },
  ],
});
const timeline = {
  buckets: [
    { key: "in", label: "Supplied", side: "collateral", dir: "in" },
    { key: "borrowed", label: "Borrowed", side: "debt", dir: "in" },
  ],
  days: [row(D, 4000, 1000), row(D + 10, 4000, 1500)],
  today: D + 20,
  live: { collateralUsd: 4000, debtUsd: 1500, assets: [] },
  dailyPrices: Object.fromEntries(
    [2000, 1].map((usd, k) => [["weth", "usdc"][k], Array.from({ length: 21 }, (_, i) => [D + i, usd])]),
  ),
};
const plain = buildFlowModel(timeline);
const input = binInputFromTimeline(timeline);
const series = binSeries(input, "day");
const draw = (model, more) =>
  renderToStaticMarkup(
    h(CombinedFlows, {
      model,
      bars: model,
      from: 0,
      busy: false,
      series,
      prices: [],
      failed: false,
      renderBars: () => null,
      ...more,
    }),
  );
const hidden = withUnseenDebt(plain, { why: "Why.", symbols: ["GHO"] });
console.log(
  JSON.stringify({
    hidden: draw(hidden),
    reading: draw(hidden, { series: null }),
    none: draw(plain),
    priceOnly: draw(hidden, { priceOnly: true }),
  }),
);

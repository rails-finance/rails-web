// Run by scripts/test/price-lines-heading.test.mjs through tsx: the price
// chart's heading beside a pane over composed series, printed as JSON.
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { PriceLinesHeading } = await import("../../components/shared/lifetime-flows-combined.tsx");
const { FlowsLevelsAskContext } = await import("../../components/shared/flows-charts-shown.tsx");

const h = React.createElement;
const DAY = 20_000;
const plain = {
  key: "weth",
  asset: { symbol: "WETH", address: null },
  points: [[DAY, 2000, 1]],
  side: "collateral",
  unitLabel: "crvUSD",
};
const band = { points: [[DAY, 1900, 1700, 1]], label: "Band" };
const render = (series, levels) =>
  renderToString(
    h(
      FlowsLevelsAskContext.Provider,
      { value: levels },
      h(PriceLinesHeading, {
        series: [series],
        selected: series,
        onPick: () => {},
        day: DAY,
        gapDays: 30,
        levelOn: true,
        onLevel: () => {},
      }),
    ),
  ).replace(/<!-- -->/g, "");
const ask = (over) => ({ asked: false, ask: () => {}, settled: false, ...over });
const word = "Soft-liquidation bands";
process.stdout.write(
  JSON.stringify({
    unasked: render(plain, ask({ word })),
    banded: render({ ...plain, band }, ask({ asked: true, settled: true, word })),
    bandless: render(plain, ask({ asked: true, settled: true, word })),
    unworded: render({ ...plain, band }, ask({ asked: true, settled: true })),
    priceUnasked: render(plain, ask()),
    priceNone: render(plain, ask({ asked: true, settled: true })),
  }),
);

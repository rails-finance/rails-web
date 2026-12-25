// Run by scripts/test/price-lines-heading.test.mjs through tsx: the price
// chart's heading beside a pane over composed series, printed as JSON.
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { PriceInWords, PriceLinesHeading } = await import("../../components/shared/lifetime-flows-combined.tsx");
const { FlowsLevelsAskContext } = await import("../../components/shared/flows-charts-shown.tsx");

const { lineLess, pricePieces } = await import("../../lib/shared/flows-price.ts");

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
const words = (series, today = DAY, from = DAY - 5) =>
  renderToString(
    h(PriceInWords, {
      series: [series],
      selected: series,
      alone: lineLess(series, pricePieces(series, from, DAY), from, DAY),
      today,
      onPick: () => {},
    }),
  )
    .replace(/<!-- -->/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/<[^>]*>/g, "");
const ratio = {
  ...plain,
  asset: { symbol: "Debt to collateral ratio", address: null },
  health: true,
  unit: "ratio",
  noCarry: true,
  points: [[DAY, 0.453, 1]],
  print: (v) => `${(v * 100).toFixed(1)}%`,
  noneWhy: (d) => (d < DAY - 1 ? "sUSDe has no recent price" : null),
};
const ask = (over) => ({ asked: false, ask: () => {}, settled: false, ...over });
const word = "Soft-liquidation bands";
process.stdout.write(
  JSON.stringify({
    unasked: render(plain, ask({ word })),
    banded: render({ ...plain, band }, ask({ asked: true, settled: true, word })),
    bandless: render(plain, ask({ asked: true, settled: true, word })),
    unworded: render({ ...plain, band }, ask({ asked: true, settled: true })),
    priceUnasked: render(plain, ask()),
    inWords: words(ratio),
    closedDay: words({ ...plain, noCarry: true }, null),
    noDay: words({ ...ratio, points: [], noneWhy: () => "sUSDe has no recent price" }),
    unread: words({ ...plain, noCarry: true, unread: { through: DAY - 1, text: "Not read yet" } }),
    levelled: words({
      ...ratio,
      level: { points: [[DAY, 0.92, 1]], label: "Liquidation line", summary: "", here: { read: "", live: "" } },
    }),
    levelless: words({
      ...ratio,
      level: { points: [], label: "Liquidation line", summary: "", here: { read: "", live: "" } },
    }),
    bandWords: words({
      ...plain,
      noCarry: true,
      band: { ...band, here: { read: "", live: "" }, summary: "", formula: "" },
    }),
    twoDays: lineLess(plain, pricePieces({ ...plain, points: [[DAY - 1, 2000, 1]] }, DAY - 5, DAY), DAY - 5, DAY),
    priceNone: render(plain, ask({ asked: true, settled: true })),
  }),
);

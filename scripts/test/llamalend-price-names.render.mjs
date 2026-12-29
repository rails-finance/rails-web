// Run by scripts/test/llamalend-price-names.test.mjs through tsx: the Risk rows
// of the sample loan, each as its words with every icon as the name it is read
// aloud by.
import { readFileSync } from "node:fs";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { llamalendRiskRows } = await import("../../components/protocol/llamalend/llamalend-risk-slot.tsx");
const { PositionCardPanel } = await import("../../components/shared/position-card-panel.tsx");

const { chain } = JSON.parse(
  readFileSync(new URL("../fixtures/llamalend-position-page/sample.json", import.meta.url), "utf8"),
);
const said = (rows) =>
  renderToString(React.createElement(PositionCardPanel, { columns: [rows, []] }))
    .replace(/<img[^>]*alt="([^"]*)"[^>]*>/g, " [$1] ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const rows = llamalendRiskRows(chain)[1];
console.log(
  JSON.stringify({
    collateral: chain.collateralSymbol,
    borrowed: chain.borrowedSymbol,
    bands: said(rows.filter((r) => r.id === "bands")),
    oracle: said(rows.filter((r) => r.id === "oracle-price")),
  }),
);

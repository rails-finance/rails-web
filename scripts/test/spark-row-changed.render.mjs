// SparkLend listing rows, drawn as the card and as the table's row, where the
// account's newest event is after the row, level with it, or not sent.
import { createElement } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { renderToStaticMarkup } from "react-dom/server";
import "../verify/lib/server-only-hook.mjs";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { SparkPositionCard, viewFromSummary } = await import("../../components/protocol/spark/spark-position-card.tsx");
const { SPARK_POSITIONS_TABLE } = await import("../../components/protocol/spark/positions-table.tsx");
const { PositionsTable } = await import("../../components/shared/positions-table.tsx");

const fixture = JSON.parse(readFileSync("scripts/fixtures/spark-position-page/sample.json", "utf8"));
const row = { ...fixture.positions.data[0], lastBlockNumber: 100 };
const router = { push() {}, replace() {}, prefetch() {}, refresh() {}, back() {}, forward() {} };
const text = (node) =>
  renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router }, node))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
const draw = (r) => ({
  card: text(createElement(SparkPositionCard, { v: viewFromSummary(r) })),
  table: text(
    createElement(PositionsTable, {
      rows: [r],
      parts: SPARK_POSITIONS_TABLE,
      hrefFor: () => "/x",
      keyFor: () => "k",
    }),
  ),
});
console.log(
  "OUT" +
    JSON.stringify({
      later: draw({ ...row, latestEventBlock: 105 }),
      level: draw({ ...row, latestEventBlock: 100 }),
      unsent: draw({ ...row, latestEventBlock: undefined }),
    }),
);

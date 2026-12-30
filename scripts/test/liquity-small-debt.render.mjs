// Run by scripts/test/liquity-small-debt.test.mjs through tsx: a saved Liquity
// V2 adjustment with made-up amounts under 0.01. It had 100.5 BOLD of debt, took
// in 0.0072 BOLD and 0.0004 WETH from another Trove's liquidation, and repaid all
// but 0.0003 BOLD. The served numbers round to 0.01, 0.0004 and 0, as the api's do.
// Prints the debt and collateral sides of its sheet, and its explanation's debt.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const h = React.createElement;
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { useLiquityEventProse } = await import("@/components/protocol/liquity/event-prose-render");
const { useLiquityCells } = await import("@/components/protocol/liquity/liquity-cells");

const sample = new URL("../fixtures/liquity-v2-trove-page/redemptions.json", import.meta.url);
const [event, previousEvent] = JSON.parse(readFileSync(sample, "utf8")).timeline.events;
const ctx = event.context.data;
const put = (at, key, wei, served) => {
  at[key] = served;
  at.raw[key] = wei;
};
put(ctx.stateBefore, "debt", "100500000000000000000", 100.5);
put(previousEvent.context.data.stateAfter, "debt", "100500000000000000000", 100.5);
put(ctx.stateAfter, "debt", "300000000000000", 0);
const op = ctx.troveOperation;
put(op, "debtIncreaseFromRedist", "7200000000000000", 0.01);
put(op, "collIncreaseFromRedist", "400000000000000", 0.0004);
put(op, "debtChangeFromOperation", "-100506900000000000000", -100.51);

let cells;
const Probe = () => {
  const prose = useLiquityEventProse(event, previousEvent, undefined);
  cells = useLiquityCells({ ctx, txHash: event.txHash, blockNumber: event.blockNumber, prose, previousEvent });
  return null;
};
renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "small" } }, h(Probe)));
const row = (r) => [r.key, r.amount.text];
console.log(
  JSON.stringify(
    Object.fromEntries(
      cells.sheet.sides.map((s) => [
        s.side,
        { rows: Object.fromEntries(s.rows.map(row)), before: s.before?.amount.text ?? null, total: s.totalAmount.text },
      ]),
    ),
  ),
);

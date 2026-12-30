// Run by scripts/test/trove-liquidation-split.test.mjs through tsx: a Trove
// liquidated while collateral and debt from other liquidations were waiting
// for it. The saved liquidated sample with made-up amounts: 133.1265 WETH and
// 97,028.09 BOLD recorded, 2 WETH and 1,500 BOLD waiting, 40 BOLD of interest.
// TroveManager applies the waiting amounts first (getLatestTroveData), so its
// logs state 135.1265 WETH and 98,568.09 BOLD. Prints each side of the sheet,
// with the page's replay and without it.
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
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { liquityV2FlowEvents, liquityFocusEvents, replayLiquity } = await import("@/lib/shared/liquity-flows");
const { familyLife } = await import("@/lib/liquity/family-life");
const { useLiquityEventProse } = await import("@/components/protocol/liquity/event-prose-render");
const { useLiquityCells } = await import("@/components/protocol/liquity/liquity-cells");

const sample = new URL("../fixtures/liquity-v2-trove-page/liquidated.json", import.meta.url);
const events = JSON.parse(readFileSync(sample, "utf8")).timeline.events.reverse();
const event = events.at(-1);
const previousEvent = events.at(-2);
const ctx = event.context.data;
const op = ctx.troveOperation;
const wei = (n) => String(BigInt(Math.round(n * 1e6)) * 10n ** 12n);
const recorded = previousEvent.context.data.stateAfter;
const coll = recorded.coll + 2;
const debt = Number((recorded.debt + 1500 + 40).toFixed(2));
const price = Number(((debt * 1.09) / coll).toFixed(2));
ctx.stateBefore.debt = recorded.debt;
ctx.stateBefore.raw.debt = wei(recorded.debt);
ctx.collateralPrice = price;
const logged = {
  collIncreaseFromRedist: 2,
  debtIncreaseFromRedist: 1500,
  collChangeFromOperation: -coll,
  debtChangeFromOperation: -debt,
};
for (const [k, n] of Object.entries(logged)) {
  op[k] = n;
  op.raw[k] = wei(n);
}
const gas = Number((coll / 200).toFixed(4));
const toPool = Number(((debt * 1.05) / price).toFixed(4));
Object.assign(ctx.liquidation, {
  debtOffsetBySP: debt,
  collGasCompensation: gas,
  collSentToSP: toPool,
  collSurplus: Number((coll - gas - toPool).toFixed(4)),
  price,
});

const number = (text) => Number(text.replace(/,/g, "").replace("\u2212", "-").split(" ")[0]);
const sheetUnder = (value) => {
  let sheet;
  const Probe = () => {
    const prose = useLiquityEventProse(event, previousEvent, undefined);
    ({ sheet } = useLiquityCells({
      ctx,
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      prose,
      previousEvent,
    }));
    return null;
  };
  const body = value ? h(FlowFocusContext.Provider, { value }, h(Probe)) : h(Probe);
  renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "waiting" } }, body));
  const row = (r) => ({ label: r.label, amount: number(r.amount.text), cents: r.usd.cents });
  return Object.fromEntries(
    sheet.sides.map((s) => [
      s.side,
      {
        before: row(s.before),
        rows: s.rows.map(row),
        total: number(s.totalAmount.text),
        parts: s.before.amount.info.inputs.map((i) => [i.label, number(i.value)]),
      },
    ]),
  );
};
const flows = liquityV2FlowEvents(events);
const legs = Object.fromEntries(
  replayLiquity([...flows])
    .at(-1)
    .legs.map((l) => [l.bucket, l.amount]),
);
const { collSeized, surplus, debtCleared } = familyLife(flows).liquidated;
console.log(
  JSON.stringify({
    replay: sheetUnder({ model: null, events: liquityFocusEvents(flows, "WETH", "BOLD"), read: "done" }),
    alone: sheetUnder(null),
    legs,
    life: { collSeized, surplus, debtCleared },
    logged: { coll, debt, taken: gas + toPool, surplus: ctx.liquidation.collSurplus },
  }),
);

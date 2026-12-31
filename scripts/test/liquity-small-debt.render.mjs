// Run by scripts/test/liquity-small-debt.test.mjs through tsx: a saved Liquity
// V2 adjustment with made-up amounts under 0.01. It had 100.5 BOLD of debt, took
// in 0.0072 BOLD and 0.0004 WETH from another Trove's liquidation, and repaid all
// but 0.0003 BOLD. The served numbers round to 0.01, 0.0004 and 0, as the api's do.
// The other events move under 0.01 BOLD or WETH, or nothing. Prints each one's
// debt and collateral sides, and its explanation.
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

const { ProseSentenceText } = await import("@/components/protocol/liquity/event-prose-render");

const { liquitySpine } = await import("@/components/protocol/liquity/liquity-spine");
const { liquityL1Label, liquityT1Words } = await import("@/lib/liquity/event-prose");
const { exportActionLabel, getEventActionKey } = await import("@/lib/shared/event-filter-helpers");

const { LiquityEventCard } = await import("@/components/protocol/liquity/liquity-event-card");
const { InTimeline } = await import("./spine-flank-caption.providers.tsx");
const { timelineRow } = await import("./timeline-row-name.mjs");

const sample = new URL("../fixtures/liquity-v2-trove-page/redemptions.json", import.meta.url);
const saved = readFileSync(sample, "utf8");
const put = (at, key, wei, served) => {
  at[key] = served;
  at.raw[key] = wei;
};
/** The sample's adjustment with 100.5 BOLD before it, and these amounts in wei. */
function draw({ debtAfter, debt = "0", coll = "0", redistDebt = "0", redistColl = "0", first = false }) {
  const [event, saidBefore] = JSON.parse(saved).timeline.events;
  const ctx = event.context.data;
  const served = (wei, places) => Number((Number(wei) / 1e18).toFixed(places));
  put(ctx.stateBefore, "debt", "100500000000000000000", 100.5);
  put(saidBefore.context.data.stateAfter, "debt", "100500000000000000000", 100.5);
  put(ctx.stateAfter, "debt", debtAfter, served(debtAfter, 2));
  const op = ctx.troveOperation;
  put(op, "debtIncreaseFromRedist", redistDebt, served(redistDebt, 2));
  put(op, "collIncreaseFromRedist", redistColl, served(redistColl, 4));
  put(op, "debtChangeFromOperation", debt, served(debt, 2));
  put(op, "collChangeFromOperation", coll, served(coll, 4));
  // The earliest event a page holds reads its before from its log alone.
  const previousEvent = first ? undefined : saidBefore;
  let cells;
  let words;
  let copied;
  const Probe = () => {
    const prose = useLiquityEventProse(event, previousEvent, undefined);
    cells = useLiquityCells({ ctx, txHash: event.txHash, blockNumber: event.blockNumber, prose, previousEvent });
    copied = prose.title;
    words = prose.L4.map((s, i) => h(ProseSentenceText, { key: i, s, ctx, coords: {}, eventId: event.id }));
    return null;
  };
  const page = (child) => renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "small" } }, child));
  page(h(Probe));
  const spine = liquitySpine(event, false);
  return {
    spine: spine.icon ?? "tokens",
    legs: (spine.warningLegs ?? []).map((l) => [l.label, l.value, l.symbol]),
    row: timelineRow(page(h(InTimeline, null, h(LiquityEventCard, { event, previousEvent, isLast: false })))),
    titles: [liquityL1Label(ctx), liquityT1Words(ctx).kind],
    copied,
    ltvBefore: cells.cells
      .find((c) => c.key === "ratio")
      .value.before?.info.inputs.map((i) => [i.label, i.value, i.kind, i.note]),
    filter: [getEventActionKey(event), exportActionLabel(event)],
    words: page(words)
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " "),
    ...Object.fromEntries(
      cells.sheet.sides.map((s) => [
        s.side,
        {
          rows: Object.fromEntries(s.rows.map((r) => [r.key, r.amount.text])),
          before: s.before?.amount.text ?? null,
          total: s.totalAmount.text,
          untouched: s.untouched ?? null,
          interest: s.carry.find((r) => r.key === "interest")?.sub[0].amount.text ?? null,
        },
      ]),
    ),
  };
}
console.log(
  JSON.stringify({
    took_in: draw({ debtAfter: "111000000000000000000", redistDebt: "10500000000000000000", first: true }),
    left: draw({
      debtAfter: "300000000000000",
      debt: "-100506900000000000000",
      redistDebt: "7200000000000000",
      redistColl: "400000000000000",
    }),
    repaid: draw({ debtAfter: "100497000000000000000", debt: "-3000000000000000" }),
    borrowed: draw({ debtAfter: "100503000000000000000", debt: "3000000000000000" }),
    out: draw({ debtAfter: "100497000000000000000", debt: "-3000000000000000", coll: "-4000000000000000" }),
    accrued: draw({ debtAfter: "110511200000000000000", debt: "10004000000000000000" }),
    none: draw({ debtAfter: "100500000000000000000" }),
    joined: draw({ debtAfter: "100600000000000000000", redistDebt: "100000000000000000" }),
    joined_both: draw({
      debtAfter: "100600000000000000000",
      redistDebt: "100000000000000000",
      redistColl: "20000000000000000",
    }),
    joined_small: draw({
      debtAfter: "100597000000000000000",
      debt: "-3000000000000000",
      redistDebt: "100000000000000000",
    }),
    wei: draw({ debtAfter: "100500000000000000001", redistDebt: "1" }),
  }),
);

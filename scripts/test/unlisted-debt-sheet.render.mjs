// Prints the Compound V2 sheet of an event that leaves no debt the events
// show, on an account whose live read finds one and on one whose does not
// (unlisted-debt-sheet.test.mjs).
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const h = React.createElement;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { EventSheetView } = await import("@/components/shared/event-sheet");
const { useCompoundV2Sheet } = await import("@/components/protocol/compound-v2/compound-v2-event-sheet");
const { CTokenLedgerContext } = await import("@/components/shared/ctoken-event-ledger");
const { UnlistedDebtContext } = await import("@/components/shared/unlisted-debt-context");
const { FlowFocusContext } = await import("@/components/shared/flow-focus-context");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { compoundV2FlowRows, compoundV2RowPrices } = await import("@/lib/compound-v2/flows");
const C = await import("@/lib/shared/ctoken-flows");

const f = JSON.parse(readFileSync("scripts/verify/fixtures/compound-v2-flows.json", "utf8")).fixtures.find(
  (x) => x.name === "closed-repaid-transfers",
);
const rows = compoundV2FlowRows(f.events, new Map([...compoundV2RowPrices(f.events), ...Object.entries(f.prices)]));
const opts = { vocab: { brand: "Compound", receipt: "cToken" }, now: f.events.at(-1).timestamp + 60, live: null };
const rp = C.ctokenFlowReplay(rows, opts);
const value = {
  model: buildFlowModel(C.ctokenFlowTimeline(rows, opts)),
  events: C.ctokenFocusEvents(rp),
  read: "done",
};
const states = C.ctokenEventStates(rp);
const owes = (e) => states.get(e.id)?.balances.debt.some((b) => b.amount > 1e-6);
const at = {
  repaid: f.events.filter((e) => e.context.data.eventType === "repay" && !owes(e)).at(-1),
  owing: f.events.find(owes),
};

function Sheet({ e }) {
  const sheet = useCompoundV2Sheet({ ctx: e.context.data, eventId: e.id, label: e.actionLabel ?? "Repay" });
  return sheet ? h(EventSheetView, { sheet, breakdown: false }) : null;
}
const draw = (e, unlisted) =>
  renderToStaticMarkup(
    h(
      UnlistedDebtContext.Provider,
      { value: unlisted },
      h(
        FlowFocusContext.Provider,
        { value },
        h(CTokenLedgerContext.Provider, { value: { states, brand: "Compound" } }, h(Sheet, { e })),
      ),
    ),
  );
console.log(
  JSON.stringify(
    Object.fromEntries(
      Object.entries(at).flatMap(([k, e]) => [
        [k, draw(e, false)],
        [`${k}Unlisted`, draw(e, true)],
      ]),
    ),
  ),
);

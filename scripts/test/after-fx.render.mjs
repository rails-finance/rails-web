// Run by scripts/test/after-fx.test.mjs through tsx: an f(x) position after
// each event as the Chart draws it, beside what the event's Figures state.
import { readFileSync } from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { fxAfter } = await import("@/components/protocol/fx/read-after");
const { useFxSheet } = await import("@/components/protocol/fx/fx-sheet");
const { SheetCollectContext } = await import("@/components/shared/group-sheet");
const { FxSocializedReadsContext } = await import("@/lib/fx/socialized-reads");
const { compareEventsInOrder } = await import("@/lib/shared/event-order");
const { buildFxTimeline } = await import("@/lib/sources/api/fx-timeline");

const UNIT = { symbol: "fxUSD", scale: 2 };
const h = React.createElement;
const load = (name) => {
  const f = JSON.parse(readFileSync(`scripts/fixtures/fx-position-page/${name}.json`, "utf8"));
  return { events: buildFxTimeline(f.timeline).events.sort(compareEventsInOrder), reads: f.reads.reads };
};
/** The card's sheet over the fixture's reads, as a group's member draws it. */
const sheetOf = (e, reads) => {
  let out;
  const Row = () => {
    out = useFxSheet({
      ctx: e.context.data,
      txHash: e.txHash,
      blockNumber: e.blockNumber,
      normalizedSymbol: "stETH",
      active: false,
    });
    return null;
  };
  renderToStaticMarkup(
    h(
      SheetCollectContext.Provider,
      { value: () => () => {} },
      h(FxSocializedReadsContext.Provider, { value: { reads, leads: new Set() } }, h(Row)),
    ),
  );
  return out;
};
const rows = {};
for (const name of ["sample", "open", "liquidated", "pool-liquidation", "unpriced"]) {
  const { events, reads } = load(name);
  rows[name] = events.map((e) => {
    const at = events.filter((x) => x.blockNumber === e.blockNumber && x.context.data.eventType !== "transfer");
    const sheet = sheetOf(e, reads);
    return {
      kind: e.context.data.eventType,
      block: e.blockNumber,
      last: at.at(-1)?.txHash === e.txHash,
      totals: sheet?.sides.map((s) => s.total.cents ?? null) ?? null,
      after: fxAfter(e, { reads }, UNIT, at),
      unread: fxAfter(e, null, UNIT, at),
    };
  });
}
const { events, reads } = load("sample");
const repaid = events.find((e) => e.blockNumber === 23846336);
/** An earlier event of the same transaction, whose row states other balances. */
const partway = {
  ...repaid,
  id: "0",
  context: { ...repaid.context, data: { ...repaid.context.data, collAfter: "9", debtAfter: "9" } },
};
process.stdout.write(
  JSON.stringify({
    rows,
    twice: fxAfter(repaid, { reads }, UNIT, [repaid, { ...repaid, id: "2" }]).of ?? null,
    partway: [{ reads }, null].map((s) => fxAfter(partway, s, UNIT, [partway, repaid])),
    earlier: fxAfter(repaid, { reads }, UNIT, [repaid, { ...repaid, id: "2", txHash: "0x2" }]),
    later: fxAfter(repaid, { reads }, UNIT, [{ ...repaid, id: "2", txHash: "0x2" }, repaid]),
  }),
);

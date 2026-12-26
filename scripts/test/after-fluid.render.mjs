// Run by scripts/test/after-fluid.test.mjs through tsx: Fluid's position after
// each event as the Chart draws it, beside what the event's Figures state.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { fluidAfter } = await import("@/components/protocol/fluid/read-after");
const { fluidSheet } = await import("@/components/protocol/fluid/fluid-sheet");
const { coordsFor } = await import("@/lib/fluid/explainer-clauses");
const { fluidFlowEvents, fluidFlowTimeline } = await import("@/lib/fluid/flows");
const { noneWords } = await import("@/lib/shared/after-totals");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");
const { inChainOrder } = await import("@/lib/shared/event-order");

const eventsOf = (name) => JSON.parse(readFileSync(`scripts/fixtures/fluid-position-page/${name}.json`, "utf8")).events;
const USDC = { unit: { symbol: "USDC", scale: 2 }, borrower: true };
const beside = (event, chart = USDC) => {
  const ctx = event.context.data;
  const sheet = fluidSheet({
    ctx,
    coords: coordsFor(event),
    opening: false,
    facts: null,
    eventId: event.id,
    addresses: {},
  });
  const ratio = sheet?.panels.flatMap((p) => p.stats ?? p.rows ?? []).find((s) => s.key === "position-ratio")?.value;
  return {
    id: event.id,
    kind: ctx.eventType,
    block: event.blockNumber,
    ratio: ratio?.text ?? null,
    totals: sheet?.sides.map((s) => s.totalAmount?.value ?? null) ?? null,
    after: fluidAfter(event, chart),
  };
};
const withData = (e, data) => ({ ...e, context: { ...e.context, data: { ...e.context.data, ...data } } });

const sample = eventsOf("sample");
const last = sample.at(-1);
// A borrow, a liquidation and a transfer in one block, by log order.
const inBlock = [
  [30, withData(last, { colAfter: "10", debtAfter: "300000" })],
  [
    40,
    withData(
      sample.find((e) => e.actionType === "liquidated"),
      { liqSupplyAfter: "8", liqBorrowAfter: "200000" },
    ),
  ],
  [50, withData(last, { eventType: "transfer", colAfter: "8", debtAfter: "200000" })],
].map(([log, e]) => ({
  ...withData(e, { oraclePriceAtBlock: { debtPerCol: 50_000, exact: "50000", source: "fluid-oracle", oracle: "0x0" } }),
  id: `x:${log}:1309`,
  blockNumber: 26_000_000,
  txHash: `0x${log}`,
  txIndex: log,
  logIndex: log,
}));

const unpriced = eventsOf("unpriced");
// One has no priced event within 7 days, the other one of the day before.
const gap = unpriced.find((e) => e.blockNumber === 21200314);
const near = unpriced.find((e) => e.blockNumber === 23813659);
const chartOf = (events) =>
  fluidFlowTimeline(fluidFlowEvents(events), {
    collSymbol: "WBTC",
    debtSymbol: "USDC",
    now: unpriced.at(-1).timestamp + 86_400,
    open: true,
    live: null,
    daily: null,
  });
const line = chartOf(unpriced);
const never = chartOf(unpriced.map((e) => withData(e, { oraclePriceAtBlock: null })));
const said = (event, chart) => noneWords(fluidAfter(event, USDC), buildFlowModel(chart));
const supplyOnly = eventsOf("supply-only");
process.stdout.write(
  JSON.stringify({
    rows: sample.map((e) => beside(e)),
    emptied: beside(eventsOf("reopened").at(-1)),
    inBlock: inChainOrder(inBlock.toReversed()).map((e) => beside(e)),
    gap: beside(gap),
    near: beside(near),
    said: [said(gap, line), said(near, line), said(gap, never)],
    lineSays: JSON.stringify(line.days).match(/WBTC (?:priced at|has no figure)[^"]*/g),
    emptiedNoPrice: fluidAfter(withData(gap, { colAfter: "0", debtAfter: "0" }), USDC),
    supplyOnly: beside(supplyOnly.at(-1), { unit: { symbol: "sUSDe", scale: 2 }, borrower: false }),
    unread: fluidAfter({ ...last, decimalsUnread: [{ address: "0x01", label: "WBTC", noReload: true }] }, USDC),
  }),
);

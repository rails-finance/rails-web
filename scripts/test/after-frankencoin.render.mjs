// Run by scripts/test/after-frankencoin.test.mjs through tsx: a Frankencoin
// position after each event as the Chart draws it, beside what the event's
// Figures state.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const { frankencoinAfter } = await import("@/components/protocol/frankencoin/read-after");
const { frankencoinOpeningSheet, frankencoinSheet } = await import(
  "@/components/protocol/frankencoin/frankencoin-sheet"
);
const { frankencoinHeld } = await import("@/lib/frankencoin/held");

const UNITS = { collateral: { symbol: "WETH", scale: 4 }, debt: { symbol: "ZCHF", scale: 1 } };
const eventsOf = (name) =>
  JSON.parse(readFileSync(`scripts/fixtures/frankencoin-position-page/${name}.json`, "utf8")).timeline.events;
const beside = (events) => {
  const held = frankencoinHeld(events);
  return events.map((e) => {
    const ctx = e.context.data;
    const sheet = frankencoinSheet({
      ctx,
      coords: { txHash: e.txHash, blockNumber: e.blockNumber, position: ctx.position, hub: ctx.hub },
      facts: null,
      read: null,
      held: held[e.id],
      forcedSettlement: false,
    });
    return {
      id: e.id,
      kind: ctx.eventType,
      block: e.blockNumber,
      totals: sheet?.sides.map((s) => [s.totalAmount.text, s.totalAmount.info.summary]) ?? null,
      after: frankencoinAfter(e, UNITS, held[e.id]),
    };
  });
};
const rows = Object.fromEntries(["sample", "minted-again", "closed", "expired"].map((n) => [n, beside(eventsOf(n))]));
const [deposit] = eventsOf("expired").filter((e) => e.context.data.eventType === "add_collateral");
const closed = JSON.parse(readFileSync("scripts/fixtures/frankencoin-position-page/closed.json", "utf8"));
const original = closed.timeline.events.find((e) => e.context.data.eventType === "open");
const { opening } = closed.reads[original.id];
const sheetOfOpening = frankencoinOpeningSheet({ opening, ctx: original.context.data, coords: {} });
const understated = structuredClone(deposit);
understated.context.data.collateralUnderstated = true;
process.stdout.write(
  JSON.stringify({
    rows,
    opened: frankencoinAfter(original, UNITS, undefined, opening),
    openedFigures: sheetOfOpening.sides.map((s) => [s.side, s.totalAmount.value]),
    understated: frankencoinAfter(understated, UNITS),
    other: frankencoinAfter({ context: {} }, UNITS),
  }),
);

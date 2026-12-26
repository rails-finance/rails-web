// Run by scripts/test/after-tokens.test.mjs through tsx: the Chart's position
// after an event on a family whose chart is in a token, beside its Figures.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { morphoAfter } = await import("@/components/protocol/morpho/read-after");
const { morphoSheet } = await import("@/components/protocol/morpho/morpho-sheet");
const { morphoHealthMove } = await import("@/lib/morpho/use-market-at-block");
const { morphoFixtureBlocks } = await import("@/lib/morpho/position-page-fixture");

const { chain, timeline, prices } = JSON.parse(
  readFileSync("scripts/fixtures/morpho-position-page/sample.json", "utf8"),
);
const { events } = timeline;
const blocks = morphoFixtureBlocks({ chain, events, prices });
const UNIT = { symbol: "USDC", scale: 2 };
const readOf = (e) => (blocks[e.blockNumber] ? { status: "ok", ...blocks[e.blockNumber] } : { status: "miss" });

/** The event as Figures and the Chart state it. */
const beside = (event) => {
  const ctx = event.context.data;
  const read = readOf(event);
  const coords = { txHash: event.txHash, blockNumber: event.blockNumber, marketId: ctx.marketId };
  const move = morphoHealthMove(ctx, read, event.blockNumber);
  const sheet = morphoSheet({ ctx, coords, flows: event.flows, label: "", read, move });
  const ltv = sheet.panels.flatMap((p) => p.stats ?? p.rows ?? []).find((s) => s.key === "ltv")?.value;
  return {
    id: event.id,
    kind: ctx.eventType,
    ltv: ltv?.text ?? null,
    totals: sheet.sides.map((s) => s.totalAmount?.value ?? null),
    after: morphoAfter(event, read, UNIT, false),
  };
};
const last = events.find((e) => e.blockNumber === 26557785);
const emptied = events.filter((e) => e.blockNumber === 25122785).at(-1);
const withData = (e, data) => ({ ...e, context: { ...e.context, data: { ...e.context.data, ...data } } });
const zero = (r) => ({ ...r, prev: { ...r.prev, price: 0 }, at: { ...r.at, price: 0 } });
const supply = withData(last, {
  eventType: "supply",
  collateralAfter: "0",
  debtBefore: undefined,
  debtAfter: undefined,
  suppliedAfter: "5000.25",
});
const MISS = { status: "miss" };
process.stdout.write(
  JSON.stringify({
    rows: events.map(beside),
    loading: morphoAfter(last, { status: "loading" }, UNIT, false),
    failed: morphoAfter(last, MISS, UNIT, false),
    noPrice: morphoAfter(last, zero(readOf(last)), UNIT, false),
    hidden: morphoAfter(last, readOf(last), UNIT, true),
    // None of the collateral is left, so no price is needed.
    emptied: morphoAfter(emptied, MISS, UNIT, false),
    noInterest: morphoAfter(withData(last, { debtAfter: undefined }), readOf(last), UNIT, false),
    supply: morphoAfter(supply, MISS, UNIT, false),
    unscaled: morphoAfter(
      { ...last, decimalsUnread: [{ address: "0x01", label: "wstETH" }] },
      readOf(last),
      UNIT,
      false,
    ),
    both: morphoAfter(withData(last, { suppliedAfter: "10" }), readOf(last), UNIT, false),
  }),
);

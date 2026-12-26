// Run by scripts/test/after-alchemix.test.mjs through tsx: an Alchemix V3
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
const { alchemixAfter, blockTxs } = await import("@/components/protocol/alchemix/read-after");
const { alchemixSheet } = await import("@/components/protocol/alchemix/alchemix-event-sheet");
const { readingsBefore } = await import("@/lib/alchemix/readings");
const { alchemixFlowEvents, alchemixFlowReplay, alchemixFlowTimeline } = await import("@/lib/alchemix/flows");
const { buildFlowModel } = await import("@/lib/shared/flows-timeline");

const LINE = {
  "eth-alusd": { unit: { symbol: "USDC", scale: 2 }, decimals: 6, mytSymbol: "mixUSDC" },
  "eth-aleth": { unit: { symbol: "WETH", scale: 6 }, decimals: 18, mytSymbol: "mixWETH" },
};
const load = (name) => JSON.parse(readFileSync(`scripts/fixtures/alchemix-position-page/${name}.json`, "utf8"));
const aroundOf = (f, events) => ({
  ...LINE[f.lineKey],
  before: readingsBefore(events),
  txsAt: blockTxs(events),
  coords: { chainId: 1, lineKey: f.lineKey, tokenId: f.tokenId },
});
const beside = (e, around) => {
  const c = e.context.data;
  const sheet = alchemixSheet({
    legs: [e],
    state: c.stateAtBlockFromReading,
    before: around.before.get(e.blockNumber) ?? null,
    mytSymbol: around.mytSymbol,
    syntheticSymbol: c.syntheticSymbol,
    unit: { symbol: around.unit.symbol, decimals: around.decimals },
    ratios: null,
    coords: around.coords,
  });
  const stats = sheet?.panels.flatMap((p) => p.stats ?? p.rows ?? []) ?? [];
  return {
    kind: c.eventType,
    block: e.blockNumber,
    totals: sheet?.sides.map((s) => Number(s.totalAmount.value)) ?? null,
    ltv: stats.find((s) => s.key === "ltv")?.value.text ?? null,
    after: alchemixAfter(e, around),
  };
};

const out = { rows: {} };
for (const name of ["sample", "closed", "reopened", "repaid"]) {
  const f = load(name);
  const around = aroundOf(f, f.timeline.events);
  out.rows[name] = f.timeline.events.map((e) => beside(e, around));
}

// The burn of the alUSD sample, changed one thing at a time.
const f = load("sample");
const events = f.timeline.events;
const at = events.findIndex((e) => e.actionType === "burn");
const burn = events[at];
const as = (state, more = {}) => ({
  ...burn,
  ...more,
  context: {
    ...burn.context,
    data: {
      ...burn.context.data,
      stateAtBlockFromReading: { ...burn.context.data.stateAtBlockFromReading, ...state },
    },
  },
});
const after = (event, list = events.with(at, event)) => alchemixAfter(event, aroundOf(f, list));
const unread = { status: "unavailable", blockNumber: null, debtRaw: null, collateralRaw: null, sharePriceRaw: null };
const redemption = events.find((e) => e.blockNumber === 26459200);
const noPrice = as({ sharePriceRaw: null });
const other = as({}, { txHash: "0xother", id: "0xother:1" });
out.cases = {
  unread: after(as({ ...unread, reason: "reading-stale" })),
  noPrice: after(noPrice),
  emptiedNoPrice: after(as({ sharePriceRaw: null, collateralRaw: "0" })),
  twoTxs: alchemixAfter(burn, aroundOf(f, [...events, other])),
  // The burn before the redemption has no reading: its Figures state no total.
  beforeUnread: beside(redemption, aroundOf(f, events.with(at, as(unread)))),
  firstWithNoneBefore: beside(redemption, aroundOf(f, [redemption])),
  v2: alchemixAfter(load("repaid").v2History.events[0], aroundOf(f, events)),
};

// The chart's days, with no reading on 1 Oct 2026: the last share price stands.
const rows = alchemixFlowEvents(events, 6);
const model = buildFlowModel(
  alchemixFlowTimeline(alchemixFlowReplay(rows), {
    underlyingSymbol: "USDC",
    mytSymbol: "mixUSDC",
    syntheticSymbol: "alUSD",
    chainId: 1,
    lineKey: f.lineKey,
    now: events[0].timestamp + 86_400,
    live: null,
  }),
);
const start = model.start / 86_400_000;
out.held = {
  readDay: model.unsure.get(20766 - start) ?? null,
  noReading: model.unsure.get(20767 - start) ?? null,
};
out.unit = model.unit;
process.stdout.write(JSON.stringify(out));

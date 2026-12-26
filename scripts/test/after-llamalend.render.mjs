// Run by scripts/test/after-llamalend.test.mjs through tsx: a LlamaLend
// position after an event as the Chart draws it, beside what the event's
// Figures state, and the chart's days where the swapped part is not stored.
import { readFileSync } from "node:fs";
import * as React from "react";

globalThis.React = React;
const { llamalendAfter } = await import("@/components/protocol/llamalend/read-after");
const { llamalendSheet } = await import("@/components/protocol/llamalend/llamalend-sheet");
const { llamalendEventFigures } = await import("@/lib/llamalend/event-figures");
const { llamalendFlowEvents, llamalendFlowTimeline } = await import("@/lib/llamalend/flows");
const { buildFlowModel, stateAt } = await import("@/lib/shared/flows-timeline");
const { flowSegmentProv } = await import("@/lib/shared/flows-timeline-provenance");

const UNIT = { symbol: "crvUSD", scale: 2 };
const f = JSON.parse(readFileSync("scripts/fixtures/llamalend-position-page/sample.json", "utf8"));
const { events } = f.timeline;
const byBlock = (b) => events.find((e) => e.blockNumber === b);
const stateOf = (b, over = {}) => ({ before: f.reads.states[b], after: { ...f.reads.states[b], ...over } });
const after = (e, state, at = [e]) => llamalendAfter(e, state, UNIT, f.user, at);
const figures = (e, state) =>
  llamalendSheet({
    ctx: e.context.data,
    state,
    f: llamalendEventFigures(e.context.data, state),
    coords: { txHash: e.txHash, blockNumber: e.blockNumber, controller: f.controller, user: f.user },
    loanDiscount: null,
  }).sides.map((s) => s.total.cents ?? null);
const both = (b, over) => ({
  after: after(byBlock(b), stateOf(b, over)),
  figures: figures(byBlock(b), stateOf(b, over)),
});
const repay = byBlock(24335500);
const inWeth = {
  ...repay,
  context: { ...repay.context, data: { ...repay.context.data, borrowedSymbol: "tBTC", borrowedIsCrvusd: false } },
};

/** The rows with the server's stored state taken off those `cut` picks. */
const without = (cut) =>
  events.map((e) => {
    if (!cut(e)) return e;
    const raw = Object.fromEntries(Object.entries(e.context.data.raw).filter(([k]) => !k.startsWith("state")));
    return { ...e, context: { ...e.context, data: { ...e.context.data, raw } } };
  });
const states = new Map(
  Object.entries(f.reads.states).flatMap(([b, s]) =>
    s.hasLoan ? [[Number(b), { coll: BigInt(s.collateralRaw), debt: BigInt(s.debtRaw) }]] : [],
  ),
);
const DAY = 86_400;
const days = (list, live) => {
  const rows = llamalendFlowEvents(list, null, states);
  const now = rows.at(-1).ts + 5 * DAY;
  const t = llamalendFlowTimeline(rows, { collSymbol: "WETH", debtSymbol: "crvUSD", now, open: true, live });
  const m = buildFlowModel(t);
  const at = (stop) => {
    const { collateral } = stateAt(m, stop);
    const [held] = collateral.bar;
    return {
      now: collateral.now / 10 ** t.unit.scale,
      leaves: held.leaves ?? null,
      receipt: flowSegmentProv(held, "collateral", "now", stop >= m.liveStop, m.daily, t.unit).summary,
    };
  };
  const stopOf = (e) => Math.floor(e.timestamp / DAY) - Math.floor(rows[0].ts / DAY);
  return {
    borrow: at(stopOf(byBlock(24048700))),
    repay: at(stopOf(repay)),
    later: at(stopOf(repay) + 2),
    live: at(m.liveStop),
  };
};
const LIVE = { price: 2470, coll: 21.2, debt: 43825.3 };
process.stdout.write(
  JSON.stringify({
    swapped: both(24335500),
    unswapped: both(24048700),
    inWeth: after(inWeth, stateOf(24335500)),
    unpriced: after(repay, stateOf(24335500, { priceOracleRaw: null })),
    missed: after(repay, null),
    twice: after(repay, stateOf(24335500), [repay, { ...repay, id: "2" }]).of ?? null,
    earlier: after(repay, stateOf(24335500), [repay, { ...repay, id: "2", txHash: "0x2" }]),
    days: {
      stored: days(events, { ...LIVE, converted: 1950 }),
      none: days(
        without(() => true),
        { ...LIVE, converted: 1950 },
      ),
      last: days(
        without((e) => e === repay),
        { ...LIVE, converted: null },
      ),
    },
  }),
);

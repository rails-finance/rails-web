// A ledger row's receipt lists what the row is worked from: a running total its
// events' count and dates, interest its balance and flows, the event's row its
// legs (lib/shared/event-ledger.ts, lib/shared/flow-focus.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { buildFlowModel, daysFromEvents, flowLeg, lineSpan, stateAt } = await import(
  "../../lib/shared/flows-timeline.ts"
);
const { eventCum, eventAssetSum, assetTokenSum } = await import("../../lib/shared/flow-focus.ts");
const { tokenLedger } = await import("../../lib/shared/event-ledger.ts");
const { flowSegmentProv } = await import("../../lib/shared/flows-timeline-provenance.ts");

const D0 = 19_000;
const DAY = 86_400;
const buckets = [
  { key: "in", side: "collateral", dir: "in", label: "Deposited", event: "Deposit" },
  { key: "out", side: "collateral", dir: "out", label: "Withdrawn", event: "Withdraw" },
];
const deposit = (id, day, amount, held, raw = false) => ({
  id,
  ts: (D0 + day) * DAY + 60,
  block: 100 + day,
  tx: `0x${id}`,
  tick: "collateral",
  legs: [
    raw
      ? { bucket: "in", symbol: "WETH", amount, usd: amount * 10 }
      : flowLeg({ bucket: "in", symbol: "WETH", amount, price: 10, block: 100 + day, priceNote: "oracle" }),
  ],
  balances: [{ asset: "weth", symbol: "WETH", side: "collateral", amount: held }],
  prices: [{ asset: "weth", usd: 10 }],
});
const modelOf = (events) =>
  buildFlowModel({
    buckets,
    days: daysFromEvents(
      buckets.map((b) => b.key),
      events,
    ),
    today: D0 + 30,
    live: { collateralUsd: 70, debtUsd: 0 },
    dailyPrices: {},
  });

test("a deposit's ledger counts the earlier deposits, dates them, and lists the interest's two figures", () => {
  const events = [deposit("a", 0, 1, 1), deposit("b", 5, 2, 3.1), deposit("c", 9, 4, 7.3)];
  const model = modelOf(events);
  const cum = eventCum(model, events, "c");
  const sum = eventAssetSum(model, events, "collateral", cum, "c", [
    { symbol: "WETH", amount: 7.3, before: 3.3, price: 10 },
  ]);
  const { rows } = tokenLedger({
    model,
    side: "collateral",
    ev: events[2],
    sum: assetTokenSum(sum),
    usd: null,
  });
  const by = Object.fromEntries(rows.map((r) => [r.role, r]));
  assert.deepEqual(by.before.span(true), { events: 2, first: events[0].ts, last: events[1].ts });
  assert.deepEqual(by.before.span(false), { events: 3, first: events[0].ts, last: events[2].ts });
  assert.deepEqual(
    by.event.moved.map((m) => m.amount),
    [4],
  );
  assert.equal(by.interest.of.balance, 7.3);
  assert.ok(Math.abs(by.interest.of.flows - 7) < 1e-9);
});

test("a dollar sum leaves an event with no price out of its count, and names it", () => {
  const events = [deposit("a", 0, 1, 1), deposit("b", 5, 2, 3), deposit("c", 9, 4, 7)];
  events[0].legs = [{ bucket: "in", symbol: "WETH", amount: 1, usd: null, price: null, leftOut: 1 }];
  const model = modelOf(events);
  const span = { events: 2, first: events[1].ts, last: events[2].ts, out: [{ symbol: "WETH", events: 1 }] };
  assert.deepEqual(lineSpan(model, 9, "in"), span);
  const cum = eventCum(model, events, "c");
  const sum = eventAssetSum(model, events, "collateral", cum, "c", [
    { symbol: "WETH", amount: 7, before: 3, price: 10 },
  ]);
  const line = assetTokenSum(sum).lines.find((l) => l.key === "in");
  assert.deepEqual(line.span(false, true), span);
  assert.equal(line.span(false).events, 3);
});

test("a chart line with no legs of its own states its events' count and dates", () => {
  const events = [deposit("a", 0, 1, 1, true), deposit("b", 5, 2, 3, true)];
  const model = modelOf(events);
  const line = stateAt(model, 6).collateral.sources.find((s) => s.key === "in");
  const rows = flowSegmentProv(line, "collateral", "the end of the day", false).inputs;
  assert.deepEqual(
    rows.map((r) => [r.label, r.value]),
    [
      ["events added", "2"],
      ["first", "8 Jan 2022"],
      ["last", "13 Jan 2022"],
    ],
  );
});

test("an event with several legs on a line counts once, added or left out", () => {
  const events = [deposit("a", 0, 1, 1), deposit("b", 5, 2, 3), deposit("c", 9, 4, 7)];
  const gone = { bucket: "in", symbol: "WETH", amount: 1, usd: null, price: null, leftOut: 1 };
  events[0].legs = [gone, { ...gone, amount: 2 }];
  events[1].legs = [events[1].legs[0], { ...events[1].legs[0] }];
  const model = modelOf(events);
  const span = { events: 2, first: events[1].ts, last: events[2].ts, out: [{ symbol: "WETH", events: 1 }] };
  assert.deepEqual(lineSpan(model, 9, "in"), span);
  const sum = eventAssetSum(model, events, "collateral", eventCum(model, events, "c"), "c", [
    { symbol: "WETH", amount: 7, before: 3, price: 10 },
  ]);
  const line = assetTokenSum(sum).lines.find((l) => l.key === "in");
  assert.deepEqual(line.span(false, true), span);
  assert.equal(line.span(false).events, 3);
});

test("a dollar ledger counts a line's events up to where its figures stop", () => {
  // b and c share a second in two transactions; d is a day on.
  const events = [deposit("a", 0, 1, 1), deposit("b", 5, 2, 3), deposit("c", 5, 4, 7), deposit("d", 6, 1, 8)];
  const model = modelOf(events);
  const { cut } = eventCum(model, events, "b");
  assert.deepEqual([...cut.later], ["c"]);
  assert.equal(lineSpan(model, 9, "in", undefined, cut).events, 2);
  assert.equal(lineSpan(model, 9, "in", undefined, cut, true).events, 1);
  // One transaction: its totals run to its last event.
  events[2].tx = events[1].tx;
  const whole = eventCum(modelOf(events), [...events], "b").cut;
  assert.equal(whole.later.size, 0);
  assert.equal(lineSpan(model, 9, "in", undefined, whole).events, 3);
  // The day's close, where the page cannot split the day.
  const close = { ts: (D0 + 6) * DAY - 1, later: new Set(), event: { id: "b", ts: events[1].ts } };
  assert.equal(lineSpan(model, 9, "in", undefined, close).events, 3);
});

test("a day of events with no parts counts before the cut, not after it, and has no split inside it", () => {
  const events = [deposit("a", 0, 1, 1, true), deposit("b", 5, 2, 3, true), deposit("c", 9, 4, 7, true)];
  const model = modelOf(events);
  const { cut } = eventCum(model, events, "b");
  assert.equal(lineSpan(model, 9, "in", undefined, cut).events, 2);
  assert.equal(lineSpan(model, 9, "in", undefined, cut, true).events, null);
});

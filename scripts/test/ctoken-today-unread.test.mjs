// A Compound V2 account's charts where a balance today was not read: the side
// is a dash whose receipt names the asset, no estimate stands in its place, and
// its line ends at its last event, while the chart runs to today. While the read
// is out the estimate says it is one. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const f = await import("../../lib/shared/ctoken-flows.ts");
const { buildFlowModel, stateAt, shownNow, unsureAt, assetsAt, partialAt } = await import(
  "../../lib/shared/flows-timeline.ts"
);
const { sideSumRows } = await import("../../lib/shared/flows-sum.ts");
const { flowSegmentProv } = await import("../../lib/shared/flows-timeline-provenance.ts");
const { binInputFromTimeline, binSeries, flowLinePoints } = await import("../../lib/shared/flows-series.ts");
const { flowsLife } = await import("../../lib/shared/flows-combined.ts");
const { sidePeaks } = await import("../../lib/shared/flows-peak.ts");
const { flowMoment } = await import("../../lib/shared/flow-moment.ts");
const { flowPriceSeries } = await import("../../lib/shared/flows-price.ts");

const DAY = 86_400;
const day0 = 20_000;
const now = (day0 + 40) * DAY + 100;
const row = (day, market, symbol, kind, over) => ({
  id: `${market}${day}`,
  ts: (day0 + day) * DAY + 50,
  block: 20_000_000 + day,
  kind,
  market,
  symbol,
  underlying: null,
  supplyBefore: null,
  supplyAfter: null,
  debtBefore: null,
  debtAfter: null,
  exchangeRate: null,
  amount: null,
  price: 1,
  ...over,
});
const rows = [
  row(0, "dai", "DAI", "mint", { supplyBefore: 0, supplyAfter: 100, exchangeRate: 0.02, amount: 100 }),
  row(9, "usdc", "USDC", "borrow", { debtBefore: 0, debtAfter: 40, amount: 40 }),
];
const read = { exchangeRate: 0.021, price: 1.5, block: 21_000_000, supplyApr: 0.02, borrowApr: 0.05 };
const live = (dai, usdc, more) => ({
  dai: { ...read, ...dai, debt: 0 },
  usdc: { ...read, supply: 0, ...usdc },
  ...more,
});
const daily = Array.from({ length: 41 }, (_, d) => [day0 + d, 1.1]);
const chart = (o, of = rows) => {
  const t = f.ctokenFlowTimeline(of, {
    vocab: { brand: "Compound", receipt: "cToken" },
    now,
    live: null,
    dailyPrices: { dai: daily, usdc: daily },
    ...o,
  });
  const model = buildFlowModel(t);
  const s = stateAt(model, model.liveStop);
  const side = (x) => ({
    now: shownNow(s[x]),
    total: sideSumRows(s[x]).total.amount,
    rest: sideSumRows(s[x]).lines.some((l) => l.kind === "rest"),
    says: flowSegmentProv(s[x].bar[0], x, "now", true).summary,
  });
  return {
    t,
    model,
    unsure: (x) => unsureAt(model, model.liveStop, x).held,
    receipt: (x) => JSON.stringify(flowSegmentProv(s[x].bar[0], x, "now", true)),
    collateral: side("collateral"),
    debt: side("debt"),
    points: flowLinePoints(model, binSeries(binInputFromTimeline(t), "day")),
    prices: flowPriceSeries(t).map((s) => s.points.at(-1)),
  };
};

test("every balance read: today's figures, and the line to today", () => {
  const x = chart({ live: live({ supply: 105 }, { debt: 41 }) });
  assert.deepEqual([x.collateral.now, x.debt.now], [157.5, 61.5]);
  assert.equal(x.points.at(-1).to, day0 + 40);
  assert.equal(x.prices[0][0], day0 + 40);
});

test("a balance read as zero is zero, with no estimate, though the last event left some", () => {
  const { t } = chart({ live: live({ supply: 0 }, { debt: 41 }) });
  assert.equal(t.live.collateralUsd, 0);
  assert.deepEqual(t.live.gone, [{ side: "collateral", symbol: "DAI" }]);
  assert.deepEqual(
    t.live.assets.map((a) => [a.symbol, a.estimated]),
    [["USDC", undefined]],
  );
});

test("one balance not read: its side ends at its last event, and the rest runs to today", () => {
  const x = chart({ live: live({ supply: null, exchangeRate: null }, { debt: 41 }) });
  assert.ok(Number.isNaN(x.collateral.now));
  assert.deepEqual([x.collateral.total, x.collateral.rest], ["—", false]);
  assert.match(x.collateral.says, /now\. No dollar figure: today's DAI balance was not read\.$/);
  assert.equal(x.debt.now, 61.5);
  const dai = x.t.live.assets.find((a) => a.symbol === "DAI");
  assert.deepEqual([dai.amount, dai.usd], [null, 0]);
  assert.deepEqual(
    x.points.map((p) => [p.to - day0, p.collateral != null, p.debt != null]),
    Array.from({ length: 41 }, (_, d) => [d, d === 0, true]),
  );
  assert.equal(x.points.at(-1).debt, 61.5);
  // The bar names the asset, and draws no part of the side as the whole.
  const bar = (stop) => stateAt(x.model, stop).collateral.bar[0].width;
  assert.deepEqual([bar(x.model.liveStop), bar(20), bar(0) > 0], [0, 0, true]);
  for (const stop of [x.model.liveStop, 20]) {
    assert.ok(assetsAt(x.model, stop).held.some((h) => h.symbol === "DAI" && h.unread));
    assert.deepEqual(partialAt(x.model, stop, "collateral"), ["DAI not read today, so this side states no figure."]);
  }
  // Prices do not rest on the balance: they run to today's.
  assert.deepEqual(
    x.prices.map((p) => p.slice(0, 2)),
    [
      [day0 + 40, 1.5],
      [day0 + 40, 1.5],
    ],
  );
  // A day in between says the same as the line.
  const mid = stateAt(x.model, 20);
  assert.equal(sideSumRows(mid.collateral).total.amount, "—");
  assert.match(flowSegmentProv(mid.collateral.bar[0], "collateral", "x", false).summary, /DAI balance was not read/);
  assert.notEqual(sideSumRows(mid.debt).total.amount, "—");
  assert.equal(sidePeaks(x.model.heldAt, day0).collateral.peak.day, day0);
});

test("a day between events says the side is not stated, never that it holds nothing", () => {
  const x = chart({ live: live({ supply: null }, { debt: 41 }) });
  const m = flowMoment(x.model, [], (day0 + 21) * DAY - 1);
  assert.deepEqual([m.sides.collateral.assets, m.sides.collateral.unread], [[], ["DAI"]]);
  assert.equal(m.sides.debt.unread, undefined);
});

test("the live read ended with no answer: both sides", () => {
  const x = chart({ liveFailed: true });
  assert.deepEqual([x.collateral.total, x.debt.total], ["—", "—"]);
  assert.match(x.debt.says, /today's USDC balance was not read/);
  assert.deepEqual([x.points.at(-1).to, x.points.at(-1).collateral, x.points.at(-1).debt], [day0 + 40, null, null]);
  assert.equal(x.points[9].debt > 0, true);
});

test("while the read is out the figure says it is an estimate", () => {
  const x = chart({});
  assert.ok(x.collateral.now > 0);
  assert.equal(x.points.at(-1).to, day0 + 40);
  assert.match(x.unsure("collateral").join(), /DAI estimated from its last event: today's balance has not been read\./);
  assert.match(x.receipt("collateral"), /an estimate/);
  assert.doesNotMatch(x.receipt("collateral"), /the balance the live read states/);
  const read = chart({ live: live({ supply: 105 }, { debt: 41 }) });
  assert.deepEqual([read.unsure("collateral"), read.unsure("debt")], [[], []]);
});

test("an open account whose events are all on one day keeps its price chart", () => {
  for (const o of [{ liveFailed: true }, { live: { dai: { ...read, supply: null, debt: 0 } } }]) {
    const x = chart(o, rows.slice(0, 1));
    assert.equal(flowsLife(x.model, x.t.today), "price");
    assert.equal(x.t.today, day0 + 40);
  }
});

test("a debt not read in a market no event names", () => {
  const zrx = { ...read, symbol: "ZRX", supply: 0, debt: null };
  const x = chart({ live: live({ supply: 105 }, { debt: 41 }, { zrx }) });
  assert.equal(x.collateral.now, 157.5);
  assert.match(x.debt.says, /today's ZRX balance was not read\.$/);
});

test("a closed account is closed whatever the read left out", () => {
  const closed = [
    rows[0],
    row(5, "dai", "DAI", "redeem", { supplyBefore: 101, supplyAfter: 0, exchangeRate: 0.0202, amount: 101 }),
  ];
  const was = chart({}, closed);
  const x = chart({ liveFailed: true }, closed);
  assert.deepEqual([x.collateral.total, x.t.today], [was.collateral.total, was.t.today]);
  assert.doesNotMatch(x.collateral.says, /not read/);
});

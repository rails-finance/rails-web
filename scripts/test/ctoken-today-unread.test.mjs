// A Compound V2 account's charts where a balance today was not read: the side
// is a dash whose receipt names the asset, no estimate stands in its place, and
// the line ends at the last event. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const f = await import("../../lib/shared/ctoken-flows.ts");
const { buildFlowModel, stateAt, shownNow } = await import("../../lib/shared/flows-timeline.ts");
const { sideSumRows } = await import("../../lib/shared/flows-sum.ts");
const { flowSegmentProv } = await import("../../lib/shared/flows-timeline-provenance.ts");
const { binInputFromTimeline, binSeries, flowLinePoints } = await import("../../lib/shared/flows-series.ts");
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

test("one balance not read: a dash for its side, the other side as read, the chart to the last event", () => {
  const x = chart({ live: live({ supply: null, exchangeRate: null }, { debt: 41 }) });
  assert.ok(Number.isNaN(x.collateral.now));
  assert.deepEqual([x.collateral.total, x.collateral.rest], ["—", false]);
  assert.match(x.collateral.says, /No dollar figure: today's DAI balance was not read\.$/);
  assert.equal(x.debt.now, 61.5);
  const dai = x.t.live.assets.find((a) => a.symbol === "DAI");
  assert.deepEqual([dai.amount, dai.usd], [null, 0]);
  const end = x.points.at(-1);
  assert.equal(end.to, day0 + 9);
  assert.ok(end.collateral > 100 && end.debt === 40, JSON.stringify(end));
  // Today's price is not drawn on the last event's day.
  assert.deepEqual(
    x.prices.map((p) => p.slice(0, 2)),
    [
      [day0 + 9, 1.1],
      [day0 + 9, 1],
    ],
  );
});

test("the live read ended with no answer: both sides, and the estimate only while it is out", () => {
  const x = chart({ liveFailed: true });
  assert.deepEqual([x.collateral.total, x.debt.total], ["—", "—"]);
  assert.match(x.debt.says, /today's USDC balance was not read/);
  assert.equal(x.points.at(-1).to, day0 + 9);
  const out = chart({});
  assert.ok(out.collateral.now > 0);
  assert.equal(out.points.at(-1).to, day0 + 40);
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

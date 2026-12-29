// The server's figures under the 7-day rule (`near=1`), as the pages draw them
// (rails-ops reference/lifetime-flows-scrubber.md): a figure an event with no price
// near it leaves short says so, or is "—"; no day takes a price over 7 days old; and
// the turnover is over the days that have a high. An older server's answer, without
// any of it, is drawn as before. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".")) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { flowSeriesTimeline, lifetimeFromSeries, AAVE_V3_FLOW_BUCKETS } = await import(
  "../../lib/aave-v3/flows-timeline.ts"
);
const { barShare, buildFlowModel, shownNow, shownValue, stateAt, windowModel } = await import(
  "../../lib/shared/flows-timeline.ts"
);
const { flowSegmentProv } = await import("../../lib/shared/flows-timeline-provenance.ts");
const { sideSumRows, spokenHeld, spokenSide } = await import("../../lib/shared/flows-sum.ts");
const { dollarLedger } = await import("../../lib/shared/event-ledger.ts");
const { highLeftOut, isBusy, throughput, todayShort } = await import("../../lib/shared/flows-busy.ts");
const { eventCum, eventSideSum } = await import("../../lib/shared/flow-focus.ts");
const { binInputFromWire, binSeries } = await import("../../lib/shared/flows-series.ts");
const { compoundV2TotalsData } = await import("../../lib/compound-v2/flow-totals.ts");
const { compoundV2ValuesTimeline } = await import("../../lib/compound-v2/flow-values.ts");
const { compoundV2Opening } = await import("../../lib/compound-v2/flow-stretch.ts");
const { ctokenFlowReplay } = await import("../../lib/shared/ctoken-flows.ts");

const { dayFlows, flowBars } = await import("../../lib/shared/flow-bars.ts");

const [WETH, FEI] = ["0xeth", "0xfei"];
const D = 20_000;

/** 1 WETH at $2,000 on day 0; 500 FEI with no price near it on day 10; 1 WETH
 *  withdrawn on day 20. FEI has a price on days 0 and 30 alone. */
const near = () => ({
  wallet: "0xaa",
  market: "core",
  buckets: ["deposited", "withdrawn"],
  today: D + 40,
  totalEvents: 3,
  priceDays: 7,
  days: [
    [D, 1, "collateral", [2000, 0], [["collateral", WETH, 1]], [[WETH, 2000, D * 86400]], 1, [[0, "WETH", 2000]], 2000],
    [
      D + 10,
      2,
      "collateral",
      [null, 0],
      [["collateral", FEI, 500]],
      [],
      2,
      [[0, "FEI", null]],
      null,
      { cum: [[0, 2000]], cumAsset: [[0, "FEI", 0]], high: [FEI] },
    ],
    [
      D + 20,
      3,
      "collateral",
      [null, 2100],
      [["collateral", WETH, 0]],
      [[WETH, 2100, (D + 20) * 86400]],
      3,
      [[1, "WETH", 2100]],
      null,
      { cum: [[0, 2000]], high: [FEI] },
    ],
  ],
  assets: { [WETH]: { symbol: "WETH", decimals: 18 }, [FEI]: { symbol: "FEI", decimals: 18 } },
  prices: {
    [WETH]: { obs: Array.from({ length: 20 }, (_, i) => [D + i, 2000 + i, 1]), maxGapDays: 0 },
    [FEI]: {
      obs: [[D + 30, 1, 1]],
      maxGapDays: 20,
      old: [
        [D + 10, D + 29, null],
        [D + 38, D + 40, D + 30],
      ],
    },
  },
  live: { collateralUsd: null, debtUsd: 0, pricedCollateralUsd: 0, pricedDebtUsd: 0, old: [[FEI, D + 30]] },
  leftOut: [{ day: D + 10, bucket: "deposited", asset: FEI, symbol: "FEI", amount: 500, events: 1 }],
  highLeftOut: { days: 2, assets: [FEI] },
  lifetime: [
    ["deposited", WETH, 1, 2000],
    ["deposited", FEI, 500, null],
    ["withdrawn", WETH, 1, 2100],
  ],
  pricedLifetime: [["deposited", FEI, 0]],
});
/** Today's balances as read, at the served totals: without them the chart ends
 *  at the last event (lib/shared/flows-last-point.ts). */
const today = ({ live: l }) => ({
  collateralUsd: l.collateralUsd ?? l.pricedCollateralUsd ?? 0,
  debtUsd: l.debtUsd ?? l.pricedDebtUsd ?? 0,
  ...(l.old ? { old: l.old.map(([asset]) => asset) } : {}),
});
const timeline = (s) => flowSeriesTimeline(s, AAVE_V3_FLOW_BUCKETS, today(s), undefined, "Summed by the server.");
const model = (s) => buildFlowModel(timeline(s));

test("a total that leaves an event out says which, on the line and in its receipt", () => {
  const m = model(near());
  assert.equal(m.hasLegs, false);
  const before = sideSumRows(stateAt(m, 9).collateral);
  assert.equal(before.lines[0].leftOut, undefined, "ahead of the event");
  const st = stateAt(m, 30).collateral;
  const { lines, total } = sideSumRows(st);
  assert.deepEqual(
    lines.map((l) => [l.kind, l.amount, l.leftOut]),
    [
      ["in", "$2,000", "1 FEI event with no price left out"],
      ["out", "$2,100", undefined],
      ["rest", "—", undefined],
    ],
  );
  assert.equal(total.amount, "$500", "FEI has its price on that day");
  assert.equal(
    flowSegmentProv(lines[0].seg, "collateral", "the end of 30", false, true).summary,
    "Supplied up to the end of 30. Summed by the server. 1 FEI event with no price left out.",
  );
});

test("a total all of whose events have no price is no figure", () => {
  const s = near();
  s.days = [
    [
      D + 10,
      1,
      "collateral",
      [null, 0],
      [["collateral", FEI, 500]],
      [],
      1,
      [[0, "FEI", null]],
      null,
      { cum: [[0, 0]], high: [FEI] },
    ],
  ];
  const m = model(s);
  const line = sideSumRows(stateAt(m, 20).collateral).lines[0];
  assert.deepEqual([line.amount, line.unpriced], ["—", ["FEI"]]);
  assert.match(
    flowSegmentProv(line.seg, "collateral", "then", false, true).summary,
    /No dollar figure: FEI has no price at this block, nor within 7 days\.$/,
  );
  // On a day the held figure has none either.
  const both = sideSumRows(stateAt(m, 5).collateral);
  assert.deepEqual([both.lines[0].amount, both.total.amount], ["—", "—"]);
});

test("no day takes a price over 7 days old, today's among them", () => {
  const m = model(near());
  assert.deepEqual(m.heldUnpriced.get(10)?.collateral, ["FEI"]);
  assert.deepEqual(m.heldUnpriced.get(29)?.collateral, ["FEI"]);
  assert.equal(m.heldUnpriced.get(30), undefined);
  assert.equal(m.valued[37].collateral, 500, "7 days on");
  assert.deepEqual(m.heldUnpriced.get(38)?.collateral, ["FEI"]);
  assert.equal(sideSumRows(stateAt(m, m.liveStop).collateral).total.amount, "—");
  // The last stop still has its price, and today does not.
  const s = near();
  s.today = D + 38;
  s.prices[FEI].old.pop();
  assert.equal(sideSumRows(stateAt(model(s), 38).collateral).total.amount, "—");
  const { live: _, ...bare } = { ...s, live: undefined };
  const plain = model({ ...bare, live: { collateralUsd: 500, debtUsd: 0 } });
  assert.equal(sideSumRows(stateAt(plain, 38).collateral).total.amount, "$500", "an older server's");
});

test("the turnover is over the days with a high, and not stated where there is none", () => {
  const m = model(near());
  assert.deepEqual(highLeftOut(m), { days: 2, assets: ["FEI"], all: false });
  assert.equal(Math.max(...m.collateralHigh), 2019);
  assert.deepEqual(m.collateralHigh.slice(9, 11), [2009, 0]);
  const cut = windowModel(m, 10);
  assert.equal(highLeftOut(cut).all, true, "every day of a window");
  assert.deepEqual([throughput(cut).turnover, isBusy(cut)], [null, false]);
  assert.equal(cut.rows.at(-1).leftBy.deposited[0].symbol, "FEI");
  assert.equal(windowModel(m, 15).rows.at(-1).leftBy, undefined, "a window after the event");
});

test("a balance with a part missing is no figure anywhere", () => {
  const m = model(near());
  const held = stateAt(m, 12).collateral;
  // $2,012 of WETH beside 500 FEI with no price that day.
  assert.equal(held.now, 2012);
  assert.ok([shownNow(held), shownValue(held.bar[0])].every(Number.isNaN), "neither the headline nor the bar's tip");
  assert.equal(held.bar[0].width, 0, "the held bar is empty");
  assert.equal(barShare(held, held.bar[0]), null, "and no share of the bar");
  assert.equal(barShare(stateAt(m, 5).collateral, stateAt(m, 5).collateral.bar[0]), 100);
  assert.equal(spokenHeld(held, "Collateral"), "Collateral has no dollar figure: FEI has no price at this block");
  assert.equal(
    spokenSide(held, "collateral", "Collateral"),
    "Collateral has no dollar figure: FEI has no price at this block; 0 dollars has left.",
  );
  // What the position held when a window opens, on such a day and before it.
  const opens = (from, at) => {
    const w = windowModel(m, from);
    return sideSumRows(stateAt(w, at).collateral).lines.map((l) => [l.kind, l.amount]);
  };
  assert.deepEqual(opens(15, 16), [
    ["opening", "—"],
    ["out", "$2,100"],
    ["rest", "—"],
  ]);
  assert.deepEqual(opens(5, 2)[0], ["opening", "$2,004"]);
});

test("neither the bars nor their scale take the priced part of a balance", () => {
  const s = near();
  s.prices[WETH].obs = s.prices[WETH].obs.map(([d, p, b]) => [d, d >= D + 12 ? 50_000 : p, b]);
  const m = model(s);
  assert.equal(m.valued[15].collateral, 50_000, "the WETH beside 500 FEI with no price");
  assert.ok(m.axis.max < 5000, "the scale is of what is drawn");
  assert.ok(windowModel(m, 12).axis.max < 5000);
  // The same on the debt.
  const owed = near();
  owed.buckets = ["borrowed", "repaid"];
  owed.days.forEach((d) => {
    d[4].forEach((b) => (b[0] = "debt"));
    d[8] = 0;
    d.splice(9);
  });
  delete owed.leftOut;
  delete owed.highLeftOut;
  const st = stateAt(model(owed), 12).debt;
  assert.deepEqual([st.bar[0].width, Number.isNaN(shownNow(st))], [0, true]);
});

test("today's worth with a part missing is no peak", () => {
  const s = near();
  s.live.pricedCollateralUsd = 9000;
  const m = model(s);
  assert.equal(todayShort(m), true);
  const wide = windowModel(m, 0);
  assert.deepEqual(throughput(wide), throughput(model(near())), "$9,000 is not taken as the most it was worth");
  s.live = { collateralUsd: 9000, debtUsd: 0 };
  assert.equal(todayShort(model(s)), false);
});

test("the Lifetime chart's bins take no price over 7 days before their end", () => {
  const s = near();
  const held = (x) => {
    const b = binSeries(binInputFromWire(x), "month");
    return b.points.map(([, to, c]) => [to, c]);
  };
  const { priceDays: _, ...old } = s;
  const [now, was] = [held(s), held(old)];
  assert.ok(
    now.some(([, c], i) => c == null && was[i][1] != null),
    "a month whose last price is older",
  );
  now.forEach(([to, c], i) => c != null && assert.equal(c, was[i][1], `day ${to}`));
});

test("a bar short of an outflow with no price speaks no total and has no share", () => {
  const s = near();
  s.days[2][3] = [2000, null];
  s.days[2][4].push(["collateral", FEI, 0]);
  s.days[2][9] = { cum: [[1, 2100]] };
  s.leftOut = [{ day: D + 20, bucket: "withdrawn", asset: FEI, symbol: "FEI", amount: 500, events: 1 }];
  s.days[2][4][0][2] = 1;
  const st = stateAt(model(s), 20).collateral;
  assert.equal(barShare(st, st.bar[0]), null);
  const says = spokenSide(st, "collateral", "Collateral");
  assert.match(says, /^Collateral: 2 thousand dollars still supplied\. Segments: /);
  assert.match(says, /2 thousand dollars \(1 FEI event with no price left out\)\.$/);
});

test("the ledger values no leg that leaves an event out", () => {
  const by = Object.fromEntries(lifetimeFromSeries(near()).map((r) => [r.symbol, r]));
  assert.deepEqual(by.FEI.atEvent.supplied, { amount: 500, usd: 0, leftOut: true });
  assert.deepEqual(by.WETH.atEvent.supplied, { amount: 1, usd: 2000 });
});

test("a card's sum says the events left out before it", () => {
  const m = model(near());
  const leg = (bucket, symbol, amount, price) => ({
    bucket,
    symbol,
    amount,
    price,
    usd: price == null ? null : amount * price,
    block: 1,
    priceNote: "",
  });
  const events = [
    { id: "a", ts: D * 86400, tx: "a", legs: [leg("deposited", "WETH", 1, 2000)] },
    { id: "b", ts: (D + 10) * 86400, tx: "b", legs: [leg("deposited", "FEI", 500, null)] },
    { id: "c", ts: (D + 20) * 86400, tx: "c", legs: [leg("withdrawn", "WETH", 1, 2100)] },
  ];
  const at = (id) => eventSideSum(m, "collateral", eventCum(m, events, id), 500);
  assert.equal(at("a").lines[0].leftOut, undefined);
  assert.equal(at("c").lines[0].leftOut, "1 FEI event with no price left out");
  const ledger = (id) => {
    const sum = at(id);
    return dollarLedger({
      model: m,
      side: "collateral",
      ev: events.find((e) => e.id === id),
      lines: sum.lines,
      dollars: sum.total.dollars,
      before: null,
      cents: sum.total.cents,
    }).rows.map((r) => [r.role, r.usd.text, r.usd.leftOutBy?.length ?? 0, !!r.usd.served]);
  };
  assert.deepEqual(ledger("b").slice(0, 2), [
    ["before", "$2,000", 0, true],
    ["event", "—", 0, false],
  ]);
  assert.deepEqual(ledger("c")[0], ["flow", "$2,000", 1, true]);
});

const NOW = { usd: 100, unpriced: [] };
const totals = (over) => ({
  lines: [["supplied", "eth", 1, 8000, 4, 0]],
  priced: { own: 4, nearest: 0, none: 0 },
  ethEra: 0,
  life: null,
  peaks: [],
  peakValues: null,
  collateralHigh: 2000,
  stories: [],
  ...over,
});
const data = (over) => compoundV2TotalsData(totals(over), { borrower: false, txs: 4, now: NOW, words: {} });

test("Compound V2's totals: the priced part beside a null line, and the high's days", () => {
  assert.deepEqual([data().turnover, data().turnoverPart, data().turnoverWhy], [4, undefined, undefined]);
  const some = data({ highLeftOut: { days: 1, assets: ["fei"] } });
  assert.deepEqual([some.turnover, some.turnoverPart], [4, true]);
  const none = data({ collateralHigh: null, highLeftOut: { days: 3, assets: ["fei"] } });
  assert.deepEqual(
    [none.turnover, none.turnoverWhy],
    [null, "How many times it turned over is not stated: FEI has no price within 7 days of any day with an event."],
  );
  const left = data({ lines: [["supplied", "eth", 1, null, 4, 1]], pricedLines: [["supplied", "eth", 6000]] });
  assert.deepEqual([left.deposited, left.depositedLeft], ["$6.0K", "1 ETH event with no price left out"]);
});

test("Compound V2's days: a null line's priced part, and the reason names the 7 days", () => {
  const at = (n) => (D + n) * 86400;
  const v = {
    totalEvents: 2,
    priceDays: 7,
    days: [
      [
        D,
        1,
        100,
        at(0),
        2000,
        [["supplied", "eth", 2000, 1, 1, 0]],
        [["eth", 0, 1, 1]],
        [["eth", 2000, 100, at(0)]],
        [],
      ],
      [
        D + 20,
        2,
        200,
        at(20),
        null,
        [["supplied", "eth", null, 2, 2, 1]],
        [["eth", 0, 2, 1]],
        [],
        [["eth", 0, 200, 0]],
        [["supplied", "eth", 2000]],
        ["eth"],
      ],
    ],
    indexes: {},
  };
  const strip = {
    totalEvents: 2,
    days: [],
    markets: [{ market: "eth", firstAt: at(0), lastDebtBlock: null }],
    endedInLiquidation: false,
  };
  const o = { vocab: { brand: "Compound", receipt: "cToken" }, now: at(30), live: null };
  const [a, b] = compoundV2ValuesTimeline(v, strip, o).days;
  assert.deepEqual([a.cum["ct-supplied"], b.cum["ct-supplied"], b.noHigh], [2000, 2000, ["ETH"]]);
  assert.equal(b.legs[0].leftOut, 1);
  const bar = dayFlows(buildFlowModel(compoundV2ValuesTimeline(v, strip, o))).get(20);
  assert.deepEqual([bar.into.collateral, bar.gaps], [0, { into: [{ side: "collateral", symbol: "ETH" }], out: [] }]);
  assert.equal(b.unsure[0].why, "no price is read at this block, nor within 7 days of it.");
  const { priceDays: _, ...old } = v;
  assert.match(compoundV2ValuesTimeline(old, strip, o).days[1].unsure[0].why, /nor at any row on its market/);
});

test("the event page's price for an asset the event left alone: the nearer of before and after, within 7 days", () => {
  const at = (n) => (D + n) * 86400;
  const opening = (after) =>
    compoundV2Opening(
      {
        before: 1,
        markets: [["eth", 1, 1, 0, 1, 2000, 100, at(0), null, null, [2000, 100, at(0), null]]],
        lines: [["supplied", "eth", 1, null, 2, 1]],
        pricedLines: [["supplied", "eth", 2000]],
        next: {},
        after,
        prices: [],
      },
      false,
    );
  const o = { vocab: { brand: "Compound", receipt: "cToken" }, now: at(60), live: null };
  const read = (after, n) => ctokenFlowReplay([], { ...o, opening: opening(after) }).priceAt("eth", at(n));
  const next = { eth: [2500, 400, at(9), null] };
  assert.equal(read(next, 6).read.usd, 2500);
  assert.equal(read(next, 3).read.usd, 2000);
  assert.equal(read(undefined, 6).read.usd, 2000);
  assert.equal(read({ eth: null }, 9).read, undefined, "9 days from the price before");
  assert.equal(opening(next).lines[0].usd, 2000);
});

test("the scrubber's bars name a movement a served day or total left out", () => {
  const m = model(near());
  const flows = dayFlows(m);
  assert.deepEqual(flows.get(0), { into: { collateral: 2000, debt: 0 }, out: { collateral: 0, debt: 0 } });
  assert.deepEqual(flows.get(10).gaps, { into: [{ side: "collateral", symbol: "FEI" }], out: [] });
  assert.equal(flows.get(20).gaps, undefined);
  assert.deepEqual(
    flowBars([0, 10, 20], flows, (d) => d * 20).map((b) => b.from),
    [0, 10, 20],
  );
});

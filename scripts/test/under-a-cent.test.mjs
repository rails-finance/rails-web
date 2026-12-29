// Collateral with no recent price, worth under a cent in all at its last recorded
// prices, leaves the day's figure standing and is named beside it; debt never does
// (lib/shared/near-price.ts `smallWithout`). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const { flowSeriesTimeline, AAVE_V3_FLOW_BUCKETS } = await import("../../lib/aave-v3/flows-timeline.ts");
const { assetsAt, buildFlowModel, shownNow, stateAt, windowModel } = await import("../../lib/shared/flows-timeline.ts");
const { flowAssetProv, flowOpeningProv, flowSegmentProv } = await import(
  "../../lib/shared/flows-timeline-provenance.ts"
);
const { sideSumRows, withoutWords } = await import("../../lib/shared/flows-sum.ts");
const { flowMoment, momentHeldProv } = await import("../../lib/shared/flow-moment.ts");
const { binInputFromTimeline, binInputFromWire, binSeries, flowLinePoints } = await import(
  "../../lib/shared/flows-series.ts"
);
const { endStop } = await import("../../lib/shared/flows-last-point.ts");
const { SMALL_USD, smallWithout } = await import("../../lib/shared/near-price.ts");

const D = 20_000;
const [WETH, USDG, DUST] = ["0xeth", "0xusdg", "0xdust"];

/** 1 WETH and `usdg` USDG from day 0 on. WETH has a price each day; USDG at $1 on
 *  day 0 and from day 14, so none stands from day 8 to day 13. */
const served = (usdg, { side = "collateral", extra = [], obs = [D, 14, 20], old = [[D + 8, D + 13, D]] } = {}) => ({
  wallet: "0xaa",
  market: "spark",
  buckets: ["deposited", "borrowed"],
  today: D + 20,
  totalEvents: 1,
  priceDays: 7,
  days: [
    [
      D,
      1,
      "collateral",
      [2000, 0],
      [["collateral", WETH, 1], [side, USDG, usdg], ...extra],
      [[WETH, 2000, D * 86400]],
      1,
      [[0, "WETH", 2000]],
      2000,
    ],
  ],
  assets: {
    [WETH]: { symbol: "WETH", decimals: 18 },
    [USDG]: { symbol: "USDG", decimals: 6 },
    [DUST]: { symbol: "DUST", decimals: 18 },
  },
  prices: {
    [WETH]: { obs: Array.from({ length: 21 }, (_, i) => [D + i, 2000 + i, 1]), maxGapDays: 0 },
    [USDG]: { obs: obs.map((d) => [d < D ? D + d : d, 1, 1]), maxGapDays: 14, old },
  },
  live: { collateralUsd: 2020, debtUsd: 0 },
});
/** Today's balances, read: without them the chart ends on the last event. */
const today = ({ live }) => ({
  collateralUsd: live.collateralUsd ?? live.pricedCollateralUsd ?? 0,
  debtUsd: live.debtUsd ?? live.pricedDebtUsd ?? 0,
  ...(live.old ? { old: live.old.map(([asset]) => asset) } : {}),
});
const model = (s) => buildFlowModel(flowSeriesTimeline(s, AAVE_V3_FLOW_BUCKETS, today(s), undefined, "Summed."));
const line = (s, bin) => binSeries(binInputFromWire(s), bin).points;

test("the day's figure stands, and its receipt names what it is without", () => {
  const m = model(served(0.000001));
  const st = stateAt(m, 10).collateral;
  assert.equal(shownNow(st), 2010);
  assert.ok(st.bar[0].width > 0);
  assert.equal(sideSumRows(st).total.amount, "$2,010");
  assert.match(
    flowSegmentProv(st.bar[0], "collateral", "the end of 10", false, true).summary,
    / Without 0\.000001 USDG, no recent price\.$/,
  );
  // A day it has a price says nothing of it.
  assert.doesNotMatch(
    flowSegmentProv(stateAt(m, 5).collateral.bar[0], "collateral", "then", false, true).summary,
    /[Ww]ithout/,
  );
  // A window that opens after such a day.
  const later = served(0.000001);
  later.days.push([D + 15, 2, "collateral", [2100, 0], [], [], 2, [[0, "WETH", 2100]], 2100]);
  const open = sideSumRows(stateAt(windowModel(model(later), 11), 1).collateral).lines[0];
  assert.deepEqual([open.kind, open.amount], ["opening", "$2,010"]);
  assert.match(flowOpeningProv(open.seg, "collateral").summary, / Without 0\.000001 USDG, no recent price\.$/);
});

test("the asset keeps its row, with its amount and no dollars", () => {
  const m = model(served(0.000001));
  const rows = (stop) => assetsAt(m, stop).held.map((h) => [h.symbol, h.amount, h.unpriced ?? false]);
  assert.deepEqual(rows(10), [
    ["WETH", 1, false],
    ["USDG", 0.000001, true],
  ]);
  assert.deepEqual(
    rows(5).map((r) => r[0]),
    ["WETH", "USDG"],
    "as on a day it has a price",
  );
  assert.match(
    flowAssetProv("USDG", stateAt(m, 10).collateral.bar[0], "collateral", "then", false, true).summary,
    /^USDG at then\. No dollar figure: 0\.000001 USDG has no recent price, and is worth under a cent at its last one\.$/,
  );
  // The day's card between two events.
  const later = served(0.000001);
  later.days.push([D + 15, 2, "collateral", [2100, 0], [], [], 2, [[0, "WETH", 2100]], 2100]);
  const lm = model(later);
  const moment = flowMoment(lm, [], (D + 10) * 86_400 + 5);
  const side = moment.sides.collateral;
  assert.deepEqual(
    [side.priced, side.assets.map((a) => [a.symbol, a.usd])],
    [
      true,
      [
        ["WETH", 2010],
        ["USDG", null],
      ],
    ],
  );
  assert.match(momentHeldProv(lm, moment, "collateral", "then").summary, / Without 0\.000001 USDG, no recent price\.$/);
});

test("a chart in a token's units has no cent to test", () => {
  const t = flowSeriesTimeline(served(0.000001), AAVE_V3_FLOW_BUCKETS, null, undefined, "Summed.");
  const input = { ...binInputFromTimeline(t), priceDays: 7 };
  assert.equal(input.dollars, true);
  assert.equal(binSeries(input, "day").points[10][2], 2010);
  const unit = { ...t, unit: { symbol: "WETH", scale: 0 } };
  const inUnit = { ...binInputFromTimeline(unit), priceDays: 7 };
  assert.equal(inUnit.dollars, false);
  assert.equal(binSeries(inUnit, "day").points[10][2], null);
});

test("the chart's line has no hole there", () => {
  const s = served(0.000001);
  assert.deepEqual(
    line(s, "day").map((p) => p[2]),
    Array.from({ length: 21 }, (_, i) => 2000 + i),
  );
  assert.ok(flowLinePoints(model(s), binSeries(binInputFromWire(s), "day")).every((p) => p.collateral != null));
});

test("a cent or more is still no figure, one asset's or several together", () => {
  const none = (s) => {
    assert.ok(Number.isNaN(shownNow(stateAt(model(s), 10).collateral)));
    assert.equal(line(s, "day")[10][2], null);
  };
  none(served(SMALL_USD));
  const two = served(0.006, { extra: [["collateral", DUST, 0.006]] });
  two.prices[DUST] = { ...two.prices[USDG] };
  none(two);
  // Under it together, both are named.
  two.days[0][4][1][2] = two.days[0][4][2][2] = 0.004;
  const bar = stateAt(model(two), 10).collateral.bar[0];
  assert.match(
    flowSegmentProv(bar, "collateral", "then", false, true).summary,
    /Without 0\.004 USDG and 0\.004 DUST, no recent price\.$/,
  );
  assert.equal(line(two, "day")[10][2], 2010);
});

test("debt with no recent price is no figure, however small", () => {
  const s = served(0.000001, { side: "debt" });
  const st = stateAt(model(s), 10);
  assert.ok(Number.isNaN(shownNow(st.debt)));
  assert.equal(st.debt.bar[0].without, undefined);
  assert.equal(shownNow(st.collateral), 2010);
  assert.deepEqual(line(s, "day")[10].slice(2), [2010, null]);
});

test("an asset with no price recorded by then is no figure", () => {
  const s = served(0.000001, { obs: [14, 20], old: [] });
  assert.ok(Number.isNaN(shownNow(stateAt(model(s), 10).collateral)));
  assert.equal(line(s, "day")[10][2], null);
});

test("a balance not read beside it still leaves the day with no figure", () => {
  const s = served(0.000001);
  const t = flowSeriesTimeline(s, AAVE_V3_FLOW_BUCKETS, today(s));
  t.days[0].balances.find((b) => b.asset === WETH).unread = "No dollar figure: the WETH balance was not read.";
  const m = buildFlowModel(t);
  assert.equal(m.heldWithout.get(10)?.length, 1);
  assert.deepEqual(m.heldUnpriced.get(10).collateral, ["WETH"]);
  assert.ok(Number.isNaN(shownNow(stateAt(m, 10).collateral)));
});

test("today's figure stands without it too", () => {
  const s = served(0.000001, { obs: [D], old: [[D + 8, D + 20, D]] });
  s.live = { collateralUsd: null, debtUsd: 0, pricedCollateralUsd: 2020, pricedDebtUsd: 0, old: [[USDG, D]] };
  const m = model(s);
  const st = stateAt(m, m.liveStop);
  assert.equal(st.isLive, true);
  assert.ok(shownNow(st.collateral) > 2000);
  assert.match(
    flowSegmentProv(st.collateral.bar[0], "collateral", "now", true, true).summary,
    /Without 0\.000001 USDG, no recent price\.$/,
  );
  s.days[0][4][1][2] = 5;
  assert.ok(Number.isNaN(shownNow(stateAt(model(s), 20).collateral)));
});

test("with no balance of today read, the chart ends on the last event and still names it", () => {
  const s = served(0.000001, { old: [[D, D + 20, D - 9]] });
  s.prices[USDG].obs = [[D - 9, 1, 1]];
  const m = buildFlowModel(flowSeriesTimeline(s, AAVE_V3_FLOW_BUCKETS, null, undefined, "Summed."));
  assert.equal(endStop(m), 0);
  const st = stateAt(m, m.liveStop).collateral;
  assert.equal(shownNow(st), 2000);
  assert.deepEqual(
    st.bar[0].without?.map((w) => w.symbol),
    ["USDG"],
  );
});

test("a position left with nothing else is still open, at $0", () => {
  const s = served(0.000001, { obs: [D], old: [[D + 8, D + 20, D]] });
  s.days.push([D + 12, 2, "collateral", [0, 0], [["collateral", WETH, 0]], [], 2, [[1, "WETH", 2012]], 2012]);
  const m = model(s);
  assert.equal(shownNow(stateAt(m, 13).collateral), 0);
  assert.equal(endStop(m), null);
  assert.deepEqual(
    assetsAt(m, 13).held.map((h) => h.symbol),
    ["USDG"],
  );
  s.days[1][4].push(["collateral", USDG, 0]);
  assert.equal(endStop(model(s)), 12);
});

// The served answer for 0x1601…347e, 3 to 30 Nov 2026: 0.000001 USDG priced on
// 9 and 23 Nov, and none within 7 days from 17 to 22 Nov.
test("a SparkLend account's days with a millionth of a USDG", () => {
  const s = JSON.parse(readFileSync(new URL("../fixtures/spark-under-a-cent.json", import.meta.url), "utf8"));
  const m = model(s);
  assert.equal(m.heldUnpriced.size, 0);
  assert.deepEqual([...m.heldWithout.keys()], [14, 15, 16, 17, 18, 19]);
  assert.equal(sideSumRows(stateAt(m, 15).collateral).total.amount, "$1,777,454,546");
  const weeks = binSeries(binInputFromWire(s), "week");
  assert.deepEqual([weeks.points[2][2], weeks.gaps], [1_360_486_030.4, []]);
  assert.deepEqual(
    m.heldWithout.get(15).map((w) => [w.symbol, w.amount]),
    [["USDG", 0.000001]],
  );
});

test("the rule: every one priced once, all of them under a cent", () => {
  assert.equal(smallWithout([]), false);
  assert.equal(smallWithout([{ amount: 1e-6, last: undefined }]), false);
  assert.equal(smallWithout([{ amount: 1e-6, last: 1 }]), true);
  assert.equal(withoutWords([{ symbol: "WBTC", amount: 1e-8 }]), "without under 0.000001 WBTC, no recent price");
});

test("Compound V2's served peak names the collateral it is without", async () => {
  const { compoundV2TotalsPeaks } = await import("../../lib/compound-v2/flow-totals.ts");
  const none = { peak: null, unpriced: [] };
  const peak = { day: D, usd: 2000, rows: [["eth", 1, 2000, D, 1, 1, null]], without: [["usdc", 0.000001]] };
  const t = { peaks: [], lastLifePeaks: null, peakValues: { collateral: { peak, unpriced: [] }, debt: none } };
  const [w] = compoundV2TotalsPeaks(t).collateral.peak.without;
  assert.deepEqual([w.symbol, w.amount, w.asset], ["USDC", 0.000001, "usdc"]);
  // An older answer has none, and an empty list names nothing.
  const { without: _, ...older } = peak;
  for (const p of [older, { ...peak, without: [] }]) {
    const peakValues = { collateral: { peak: p, unpriced: [] }, debt: none };
    assert.equal("without" in compoundV2TotalsPeaks({ ...t, peakValues }).collateral.peak, false);
  }
});

test("a day's health takes no price over 7 days old", async () => {
  const { healthView } = await import("../../lib/shared/flows-health.ts");
  const t = flowSeriesTimeline(
    served(5, { extra: [["debt", WETH, 0.1]] }),
    AAVE_V3_FLOW_BUCKETS,
    null,
    undefined,
    "Summed.",
  );
  const { points, noneWhy } = healthView(t, [{ day: D, block: 1, lt: { [WETH]: 0.8, [USDG]: 0.7 } }], {}).health;
  assert.deepEqual(
    points.map((p) => p[0] - D),
    [0, 1, 2, 3, 4, 5, 6, 7, 14, 15, 16, 17, 18, 19, 20],
  );
  // The tip's "No health factor" takes its reason from here.
  const why = "USDG has no recent price";
  assert.deepEqual(
    [7, 8, 13, 14].map((d) => noneWhy(D + d)),
    [null, why, why, null],
  );
});

test("a gap in the health line names an old price and an asset never priced apart", async () => {
  const { healthView } = await import("../../lib/shared/flows-health.ts");
  const wire = served(5, {
    extra: [
      ["debt", WETH, 0.1],
      ["collateral", "0xfei", 3],
      ["collateral", "0xrai", 3],
    ],
  });
  wire.assets["0xfei"] = { symbol: "FEI", decimals: 18 };
  wire.assets["0xrai"] = { symbol: "RAI", decimals: 18 };
  const why = (prices) => {
    const t = flowSeriesTimeline(wire, AAVE_V3_FLOW_BUCKETS, null, undefined, "Summed.");
    // The last asset is unpriced until day 15, so the line has points after it.
    Object.assign(t.dailyPrices, prices);
    const lt = { [WETH]: 0.8, [USDG]: 0.7, "0xfei": 0.7, "0xrai": 0.7 };
    return healthView(t, [{ day: D, block: 1, lt }], {}).health.noneWhy;
  };
  const late = [[D + 15, 1, 1]];
  const one = why({ "0xfei": late, "0xrai": [[D, 1, 1]] });
  assert.equal(one(D + 2), "FEI has no price");
  assert.equal(one(D + 10), "USDG has no recent price and FEI has no price");
  assert.equal(one(D + 16), null);
  assert.equal(why({ "0xfei": late, "0xrai": late })(D + 2), "FEI and RAI have no price");
});

test("a day's health leaves the asset out against a debt of a dollar or more, and its receipt names it", async () => {
  const { healthView } = await import("../../lib/shared/flows-health.ts");
  const usdc = "0xusdc";
  const on = (usdg, debt, { side = "collateral", unit, eth = 1 } = {}) => {
    const wire = served(usdg, { side, extra: [["debt", usdc, debt]] });
    wire.assets[usdc] = { symbol: "USDC", decimals: 6 };
    wire.days[0][4][0][2] = eth;
    const t = flowSeriesTimeline(wire, AAVE_V3_FLOW_BUCKETS, null, undefined, "Summed.");
    t.dailyPrices[usdc] = [[D, 1, 1]];
    const reads = [{ day: D, block: 1, lt: { [WETH]: 0.8, [USDG]: 0.7, [usdc]: 0 } }];
    return healthView(unit ? { ...t, unit } : t, reads, {}).health;
  };
  const point = (h, day = D + 10) => h.points.find((p) => p[0] === day)?.[1];
  const days = (h) => h.points.map((p) => p[0] - D);
  const small = on(0.000001, 1000);
  assert.deepEqual(days(small), [...Array(21).keys()]);
  assert.ok(Math.abs(point(small) - (2010 * 0.8) / 1000) < 1e-9, "WETH's part alone");
  const named = (day) => small.inputs(day).filter((i) => i.label === "USDG left out");
  assert.deepEqual(
    named(D + 10).map((i) => [i.value, i.note]),
    [["0.000001", "no recent price, and worth under a cent at its last one"]],
  );
  assert.deepEqual(named(D + 5), [], "a day it has a price");
  const gap = [...Array(8).keys(), 14, 15, 16, 17, 18, 19, 20];
  assert.deepEqual(days(on(0.02, 1000)), gap, "worth two cents");
  assert.deepEqual(days(on(0.000001, 1000, { side: "debt" })), gap, "a debt");
  assert.deepEqual(days(on(0.000001, 1000, { unit: { symbol: "WETH", scale: 0 } })), gap, "in a token's units");
  // Against a dollar, a whole WETH is past the health factor's cap.
  assert.equal(days(on(0.000001, 1, { eth: 0.001 })).length, 21);
  assert.deepEqual(days(on(0.000001, 0.99, { eth: 0.001 })), gap, "a debt under a dollar");
});

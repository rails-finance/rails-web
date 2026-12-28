// The scrubber's bars and the marks under them (lib/shared/flow-bars.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { register } from "node:module";

// The module reads its neighbour by the app's alias.
const hook = `
const ROOT = ${JSON.stringify(new URL("../../", import.meta.url).href)};
export const resolve = (specifier, context, next) =>
  next(specifier.startsWith("@/") ? new URL(specifier.slice(2) + ".ts", ROOT).href : specifier, context);
`;
register("data:text/javascript," + encodeURIComponent(hook));
const { barMost, barNote, binShare, dayFlows, flowBars, gapAssets, markGroups } = await import(
  "../../lib/shared/flow-bars.ts"
);
const { dayMarks, daysInWords, markWords } = await import("../../lib/shared/flow-marks.ts");

const BOTH = ["collateral", "debt"];
const side = (collateral = 0, debt = 0) => ({ collateral, debt });

test("a day's bar goes up for what came in and down for what went out", () => {
  const buckets = [
    { key: "add", event: "Deposit", side: "collateral", dir: "in" },
    { key: "borrow", event: "Borrow", side: "debt", dir: "in" },
    { key: "repay", event: "Repay", side: "debt", dir: "out" },
    { key: "interest", event: "", flow: "interest", side: "debt", dir: "in" },
  ];
  const rows = [
    { day: 0, cum: { add: 100, borrow: 40 } },
    { day: 3, cum: { add: 100, borrow: 40, repay: 10, interest: 2 } },
  ];
  const flows = dayFlows({ rows, buckets });
  assert.deepEqual(flows.get(0), { into: side(100), out: side(0, 40) });
  assert.deepEqual(flows.get(3), { into: side(0, 10), out: side() });
});

test("a second side that is held goes up for what was paid in and down for a claim", () => {
  const buckets = [
    { key: "add", event: "Deposit", side: "collateral", dir: "in" },
    { key: "paid", event: "", flow: "movement", side: "debt", dir: "in" },
    { key: "claimed", event: "", flow: "movement", side: "debt", dir: "out" },
  ];
  const rows = [
    { day: 0, cum: { add: 100, paid: 4 } },
    { day: 3, cum: { add: 100, paid: 4, claimed: 4 } },
  ];
  const flows = dayFlows({ rows, buckets, secondHeld: true });
  assert.deepEqual(flows.get(0), { into: side(100, 4), out: side() });
  assert.deepEqual(flows.get(3), { into: side(), out: side(0, 4) });
});

test("a movement with no event name is in the bar, and one with no price is named", () => {
  const buckets = [
    { key: "add", event: "Deposit", side: "collateral", dir: "in" },
    { key: "sold", event: "", flow: "movement", side: "collateral", dir: "out" },
    { key: "interest", event: "", flow: "interest", side: "debt", dir: "in" },
  ];
  const none = { bucket: "add", symbol: "ABC", usd: null, amount: 1 };
  const rows = [
    { day: 0, cum: { sold: 30 }, legs: [none] },
    { day: 1, cum: { sold: 30 }, legs: [none, { bucket: "add", usd: null }, { ...none, symbol: "NIL", amount: 0 }] },
    { day: 2, cum: { sold: 30 }, legs: [{ ...none, bucket: "interest" }] },
    // A leg for several events, one of them with no price; and a day with no legs.
    { day: 3, cum: { sold: 30, add: 5 }, legs: [{ ...none, usd: 5, leftOut: 1 }] },
    { day: 4, cum: { sold: 30, add: 5 }, leftOut: [{ bucket: "sold", symbol: "XYZ", events: 2 }] },
  ];
  const flows = dayFlows({ rows, buckets });
  const [ABC, XYZ] = ["ABC", "XYZ"].map((symbol) => ({ side: "collateral", symbol }));
  assert.deepEqual(flows.get(0), { into: side(), out: side(30), gaps: { into: [ABC], out: [] } });
  assert.deepEqual(gapAssets(flows.get(1)), ["ABC", null]);
  assert.equal(flows.get(2).gaps, undefined);
  assert.deepEqual(flows.get(3), { into: side(5), out: side(), gaps: { into: [ABC], out: [] } });
  assert.deepEqual(flows.get(4).gaps, { into: [], out: [XYZ] });
  // The day with nothing but the unpriced movement keeps its place.
  assert.deepEqual(
    flowBars([0, 1, 2, 3, 4], flows, (d) => d * 20).map((b) => b.from),
    [0, 1, 3, 4],
  );
});

test("every line with no event name says whether it is a movement or interest", () => {
  const files = readdirSync(new URL("../../lib", import.meta.url), { recursive: true }).filter((f) =>
    f.endsWith(".ts"),
  );
  const bare = files.filter((f) =>
    /event: ""(?!,\s*flow: "(movement|interest)")/.test(
      readFileSync(new URL(`../../lib/${f}`, import.meta.url), "utf8"),
    ),
  );
  // Polaris is frozen, and draws no bars.
  assert.deepEqual(
    bare.filter((f) => !/^polaris\//.test(f)),
    [],
  );
});

test("days that would touch are added up, and days apart are not", () => {
  const flows = new Map([0, 1, 2].map((d) => [d, { into: side(1), out: side() }]));
  assert.equal(flowBars([0, 1, 2], flows, (d) => d * 20).length, 3);
  const tight = flowBars([0, 1, 2], flows, (d) => d);
  assert.deepEqual(
    [tight.length, barMost(tight, BOTH), tight[0].from, tight[0].to, tight[0].days],
    [1, 3, 0, 2, [0, 1, 2]],
  );
});

test("the strongest marks that fit are drawn, and each other one is the nearest's", () => {
  const rank = (m) => m.rank;
  const marks = [
    { day: 9, rank: 1 },
    { day: 0, rank: 2 },
    { day: 2, rank: 4 },
    { day: 4, rank: 3 },
    { day: 5, rank: 4 },
  ];
  const groups = markGroups(marks, (d) => d * 4, rank);
  assert.deepEqual(
    groups.map((g) => [g.x, g.as.day, g.all.map((m) => m.day)]),
    [
      [8, 2, [0, 2]],
      [20, 5, [4, 5]],
      [36, 9, [9]],
    ],
  );
  assert.equal(markGroups(marks, (d) => d * 40, rank).length, 5);
});

test("days in words name a month and a year once, and a run by its ends", () => {
  const day = (iso) => Date.parse(iso) / 86_400_000;
  const from = (iso, n) => Array.from({ length: n }, (_, i) => day(iso) + i);
  assert.equal(daysInWords([day("2026-12-11")]), "11 Dec '26");
  assert.equal(daysInWords(from("2026-12-11", 7)), "11 to 17 Dec '26");
  assert.equal(daysInWords([...from("2026-12-11", 4), ...from("2026-12-16", 2)]), "11 to 14, 16 and 17 Dec '26");
  assert.equal(daysInWords([day("2026-11-28"), ...from("2026-11-30", 3)]), "28 and 30 Nov to 2 Dec '26");
  assert.equal(daysInWords([day("2025-12-30"), day("2026-01-02")]), "30 Dec '25 and 2 Jan '26");
});

test("a mark's words count its events by kind, or its days where a row holds no events", () => {
  const buckets = [
    { key: "add", event: "Deposit", side: "collateral", dir: "in" },
    { key: "seized", event: "Liquidated", side: "collateral", dir: "out", tone: "liquidation" },
    { key: "redeemed", event: "Redemption", side: "collateral", dir: "out", tone: "redemption" },
  ];
  const act = (tick, bucket, byOther) => ({ tick, legs: bucket ? [{ bucket }] : [], byOther });
  const said = (rows) => {
    return markWords(rows.map((r, i) => ({ day: 20_433 + r.day, kinds: dayMarks(r, rows[i - 1]?.cum, buckets) })));
  };
  assert.deepEqual(
    said([
      { day: 0, tick: "redemption", cum: {}, acts: [act("redemption", "redeemed"), act("redemption", "redeemed")] },
      // A rate change on a day that draws a redemption is still named.
      { day: 1, tick: "redemption", cum: {}, acts: [act("rate-owner"), act("redemption", "redeemed")] },
      { day: 2, tick: "collateral", cum: {}, acts: [act("collateral", "add")] },
      { day: 3, tick: "collateral", cum: {}, acts: [act("collateral", "add", true)], byOther: true },
      { day: 4, tick: "liquidation", cum: {}, acts: [act("liquidation", "seized")] },
    ]),
    [
      "1 liquidation, 15 Dec '25",
      "3 redemptions, 11 and 12 Dec '25",
      "1 rate change, 12 Dec '25",
      "1 event by another account, 14 Dec '25",
    ],
  );
  assert.deepEqual(
    said([
      { day: 0, tick: "liquidation", cum: { seized: 5, redeemed: 2 }, rates: ["rate-owner"] },
      { day: 1, tick: "liquidation", cum: { seized: 9, redeemed: 2 } },
    ]),
    ["Liquidation on 2 days, 11 and 12 Dec '25", "Redemption, 11 Dec '25", "Rate change, 11 Dec '25"],
  );
});

test("each side has its own longest bar where the two share no unit", () => {
  const bars = flowBars(
    [0, 5],
    new Map([
      [0, { into: side(4, 90), out: side() }],
      [5, { into: side(), out: side(9) }],
    ]),
    (d) => d * 9,
  );
  assert.deepEqual([barMost(bars, ["collateral"]), barMost(bars, ["debt"]), barMost(bars, BOTH)], [9, 90, 94]);
});

test("under a filter a bar is at full strength where any day in it matches, and keeps its size", () => {
  const flows = new Map([0, 1, 9].map((d) => [d, { into: side(1), out: side() }]));
  const all = flowBars([0, 1, 9], flows, (d) => d);
  const some = flowBars([0, 1, 9], flows, (d) => d, new Set([1]));
  assert.deepEqual(
    all.map((b) => b.on),
    [true, true],
  );
  assert.deepEqual(
    some.map((b) => b.on),
    [true, false],
  );
  assert.deepEqual(
    some.map((b) => b.into),
    all.map((b) => b.into),
  );
});

test("a bar's share is the square root of its part of the longest", () => {
  assert.deepEqual([binShare(25, 100), binShare(0, 100), binShare(0, 0)], [0.5, 0, 0]);
});

test("the panel's words for a bar keep the reason, and shorten the names to fit", () => {
  assert.equal(barNote([], 1), "");
  assert.equal(barNote([], 6), "the bar adds up 6 days");
  assert.equal(barNote(["stETH"], 1), "not in this bar: stETH, no price");
  assert.equal(barNote(["stETH", "WETH"], 2), "not in this bar: stETH and WETH, no price; the bar adds up 2 days");
  assert.equal(
    barNote(["stETH", "WETH", "wstETH"], 12),
    "not in this bar: stETH and 2 more, no price; the bar adds up 12 days",
  );
  assert.equal(
    barNote(["PT-sUSDE-29JAN2027", "WETH"], 2),
    "not in this bar: 2 tokens, no price; the bar adds up 2 days",
  );
});

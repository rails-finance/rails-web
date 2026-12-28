// The Redemptions tab's days (lib/liquity-v2/redemption-reach.ts, ui-jobs 1233).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ownRateOn, priceOn, reachAt, reachOver, redemptionReach } from "../../lib/liquity-v2/redemption-reach.ts";

const day = (s) => Date.parse(`${s}T00:00:00Z`) / 86_400_000;
const at = (s) => Date.parse(`${s}Z`) / 1000;
const row = (d, ratePct, zombies = 0, noRate = null) => ({
  day: d,
  leftOut: { zombies, urgent: 0, unread: 0 },
  highest: noRate ? null : { rate: `${ratePct * 100}00000000000000` },
  noRate,
});
const events = [
  { id: "e1", timestamp: at("2025-01-01T10:00:00"), operation: "openTrove", rateAfter: 3, redeemed: -5 },
  { id: "e2", timestamp: at("2025-01-03T09:00:00"), operation: "redeemCollateral", rateAfter: 3, redeemed: 40 },
  { id: "e3", timestamp: at("2025-01-03T11:00:00"), operation: "redeemCollateral", rateAfter: 3, redeemed: 60 },
  { id: "e4", timestamp: at("2025-01-03T12:00:00"), operation: "adjustTroveInterestRate", rateAfter: 5, redeemed: 0 },
  { id: "e5", timestamp: at("2025-01-08T12:00:00"), operation: "closeTrove", rateAfter: 0, redeemed: 0 },
];
const range = { from: day("2025-01-01"), to: day("2025-01-09") };
const price = [[day("2025-01-02"), 0.99]];
const reach = redemptionReach(
  range,
  [
    { day: day("2025-01-02"), count: 1 },
    { day: day("2025-01-08"), count: 2 },
  ],
  {
    days: [
      row("2025-01-02", 2.5),
      row("2025-01-03", 3),
      row("2025-01-04", null, 2, "zombies"),
      row("2025-01-05", null, 0, "unread"),
      row("2025-01-06", null, 0, "urgent"),
    ],
    unread: ["2025-01-09"],
  },
  events,
  price,
);

test("a day's highest rate, or the reason it has none", () => {
  const why = (d) => reachAt(reach, day(d));
  assert.deepEqual(why("2025-01-03"), { rate: 3, why: null, zombies: 0, top: { rate: "30000000000000000" } });
  assert.deepEqual(why("2025-01-04"), { rate: null, why: "zombies", zombies: 2 });
  assert.equal(why("2025-01-05").rate, null);
  assert.equal(why("2025-01-05").why, "unread");
  assert.equal(why("2025-01-06").why, "urgent");
  assert.equal(why("2025-01-07").why, "no-redemption");
  assert.equal(why("2025-01-08").why, "unread", "the pace has a redemption the rates lack");
  assert.equal(why("2025-01-09").why, "unconfirmed");
  assert.equal(why("2025-01-10").why, "unread");
});

test("rates not read leave every day unread, never without a redemption", () => {
  const none = redemptionReach(range, [], null, events, null);
  for (let d = range.from; d <= range.to; d++) assert.equal(reachAt(none, d).why, "unread");
  assert.equal(none.taken.size, 1);
  assert.equal(priceOn(none, day("2025-01-02")), null);
});

test("the Trove's rate is the one in force at the day's end, and none once closed", () => {
  assert.deepEqual(ownRateOn(reach, day("2025-01-02")), { rate: 3, changed: false });
  assert.deepEqual(ownRateOn(reach, day("2025-01-03")), { rate: 5, changed: true });
  assert.equal(ownRateOn(reach, day("2025-01-08")).rate, null);
  assert.equal(ownRateOn(reach, day("2024-12-31")).rate, null);
});

test("the Trove's redemptions add up by day, and a borrow is not one", () => {
  assert.deepEqual([...reach.taken], [[day("2025-01-03"), { amount: 100, count: 2, first: "e2" }]]);
});

test("the highest over a run of days says where a day in it was not read", () => {
  assert.deepEqual(reachOver(reach, day("2025-01-04"), 3), {
    rate: 3,
    day: day("2025-01-03"),
    zombies: 2,
    partial: false,
  });
  assert.equal(reachOver(reach, day("2025-01-07"), 3).rate, null);
  assert.equal(reachOver(reach, day("2025-01-07"), 3).partial, true);
});

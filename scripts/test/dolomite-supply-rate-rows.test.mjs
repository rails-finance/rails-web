// A Dolomite supply rate's input rows: every digit where the raw rate is held,
// else a note that the last digits are approximate.

import assert from "node:assert/strict";
import { test } from "node:test";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { supplyRateRows } = await import("../../lib/dolomite/supply-rate-rows.ts");
const APPROXIMATE = /last digits are approximate/;

test("the borrow APR is the raw rate times a year's seconds, digit for digit", () => {
  const [apr, used, share] = supplyRateRows({
    borrowAprPct: 5.123456789012345,
    borrowRatePerSecond: "1624637489",
    utilisation: 1 / 3,
    earningsRate: 0.8,
  });
  // 1624637489 × 31,536,000 ÷ 1e16
  assert.equal(apr.value, "5.1234567853104%");
  assert.doesNotMatch(apr.note, APPROXIMATE);
  assert.match(used.note, APPROXIMATE);
  assert.equal(share.value, "0.8");
  assert.doesNotMatch(share.note, APPROXIMATE);
});

test("with no raw rate the APR says its last digits are approximate, and an unread figure says nothing", () => {
  assert.match(supplyRateRows({ borrowAprPct: 5.1 })[0].note, APPROXIMATE);
  for (const r of supplyRateRows()) {
    assert.equal(r.value, undefined);
    assert.doesNotMatch(r.note, APPROXIMATE);
  }
});

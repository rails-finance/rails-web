// The overview's sentence on a position's liquidations: how many times beside
// the last one's date, and no count where it is not known (ui-jobs 1338).
//
//   node --experimental-strip-types --test scripts/test/liquidation-note.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIQUIDATION_WORDS as W } from "../../lib/shared/liquidation-words.ts";

const DAY = "8 Apr 2026";

test("an open position's sentence gives the count beside the date", () => {
  assert.equal(W.liquidatedOn(DAY, 1), "It has been liquidated once, on 8 Apr 2026.");
  assert.equal(W.liquidatedOn(DAY, 3), "It has been liquidated 3 times, last on 8 Apr 2026.");
  assert.equal(W.liquidatedOn(DAY, 1234), "It has been liquidated 1,234 times, last on 8 Apr 2026.");
});

test("a count that is not known is left out", () => {
  assert.equal(W.liquidatedOn(DAY, null), "It was last liquidated on 8 Apr 2026.");
  assert.equal(W.endedBorrowing(DAY, null), "Its borrowing ended in a liquidation on 8 Apr 2026.");
});

test("a borrowing a liquidation ended says it was the last of several", () => {
  assert.equal(W.endedBorrowing(DAY, 1), "Its borrowing ended in a liquidation on 8 Apr 2026.");
  assert.equal(W.endedBorrowing(DAY, 3), "Its borrowing ended in a liquidation on 8 Apr 2026, the last of 3.");
});

test("a position whose liquidations have no dates gives the count alone", () => {
  assert.equal(W.liquidatedTimes(1), "It has been liquidated once.");
  assert.equal(W.liquidatedTimes(3), "It has been liquidated 3 times.");
});

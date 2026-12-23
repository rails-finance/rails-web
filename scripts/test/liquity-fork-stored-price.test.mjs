/* A fork listing row's stored dollars: given while the branch's price is under
 * 14,400 blocks old, withheld past that or where its block is unknown. */
import test from "node:test";
import assert from "node:assert/strict";
import { ethereumHeadByClock, recentStoredUsd, STORED_PRICE_MAX_BLOCKS } from "../../lib/liquity-fork/stored-price.ts";

test("the head by the clock is within 100 blocks of recorded ones", () => {
  // Fluid position 3689's rows and read, and one of its liquidations.
  for (const [block, time] of [
    [26_693_326, 1_798_031_759],
    [26_549_224, 1_796_296_223],
  ])
    assert.ok(Math.abs(ethereumHeadByClock(time * 1000) - block) < 100, `${block}`);
});

test("a stored price gives dollars for 14,400 blocks", () => {
  const now = 1_800_000_000_000;
  const head = ethereumHeadByClock(now);
  const at = (priceBlock, storedValueUsd = 500) => recentStoredUsd({ storedValueUsd, priceBlock }, now);
  assert.equal(at(head), 500);
  assert.equal(at(head - STORED_PRICE_MAX_BLOCKS), 500);
  assert.equal(at(head - STORED_PRICE_MAX_BLOCKS - 1), null);
  assert.equal(at(null), null);
  assert.equal(at(head, null), null);
  // An index ahead of the estimate is recent.
  assert.equal(at(head + 300), 500);
});

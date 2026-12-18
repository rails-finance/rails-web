// When a closed Trove ended (lib/liquity-v2/trove-ended-at.ts): its
// liquidation, the event that emptied it, else its last activity.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { troveEndedAt } from "../../lib/liquity-v2/trove-ended-at.ts";

const ev = (timestamp, operation, debt, coll) => ({
  timestamp,
  context: { data: { operation, stateAfter: debt == null ? null : { debt, coll } } },
});
const trove = (status, lastActivityAt = 9000) => ({ status, activity: { lastActivityAt } });

test("a liquidated Trove ends at its liquidation, not a later surplus claim", () => {
  const events = [ev(3000, "claimCollateral", 0, 0), ev(2000, "liquidate", 0, 0), ev(1000, "openTrove", 100, 1)];
  assert.equal(troveEndedAt(trove("liquidated"), events), 2000);
});

test("a closed Trove ends at the event that left no debt and no collateral", () => {
  const events = [ev(1000, "openTrove", 100, 1), ev(1500, "adjustTrove", 50, 1), ev(2500, "closeTrove", 0, 0)];
  assert.equal(troveEndedAt(trove("closed"), events), 2500);
  // Debt cleared with collateral left is not the end.
  assert.equal(
    troveEndedAt(trove("closed"), [ev(1800, "redeemCollateral", 0, 0.4), ev(2600, "closeTrove", 0, 0)]),
    2600,
  );
});

test("the earliest emptying event wins", () => {
  const events = [ev(4000, "closeTrove", 0, 0), ev(3000, "redeemCollateral", 0, 0)];
  assert.equal(troveEndedAt(trove("closed"), events), 3000);
});

test("with no such event held, the last activity", () => {
  assert.equal(troveEndedAt(trove("closed", 7777), [ev(1000, "openTrove", 100, 1)]), 7777);
  assert.equal(troveEndedAt(trove("liquidated", 8888), [ev(1000, "openTrove", 100, 1)]), 8888);
  assert.equal(troveEndedAt(trove("closed", 6666), [ev(1200, "adjustTrove", null)]), 6666);
  assert.equal(troveEndedAt(trove("closed", 5555), []), 5555);
});

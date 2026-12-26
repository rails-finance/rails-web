// A fork delegate's yearly fee from the page's events
// (lib/liquity-fork/delegate-fee.ts): the newest row that states it, and none
// where a later row the page has not opened may change it.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { forkDelegateFee } from "../../lib/liquity-fork/delegate-fee.ts";

const M = "0x00000000000000000000000000000000000000d1";
const row = (blockNumber, managementFee, batchManager = M) => ({
  timestamp: blockNumber,
  blockNumber,
  txHash: `0x${blockNumber}`,
  context: { data: { batchManager, ...(managementFee == null ? {} : { batchRate: { managementFee } }) } },
});
const folder = (lastBlock, keys, other = 0) => ({ lastBlock, other, counts: keys.map((key) => ({ key })) });

test("the newest row states the fee, whatever order the rows come in", () => {
  const fee = forkDelegateFee([row(9, "0.2"), row(3, "0.5"), row(12, null)], null, M.toUpperCase().replace("0X", "0x"));
  assert.deepEqual(fee, { pct: 0.2, at: { block: 9, txHash: "0x9" } });
  assert.equal(forkDelegateFee([row(9, "0")], null, M).pct, 0);
});

test("no row, no manager and another manager's row leave it unread", () => {
  assert.equal(forkDelegateFee([row(9, null)], null, M), null);
  assert.equal(forkDelegateFee([row(9, "0.2")], null, null), null);
  assert.equal(forkDelegateFee([row(9, "0.2", "0x00000000000000000000000000000000000000d2")], null, M), null);
});

test("a Trove out of the batch since, or an unopened group that may hold a change, leaves it unread", () => {
  const later = (data) => ({ ...row(11, null), context: { data } });
  const beside = (data) => forkDelegateFee([row(9, "0.2"), later(data)], null, M);
  assert.equal(beside({ eventType: "setInterestBatchManager", batchManager: "0xother" }), null);
  assert.equal(beside({ eventType: "removeFromBatch" }), null);
  // A redemption's row names no manager.
  assert.equal(beside({ eventType: "redeemCollateral" }).pct, 0.2);
  const events = [row(9, "0.2")];
  assert.equal(forkDelegateFee(events, [folder(20, ["lowerBatchManagerAnnualFee"])], M), null);
  assert.equal(forkDelegateFee(events, [folder(20, ["removeFromBatch"])], M), null);
  assert.equal(forkDelegateFee(events, [folder(20, [], 2)], M), null);
  // Rate changes and an earlier group say nothing against it.
  assert.equal(
    forkDelegateFee(events, [folder(20, ["setBatchManagerAnnualInterestRate", "redeemCollateral"])], M).pct,
    0.2,
  );
  assert.equal(forkDelegateFee(events, [folder(8, ["lowerBatchManagerAnnualFee"])], M).pct, 0.2);
});

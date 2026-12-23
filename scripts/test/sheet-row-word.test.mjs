// A balance sheet's event row carries the event's word on the side the word
// names and the side's verb on the other (lib/shared/sheet-row-word.ts). On a
// real SparkLend supply that also borrowed, the Debt row read "Supply 1,000";
// on a Moonwell seizure whose transaction repaid debt, it read "Sent −3,212".
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { eventWordSide, sheetRowWord } from "../../lib/shared/sheet-row-word.ts";

const VERBS = { collateral: { up: "Supply", down: "Withdraw" }, debt: { up: "Borrow", down: "Repay" } };

test("a supply that also borrows reads Supply on Collateral and Borrow on Debt", () => {
  assert.equal(sheetRowWord("Supply", "supply", "collateral", 1, VERBS), "Supply");
  assert.equal(sheetRowWord("Supply", "supply", "debt", 1, VERBS), "Borrow");
});

test("a seizure sent in a repaying transaction reads Repay on Debt", () => {
  assert.equal(sheetRowWord("Sent", "transfer_out", "collateral", -1, VERBS), "Sent");
  assert.equal(sheetRowWord("Sent", "transfer_out", "debt", -1, VERBS), "Repay");
});

test("a repay that withdraws reads Withdraw on Collateral", () => {
  assert.equal(sheetRowWord("Repay", "repay", "collateral", -1, VERBS), "Withdraw");
  assert.equal(sheetRowWord("Repay", "repay", "debt", -1, VERBS), "Repay");
});

test("a liquidation's word stands on both sides", () => {
  assert.equal(eventWordSide("liquidation"), undefined);
  for (const side of ["collateral", "debt"])
    assert.equal(sheetRowWord("Liquidated", "liquidation", side, -1, VERBS), "Liquidated");
  assert.equal(sheetRowWord("Liquidation protocol fee", undefined, "debt", -1, VERBS), "Liquidation protocol fee");
});

test("Moonwell's mint and redeem name the collateral side", () => {
  assert.equal(eventWordSide("mint"), "collateral");
  assert.equal(eventWordSide("redeem"), "collateral");
});

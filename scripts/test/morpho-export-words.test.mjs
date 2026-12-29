// An Ethereum Morpho position's copy says each event in the page's own
// sentences (ui-jobs 1244): over every fixture event, the copied words equal
// the drawn ones. The rows are made in morpho-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("morpho-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 5000,
    kinds: ["supply_collateral", "withdraw_collateral", "borrow", "repay", "supply", "withdraw", "liquidation"],
  });
});

test("a title reads as the card's head, another account that acted included", () => {
  assert.ok(got.actors > 0);
  assert.deepEqual(got.unnamed, []);
});

test("an event is marked only where the market's read is not in", () => {
  assert.ok(got.marked.out > 0);
  assert.equal(got.marked.in, 0);
});

test("the sentences that rest on the market's read were among them", () => {
  assert.deepEqual(got.said, [
    "to reach liquidation",
    "during this block",
    "since the previous event",
    "of debt unpaid",
  ]);
});

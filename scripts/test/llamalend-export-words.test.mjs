// A LlamaLend position's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in llamalend-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("llamalend-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 5000,
    kinds: [
      ...["borrow", "add_collateral", "repay", "remove_collateral"],
      ...["liquidation borrower", "liquidation self", "liquidation liquidator"],
    ],
  });
});

test("a self-liquidation out of soft-liquidation says so, by its log or by its read", () => {
  assert.ok(got.softSelf.length > 0);
  assert.deepEqual(
    got.softSelf.filter((s) => !/soft-liquidation/.test(s)),
    [],
  );
});

test("a title reads as the card's head, the liquidator included", () => {
  assert.ok(got.by > 0);
  assert.deepEqual(got.unnamed, []);
});

test("an event is marked until its card's read is in, and the next row's where its sentence takes it", () => {
  assert.deepEqual(got.unread, []);
  assert.ok(got.inHand > 0);
  assert.ok(got.waits > 0);
});

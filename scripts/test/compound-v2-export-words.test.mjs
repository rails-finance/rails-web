// A Compound V2 account's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in compound-v2-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("compound-v2-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 1000,
    kinds: [
      ...["mint", "redeem", "borrow", "repay", "liquidation"],
      ...["transfer_in", "transfer_out", "seize_in", "seize_out", "seize_burn"],
    ],
  });
  // A debt the live read finds and the events do not show.
  assert.ok(got.withheld > 0);
});

test("a title names the account the explanation leaves unnamed, as the card's head does", () => {
  assert.ok(got.named > 0 && got.addressed);
  assert.deepEqual(got.unnamed, []);
});

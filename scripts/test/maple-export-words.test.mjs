// A Maple lender's copy says each event in the page's own sentences (ui-jobs
// 1244): over every fixture event, the copied words equal the drawn ones. The
// rows are made in maple-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("maple-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 1000,
    kinds: [
      ...["deposit", "withdraw", "request", "request_decrease", "request_cancel", "request_fill"],
      ...["transfer_in", "transfer_out"],
    ],
  });
});

test("a title reads as the card's head, a transfer's other side and another sender included", () => {
  assert.ok(got.actors > 0);
  assert.deepEqual(got.unnamed, []);
});

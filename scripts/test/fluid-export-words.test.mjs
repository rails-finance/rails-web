// A Fluid position's copy says each event in the page's own sentences (ui-jobs
// 1244): over every fixture event, the copied words equal the drawn ones. The
// rows are made in fluid-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("fluid-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 5000,
    kinds: [
      ...["deposit", "withdraw", "borrow", "payback", "deposit_borrow", "withdraw_payback", "deposit_payback"],
      ...["withdraw_borrow", "liquidated", "absorbed", "mint", "transfer"],
    ],
  });
  assert.ok(got.opened > 0, "an opening told with its mint");
});

test("a title reads as the card's head, with the account that acted on another's position", () => {
  assert.deepEqual(got.unnamed, []);
  assert.ok(got.others > 0);
});

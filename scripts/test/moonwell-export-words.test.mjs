// An Ethereum Moonwell account's copy says each event in the page's own
// sentences (ui-jobs 1244): over every fixture event, the copied words equal
// the drawn ones. The rows are made in moonwell-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("moonwell-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 1000,
    kinds: ["mint", "redeem", "borrow", "repay", "liquidation", "transfer_in", "transfer_out"],
  });
});

test("a transfer's title names the other account as the card's head does", () => {
  assert.ok(got.moved > 0);
  assert.deepEqual(got.unnamed, []);
});

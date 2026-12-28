// An Ethereum Compound V3 account's copy says each event in the page's own
// sentences (ui-jobs 1244): over every fixture event, the copied words equal
// the drawn ones. The rows are made in compound-v3-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("compound-v3-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 1000,
    kinds: [
      ...["supply", "withdraw", "supply_collateral", "withdraw_collateral", "absorb_debt", "absorb_collateral"],
      ...["transfer_in", "transfer_out", "transfer_collateral_in", "transfer_collateral_out"],
    ],
  });
});

test("a title reads as the card's head, a transfer's other account included", () => {
  assert.ok(got.named);
  assert.deepEqual(got.unnamed, []);
});

test("a supply another account sent is marked: its card reads the transaction on opening", () => {
  assert.ok(got.marked);
});

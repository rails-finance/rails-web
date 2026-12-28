// An Ethereum Aave V3 account's copy says each event in the page's own
// sentences (ui-jobs 1244): over every fixture event and each answer of its
// card's reads, the copied words equal the drawn ones. The rows are made in
// aave-v3-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("aave-v3-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 5000,
    kinds: [
      ...["supply", "withdraw", "borrow", "repay", "liquidation", "fee", "bad_debt_written_off"],
      ...["transfer_in", "transfer_out", "collateral_swap", "debt_swap", "repay_with_collateral"],
      ...["withdraw_and_swap", "supply_from_swap"],
    ],
  });
  // The reads' answers and a sale's receipt reach the words.
  assert.ok(got.sentences > 60, `${got.sentences} sentences`);
  assert.ok(got.sold > 100, `${got.sold} sales`);
});

test("a title reads as the card's head, a transfer's other account included", () => {
  assert.deepEqual(got.unnamed, []);
});

test("an e-mode change carries its card's explanation, its read's sentence included", () => {
  assert.ok(got.emode.every((e) => e.drawn && e.notLoaded === !e.read));
  assert.equal(got.emode.filter((e) => /health factor went from/.test(e.words.join(" "))).length, 3);
});

test("an event is marked where its card has a read to make", () => {
  assert.ok(got.marks);
  assert.equal(got.shared, false);
  assert.equal(got.before, true);
});

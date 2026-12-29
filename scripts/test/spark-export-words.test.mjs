// A SparkLend account's copy says each event in the page's sentences (ui-jobs
// 1300): over every fixture event and each answer of its card's reads, the
// copied words equal the drawn ones. The rows are made in
// spark-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("spark-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 4000,
    kinds: ["supply", "withdraw", "borrow", "repay", "liquidation", "fee", "transfer_in", "transfer_out"],
  });
  // The reads' answers reach the words.
  assert.ok(got.sentences > 30, `${got.sentences} sentences`);
});

test("a title reads as the card's head, a transfer's other account included", () => {
  assert.deepEqual(got.unnamed, []);
});

test("an event whose reads the page has not made is marked", () => {
  assert.ok(got.marks);
  assert.equal(got.shared, false);
  assert.equal(got.before, true);
});

test("an e-mode change carries its card's explanation, its read's sentence included", () => {
  assert.ok(got.emode.every((e) => e.drawn && e.notLoaded === !e.read));
  assert.equal(got.emode.filter((e) => /health factor went from/.test(e.words.join(" "))).length, 3);
});

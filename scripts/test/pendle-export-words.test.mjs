// A Pendle position's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in pendle-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("pendle-export-words.render.mjs");

test("the copied sentences equal the page's, for every event and each way it is worded", () => {
  sameWords(got, { least: 200, kinds: ["buy-pt", "sell-pt", "add-liquidity", "remove-liquidity"] });
});

test("a title reads as the card's head", () => {
  assert.deepEqual(got.unnamed, []);
});

test("an event the timeline does not number is told without a number", () => {
  assert.equal(got.unnumbered, null);
});

// A Frankencoin position's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in frankencoin-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("frankencoin-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event, its receipt read or not", () => {
  sameWords(got, {
    least: 10000,
    kinds: [
      ...["open", "clone", "mint", "repay", "add_collateral", "withdraw_collateral", "adjust_price", "adjust"],
      ...["close", "auction_settlement", "denied", "challenge_started", "challenge_averted", "challenge_succeeded"],
      ...["forced_sale", "ownership_transferred"],
    ],
  });
});

test("a title reads as the card's head", () => {
  assert.deepEqual(got.unnamed, []);
});

test("an event is marked where its receipt is not read, a new owner's apart", () => {
  assert.ok(["mint", "repay", "challenge_averted", "forced_sale"].every((kind) => got.marked.includes(kind)));
  assert.ok(!got.marked.includes("ownership_transferred"));
});

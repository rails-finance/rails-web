// A Liquity V1 Trove's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in liquity-v1-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("liquity-v1-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event, its receipt read or not", () => {
  sameWords(got, {
    least: 5000,
    kinds: ["openTrove", "adjustTrove", "closeTrove", "redemption", "liquidation", "claim"],
  });
});

test("a title reads as the card's head", () => {
  assert.deepEqual(got.unnamed, []);
});

test("an event is marked where its price, its draw or the life's receipts are not read", () => {
  assert.deepEqual(got.marked, ["adjustTrove", "closeTrove", "liquidation", "openTrove", "redemption"]);
});

test("a head calls a surplus claimable only where its claim was read", () => {
  assert.deepEqual(got.heads, ["claimed claimed", "null claimable", "unread surplus"]);
});

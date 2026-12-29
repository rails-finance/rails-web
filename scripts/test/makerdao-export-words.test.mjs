// A Maker vault's copy says each event in the page's own sentences (ui-jobs
// 1244): over every fixture event, the copied words equal the drawn ones. The
// rows are made in makerdao-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("makerdao-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event, its reads in and out", () => {
  sameWords(got, {
    least: 10000,
    kinds: ["frob", "grab", "give", "fork-out", "fork-in", "lse-kick", "lse-take", "lse-remove"],
  });
});

test("a title reads as the card's head", () => {
  assert.deepEqual(got.unnamed, []);
});

test("an event is marked where its price, its auction or its transaction is not read", () => {
  assert.deepEqual(got.marked, ["frob", "give", "grab"]);
});

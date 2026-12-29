// An Alchemix position's copy says each event in the page's own sentences
// (ui-jobs 1244), over every saved Alchemist, V2 and Transmuter card: the
// copied words equal the drawn ones. The rows are made in
// alchemix-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("alchemix-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of card and each way it is worded", () => {
  sameWords(got, {
    least: 1000,
    kinds: [
      ...["deposit", "withdraw", "mint", "burn", "repay", "redemption", "transfer", "deposit+mint"],
      ...["transfer+deposit+mint", "force_repay+self_liquidated", "burn+repay+withdraw"],
      ...["deposit", "withdraw", "mint", "burn", "repay", "liquidate"].map((k) => `v2 ${k}`),
      ...["transfer+transmuter_position_created", "transfer+transfer+transmuter_position_claimed"],
    ],
  });
});

test("an event the timeline does not number is told without a number", () => {
  assert.deepEqual(got.unnumbered, [[null, null]]);
});

test("a title reads as the card's head", () => {
  assert.deepEqual(got.unnamed, []);
});

test("a transaction is one entry under its events' numbers, and the newest 20 events never split one", () => {
  assert.ok(got.several > 0);
  for (const { events, told } of got.spans) {
    const covered = told.flatMap(([n, last]) => Array.from({ length: last - n + 1 }, (_, i) => n + i));
    assert.ok(covered.length >= 20 && covered.length < 20 + 4, `${covered.length} events`);
    assert.deepEqual(
      covered,
      covered.map((_, i) => events - covered.length + 1 + i),
    );
  }
});

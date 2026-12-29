// A Polaris position's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in polaris-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("polaris-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, { least: 5000, kinds: ["open", "adjust", "close", "liquidate", "transfer"] });
});

test("a title reads as the card's head", () => {
  assert.deepEqual([...new Set(got.unnamed)], []);
});

test("the PSM outcome's line is the page's sentence", () => {
  assert.ok(got.outcomes.some((o) => /and at the price now by .*leaving out 3 events with no price\.$/.test(o.line)));
  for (const { page, line } of got.outcomes) assert.equal(line, page);
});

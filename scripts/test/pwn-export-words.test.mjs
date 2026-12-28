// A PWN loan's copy says each event in the page's own sentences (ui-jobs 1244):
// over every fixture event, the copied words equal the drawn ones. The rows
// are made in pwn-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("pwn-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, { least: 5000, kinds: ["created", "minted", "paid_back", "claimed", "extended", "burned"] });
});

test("a title reads as the card's head", () => assert.deepEqual(got.unnamed, []));

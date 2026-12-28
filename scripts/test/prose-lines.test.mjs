// Prose as plain lines (lib/shared/prose-lines.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { tidyProse } from "../../lib/shared/prose-lines.ts";

test("a sentence to a line, one opening on a figure included", () => {
  assert.equal(
    tidyProse("It paid 0.5 WETH. 2 events followed. The rest stayed."),
    "It paid 0.5 WETH.\n2 events followed.\nThe rest stayed.",
  );
});

test("a step's number and a short form end no sentence", () => {
  assert.equal(tidyProse("1. The pool pays. It ends."), "1. The pool pays.\nIt ends.");
  assert.equal(tidyProse("Auction No. 5 of approx. 20 closed."), "Auction No. 5 of approx. 20 closed.");
});

test("bullet marks, spare spaces and the space before a stop go", () => {
  assert.equal(
    tidyProse(" • It holds\u00a01.2  WETH .\n◦ Its rate is 5% , fixed."),
    "It holds 1.2 WETH.\nIts rate is 5%, fixed.",
  );
});

test("one blank line at most, and none at the ends", () => {
  assert.equal(tidyProse("\n\nA.\n\n\n\nB.\n"), "A.\n\nB.");
});

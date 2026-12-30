// A sheet handed to a closed card is worked out on the first read of a part,
// once (components/shared/sheet-on-read.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sheetOnRead } from "../../components/shared/sheet-on-read.ts";

test("a sheet is made on the first read of a part, once", () => {
  let made = 0;
  const full = {
    sides: [{ side: "debt" }],
    tx: "100",
    txIs: "block",
    txEvents: 2,
    levelsOf: "block",
    panels: [],
    footnotes: [1],
    lead: "l",
    note: "n",
    breakdownNotes: "b",
    topline: { figures: [] },
  };
  const sheet = sheetOnRead(() => (made++, full));
  assert.ok(sheet);
  assert.equal(made, 0);
  assert.equal(sheet.sides, full.sides);
  assert.deepEqual({ ...sheet }, full);
  assert.equal(made, 1);
});

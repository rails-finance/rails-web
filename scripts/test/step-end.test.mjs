// What the Next step says its far end is (lib/shared/step-end.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { nextEnd } from "../../lib/shared/step-end.ts";

test("Next ends at today, at the close, or at the last event a filter leaves", () => {
  const day = "15 Nov '23";
  assert.equal(nextEnd({ today: true, day }), "today");
  assert.equal(nextEnd({ today: false, day }), "close, 15 Nov '23");
  assert.equal(nextEnd({ today: false, day, close: "liquidation" }), "liquidation, 15 Nov '23");
  assert.equal(
    nextEnd({ today: false, hides: "filter", day, close: "liquidation" }),
    "the last matching event, 15 Nov '23",
  );
  assert.equal(nextEnd({ today: false, hides: "part", day }), "the last event shown, 15 Nov '23");
  assert.equal(nextEnd({ today: false, day: null }), "close");
});

// A long group read in pages (`mergeMembers`, lib/shared/timeline-place.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mergeMembers } from "../../lib/shared/timeline-place.ts";

const page = (...rows) => ({ events: rows.map(([id]) => ({ id })), ordinals: rows.map(([, n]) => n) });

test("an older page goes under the members held, a newer one over them", () => {
  const held = page(["c", 7], ["d", 9]);
  assert.deepEqual(mergeMembers(held, page(["a", 3], ["b", 4])), page(["a", 3], ["b", 4], ["c", 7], ["d", 9]));
  assert.deepEqual(mergeMembers(held, page(["e", 12])), page(["c", 7], ["d", 9], ["e", 12]));
});

test("a member on both pages stands once, by its later number", () => {
  assert.deepEqual(
    mergeMembers(page(["b", 4], ["c", 5]), page(["a", 3], ["b", 5])),
    page(["a", 3], ["b", 5], ["c", 5]),
  );
});

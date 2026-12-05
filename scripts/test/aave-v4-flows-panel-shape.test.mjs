// Aave V4's Lifetime flows panel by where its series read stands (rails-ops
// ui-jobs 977): an answered read with no day rows is not a failure.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { aaveV4FlowsShape } from "../../lib/aave-v4/flows-panel-shape.ts";

const at = (o) => aaveV4FlowsShape({ enabled: true, answered: false, failed: false, timeline: false, ...o });

test("a spoke with no series route draws the Explanation alone", () => {
  assert.equal(at({ enabled: false }), "explanation");
});

test("the read pending, answered with a timeline, and failed", () => {
  assert.equal(at({}), "pending");
  assert.equal(at({ answered: true, timeline: true }), "scrubber");
  assert.equal(at({ failed: true }), "failed");
});

test("an answered read with nothing to draw takes the Explanation, not the failed line", () => {
  assert.equal(at({ answered: true, timeline: false }), "explanation");
});

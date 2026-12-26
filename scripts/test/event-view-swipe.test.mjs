// What a drag over the full-screen event does (lib/shared/event-view-swipe.ts).
import assert from "node:assert/strict";
import test from "node:test";
import { swipeAxis, swipeCloses, swipeSteps } from "../../lib/shared/event-view-swipe.ts";

test("a drag is sideways only where it is clearly so", () => {
  assert.equal(swipeAxis(5, 5), null);
  assert.equal(swipeAxis(30, 4), "x");
  assert.equal(swipeAxis(-30, 25), "y");
  assert.equal(swipeAxis(2, 30), "y");
});

test("a long pull or a flick down closes", () => {
  assert.equal(swipeCloses(120, 900), true);
  assert.equal(swipeCloses(40, 60), true);
  assert.equal(swipeCloses(40, 600), false);
  assert.equal(swipeCloses(-200, 100), false);
});

test("left goes to the next event, right to the one before", () => {
  assert.equal(swipeSteps(-150, 600, 390), 1);
  assert.equal(swipeSteps(150, 600, 390), -1);
  assert.equal(swipeSteps(-40, 60, 390), 1);
  assert.equal(swipeSteps(-40, 600, 390), 0);
});

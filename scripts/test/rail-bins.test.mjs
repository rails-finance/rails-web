// The upright scrubber of a busy life counts its movements a short stretch at a
// time (lib/shared/rail-bins.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { BIN_PX, binShare, crowded, railBins } from "../../lib/shared/rail-bins.ts";

const n = (collateral = 0, debt = 0) => ({ collateral, debt });
const tick = (day, into, out) => ({ day, flow: { into: [], out: [] }, moves: { into, out } });

test("a rail is counted once its marks would run together", () => {
  assert.equal(crowded(93, 820), false);
  assert.equal(crowded(1431, 820), true);
  assert.equal(crowded(10, 0), false);
});

test("days in one stretch add up, each way and side apart", () => {
  const { bins, most } = railBins([tick(0, n(1), n(2, 3)), tick(1, n(0, 4), n()), tick(9, n(1), n())], (d) => d);
  assert.deepEqual(bins, [
    { y: 0, into: n(1, 4), out: n(2, 3) },
    { y: 2 * BIN_PX, into: n(1), out: n() },
  ]);
  assert.equal(most, 5);
});

test("a day without counts stands for one movement on each side it moved, and one with none draws nothing", () => {
  const flow = (into, out) => ({ day: 0, flow: { into, out } });
  assert.deepEqual(railBins([flow(["debt"], ["collateral"])], () => 0).bins, [{ y: 0, into: n(0, 1), out: n(1) }]);
  assert.deepEqual(
    railBins([flow([], [])], () => 0),
    { bins: [], most: 0 },
  );
});

test("a stretch's share is the square root of its part of the busiest", () => {
  assert.equal(binShare(25, 100), 0.5);
  assert.equal(binShare(0, 100), 0);
  assert.equal(binShare(0, 0), 0);
});

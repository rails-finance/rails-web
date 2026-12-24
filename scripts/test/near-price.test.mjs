// Which price stands for an event with none of its own (lib/shared/near-price.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { nearestRead } from "../../lib/shared/near-price.ts";

const DAY = 86_400;
const read = (at, day = Math.floor(at / DAY)) => ({ at, day });

test("the nearest in time within 7 days, on either side, the earlier of two as near", () => {
  const ts = 100 * DAY + 3_600;
  const pick = (...reads) => nearestRead(reads, ts);
  const before = read(ts - 3 * DAY);
  const after = read(ts + DAY);
  assert.deepEqual(pick(before, after), { read: after });
  assert.deepEqual(pick(read(ts - DAY), after), { read: read(ts - DAY) });
  assert.deepEqual(pick(read(ts)), { read: read(ts) });
  assert.deepEqual(pick(), { far: undefined });
  // Too far on both sides: the nearest there is.
  assert.deepEqual(pick(read(ts - 9 * DAY), read(ts + 8 * DAY)), { far: read(ts + 8 * DAY) });
  // The 7 days are UTC days: 7 before by the day, though more by the hour count.
  assert.deepEqual(pick(read(93 * DAY)), { read: read(93 * DAY) });
  // A time worked out from a block has no day: 7 times 24 hours.
  assert.deepEqual(pick(read(ts - 7 * DAY - 1, null)), { far: read(ts - 7 * DAY - 1, null) });
  assert.deepEqual(pick(read(ts - 7 * DAY, null)), { read: read(ts - 7 * DAY, null) });
});

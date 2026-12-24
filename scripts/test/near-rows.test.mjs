// Which rows of a long list are drawn (lib/shared/near-rows.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { AHEAD, firstPast, nextSpan, STEP } from "../../lib/shared/near-rows.ts";

test("rows ahead of the window are added a few a frame, until enough stand past each edge", () => {
  let now = { from: 100, to: 112 };
  const seen = { from: 100, to: 112 };
  assert.deepEqual(nextSpan(now, seen, 1000), { from: 100 - STEP, to: 112 + STEP });
  for (let i = 0; i < 50; i++) now = nextSpan(now, seen, 1000);
  assert.deepEqual(now, { from: 100 - AHEAD, to: 112 + AHEAD });
  assert.deepEqual(nextSpan(now, seen, 1000), now);
});

test("every row in the window is drawn, however far it went in a frame", () => {
  for (const seen of [
    { from: 105, to: 119 },
    { from: 700, to: 712 },
    { from: 0, to: 12 },
    { from: 990, to: 1000 },
  ]) {
    const s = nextSpan({ from: 100, to: 112 }, seen, 1000);
    assert.ok(s.from <= seen.from && s.to >= seen.to, JSON.stringify([seen, s]));
    assert.ok(s.to - s.from < 60 && s.from >= 0 && s.to <= 1000);
  }
});

test("rows left behind go", () => {
  let now = { from: 0, to: 60 };
  for (let y = 0; y < 300; y++) now = nextSpan(now, { from: y, to: y + 12 }, 1000);
  assert.ok(now.from >= 299 - 2 * AHEAD, JSON.stringify(now));
});

test("the first row past a line is found, or none", () => {
  const foot = (i) => (i + 1) * 72;
  assert.equal(firstPast(1000, foot, 0), 0);
  assert.equal(firstPast(1000, foot, 7200), 100);
  assert.equal(firstPast(1000, foot, 1e9), 1000);
  assert.equal(firstPast(0, foot, 0), 0);
});

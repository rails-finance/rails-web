import assert from "node:assert/strict";
import { test } from "node:test";
import { LIVE_WAIT_MS } from "../../lib/shared/live-read.ts";
import { WAIT_MS, pageReady, waitNote, waitShare } from "../../lib/shared/page-wait.ts";

const all = { history: true, overview: true, flows: true, chart: true, landed: true };

test("a page with every part is ready at once, and one short of a part is not", () => {
  assert.equal(pageReady(all, 0, LIVE_WAIT_MS), true);
  for (const part of ["overview", "flows", "chart", "landed"])
    assert.equal(pageReady({ ...all, [part]: false }, 0, LIVE_WAIT_MS), false);
});

test("a slow live read lets the page show, and slow flows do not until the last limit", () => {
  assert.equal(pageReady({ ...all, overview: false }, LIVE_WAIT_MS, LIVE_WAIT_MS), true);
  assert.equal(pageReady({ ...all, flows: false }, LIVE_WAIT_MS, LIVE_WAIT_MS), false);
  assert.equal(pageReady({ ...all, flows: false, chart: false, history: false }, WAIT_MS, LIVE_WAIT_MS), true);
});

test("the bar only grows as parts come in, and is full when the page is ready", () => {
  const none = { history: false, overview: false, flows: false, chart: false, landed: false };
  const steps = [
    null,
    none,
    { ...none, history: true },
    { ...none, history: true, overview: true },
    { ...all, chart: false },
    all,
  ];
  const shares = steps.map(waitShare);
  assert.deepEqual(
    shares,
    [...shares].sort((a, b) => a - b),
  );
  assert.equal(new Set(shares).size, shares.length);
  assert.equal(shares.at(-1), 100);
});

test("a long position's line states its count", () => {
  assert.equal(
    waitNote({ n: 12293, atLeast: false }),
    "This position has 12,293 events, so it takes a little longer to load.",
  );
  assert.match(waitNote({ n: 5000, atLeast: true }), /has at least 5,000 events/);
  assert.equal(waitNote({ n: 93, atLeast: false }), null);
  assert.equal(waitNote(null), null);
});

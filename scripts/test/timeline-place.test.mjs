// The rows held of a long history, and the gaps between them
// (lib/shared/timeline-place.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addsNothing,
  cutAbove,
  firstOf,
  gapAt,
  gapsIn,
  heldEvents,
  lastOf,
  rankRows,
  withAnswer,
} from "../../lib/shared/timeline-place.ts";

const T0 = 1_600_000_000;
const event = (n, id = `e${n}`) => ({
  kind: "event",
  ordinal: n,
  event: { id, timestamp: T0 + n * 60, blockNumber: 1000 + n },
});
const folder = (a, b) => ({
  kind: "folder",
  folder: {
    ordinalFirst: a,
    ordinalLast: b,
    firstAt: T0 + a * 60,
    lastAt: T0 + b * 60,
    firstBlock: 1000 + a,
    lastBlock: 1000 + b,
  },
});
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => event(a + i));
const answer = (rows, { total = 100, tip = "t1" } = {}) => ({
  tip,
  totalEvents: total,
  rows,
  firstAt: T0 + 60,
  lastAt: T0 + total * 60,
});
const numbers = (held) => held.rows.map((r) => [firstOf(r), lastOf(r)]);
const gaps = (held) => gapsIn(held).map((g) => [g.lo, g.hi]);

test("rows and gaps cover the whole history once, whatever is read", () => {
  let held = answer(span(90, 100));
  assert.deepEqual(gaps(held), [[1, 89]]);
  held = withAnswer(held, answer([folder(20, 30), ...span(31, 35)]));
  assert.deepEqual(gaps(held), [
    [36, 89],
    [1, 19],
  ]);
  held = withAnswer(held, answer(span(34, 50)));
  assert.deepEqual(gaps(held), [
    [51, 89],
    [1, 19],
  ]);
  held = withAnswer(held, answer(span(51, 95)));
  held = withAnswer(held, answer(span(1, 19)));
  assert.deepEqual(gaps(held), []);
  assert.equal(heldEvents(held), 100);
  assert.deepEqual(
    numbers(held),
    [...numbers(held)].sort((a, b) => a[0] - b[0]),
  );
});

test("a gap states the moments either side of it", () => {
  const held = answer([...span(10, 12), ...span(50, 60)], { total: 70 });
  assert.deepEqual(gapsIn(held), [
    { lo: 61, hi: 70, older: 60, newer: null, from: T0 + 60 * 60, to: T0 + 70 * 60 },
    { lo: 13, hi: 49, older: 12, newer: 50, from: T0 + 12 * 60, to: T0 + 50 * 60 },
    { lo: 1, hi: 9, older: null, newer: 10, from: T0 + 60, to: T0 + 10 * 60 },
  ]);
});

test("a group read again larger replaces the one held", () => {
  const held = answer([...span(80, 89), folder(90, 100)]);
  const got = withAnswer(held, answer([folder(90, 104), event(105)], { total: 105, tip: "t2" }));
  assert.deepEqual(numbers(got).slice(-2), [
    [90, 104],
    [105, 105],
  ]);
  assert.equal(got.rows.length, 12);
});

test("a change of the history keeps the rows a repeated one vouches for", () => {
  const held = answer([...span(10, 20), ...span(50, 60), ...span(90, 100)]);
  const grown = withAnswer(held, answer(span(45, 50), { total: 103, tip: "t2" }));
  assert.deepEqual(gaps(grown), [
    [51, 103],
    [21, 44],
    [1, 9],
  ]);
  // Every number after an event found missing has moved.
  const moved = withAnswer(held, answer([...span(46, 49), event(50, "found")], { total: 101, tip: "t2" }));
  assert.deepEqual(numbers(moved)[0], [46, 46]);
  assert.equal(moved.rows.length, 5);
  // Nothing repeated: nothing vouches.
  assert.equal(withAnswer(held, answer(span(30, 35), { tip: "t2" })).rows.length, 6);
});

test("an answer that brings no event more leaves its gap unread", () => {
  const held = answer(span(90, 100));
  assert.equal(addsNothing(held, answer([])), true);
  assert.equal(addsNothing(held, answer(span(95, 100))), true);
  assert.equal(addsNothing(held, answer(span(80, 95))), false);
  assert.equal(addsNothing(held, answer(span(90, 100), { total: 104, tip: "t2" })), false);
});

test("an answer with no rows leaves the rows", () => {
  const held = answer(span(90, 100));
  assert.equal(withAnswer(held, answer([])), held);
});

test("the opening balance is cut at a block nothing older shares", () => {
  assert.equal(cutAbove(span(1, 5)), null);
  assert.deepEqual(cutAbove(span(6, 9)), { cutoffBlock: 1007, from: 1 });
  const shared = span(6, 9);
  shared[1].event.blockNumber = 1006;
  assert.deepEqual(cutAbove(shared), { cutoffBlock: 1008, from: 2 });
  assert.equal(cutAbove([folder(6, 20)]), null);
  assert.deepEqual(cutAbove([folder(6, 20), ...span(21, 22)]), { cutoffBlock: 1021, from: 1 });
});

test("the gap that can hold the last event at a moment", () => {
  const at = (n) => T0 + n * 60;
  const g = gapsIn(answer([...span(10, 12), ...span(50, 60)], { total: 70 }));
  const lo = (n, total = 70) => gapAt(g, total, at(n))?.lo ?? null;
  // In a gap, and on the row before it, whose moment a gap's event can share.
  assert.deepEqual([lo(65), lo(70), lo(30), lo(12), lo(5), lo(1)], [61, 61, 13, 13, 1, 1]);
  // On a row held with the next one held too.
  assert.deepEqual([lo(55), lo(50), lo(10), lo(11)], [null, null, null, null]);
});

test("under a filter a gap counts matches, and an event it hides is none", () => {
  // Matches 4 to 7 of 9: three events, and a group two of whose five match.
  const group = { kind: "folder", folder: folder(24, 28).folder };
  group.matches = { matched: 2, members: [25, 27].map((n) => ({ ordinal: n, event: event(n).event })) };
  const rows = rankRows([event(20), event(22), group], 3);
  assert.deepEqual(numbers({ rows }), [
    [4, 4],
    [5, 5],
    [6, 7],
  ]);
  const held = { ...answer(rows, { total: 100 }), matching: 9 };
  const g = gapsIn(held);
  assert.deepEqual(
    g.map(({ lo, hi, older, newer }) => [lo, hi, older, newer]),
    [
      [8, 9, 27, null],
      [1, 3, null, 20],
    ],
  );
  assert.equal(heldEvents(held), 4);
  // The next read opens on the row beside the gap.
  const next = { ...held, rows: rankRows([group, event(40), event(90)], 5) };
  assert.deepEqual(
    gapsIn(withAnswer(held, next)).map(({ lo, hi }) => [lo, hi]),
    [[1, 3]],
  );
});

// The timeline's scroll as a moment, and back (lib/shared/pane-scroll.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { paneAt, paneMap, paneY } from "../../lib/shared/pane-scroll.ts";

const M = paneMap(100, 400, [
  { y: 200, top: 390, bottom: 390 },
  { y: 272, top: 390, bottom: 390 },
  { y: 344, top: 300, bottom: 260 },
  { y: 456, top: 100, bottom: 100 },
]);

test("over the first row the list is at today", () => {
  assert.equal(paneAt(M, 100), null);
  // A scroll to the top stops on a whole pixel, a little past it.
  assert.equal(paneAt(M, 100.6), null);
  assert.deepEqual(paneY(M, 400), { y: 100, row: 0 });
});

test("a row at the line is its own day, and holds it nearby", () => {
  for (const [y, day, row] of [
    [200, 390, 0],
    [272, 390, 1],
    [344, 300, 2],
    [340, 300, 2],
    [456, 100, 3],
    [900, 100, 3],
  ])
    assert.deepEqual(paneAt(M, y), { day, row });
});

test("between two rows the time runs, and the state is the older row's", () => {
  const { day, row } = paneAt(M, 308);
  assert.ok(day < 390 && day > 300);
  assert.equal(row, 2);
});

test("scrolling on never runs forward in time, and makes no jump", () => {
  let last = 400;
  for (let y = 100; y <= 500; y += 0.5) {
    const day = paneAt(M, y)?.day ?? 400;
    assert.ok(day <= last + 1e-9);
    assert.ok(last - day < 6, `${last} to ${day} at ${y}`);
    last = day;
  }
});

test("a dragged day finds the place that reads as that day", () => {
  for (let day = 100; day < 400; day++) {
    const at = paneY(M, day);
    const back = paneAt(M, at.y);
    assert.ok(Math.abs(back.day - day) < 1e-6, `${day} came back as ${back.day}`);
  }
  assert.equal(paneY(M, 390).row, 0);
});

test("an open group's head gives its older days to its members", () => {
  const m = paneMap(0, 50, [
    { y: 100, top: 40, bottom: 10 },
    { y: 172, top: 40, bottom: 40 },
    { y: 244, top: 10, bottom: 10 },
  ]);
  assert.equal(m.rows[0].bottom, 40);
});

test("short rows over the line as the strip docks are each chosen, once and in order", () => {
  for (const rows of [
    [150, 110, 90, 60],
    [60, 90],
    [100, 100, 172],
    [30, 60, 90, 400],
  ].map((ys) => [...ys].sort((a, b) => a - b))) {
    const m = paneMap(
      100,
      400,
      rows.map((y, i) => ({ y, top: 390 - i * 10, bottom: 390 - i * 10 })),
    );
    const seen = [];
    const held = [];
    for (let y = 100; y <= 600; y++) {
      const row = paneAt(m, y)?.row ?? -1;
      if (row !== seen.at(-1)) seen.push(row);
      held[row + 1] = (held[row + 1] ?? 0) + 1;
    }
    assert.ok(Math.min(...held.slice(1)) >= 6, `each is held over some px of the scroll: ${held}`);
    assert.deepEqual(seen, [-1, ...rows.keys()], `rows at ${rows}`);
    // The place a step goes to reads as the row it asked for.
    m.rows.forEach((r, i) => assert.equal(paneAt(m, r.y).row, i));
  }
});

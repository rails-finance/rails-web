// The count line's forms on a list read by place (scripts/lib/timeline-draw.mjs):
// the matches of the whole life, the line while they are read, and the rows held
// alone where no filter can be read. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCountLine } from "../lib/timeline-draw.mjs";

const read = (line) => {
  const { shown, total, listed, span, filtering } = parseCountLine(line);
  return { shown, total, listed, span, filtering };
};
const NONE = { shown: null, total: null, listed: null, span: null, filtering: undefined };

test("a list read by place: each form of its count line is read whole", () => {
  assert.deepEqual(read("34,509 events"), { ...NONE, total: 34509 });
  assert.deepEqual(read("Filtering 7,944 events"), { ...NONE, total: 7944, filtering: true });
  assert.deepEqual(read("Showing 4,595 of 7,944 events"), { ...NONE, shown: 4595, total: 7944 });
  assert.deepEqual(read("Showing 28 of 60 loaded · 7,944 events"), { ...NONE, shown: 28, listed: 60, total: 7944 });
  assert.equal(parseCountLine("Showing at least 28 of 60 loaded · 7,944 events").shownIsFloor, true);
  assert.deepEqual(read("Showing at least 28 of 60 loaded · 7,944 events"), {
    ...NONE,
    shown: 28,
    listed: 60,
    total: 7944,
  });
});

test("the forms of a whole and of a cut history read as before", () => {
  assert.deepEqual(read("391 of 5,075 events"), { ...NONE, shown: 391, total: 5075 });
  assert.deepEqual(read("Showing 120 of 1,000 listed · 3,342 events"), {
    ...NONE,
    shown: 120,
    listed: 1000,
    total: 3342,
  });
  const cut = read("Showing 563 of 20 Aug 2026 to 25 Sept 2026 · 29,839 events");
  assert.deepEqual([cut.shown, cut.total, cut.span], [563, 29839, "20 Aug 2026 to 25 Sept 2026"]);
  assert.equal(parseCountLine("no such line"), null);
});

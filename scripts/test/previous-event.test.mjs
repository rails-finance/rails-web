// The previous event a receipt reads (lib/shared/event-order.ts): the nearest
// one of its kind, and none where the page is missing an event between.
import { test } from "node:test";
import assert from "node:assert/strict";
import { previousEventOf } from "../../lib/shared/event-order.ts";

const row = (id, n, kind = "borrow") => ({ id, n, kind });
const of = (rows) => previousEventOf(rows, (e) => e.n);
const borrow = (e) => e.kind === "borrow";

test("the nearest earlier event of the kind asked for", () => {
  const previous = of([row("a", 1), row("b", 2, "market"), row("c", 3)]);
  assert.equal(previous("c", borrow)?.id, "a");
  assert.equal(previous("a", borrow), null);
});

test("none across a gap in the numbers", () => {
  const previous = of([row("a", 1), row("c", 3), row("d", 4)]);
  assert.equal(previous("c", borrow), null);
  assert.equal(previous("d", borrow)?.id, "c");
});

test("none for an event the list does not hold", () => {
  assert.equal(of([row("a", 1)])("z", borrow), null);
});

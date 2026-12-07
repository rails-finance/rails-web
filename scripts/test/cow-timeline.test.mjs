// lib/cow/timeline.ts (ui-jobs 988): the CoW wallet page's trades on the shared
// timeline, each row's number and what the trades slot draws.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { cowTradeNumber, cowTradesSlot } = await import("../../lib/cow/timeline.ts");

test("rows are numbered as the shared timeline numbers them: the newest is the count, the oldest 1", () => {
  const count = 3;
  assert.deepEqual(
    [0, 1, 2].map((i) => cowTradeNumber(count, i)),
    [3, 2, 1],
  );
  assert.equal(cowTradeNumber(120, 50), 70, "a second page carries on from the first");
});

test("a list without a count, or a row past it, draws no number", () => {
  assert.equal(cowTradeNumber(null, 0), undefined, "a landing's page carries no count");
  assert.equal(cowTradeNumber(2, 2), undefined);
  assert.equal(cowTradeNumber(2, -1), undefined);
});

test("a failed first read draws the retry, never the empty state", () => {
  const base = { failed: null, loading: false, rows: 0, nothingInFocus: false };
  assert.equal(cowTradesSlot(base), "empty", "an answer with no trade");
  assert.equal(cowTradesSlot({ ...base, failed: "first" }), "failed");
  assert.equal(cowTradesSlot({ ...base, failed: "first", nothingInFocus: true }), "failed");
  assert.equal(cowTradesSlot({ ...base, nothingInFocus: true }), "none");
  assert.equal(cowTradesSlot({ ...base, loading: true }), "rows", "a read in flight draws no empty state");
});

test("a failed next page keeps the rows", () => {
  assert.equal(cowTradesSlot({ failed: "more", loading: false, rows: 50, nothingInFocus: false }), "rows");
});

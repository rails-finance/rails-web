// numberAbsence (scripts/verify/lib/row-numbers.mjs): beside a pane a row's
// missing number holds by the grammar; elsewhere it is read only where rows
// drew and some carry a number.
import { test } from "node:test";
import assert from "node:assert/strict";
import { numberAbsence } from "../verify/lib/row-numbers.mjs";

test("a blank page reads nothing", () => {
  const r = numberAbsence({ rows: 0, paneRows: 0, numbered: 0 });
  assert.equal(r.applicable, true);
  assert.equal(r.readable, false);
  assert.match(r.why, /no timeline row/);
});

test("beside a pane the absence holds by the grammar: not applicable", () => {
  const r = numberAbsence({ rows: 40, paneRows: 40, numbered: 0 });
  assert.equal(r.applicable, false);
  assert.equal(r.readable, false);
  assert.match(r.why, /beside a pane/);
});

test("a pane row wins over a stray number (the server's HTML before hydration)", () => {
  assert.equal(numberAbsence({ rows: 40, paneRows: 40, numbered: 40 }).applicable, false);
});

test("rows with no pane and no number read nothing", () => {
  const r = numberAbsence({ rows: 12, paneRows: 0, numbered: 0 });
  assert.equal(r.applicable, true);
  assert.equal(r.readable, false);
  assert.match(r.why, /none of the 12 rows/);
});

test("numbered rows with no pane make absence readable", () => {
  assert.deepEqual(numberAbsence({ rows: 12, paneRows: 0, numbered: 11 }), {
    applicable: true,
    readable: true,
    why: "",
  });
});

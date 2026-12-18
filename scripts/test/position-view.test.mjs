// Which page a position's address draws (lib/shared/position-view.ts): `?view=`
// wins; a link into the timeline (`at`, `box`) opens the full page on a family
// whose first view is its default; a family whose first view is opt-in keeps
// the full page unless `?view=first`.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { positionView } from "../../lib/shared/position-view.ts";

test("?view= wins over a timeline landing", () => {
  assert.equal(positionView("first", true, { at: "0xabc-1" }).detail, false);
  assert.equal(positionView("detail", true, {}).detail, true);
  assert.equal(positionView(["detail", "first"], true).detail, true);
  assert.equal(positionView(["first"], true, { box: "borrow" }).detail, false);
});

test("at alone or box alone opens the full page on a first-by-default family", () => {
  assert.equal(positionView(undefined, true).detail, false);
  assert.equal(positionView(undefined, true, { at: "0xabc-1" }).detail, true);
  assert.equal(positionView(undefined, true, { box: "borrow" }).detail, true);
  assert.equal(positionView(undefined, true, { at: ["0xabc-1"] }).detail, true);
  assert.equal(positionView(undefined, true, { box: ["borrow", "earn"] }).detail, true);
});

test("empty strings and arrays are no landing", () => {
  assert.equal(positionView(undefined, true, { at: "" }).detail, false);
  assert.equal(positionView(undefined, true, { at: [], box: [] }).detail, false);
  assert.equal(positionView(undefined, true, { box: [""] }).detail, false);
  assert.equal(positionView([], true, { at: "0xabc-1" }).detail, true);
});

test("a family whose first view is opt-in is unaffected by a landing", () => {
  assert.deepEqual(positionView(undefined, false), { detail: true, firstByDefault: false });
  assert.equal(positionView(undefined, false, { at: "0xabc-1" }).detail, true);
  assert.equal(positionView("first", false, { at: "0xabc-1", box: "borrow" }).detail, false);
  assert.equal(positionView("first", false).detail, false);
});

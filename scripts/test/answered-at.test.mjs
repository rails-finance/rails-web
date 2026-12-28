// The time a static page states for its figures (lib/shared/answered-at.ts, the vault index's
// indexReadAt): an answer's Date header, the oldest where a figure is made from several, and none
// where one is unknown. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { answeredAt, oldestRead } from "../../lib/shared/answered-at.ts";

const res = (date) => new Response("{}", { headers: date ? { date } : {} });

test("an answer's time is its Date header, null without one", () => {
  assert.equal(answeredAt(res("Mon, 28 Dec 2026 09:12:30 GMT")), Date.UTC(2026, 11, 28, 9, 12, 30) / 1000);
  assert.equal(answeredAt(res(null)), null);
  assert.equal(answeredAt(res("soon")), null);
});

test("a figure made from several reads is as old as the oldest, and has no time where one has none", () => {
  assert.equal(oldestRead([30, 10, 20]), 10);
  assert.equal(oldestRead([30, null]), null);
  assert.equal(oldestRead([30, undefined]), null);
  assert.equal(oldestRead([]), null);
});

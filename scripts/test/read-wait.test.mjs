// Why a group's events are not here (lib/shared/read-wait.ts): a stated time is
// rounded up, and goes once it has passed. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { waitHook, waitUntil, waitWords } from "../../lib/shared/read-wait.ts";

const at = (s) => Date.parse(`2026-12-29T${s}Z`);

test("the end of the day's wait is rounded up to a minute, a second of travel aside", () => {
  assert.equal(waitUntil({ why: "spent", until: at("13:59:10.000") }), "14:00 UTC");
  assert.equal(waitUntil({ why: "spent", until: at("13:59:40.000") }), "14:00 UTC");
  assert.equal(waitUntil({ why: "spent", until: at("14:00:00.700") }), "14:00 UTC");
  assert.equal(waitUntil({ why: "spent", until: at("14:00:20.000") }), "14:01 UTC");
});

test("a wait that has passed is no longer said", () => {
  const until = at("14:00:00.000");
  for (const why of ["busy", "spent"]) {
    assert.notEqual(waitWords({ why, until }, until - 1), "");
    assert.equal(waitWords({ why, until }, until), "");
  }
  assert.notEqual(waitWords({ why: "slow" }, until), "");
});

test("a read is marked by whether it is out, may be asked again later, or failed", () => {
  for (const why of ["queued", "slow", "busy"]) assert.equal(waitHook({ why }), "waiting");
  for (const why of ["busy", "spent"]) assert.equal(waitHook({ why, ended: true }), "later");
  assert.equal(waitHook({ why: "failed" }), "failed");
  assert.equal(waitHook(undefined), "failed");
});

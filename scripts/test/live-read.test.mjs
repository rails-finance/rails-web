// A page's live read ends its wait whatever comes back (lib/shared/live-read.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { startLiveRead } from "../../lib/shared/live-read.ts";

async function run(read, cancel = false) {
  const got = [];
  const stop = startLiveRead(read, { answer: (d) => got.push(d.n), settled: () => got.push("settled") });
  if (cancel) stop();
  await new Promise((r) => setTimeout(r, 5));
  return got;
}

test("a fresh answer is taken, then the wait ends", async () => {
  assert.deepEqual(await run(async () => ({ n: 1, chainStale: false })), [1, "settled"]);
});

test("a stale answer is dropped, and the wait ends", async () => {
  assert.deepEqual(await run(async () => ({ n: 1, chainStale: true })), ["settled"]);
});

test("a read that throws ends the wait", async () => {
  assert.deepEqual(await run(() => Promise.reject(new Error("fetch failed"))), ["settled"]);
});

test("nothing is said after a cancel", async () => {
  assert.deepEqual(await run(async () => ({ n: 1 }), true), []);
});

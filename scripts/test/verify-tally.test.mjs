// How the single-load verifiers close (scripts/verify/lib/tally.mjs) as
// run-all reads it, and what preview-singles makes of its queue's times
// (scripts/verify/lib/queue-wait.mjs).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { tally } from "../verify/lib/tally.mjs";
import { queueWait, settleRead } from "../verify/lib/queue-wait.mjs";
import { classifyRun } from "../verify/lib/run-outcome.mjs";

const outcome = (run) => {
  const lines = [];
  const t = tally((l) => lines.push(l));
  run(t);
  const code = t.close();
  return classifyRun({ code, out: lines.join("\n"), timeoutMs: 900_000 });
};

test("a run with every check made is a PASS", () => {
  assert.equal(outcome((t) => t.check("a", true)).outcome, "PASS");
});

test("a run with a check not made is a SKIP that names it", () => {
  const got = outcome((t) => {
    t.check("a", true);
    t.skip("2. the wallet", "INCOMPLETE — still reading after 90 s");
  });
  assert.deepEqual(got, { outcome: "SKIP", detail: "INCOMPLETE — not checked: 2. the wallet" });
});

test("a run where nothing could be checked is a SKIP, and one that checked nothing a FAIL", () => {
  assert.equal(outcome((t) => t.skip("1. the page", "did not load")).outcome, "SKIP");
  assert.equal(outcome(() => {}).outcome, "FAIL");
});

test("a failed check is a FAIL whatever was left", () => {
  const got = outcome((t) => {
    t.check("a", false, "3");
    t.skip("b", "no answer");
  });
  assert.equal(got.outcome, "FAIL");
});

const ended = (event) => {
  const read = { at: 1000, done: null };
  settleRead(read, event);
  return read;
};
const waitAfter = (befores, at) => queueWait({ befores, first: { at }, releaseMs: 500 }).waited;
const wait = (before, at) => waitAfter([before], at);

test("a read that starts as the page left aborts its group did not wait", () => {
  assert.equal(wait(ended({ at: 3000, failure: "net::ERR_ABORTED" }), 3040), false);
});

test("a read that starts as that group answers, or fails, waited", () => {
  assert.equal(wait(ended({ at: 9000 }), 9040), true);
  // Seen to start a few ms before the answer's end is reported.
  assert.equal(wait(ended({ at: 9000 }), 8990), true);
  assert.equal(wait(ended({ at: 9000, failure: "net::ERR_CONNECTION_RESET" }), 9040), true);
});

test("a read that starts before the answer did not wait; one long after cannot say", () => {
  assert.equal(wait(ended({ at: 9000 }), 4000), false);
  assert.equal(wait({ at: 1000, done: null }, 4000), false);
  assert.equal(wait(ended({ at: 9000 }), 12000), null);
});

test("a group of the page left that was sent after the link holds the queue too", () => {
  const aborted = ended({ at: 3000, failure: "net::ERR_ABORTED" });
  const late = (at, end) => ({ ...ended({ at: end }), at });
  assert.equal(waitAfter([aborted, late(3010, 6000)], 6040), true);
  // Two of them, the second ended after the read had started.
  assert.equal(waitAfter([aborted, late(3010, 6000), late(6010, 9000)], 6040), true);
  assert.equal(waitAfter([aborted, late(3010, 4000)], 6040), null);
});

test("a read keeps the first end it is given", () => {
  const read = ended({ at: 3000 });
  settleRead(read, { at: 4000, failure: "net::ERR_ABORTED" });
  assert.equal(read.done, 3000);
  assert.equal(read.aborted, undefined);
});

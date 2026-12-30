// How the single-load verifiers close (scripts/verify/lib/tally.mjs) as
// run-all reads it, and what preview-singles makes of its queue's times
// (scripts/verify/lib/queue-wait.mjs).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { tally } from "../verify/lib/tally.mjs";
import { settleRead } from "../verify/lib/queue-wait.mjs";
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

test("a read keeps the first end it is given", () => {
  const read = ended({ at: 3000 });
  settleRead(read, { at: 4000, failure: "net::ERR_ABORTED" });
  assert.equal(read.done, 3000);
  assert.equal(read.aborted, undefined);
});

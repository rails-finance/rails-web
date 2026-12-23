// scripts/verify/lib/run-outcome.mjs: how run-all reads a finished verifier.
// Exit 2 with an INCOMPLETE line is a SKIP that quotes the line; exit 2
// without one, exit 1 and any other code stay FAIL; a death stays a CRASH
// whatever the exit code.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { classifyRun } from "../verify/lib/run-outcome.mjs";

const run = (code, out, extra = {}) => classifyRun({ code, out, timeoutMs: 900_000, ...extra });

// The basename verifier's tail with ENS_RPC_URL unset (ui-jobs 884).
const INCOMPLETE_TAIL = [
  "SKIP  3/3a/3b — ENS_RPC_URL is not set",
  "",
  "7 passed · 0 failed · 3 skipped",
  "INCOMPLETE — 3/3a/3b skipped; set ENS_RPC_URL for a full run",
].join("\n");

test("exit 2 with an INCOMPLETE line is a SKIP quoting that line", () => {
  assert.deepEqual(run(2, INCOMPLETE_TAIL), {
    outcome: "SKIP",
    detail: "INCOMPLETE — 3/3a/3b skipped; set ENS_RPC_URL for a full run",
  });
});

test("the detail is the last INCOMPLETE line", () => {
  const out = "INCOMPLETE — part A skipped\nmore output\nINCOMPLETE — part B skipped\n";
  assert.equal(run(2, out).detail, "INCOMPLETE — part B skipped");
});

test("exit 2 without an INCOMPLETE line stays FAIL", () => {
  assert.equal(run(2, "0/0 checks passed\nCRASH — zero checks ran").outcome, "FAIL");
  assert.equal(run(2, "needs RAILS_API_URL and API_BEARER_TOKEN (from .env.local)").outcome, "FAIL");
});

test("exit 1 and other codes stay FAIL, INCOMPLETE line or not", () => {
  assert.equal(run(1, "3 passed · 1 failed\n1 FAILED").outcome, "FAIL");
  assert.equal(run(1, INCOMPLETE_TAIL).outcome, "FAIL");
  assert.equal(run(3, INCOMPLETE_TAIL).outcome, "FAIL");
});

test("a death is a CRASH even with exit 2 and an INCOMPLETE line", () => {
  const out = `${INCOMPLETE_TAIL}\nTypeError: x is undefined\n    at main (file.mjs:1:1)\nNode.js v22.0.0`;
  assert.equal(run(2, out).outcome, "CRASH");
  assert.equal(run(2, INCOMPLETE_TAIL, { timedOut: true }).outcome, "CRASH");
  assert.equal(run(null, INCOMPLETE_TAIL, { signal: "SIGKILL" }).outcome, "CRASH");
  assert.equal(run(2, "").outcome, "CRASH");
});

test("exit 0 keeps its readings: PASS on a verdict, CRASH on zero checks or silence", () => {
  assert.deepEqual(run(0, "10 passed\nALL CHECKS PASS"), { outcome: "PASS", detail: "ALL CHECKS PASS" });
  assert.equal(run(0, "0/0 checks passed").outcome, "CRASH");
  assert.equal(run(0, "").outcome, "CRASH");
});

test("exit 2 with an INCOMPLETE line is a FAIL once a check has failed", () => {
  const got = run(2, `PASS  a\nFAIL  b — 3\n  ✗ c\n${INCOMPLETE_TAIL}`);
  assert.equal(got.outcome, "FAIL");
  assert.match(got.detail, /^2 failed, then INCOMPLETE/);
  assert.equal(run(2, `PASS  a\nPASS=1 FAIL=0\nFAILED: 0\n${INCOMPLETE_TAIL}`).outcome, "SKIP");
});

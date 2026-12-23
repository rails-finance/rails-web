// How run-all reads one finished verifier: its exit code, the signal that
// ended it, whether the runner's cap killed it, and what it printed. Kept
// apart from run-all.mjs so the reading can be tested without a server or a
// browser (scripts/test/run-outcome.test.mjs).
//
//   import { classifyRun } from "./lib/run-outcome.mjs";
//   classifyRun({ code, signal, timedOut, out, timeoutMs }) → { outcome, detail }

// A verifier "reached a verdict" if it printed one of its own summary lines.
// The vocabulary is inconsistent across the suite (ALL CHECKS GREEN / ALL
// CHECKS: PASS / N CHECK(S) FAILED / === SUMMARY === / ✅ all render checks
// passed …), so this matches the forms in the tree.
//
// This picks the detail line, and on exit 0 it tells a stack trace a verifier
// printed on purpose from a death. It once decided every outcome, and every
// summary form it did not list read as a crash: three false alarms in two runs
// (verify-unscoped-prov's "0 distinct unscoped receipt label(s):",
// verify-fork-header-scan's "validated 1686 actionLabels across both forks" and
// the chain runner's "ALL CHAIN CHECKS PASS"), each a clean exit 0. A
// false CRASH looks the same as a real one in the table, so the classifier looks
// for evidence that a crash happened. When nothing here matches, the table quotes
// the last line.
export const VERDICT_RE =
  /(ALL(\s+\w+)*\s+CHECKS?\b|ALL ASSERTIONS|ALL PASS\b|All assertions passed|=== SUMMARY ===|\d+\s+(CHECK\(S\)|ASSERTION\(S\))\s+FAILED|\d+\s+FAILURES?\b|\d+\s+FAILED\b|check\(s\) failed|checks passed|validated \d+ actionLabels|distinct unscoped receipt label|ABORT — \d+ page|^# (pass|fail) \d+|\bPASS=\d+ FAIL=\d+|^\s*[✗❌] )/im;

// A verdict over zero checks. "0/0 checks passed" exits 0 and reads green in
// every column, and it is what a verifier prints when its fixture filter, its
// roster read or its discovery step came back empty — the run said nothing
// about the page and said it in the vocabulary of success. Treated as CRASH: a
// verdict over nothing is no evidence.
export const VACUOUS_RE = /\b0\s*\/\s*0\b|\b0\s+(checks?|assertions?)\s+(passed|ran|checked)\b/i;

// Node prints "Node.js v<version>" as the last line when an uncaught throw
// terminates the process, and a stack frame line is the other reliable tell.
// Either means the script stopped where it stood — it did not reach a verdict,
// whatever it had printed up to that point.
const crashed = (out) => /^Node\.js v\d/m.test(out) || (/^\s{4}at\s+\S/m.test(out) && /\b\w*Error\b/.test(out));
const errorLine = (lines) =>
  lines
    .find((l) => /\b\w*Error\b/.test(l) && !/^\s{4}at\s/.test(l))
    ?.trim()
    .slice(0, 120);

// A verifier that could not run every check here and says so: it prints a line
// starting "INCOMPLETE" and exits 2 (verify-morpho-base-holder-basename.mjs).
// run-all reads that pair as SKIP, with the INCOMPLETE line as the detail.
export const SKIP_EXIT = 2;
export const INCOMPLETE_RE = /^INCOMPLETE\b/;

// A failed check's line, "FAIL  name" or "✗ name", and not a count of none
// ("FAILED: 0", "FAIL=0").
export const FAILED_RE = /^\s*(FAIL(ED)?\b(?!\s*[:=]?\s*0\b)|[✗✘❌])/u;

/** PASS, FAIL, CRASH or SKIP for one finished run, and the line the table
 *  quotes. Read in this order: a death or a silence is a CRASH whatever the
 *  exit code; then exit 0 is a PASS unless its verdict is over zero checks;
 *  exit 2 with an INCOMPLETE line is a SKIP, or a FAIL where a check had
 *  already failed; every other exit is a FAIL. */
export function classifyRun({ code, signal = null, timedOut = false, out, timeoutMs }) {
  const lines = out
    .split("\n")
    .map((l) => l.trimEnd())
    .filter(Boolean);
  const last = lines.at(-1) ?? "(no output)";
  const summary = [...lines].reverse().find((l) => VERDICT_RE.test(l)) ?? last;
  const incomplete = [...lines].reverse().find((l) => INCOMPLETE_RE.test(l));

  let outcome, detail;
  if (timedOut) {
    outcome = "CRASH";
    detail = `timed out after ${timeoutMs / 1000}s — no verdict reached`;
  } else if (signal) {
    outcome = "CRASH";
    detail = `killed by ${signal} — no verdict reached`;
  } else if (crashed(out) && (code !== 0 || !lines.some((l) => VERDICT_RE.test(l)))) {
    // A stack trace in the output of a script that exited 0 WITH a verdict is
    // something it printed on purpose (verify-ethereum-vault-cold-build prints
    // the error object its mocked-429 test provokes, then "14/14 checks
    // passed"); without a verdict, or with a non-zero exit, it is a death.
    outcome = "CRASH";
    detail = `died on an uncaught throw (exit ${code}) — ${errorLine(lines) ?? last}`;
  } else if (!lines.length) {
    // Ran, said nothing, exited. Whatever it checked, it did not report it.
    outcome = "CRASH";
    detail = `printed nothing at all (exit ${code})`;
  } else if (code === 0 && VACUOUS_RE.test(summary)) {
    // Ran, reached a verdict, and the verdict is over nothing. Green on
    // zero checks is not evidence, and it is the state a fixture filter
    // that matches nothing produces — see the env note in run-all.mjs's runOne.
    outcome = "CRASH";
    detail = `reached a verdict over ZERO checks — "${summary.trim().slice(0, 60)}"`;
  } else if (code === 0) {
    outcome = "PASS";
    detail = summary;
  } else if (code === SKIP_EXIT && incomplete) {
    // Ran, and said some checks could not run here (ui-jobs 884's ENS read
    // with ENS_RPC_URL unset): a declared skip, read like a SKIPS entry.
    // Exit 2 without an INCOMPLETE line stays below: several verifiers exit 2
    // on "zero checks ran" or a missing env, and those must stay red.
    const failed = lines.filter((l) => FAILED_RE.test(l)).length;
    outcome = failed ? "FAIL" : "SKIP";
    detail = failed ? `${failed} failed, then ${incomplete}` : incomplete;
  } else {
    outcome = "FAIL";
    detail = summary;
  }
  return { outcome, detail };
}

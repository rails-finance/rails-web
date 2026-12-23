// A rate step's row takes its day stamp and its clock from the same time:
// the log that set the later rate, where the note has it. On MakerDAO vault
// 16745 the 10.50% row read 20 Nov with 8 Oct's clock, because the timeline's
// day stamp still read the stretch's later end (chain-truth-timeline.tsx,
// noteDayStamp). The render runs in tsx (market-note-day-stamp.render.mjs).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/market-note-day-stamp.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
  ),
);

test("a MakerDAO fee step's row reads the day and clock of the fee change", () => {
  assert.match(out.observed, /8 Oct &#x27;25 12:00/);
  assert.doesNotMatch(out.observed, /20 Nov/);
});

test("without the log that set it, the row reads its later end", () => {
  assert.match(out.unobserved, /20 Nov &#x27;25 09:00/);
});

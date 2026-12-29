// An event's copy names the figures a section lacks for one reason on one
// line, with the reason once (ui-jobs 1244, lib/shared/sheet-markdown.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const run = (file) =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [...["--require", "./scripts/test/yaml-require.cjs", "--import", "tsx", "--no-warnings"], file],
      { cwd: REPO, encoding: "utf8" },
    ),
  );
const got = run("scripts/test/sheet-gaps.render.mjs");

test("a row alone keeps its line, what it measures included", () => {
  assert.equal(got.one[0], "- **A:** Not shown for past events — What A measures.");
});

test("rows with one reason are one line, where the first stood, and the reason stands once", () => {
  assert.deepEqual(got.several, [
    "- **Not shown for past events:** A, C, D. They need the factor at the event's block, which this page does not read.",
    "- **B:** 2.1 — What B measures.",
  ]);
});

test("rows with different short words are never on one line", () => {
  assert.deepEqual(got.apart, [
    "- **Not read at this block:** A, C.",
    "- **Not shown for past events:** B, D.",
    "- **E:** Not read on this page — What E measures.",
  ]);
});

test("a reason goes only with the rows that give it", () => {
  assert.deepEqual(got.reasons, [
    "- **No figure:** A, C. One reason.",
    "- **B:** — (Another reason.) — What B measures.",
    "- **D:** — — What D measures.",
  ]);
});

test("a row with no stated reason joins only others with none, and is given no other row's", () => {
  assert.deepEqual(got.unstated, [
    "- **Not shown for past events:** A, C. They need the factor at the event's block, which this page does not read.",
    "- **Not shown for past events:** B, D.",
  ]);
  assert.deepEqual(got.pair, [
    "- **A:** Not shown for past events — What A measures.",
    "- **B:** Not shown for past events — What B measures.",
  ]);
});

test("a name with a comma in it is told from the next", () => {
  assert.deepEqual(got.comma, ["- **Not read:** Penalty, Earn Pool; B."]);
});

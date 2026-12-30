// The parts of one event's copy (lib/shared/event-copy.ts) that rest on what
// the page holds at the press: the event's number and its figures.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CASES = {
  counted: { n: 5, of: 11 },
  run: { n: 1, last: 2, of: 11 },
  uncounted: { n: 5 },
  runUncounted: { n: 1, last: 2 },
  unnumbered: { of: 11 },
  figuresOut: { sheet: null },
};
const copies = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/event-copy.render.mjs",
    ],
    {
      cwd: REPO,
      encoding: "utf8",
      // It takes under a second. Past a minute it fails with ETIMEDOUT.
      timeout: 60_000,
      input: JSON.stringify(CASES),
    },
  ),
);
const eventLine = (name) => copies[name].match(/^- \*\*Event:\*\* (.*)$/m)?.[1];

test("the event's number is copied where the page does not count the events", () => {
  assert.equal(eventLine("counted"), "5 of 11, counted from the first");
  assert.equal(eventLine("run"), "1–2 of 11, counted from the first");
  assert.equal(eventLine("uncounted"), "5, counted from the first");
  assert.equal(eventLine("runUncounted"), "1–2, counted from the first");
  assert.equal(eventLine("unnumbered"), undefined);
});

test("figures not read yet are not said to have failed", () => {
  assert.match(copies.figuresOut, /The page had not read this event's figures when this was copied\./);
});

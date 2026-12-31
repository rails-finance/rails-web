// The Liquity V2 forks' event page title word matches Liquity V2's header
// label for the same act, kind for kind (liquityForkL1Label beside
// liquityL1Label); the delegate's fee cut, which Liquity V2 never shows, reads
// as the forks' filter names it. The cases run in
// scripts/test/liquity-fork-l1-label.render.mjs, through tsx because both
// modules import through `@/` and read the strings file
// (scripts/test/yaml-require.cjs).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/liquity-fork-l1-label.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

for (const [kind, { fork, v2 }] of Object.entries(OUT.pairs)) {
  test(`the fork title word for ${kind} is Liquity V2's ("${v2}")`, () => {
    assert.equal(fork, v2);
  });
}

test("the rate direction reads from the rate before and after, else a rate change", () => {
  assert.equal(OUT.pairs.rateUp.fork, "Increase interest rate");
  assert.equal(OUT.pairs.rateDown.fork, "Decrease interest rate");
  assert.equal(OUT.pairs.rateUnknown.fork, "Rate change");
});

test("the fee cut's title word is the forks' filter word", () => {
  assert.equal(OUT.feeCut.title, "Management fee");
  assert.equal(OUT.feeCut.title, OUT.feeCut.filter);
});

test("the event page title takes the word", () => {
  assert.equal(OUT.titles.leaveDelegate, "Leave delegate");
  assert.equal(OUT.titles.noChange, "No change");
  assert.equal(OUT.titles.interestOnly, "No change");
  assert.equal(OUT.titles.smallRepay, "Small adjustment");
});

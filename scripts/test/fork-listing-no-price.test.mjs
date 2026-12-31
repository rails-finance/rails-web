// A fork that was shut down says so where a branch has no recent price, with
// the day its catalog records for every branch; a running fork says how recent.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/fork-listing-no-price.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  )
    .trim()
    .split("\n")
    .at(-1),
);

test("Ebisu names the day it was shut down", () => {
  assert.equal(got.ebisu, "Ebisu was shut down on 20 Aug 2026, so Rails has no recent price for this branch.");
  assert.deepEqual([...new Set(got.days)], ["20 Aug 2026"]);
});

test("Asymmetry, which runs, keeps the two-day sentence", () => {
  assert.equal(got.asymmetry, "Rails has no price for this branch from the last two days.");
});

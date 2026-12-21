// The verifiers restate the house figure and date rules in
// scripts/verify/lib/house-format.mjs, because plain node cannot load the
// TypeScript originals. This holds each copy to its original over a fixed set
// of values, so a change to either side fails here before a verifier misreads
// a page. The values are built in scripts/test/house-format-copy.render.mjs,
// run through tsx.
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
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/house-format-copy.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("formatCompact's copy draws what lib/shared/format-compact.ts draws", () => {
  assert.equal(OUT.compact.length, 19);
  for (const { v, house, copy } of OUT.compact) assert.equal(copy, house, `formatCompact(${v})`);
});

test("the Frankencoin specimen's collateral reads 174.27", () => {
  assert.equal(OUT.compact.find((r) => r.v === 174.266).copy, "174.27");
});

test("formatDate's copy draws what lib/date.ts draws", () => {
  for (const { s, house, copy } of OUT.date) assert.equal(copy, house, `formatDate(${s})`);
});

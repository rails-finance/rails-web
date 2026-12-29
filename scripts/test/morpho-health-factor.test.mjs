// Morpho words its health factor in the shared format: rounded down under 1,
// capped at 100, in its sentences, its export and its receipt (ui-jobs 1335).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const stdout = execFileSync(
  process.execPath,
  [path.join(REPO, "node_modules/tsx/dist/cli.mjs"), "scripts/test/morpho-health-factor.render.mjs"],
  { cwd: REPO, encoding: "utf8" },
);
const [under, barely, plain, large] = JSON.parse(stdout.slice(stdout.lastIndexOf("OUT") + 3));

test("a factor just under 1 never reads 1.00", () => {
  assert.equal(under.said, "The health factor is 0.9970");
  assert.equal(under.copied, "0.9970");
  assert.equal(barely.said, "The health factor is 0.9999");
  assert.equal(barely.copied, "0.9999");
  assert.deepEqual(barely.receipt, ["0.99997", "the card prints 0.9999"]);
});

test("a factor over 100 is capped, in words in a sentence", () => {
  assert.match(large.said, /^At a health factor of over 100, /);
  assert.equal(large.copied, ">100");
  assert.deepEqual(large.receipt, ["316.44", "the card prints >100"]);
});

test("the rest keep two decimals", () => {
  assert.match(plain.said, /^At a health factor of 1\.62, /);
  assert.equal(plain.copied, "1.62");
});

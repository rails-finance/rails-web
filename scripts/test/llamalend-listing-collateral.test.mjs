/* LlamaLend's listing: a part-converted loan shows the converted amount beside
 * its collateral. Its dollars show only where the stored value counts that
 * amount too. */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const got = JSON.parse(
  execFileSync(
    path.join(REPO, "node_modules/.bin/tsx"),
    ["--tsconfig", "tsconfig.json", "scripts/test/llamalend-listing-collateral.render.mjs"],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("a loan with nothing converted keeps its stored dollars", () => {
  assert.deepEqual(got.whole.held, [["wstETH", 2]]);
  assert.equal(got.whole.usd, 9000);
  assert.deepEqual(got.unstated.held, [["wstETH", null]]);
});

test("a part-converted loan shows both amounts and no dollars", () => {
  assert.deepEqual(got.part.held, [
    ["wstETH", 2],
    ["crvUSD", 500],
  ]);
  assert.equal(got.part.usd, null);
  assert.match(got.part.missing, /part of the collateral is converted/);
  assert.deepEqual(got.all.held, [["crvUSD", 500]]);
});

test("dollars that count the converted part show", () => {
  assert.equal(got.counted.held.length, 2);
  assert.equal(got.counted.usd, 9000);
});

test("the collateral's tip says what the last event leaves out", () => {
  assert.equal(
    got.whole.note,
    "As of the loan's last event. Collateral the AMM has converted since then shows on the loan's page.",
  );
});

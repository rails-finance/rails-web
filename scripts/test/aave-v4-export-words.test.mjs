// An Aave V4 position's copy says each event in the page's own sentences
// (ui-jobs 1244): over every fixture event, the copied words equal the drawn
// ones. The rows are made in aave-v4-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/aave-v4-export-words.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

test("the copied sentences equal the page's, for every kind of event, with its health read and without", () => {
  assert.ok(got.count > 800, `${got.count} rows`);
  for (const k of [
    "supply",
    "withdraw",
    "borrow",
    "repay",
    "liquidation",
    "collateral_toggle",
    "collateral_swap",
    "debt_swap",
    "repay_with_collateral",
    "leverage",
  ])
    assert.ok(got.kinds.includes(k), k);
  assert.deepEqual(got.empty, []);
  assert.deepEqual(got.differ, []);
});

test("an event says what its health read adds, and is marked until the page has it", () => {
  assert.ok(got.close > 0);
  assert.deepEqual(got.marked, []);
});

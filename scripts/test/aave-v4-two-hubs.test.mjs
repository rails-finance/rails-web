// A spoke can hold one token in two reserves, one per hub. The ledger's rows
// are per token, so a token's reserves are summed, and its liquidation price
// moves them together. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/aave-v4-two-hubs.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8" },
  ),
);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} is ${b}`);

test("a token supplied to and owed on two hubs counts whole", () => {
  for (const rows of [got.known, got.unlisted]) {
    assert.deepEqual(
      rows.map((r) => r[0]),
      ["wstETH", "USDC"],
    );
    near(rows[0][1], 10);
    near(rows[0][3], (6 * 0.81 + 4 * 0.845) / 10);
    near(rows[1][2], 15000);
  }
});

test("a token on one hub keeps its balance and factor", () => {
  assert.deepEqual(got.oneHub, [
    ["wstETH", 6, 0, 0.81],
    ["USDC", 0, 10000, 0.78],
  ]);
});

test("both hubs' collateral moves with the price that takes the health factor to 1", () => {
  assert.equal(got.prices.length, 2);
  near(got.prices[0], got.prices[1]);
  near(got.healthAtPrice, 1);
});

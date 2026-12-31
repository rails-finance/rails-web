// What a group is called beside a pane: every family's noun in the plural, and
// a name that counts every event the group holds. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { runs, named } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "--require",
      "./scripts/test/yaml-require.cjs",
      "--import",
      "tsx",
      "--no-warnings",
      "scripts/test/group-names.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

test("a run of one action is named by the action's noun, in the plural", () => {
  assert.deepEqual(runs, {
    aave: ["7 supplies", "7 withdrawals", "7 borrows", "7 repayments"],
    compoundV2: ["7 deposits", "7 withdrawals", "7 borrows", "7 repayments", "7 cToken receipts", "7 cToken transfers"],
    compoundV3: [
      "7 deposits",
      "7 withdrawals",
      "7 collateral deposits",
      "7 collateral withdrawals",
      "7 receipts",
      "7 transfers",
      "7 collateral receipts",
      "7 collateral transfers",
    ],
    morpho: ["7 collateral deposits", "7 collateral withdrawals", "7 borrows", "7 repayments"],
    maple: ["7 deposits", "7 withdrawals", "7 share receipts", "7 share transfers"],
    makerdao: ["7 deposits", "7 withdrawals", "7 debt draws", "7 repayments"],
    liquity: ["7 adjustments", "7 small or unchanged adjustments", "7 rate changes"],
  });
});

test("a group that holds other events names both counts", () => {
  assert.deepEqual(named, {
    moonwell: "3 liquidations + 2 other",
    moonwellRepays: "9 repayments",
    transfersWithFee: "5 transfers and 1 liquidation fee",
    transferWithFees: "1 transfer and 5 liquidation fees",
    feesAlone: "6 liquidation fees",
    transfersAlone: "6 transfers",
    liquidationsWithWriteOffs: "3 liquidations + 2 other",
    liquidationsWithOther: "3 liquidations + 2 other",
    companionRowsAreNoOthers: "3 liquidations",
    mixed: "5 events",
    one: "1 liquidation",
  });
});

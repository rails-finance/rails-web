// A transaction that moves one asset both ways draws a line for each move,
// under its word and sign, and never the net under one event's name
// (lib/shared/tx-lines.ts). Compound V2, Moonwell and Dolomite, drawn in
// scripts/test/tx-two-lines.render.mjs. A group's sum keeps the two apart.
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
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/tx-two-lines.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const lines = (side) => side.rows.map((r) => `${r.label} ${r.amount}`);
const FAMILIES = [
  ["compoundV2", "Supply"],
  ["moonwell", "Supply"],
  ["dolomite", "Deposit"],
];

for (const [family, supply] of FAMILIES) {
  const of = (history) => got[family][history];
  test(`${family}: a supply and a withdrawal of one asset are two lines on both events`, () => {
    for (const { collateral } of of("supplyWithdraw").slice(1)) {
      assert.deepEqual(lines(collateral), [`${supply} +93.5`, "Withdraw −112"]);
      // The balances stay the transaction's.
      assert.equal(collateral.before, "$200");
      assert.equal(collateral.totalAmount, "181.5");
    }
  });

  test(`${family}: a borrow and a repayment of one asset are two lines on both events`, () => {
    for (const { debt } of of("borrowRepay").slice(1)) {
      assert.deepEqual(lines(debt), ["Repay −30", "Borrow +40"]);
      assert.equal(debt.before, "$50");
      assert.equal(debt.totalAmount, "60");
    }
  });

  test(`${family}: two supplies of one asset stay one line`, () => {
    for (const { collateral } of of("twoSupplies").slice(1)) assert.deepEqual(lines(collateral), [`${supply} 40`]);
  });

  test(`${family}: the two lines stand where the net is nothing, and where nothing was held`, () => {
    for (const { collateral } of of("netNothing").slice(1)) {
      assert.deepEqual(lines(collateral), [`${supply} +100`, "Withdraw −100"]);
      assert.equal(collateral.totalAmount, "200");
    }
    for (const { collateral } of of("passedThrough")) {
      assert.deepEqual(lines(collateral), [`${supply} +100`, "Withdraw −100"]);
      // Priced by the events' own price.
      assert.deepEqual(
        collateral.rows.map((r) => r.usd),
        ["+$100", "−$100"],
      );
      assert.equal(collateral.totalAmount, "0");
    }
  });
}

test("a group of supplies sums a member's withdrawal in a line of its own", () => {
  assert.deepEqual(lines(got.group), ["Supplies 300", "Withdraw −50"]);
  assert.equal(got.group.totalAmount, "250");
});

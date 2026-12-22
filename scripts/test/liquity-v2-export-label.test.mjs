// Liquity V2's CSV Action cell and share image verb name a row by its event
// type in LIQUITY_OP_LABELS' words (exportActionLabel in
// lib/shared/event-filter-helpers.ts), never the server's batch labels; a fork
// row keeps the label its timeline built. The rows are built in
// scripts/test/liquity-v2-export-label.render.mjs, through tsx because the
// modules import through `@/`.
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
      "scripts/test/liquity-v2-export-label.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

const EXPECTED = {
  openTrove: "Open",
  openTroveAndJoinBatch: "Open",
  closeTrove: "Close",
  adjustTrove: "Adjust",
  adjustTroveInterestRate: "Interest rate",
  applyPendingDebt: "Apply debt",
  liquidate: "Liquidated",
  redeemCollateral: "Redeemed",
  setInterestBatchManager: "Delegate",
  removeFromBatch: "Leave delegate",
  transferTrove: "Transfer",
  setBatchManagerAnnualInterestRate: "Interest rate",
  adjustZombieTrove: "Redeemed",
};

for (const [op, word] of Object.entries(EXPECTED)) {
  test(`a Liquity V2 ${op} row exports as "${word}"`, () => {
    assert.equal(OUT.labels[op], word);
  });
}

test("no Liquity V2 export label says batch", () => {
  for (const label of Object.values(OUT.labels)) assert.doesNotMatch(label, /batch/i);
});

test("the share image and the CSV take the word", () => {
  assert.equal(OUT.share, "Delegate");
  assert.equal(OUT.csv, "Leave delegate");
});

test("a fork row keeps its timeline's label", () => {
  assert.equal(OUT.fork, "Withdraw");
});

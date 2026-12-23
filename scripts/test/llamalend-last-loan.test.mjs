// LlamaLend's latest loan and its export: an earlier loan's liquidations are
// counted and dated apart, whether the index's status counts every loan or the
// latest alone. The states are drawn in
// scripts/test/llamalend-last-loan.render.mjs.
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
      "scripts/test/llamalend-last-loan.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const DAY = 86_400;
const T0 = 1_750_000_000;

test("liquidated, borrowed again and repaid: the latest loan's story, the earlier one in a line", () => {
  // The same under either status.
  assert.deepEqual(got.reopenedBefore.lastLoan, got.reopenedAfter.lastLoan);
  assert.deepEqual(got.reopenedAfter.lastLoan, {
    rows: 2,
    liquidations: 0,
    before: { loans: 1, liquidations: 1, last: T0 + 10 * DAY },
    several: true,
  });
  assert.match(got.reopenedAfter.export, /\*\*Hard liquidations:\*\* 1 \(1 on an earlier loan, on 2025-06-25/);
});

test("several earlier loans are told together, and one loan's several liquidations as one loan's", () => {
  assert.match(got.severalEarlier.export, /\*\*Hard liquidations:\*\* 2 \(2 on earlier loans, last on 2025-07-15/);
});

test("the latest loan counts its liquidations alone", () => {
  assert.equal(got.liquidatedLast.lastLoan.liquidations, 1);
  assert.equal(got.liquidatedLast.lastLoan.before.liquidations, 1);
  assert.equal(got.single.lastLoan.liquidations, 1);
  assert.equal(got.single.lastLoan.before, null);
  assert.equal(got.single.lastLoan.several, false);
});

test("one loan's partial liquidations and its last are one loan's", () => {
  for (const state of ["partThenRest", "partThenRepaid"]) {
    assert.equal(got[state].lastLoan.liquidations, 2);
    assert.equal(got[state].lastLoan.before, null);
  }
});

test("an open position counts its open loan's liquidations apart from an earlier loan's", () => {
  assert.equal(got.reopenedOpen.lastLoan.liquidations, 0);
  assert.equal(got.reopenedOpen.lastLoan.before.liquidations, 1);
  assert.equal(got.partOpen.lastLoan.liquidations, 1);
  assert.equal(got.partOpen.lastLoan.before, null);
  // The rows end with the loan before the one the live read finds.
  assert.equal(got.unlisted.lastLoan.rows, 0);
  assert.equal(got.unlisted.lastLoan.before.liquidations, 1);
});

test("a liquidation with no block time is stated without a date", () => {
  assert.equal(got.undatedOne.lastLoan.before.last, null);
  for (const state of ["undatedOne", "undatedSeveral", "undatedLatest"]) {
    assert.ok(!got[state].export.split("\n").some((l) => l.includes("Hard liquidations") && l.includes("1970")));
  }
  assert.match(got.undatedSeveral.export, /\*\*Hard liquidations:\*\* 2 \(2 on an earlier loan\)\n/);
});

test("the export says the pair owes again only after a liquidated loan", () => {
  assert.match(got.reopenedOpen.export, /on an earlier loan, on 2025-06-25.*\) — the pair holds an open loan again/);
  assert.ok(!got.partOpen.export.includes("open loan again"));
});

test("no liquidation on any loan counts none, a self-liquidation among them", () => {
  assert.equal(got.neverLiquidated.lastLoan.liquidations, 0);
  assert.equal(got.neverLiquidated.lastLoan.before, null);
});

test("the loans keep their dates, endings and flows", () => {
  assert.deepEqual(
    got.reopenedAfter.loans.map((l) => [l.openedAt, l.closedAt, l.ending, l.borrowed, l.repaid]),
    [
      [T0, T0 + 10 * DAY, "liquidated", 1000, 0],
      [T0 + 20 * DAY, T0 + 30 * DAY, "repaid", 1000, 1000],
    ],
  );
  assert.deepEqual(
    got.neverLiquidated.loans.map((l) => l.ending),
    ["repaid", "repaid"],
  );
  assert.equal(got.partOpen.loans[0].ending, "open");
});

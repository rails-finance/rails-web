// LlamaLend's Explanation tells a closed position by its latest loan, with an
// earlier loan's liquidations in one dated line, in words that hold whether the
// index's status counts every loan or the latest alone. The states are drawn in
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
const has = (state, words) =>
  assert.ok(got[state].says.includes(words), `${state} lacks "${words}": ${got[state].says}`);
const lacks = (state, words) => assert.ok(!got[state].says.includes(words), `${state} has "${words}"`);

test("liquidated, borrowed again and repaid: the latest loan's story, the earlier one in a line", () => {
  // The same words under either status.
  assert.equal(got.reopenedBefore.says, got.reopenedAfter.says);
  assert.deepEqual(got.reopenedAfter.lastLoan, {
    rows: 2,
    liquidations: 0,
    before: { loans: 1, liquidations: 1, last: T0 + 10 * DAY },
    several: true,
  });
  has("reopenedAfter", "This position is closed: its debt is 0 and it holds no collateral.");
  has(
    "reopenedAfter",
    "Its latest loan opened on 5 Jul 2025 and closed on 15 Jul 2025. That loan was not hard-liquidated.",
  );
  has("reopenedAfter", "An earlier loan in this market was hard-liquidated on 25 Jun 2025.");
  has("reopenedAfter", "The borrower has opened another loan here since.");
  lacks("reopenedAfter", "never hard-liquidated");
  lacks("reopenedAfter", "The liquidation, on");
  assert.match(got.reopenedAfter.export, /\*\*Hard liquidations:\*\* 1 \(1 on an earlier loan, on 2025-06-25/);
});

test("several earlier loans are told together, and one loan's several liquidations as one loan's", () => {
  has("severalEarlier", "Earlier loans in this market were hard-liquidated 2 times, last on 15 Jul 2025.");
  has("partEarlier", "An earlier loan in this market was hard-liquidated 2 times, last on 21 Jun 2025.");
  assert.match(got.severalEarlier.export, /\*\*Hard liquidations:\*\* 2 \(2 on earlier loans, last on 2025-07-15/);
});

test("the lead counts the latest loan's liquidations alone", () => {
  has("liquidatedLast", "The latest loan here was liquidated once.");
  has("liquidatedLast", "The liquidation, on 15 Jul 2025, cleared 1,000");
  has("liquidatedLast", "An earlier loan in this market was hard-liquidated on 25 Jun 2025.");
  has("single", "This position was liquidated once.");
  has("single", "It opened on 15 Jun 2025 and closed on 25 Jun 2025.");
  lacks("single", "arlier loan");
});

test("the last liquidation cleared the rest only where it ended the loan", () => {
  has("partThenRest", "liquidated twice; the first took part of the loan, and the last cleared what was left.");
  has("partThenRest", "cleared the rest of the debt, 1,000");
  has("partThenRepaid", "This position was liquidated twice.");
  lacks("partThenRepaid", "the rest of the debt");
  lacks("partThenRepaid", "cleared what was left");
});

test("an open position counts its open loan's liquidations apart from an earlier loan's", () => {
  has("reopenedOpen", "An earlier loan in this market was hard-liquidated on 25 Jun 2025.");
  lacks("reopenedOpen", "has been hard-liquidated");
  has("partOpen", "This loan has been hard-liquidated 1 time and is still open.");
  lacks("partOpen", "arlier loan");
  // The rows end with the loan before the one the live read finds.
  assert.equal(got.unlisted.lastLoan.rows, 0);
  has("unlisted", "An earlier loan in this market was hard-liquidated on 25 Jun 2025.");
  // The whole history is not here: the index's count, on the position.
  has("windowed", "This position has been hard-liquidated 1 time and holds an open loan.");
});

test("a liquidation with no block time is stated without a date", () => {
  assert.equal(got.undatedOne.lastLoan.before.last, null);
  has("undatedOne", "An earlier loan in this market was hard-liquidated. The borrower");
  has("undatedSeveral", "An earlier loan in this market was hard-liquidated 2 times. The borrower");
  has("undatedLatest", "The first cleared 400");
  for (const state of ["undatedOne", "undatedSeveral", "undatedLatest"]) {
    lacks(state, "1970");
    assert.ok(!got[state].export.split("\n").some((l) => l.includes("Hard liquidations") && l.includes("1970")));
  }
  assert.match(got.undatedSeveral.export, /\*\*Hard liquidations:\*\* 2 \(2 on an earlier loan\)\n/);
});

test("the export says the pair owes again only after a liquidated loan", () => {
  assert.match(got.reopenedOpen.export, /on an earlier loan, on 2025-06-25.*\) — the pair holds an open loan again/);
  assert.ok(!got.partOpen.export.includes("open loan again"));
});

test("no liquidation on any loan reads never, and a missing one is not denied", () => {
  has("neverLiquidated", "It was never hard-liquidated.");
  has("neverLiquidated", "Its latest loan opened on 5 Jul 2025");
  lacks("missing", "hard-liquidated");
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

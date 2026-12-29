// A closed f(x) position reads Liquidated only where the last loan on its NFT
// holds a liquidation (lib/fx/loans.ts). The states are drawn in
// scripts/test/fx-last-loan.render.mjs.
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
      "scripts/test/fx-last-loan.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const T0 = 1_750_000_000;
const once = { loans: 1, liquidations: 1, last: T0 + 24 };

test("liquidated, funded again and closed by its owner, a position ended closed", () => {
  const s = got.reopenedClosed;
  assert.equal(s.loans.length, 2);
  assert.deepEqual(s.lastLoan, { liquidations: 0, before: once });
  assert.equal(s.image, "Closed");
  // The count beside the outcome is the whole record's.
  assert.match(s.card, /OutcomeClosed.*Liquidated 1 time/);
  assert.match(
    s.says,
    /OutcomeClosed15 Jun 2025.*was closed on 15 Jun 2025, less than a day after its last loan was opened\./,
  );
  assert.match(s.says, /An earlier loan on this position was liquidated on 15 Jun 2025\./);
  assert.match(s.export, /\*\*Status:\*\* Closed\n- \*\*Earlier loans on this NFT:\*\* liquidated once, on /);
  assert.match(s.export, /the position is closed on the pool's own books/);
});

test("open again after a liquidation, its earlier loan alone was liquidated", () => {
  const s = got.reopenedOpen;
  assert.deepEqual(s.lastLoan, { liquidations: 0, before: once });
  assert.equal(s.image, "Open");
  assert.doesNotMatch(s.says, /was liquidated in part|has been liquidated/);
  assert.match(s.says, /An earlier loan on this position was liquidated on/);
});

test("funded again and then liquidated, it ended liquidated", () => {
  const s = got.liquidatedLast;
  assert.deepEqual(s.lastLoan, { liquidations: 1, before: null });
  assert.equal(s.image, "Liquidated");
  assert.match(s.card, /OutcomeLiquidated/);
  assert.match(s.says, /was liquidated on 15 Jun 2025, less than a day after its last loan was opened\./);
  assert.match(s.export, /\*\*Status:\*\* Closed · has been liquidated\n/);
});

test("a loan liquidated in part and then closed by its owner ended liquidated", () => {
  assert.deepEqual(got.partThenClosed.lastLoan, { liquidations: 1, before: null });
  assert.equal(got.partThenClosed.image, "Liquidated");
});

test("a pool-wide liquidation that emptied it counts, and a later loan is a new one", () => {
  assert.equal(got.poolWide.image, "Liquidated");
  assert.deepEqual(got.poolWideThenClosed.lastLoan, { liquidations: 0, before: once });
  assert.equal(got.poolWideThenClosed.image, "Closed");
});

test("a keeper's call on an emptied position changes neither the ending nor the next loan", () => {
  for (const s of [got.keeperAfterClose, got.keeperAfterCloseBare])
    assert.deepEqual([s.loans.length, s.loans[0].ending, s.image], [1, "closed", "Closed"]);
  for (const s of [got.keeperBetween, got.keeperBetweenBare])
    assert.deepEqual([s.loans.length, s.image], [2, "Closed"]);
});

test("several earlier loans are counted together, with the last one's date", () => {
  const s = got.severalEarlier;
  assert.deepEqual(s.lastLoan.before, { loans: 2, liquidations: 2, last: T0 + 48 });
  assert.match(s.says, /Earlier loans on this position were liquidated 2 times, last on 15 Jun 2025\./);
  assert.match(s.export, /\*\*Earlier loans on this NFT:\*\* liquidated 2×, last on /);
});

test("a liquidation with no block time is told with no date", () => {
  assert.equal(got.undated.lastLoan.before.last, null);
  assert.match(got.undated.says, /An earlier loan on this position was liquidated once\./);
  assert.match(got.undated.export, /liquidated once\n/);
});

test("in one block a liquidation and a new loan keep their transactions' order", () => {
  for (const s of [got.oneBlock, got.oneBlockUnplaced]) {
    assert.equal(s.loans.length, 2);
    assert.deepEqual([s.lastLoan, s.image], [{ liquidations: 0, before: once }, "Closed"]);
  }
});

test("a row with no snapshot empties the position only where the pool was read empty", () => {
  assert.deepEqual([got.emptyingUnread.lastLoan, got.emptyingUnread.image], [null, "Liquidated"]);
  assert.deepEqual([got.emptyingRead.lastLoan, got.emptyingRead.image], [{ liquidations: 0, before: once }, "Closed"]);
  // Nothing follows it, so the last loan is known.
  assert.deepEqual(
    [got.closingUnread.lastLoan, got.closingUnread.image],
    [{ liquidations: 0, before: once }, "Closed"],
  );
});

test("where the last loan is not known the whole record decides on every surface", () => {
  // A windowed page numbers no loan.
  for (const s of [got.windowed, got.emptyingUnread, got.emptyingUnreadThenKeeper]) {
    assert.deepEqual([s.lastLoan, s.image], [null, "Liquidated"]);
    assert.match(s.card, /OutcomeLiquidated/);
    assert.match(s.says, /Liquidated.*This position on f\(x\) \(wstETH\) (is closed|ended)/);
    assert.doesNotMatch(s.says, /arlier loan/);
    assert.match(s.export, /\*\*Status:\*\* Closed · has been liquidated\n/);
    assert.doesNotMatch(s.export, /Earlier loans/);
  }
  // The pool holds an open position the rows have not reopened yet.
  const s = got.reopeningUnlisted;
  assert.deepEqual([s.lastLoan, s.image], [null, "Open"]);
  assert.match(s.says, /It has been liquidated once\./);
  assert.match(s.export, /\*\*Status:\*\* Open · has been liquidated\n/);
});

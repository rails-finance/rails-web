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
const once = { liquidations: 1, last: T0 + 24 };

test("liquidated, funded again and closed by its owner, a position ended closed", () => {
  const s = got.reopenedClosed;
  assert.equal(s.loans.length, 2);
  assert.deepEqual(s.lastLoan, { liquidations: 0, before: once });
  assert.equal(s.image, "Closed");
  // The count beside the outcome is the whole record's.
  assert.match(s.card, /OutcomeClosed.*Liquidated 1 time/);
  assert.match(s.says, /This position is closed\. The pool/);
  assert.match(s.says, /An earlier loan on this NFT was liquidated on 15 Jun 2025\. The position was later emptied/);
  assert.match(s.export, /\*\*Status:\*\* Closed\n- \*\*Earlier loans on this NFT:\*\* liquidated once, on /);
  assert.match(s.export, /the position is closed on the pool's own books/);
});

test("open again after a liquidation, its earlier loan alone was liquidated", () => {
  const s = got.reopenedOpen;
  assert.deepEqual(s.lastLoan, { liquidations: 0, before: once });
  assert.equal(s.image, "Open");
  assert.doesNotMatch(s.says, /has been liquidated/);
  assert.match(s.says, /An earlier loan on this NFT was liquidated on/);
});

test("funded again and then liquidated, it ended liquidated", () => {
  const s = got.liquidatedLast;
  assert.deepEqual(s.lastLoan, { liquidations: 1, before: null });
  assert.equal(s.image, "Liquidated");
  assert.match(s.card, /OutcomeLiquidated/);
  assert.match(s.says, /This position is closed after 1 liquidation\. The pool/);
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

test("where the last loan is not known the whole record decides", () => {
  // A windowed page numbers no loan.
  assert.deepEqual([got.windowed.lastLoan, got.windowed.image], [null, "Liquidated"]);
  // The pool holds an open position the rows have not reopened yet.
  assert.equal(got.reopeningUnlisted.lastLoan, null);
});

// An Ebisu or Asymmetry Trove's copy says each event in the page's own
// sentences (ui-jobs 1244): over every fixture event, the copied words equal
// the drawn ones. The rows are made in liquity-fork-export-words.render.mjs.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { sameWords, wordRows } from "./export-page.mjs";

const got = wordRows("liquity-fork-export-words.render.mjs");

test("the copied sentences equal the page's, for every kind of event and each way it is worded", () => {
  sameWords(got, {
    least: 5000,
    kinds: [
      ...["openTrove", "openTroveAndJoinBatch", "closeTrove", "adjustTrove", "adjustTroveInterestRate"],
      ...["applyPendingDebt", "redeemCollateral", "urgent redemption", "liquidate", "setInterestBatchManager"],
      ...["removeFromBatch", "setBatchManagerAnnualInterestRate", "lowerBatchManagerAnnualFee", "transferTrove"],
    ],
  });
});

test("a collateral figure takes the ledger's decimals once the page's replay is in", () => {
  assert.ok(got.decimalsMoved > 0);
});

test("a title reads as the card's head", () => {
  assert.deepEqual([...new Set(got.unnamed)], []);
});

test("a claimed surplus says what its card says, alone and with another Trove's", () => {
  assert.equal(got.claims.length, 2);
  for (const { page, words } of got.claims) assert.deepEqual(words, page);
});

test("a liquidation says its surplus was claimed, waits to be, or that the page has not read which", () => {
  const says = [
    /share, and the owner claimed it from the branch.s surplus pool on 17 Dec 2026\./,
    /share: it is claimable by the owner from the branch.s surplus pool\./,
    /share and went to the branch.s surplus pool for the owner to claim\. The page has not read whether it was claimed\./,
  ];
  assert.equal(got.surplus.length, 3);
  const heads = [/ claimed$/, / claimable$/, / surplus$/];
  got.surplus.forEach(({ title, headed, words, page }, i) => {
    assert.match(title, heads[i]);
    assert.ok(headed, title);
    assert.match(words, says[i]);
    assert.match(page, says[i]);
    assert.equal(/claimable by the owner/.test(page), i === 1);
  });
});

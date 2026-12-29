// A Polaris liquidation whose liquidator's share or owner's surplus was not
// read: the pool's share, its value and the premium say so on the card, and
// what does not rest on it stands (ui-jobs 1299). The copy's words are
// polaris-export-copy.test.mjs's.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { wordRows } from "./export-page.mjs";

const got = wordRows("polaris-liquidation-unread.render.mjs");
const POOL = /Of which to the Earn Pool143\.248 pETH/;

test("read whole, the card states the pool's share, its value and the premium", () => {
  assert.match(got.served.card, POOL);
  assert.match(got.served.card, /valued at liquidation1,083,428\.89/);
  assert.match(got.served.card, /Earn Pool's premium\+5\.00%/);
  assert.doesNotMatch(got.served.card, /not read(?! yet)/);
});

for (const [left, own] of [
  ["collateralComp", /Of which to the liquidator \(0\.5%\)not read/],
  ["collSurplus", /Of which surplus for the owner to claimnot read/],
])
  test(`without ${left}, what is worked out from it says not read, and nothing else does`, () => {
    const { card } = got[left];
    assert.match(card, own);
    assert.match(card, /Of which to the Earn Poolnot read/);
    assert.match(card, /valued at liquidationnot read/);
    assert.match(card, /Earn Pool's premiumnot read/);
    assert.match(card, /Debt cleared1,031,837\.03/);
    assert.match(card, /Collateral ratio114\.9%/);
    assert.match(card, /pETH 7,563\.31/);
  });

test("the share picture states what was seized and cleared, whichever share was not read", () => {
  assert.equal(got.served.picture.length, 2);
  assert.deepEqual(got.collateralComp.picture, got.served.picture);
  assert.deepEqual(got.collSurplus.picture, got.served.picture);
});

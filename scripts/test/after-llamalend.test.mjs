// The Chart's position after a LlamaLend event, in crvUSD, and its days where
// what the AMM holds from its sales is not stored. The worked figures are the
// recorded position's, multiplied by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/after-llamalend.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const held = ({ sides }) => [sides.collateral, sides.debt].map((s) => Number((s.usd / 100).toFixed(2)));
const listed = ({ sides }) => sides.collateral.assets.map((a) => [a.symbol, a.amount, Math.round(a.usd / 100)]);

test("with some of it swapped, both parts are collateral and the debt stands whole", () => {
  // 21.2 WETH × 2,470 = 52,364, and 1,950 crvUSD, against 43,825.30.
  const { after, figures } = got.swapped;
  assert.deepEqual(held(after), [54314, 43825.3]);
  assert.deepEqual(listed(after), [
    ["WETH", 21.2, 52364],
    ["crvUSD", 1950, 1950],
  ]);
  assert.deepEqual(figures, [54314, 43825.3]);
});

test("with none swapped, the collateral is the one token", () => {
  // 22 WETH × 2,905 = 63,910 against 46,438.60.
  const { after, figures } = got.unswapped;
  assert.deepEqual(held(after), [63910, 46438.6]);
  assert.deepEqual(listed(after), [["WETH", 22, 63910]]);
  assert.deepEqual(figures, [63910, 46438.6]);
});

test("a market in another token states the same sum in it", () => {
  assert.deepEqual(held(got.inWeth), [54314, 43825.3]);
  assert.match(got.inWeth.sides.collateral.prov.summary, /in tBTC/);
});

test("a read that missed or has no price leaves the day's close, never one part alone", () => {
  assert.deepEqual(got.missed, { status: "none", why: "the position after this event was not read" });
  assert.deepEqual(got.unpriced, { status: "none", unpriced: ["WETH"] });
});

test("the read is of the block's end: one transaction's events share it, an earlier transaction has none", () => {
  assert.equal(got.twice, "this transaction");
  assert.deepEqual(got.earlier, { status: "none", why: "the position has several transactions in its block" });
});

const LEFT = {
  what: "the crvUSD already swapped",
  why: "The crvUSD the AMM holds from its sales of WETH is not stored yet.",
};

test("a stored swapped part is in the day's collateral, with nothing left out", () => {
  const { borrow, repay, live } = got.days.stored;
  assert.deepEqual([borrow.now, repay.now, live.now].map(Math.round), [63910, 54314, 54314]);
  assert.deepEqual([borrow.leaves, repay.leaves, live.leaves], [null, null, null]);
});

test("where it is not stored, the day and those after it say what the figure is without", () => {
  for (const { borrow, repay, later } of [got.days.none, got.days.last]) {
    assert.equal(borrow.leaves, null);
    assert.deepEqual([repay.now, later.now].map(Math.round), [52364, 52364]);
    assert.deepEqual([repay.leaves, later.leaves], [LEFT, LEFT]);
    assert.match(repay.receipt, / Without the crvUSD already swapped: the crvUSD the AMM holds/);
  }
  // Today counts it, from the live read; with none, today is marked too.
  const { live } = got.days.none;
  assert.deepEqual([Math.round(live.now), live.leaves], [54314, null]);
  assert.match(live.receipt, / The crvUSD the AMM holds from its sales is counted from the live read\.$/);
  assert.match(got.days.last.live.leaves.why, /was not read\.$/);
});

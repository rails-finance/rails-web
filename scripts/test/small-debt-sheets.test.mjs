// A debt move too small for a row on a Liquity V1, Liquity fork, MakerDAO or
// f(x) sheet: the side keeps its before and after, and reads "Not changed" only
// where nothing moved (ui-jobs 1371). Run: npm test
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
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/small-debt-sheets.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

for (const [name, { small, none }] of Object.entries({
  ...OUT,
  fork: { small: OUT.fork.small.debt, none: OUT.fork.none.debt },
}))
  test(`${name}: a repayment of 0.003 has no row, and the side is not called unchanged`, () => {
    assert.equal(small.rows, 0);
    assert.ok(small.before, "the debt before is stated");
    assert.ok(small.total, "the debt after is stated");
    assert.equal(small.untouched, "After this event");
    assert.equal(none.untouched, null);
  });

test("a fork's adjustment under 0.01 is a small one, and says what it repaid", () => {
  const { small, none } = OUT.fork;
  assert.deepEqual(small.titles, ["Small adjustment", "Small adjustment"]);
  assert.match(small.said, /repaid 0\.003 ebUSD/);
  assert.deepEqual(none.titles, ["No change", "No change"]);
  assert.match(none.said, /unchanged/);
});

test("a fork's small adjustment that also took in debt is a small one on every surface", () => {
  const { joined, small, none } = OUT.fork;
  assert.deepEqual(joined.titles, ["Small adjustment", "Small adjustment"]);
  assert.match(joined.said, /repaid 0\.005 ebUSD/);
  assert.deepEqual([joined.equals, small.equals, none.equals], [false, false, true]);
  assert.deepEqual([joined.legs, small.legs, none.legs], [[], [], []]);
});

test("a fork's adjustment that only took in debt does not say the balances were unchanged", () => {
  const { tookIn } = OUT.fork;
  assert.deepEqual(tookIn.titles, ["Adjust", "Adjusted trove"]);
  assert.match(tookIn.said, /This adjustment moved no collateral and no debt\./);
  assert.doesNotMatch(tookIn.said, /unchanged/);
  // Its row draws what was taken in.
  assert.equal(tookIn.equals, false);
  assert.deepEqual(tookIn.legs, ["0.1"]);
});

test("a fork's row that only took in debt is the owner's, and its phone name says where the debt came from", () => {
  const { phoneName, ...drawn } = OUT.fork.tookIn.row;
  assert.deepEqual(drawn, { left: [], right: ["0.1"], actor: "owner", person: false, line: "caution" });
  assert.equal(OUT.fork.tookIn.filter, "adjustTrove");
  assert.match(phoneName, /^Adjusted trove, .*: 0\.1 ebUSD from a liquidation$/);
});

test("a fork's interest applied that also took in collateral draws the collateral below the debt", () => {
  const { left, right, phoneName } = OUT.fork.applied;
  assert.deepEqual({ left, right }, { left: [], right: ["4", "0.05"] });
  assert.match(phoneName, /: 4 ebUSD [^,]+, 0\.05 \w+ from a liquidation$/);
});

test("a redemption keeps one leg a side, and its name the collateral first", () => {
  const { left, right, phoneName } = OUT.fork.redeemed;
  assert.deepEqual([left.length, right.length], [1, 1]);
  assert.match(phoneName, /: [\d.,]+ weETH [^,]+, [\d.,]+ ebUSD [^,]+$/);
});

test("a fork's interest under 0.01, with no operation log, is no change", () => {
  const { noLog } = OUT.fork;
  assert.deepEqual(noLog.titles, ["No change", "No change"]);
  assert.equal(noLog.debt.untouched, null);
  assert.equal(noLog.equals, true);
});

test("the drawn sheet marks a side with a row, one that moved by less and one that did not move", () => {
  const { tookIn, small, none } = OUT.fork;
  assert.deepEqual([tookIn.touched, small.touched, none.touched], [["true"], ["under-row"], ["false"]]);
});

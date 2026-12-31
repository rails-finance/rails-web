// A Liquity V2 debt, or one taken in from another Trove's liquidation, under
// 0.01 BOLD prints its digits, never 0 (ui-jobs 1371). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fmtMorphoAmount } from "../../lib/morpho/figure-format.ts";
import { fmtAccrued, fmtColl, fmtDebt, fmtKept } from "../../lib/liquity/figure-format.ts";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const drawn = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/liquity-small-debt.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

test("a sheet states the debt left and the debt taken in at three significant digits", () => {
  const { debt, collateral, words } = drawn.left;
  assert.equal(debt.total, "0.0003");
  assert.equal(debt.rows.redistribution, "0.0072");
  assert.equal(collateral.rows.redistribution, "0.0004");
  assert.match(words, /0\.0072 BOLD/);
});

test("the debt taken in from another Trove is counted once, on its own row", () => {
  const { debt } = drawn.took_in;
  assert.deepEqual(debt.rows, { redistribution: "10.5" });
  assert.equal(debt.total, "111");
});

test("the interest since the last event is worked out from the logs' full digits", () => {
  assert.equal(drawn.accrued.debt.interest, "0.0072");
});

test("a move too small for a row keeps its before and after, and nothing says the side did not change", () => {
  for (const [name, says] of [
    ["repaid", /moved no collateral and repaid only 0\.003 BOLD/],
    ["borrowed", /moved no collateral and borrowed 0\.003 BOLD/],
    ["out", /took out 0\.004 WETH ?\. It repaid 0\.003 BOLD/],
  ]) {
    const { debt, collateral, words } = drawn[name];
    assert.deepEqual(
      debt,
      { rows: {}, before: "100.5", total: "100.5", untouched: "After this event", interest: null },
      name,
    );
    assert.equal(collateral.untouched, name === "out" ? "After this event" : null, name);
    assert.match(words, says);
    assert.doesNotMatch(words, /no debt|no-change/, name);
  }
  const { debt, words } = drawn.none;
  assert.equal(debt.untouched, null);
  assert.match(words, /moved no collateral and no debt/);
});

test("a single adjustment is No change only where the balances match", () => {
  for (const name of ["repaid", "borrowed", "out"]) {
    assert.deepEqual(drawn[name].titles, ["Small adjustment", "Small adjustment"], name);
    assert.deepEqual(drawn[name].filter, ["adjustTrove_small", "Small adjustments"], name);
  }
  assert.deepEqual(drawn.none.titles, ["No change", "No change"]);
  assert.deepEqual(drawn.none.filter, ["adjustTrove_noChange", "No change"]);
  // A liquidation elsewhere added to its debt.
  assert.deepEqual(drawn.joined.titles, ["Adjust", "Adjusted trove"]);
  // The automated manager is named where nothing but interest could be repaid.
  assert.deepEqual(
    Object.keys(drawn).filter((k) => /automated manager/.test(drawn[k].words)),
    ["repaid", "none"],
  );
});

test("the cards' formats print 0 for zero alone", () => {
  for (const f of [fmtDebt, fmtColl, fmtAccrued, fmtKept, fmtMorphoAmount]) {
    assert.equal(f(0.0051234), "0.00512");
    assert.equal(f(0.0000004), "<0.000001");
  }
  assert.equal(fmtDebt(0), "0");
  assert.equal(fmtDebt(12.345), "12.35");
  assert.equal(fmtDebt(1234.5), "1,235");
});

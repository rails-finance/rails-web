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

test("the debt taken in from another Trove is counted once, on its row", () => {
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
  for (const name of ["joined", "joined_both"]) {
    assert.deepEqual(drawn[name].titles, ["Adjust", "Adjusted trove"], name);
    assert.equal(drawn[name].copied, "Adjust", name);
  }
  // One wei taken in is under the floor both sides share.
  assert.deepEqual(drawn.wei.titles, ["No change", "No change"]);
  // The copied header names one small adjustment as its row does.
  assert.equal(drawn.repaid.copied, "Small adjustment");
  assert.equal(drawn.none.copied, "No change");
  // The automated manager is named where nothing but interest could be repaid.
  assert.deepEqual(
    Object.keys(drawn).filter((k) => /automated manager/.test(drawn[k].words)),
    ["repaid", "none", "joined_small", "wei"],
  );
});

test("an adjustment that moved nothing says what the trove took in from a liquidation", () => {
  const passed = /Liquidations on the WETH branch had passed this trove 0\.1 BOLD of debt/;
  for (const name of ["joined", "joined_both"]) {
    assert.match(drawn[name].words, /moved no collateral and no debt\./, name);
    assert.match(drawn[name].words, passed, name);
  }
  assert.match(drawn.joined_both.words, /of debt and 0\.0200 WETH of collateral/);
  assert.match(drawn.joined_small.words, /repaid only 0\.003 BOLD/);
  assert.match(drawn.joined_small.words, passed);
  assert.doesNotMatch(drawn.none.words + drawn.wei.words, /Liquidations on/);
  // Its row draws what was taken in; "=" is for the events that changed nothing.
  assert.deepEqual(drawn.joined.legs, [["From a liquidation", 0.1, "BOLD"]]);
  assert.deepEqual(drawn.joined_both.legs, [
    ["From a liquidation", 0.02, "WETH"],
    ["From a liquidation", 0.1, "BOLD"],
  ]);
  assert.deepEqual(
    ["joined", "joined_small", "none", "wei"].map((k) => drawn[k].spine),
    ["warning", "tokens", "no-change", "no-change"],
  );
});

test("a row that only took in from a liquidation is the owner's, on a dotted caution line", () => {
  for (const name of ["took_in", "joined", "joined_both"]) {
    const { actor, person, line } = drawn[name].row;
    assert.deepEqual({ actor, person, line }, { actor: "owner", person: false, line: "caution" }, name);
    assert.deepEqual(drawn[name].filter, ["adjustTrove", "Adjust"], name);
  }
});

test("the collateral taken in is drawn below the debt", () => {
  const { left, right } = drawn.joined_both.row;
  assert.deepEqual({ left, right }, { left: [], right: ["0.1", "0.02"] });
});

test("on a phone the row's name says what it took in came from a liquidation", () => {
  assert.match(drawn.joined.row.phoneName, /^Adjusted trove, .*: 0\.1 BOLD from a liquidation$/);
  assert.match(
    drawn.joined_both.row.phoneName,
    /^Adjusted trove, .*: 0\.1 BOLD from a liquidation, 0\.02 WETH from a liquidation$/,
  );
  assert.doesNotMatch(drawn.joined_small.row.phoneName, /liquidation/);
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

test("the LTV before's receipt works its debt and collateral from the event's log", () => {
  const rows = Object.fromEntries(drawn.left.ltvBefore.map(([label, ...rest]) => [label, rest]));
  assert.deepEqual(rows["debt after"], ["0.0003 BOLD", "chain", "TroveUpdated · _debt"]);
  assert.deepEqual(rows.operation, ["−100.5069 BOLD", "chain", "TroveOperation · _debtChangeFromOperation"]);
  assert.deepEqual(rows["upfront fee"], ["0 BOLD", "chain", "TroveOperation · _debtIncreaseFromUpfrontFee"]);
  assert.deepEqual(rows["debt just before"], ["100.5072 BOLD", "derived", "after, less this event's part"]);
  assert.equal(rows["operation, collateral"][2], "TroveOperation · _collChangeFromOperation");
  assert.equal(rows["collateral just before"][1], "derived");
});

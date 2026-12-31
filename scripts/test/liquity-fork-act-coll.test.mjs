// The Liquity V2 forks' redemption run total and adjust classification read
// the act's collateral (Ebisu, Asymmetry, Base Dollar): a touch that applies a
// pending redistribution states it in the net change, and the act is that
// change less `collIncreaseFromRedist`. The fixture's redemption row is the
// real Ebisu LBTC row; the rows are built in
// scripts/test/liquity-fork-act-coll.render.mjs, run through tsx because the
// timeline modules import through `@/`.
// Run: npm test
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
      "scripts/test/liquity-fork-act-coll.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

const EPS = 1e-12;
const near = (actual, expected, what) =>
  assert.ok(Math.abs(actual - expected) < EPS, `${what}: ${actual} is not ${expected}`);

for (const fork of ["ebisu", "asymmetry", "basedollar"]) {
  test(`${fork}: the LBTC redemption counts the act's collateral in the run total`, () => {
    const { lbtc, pair } = OUT[fork];
    near(lbtc.totalColl.value, 0.0000533, "run collateral (coll_change_from_operation)");
    near(lbtc.totalDebt.value, 5.3, "run debt (debt_change_from_operation)");
    // The net change, after − before, carries the redistribution's 0.01415679.
    near(lbtc.oldColl, 0.01410349, "the net change the old sum read");
    near(pair.totalColl.value, 0.0010533, "run collateral with an ordinary redemption beside it");
    near(pair.totalDebt.value, 105.3, "run debt with an ordinary redemption beside it");
  });

  test(`${fork}: an adjust classifies by the act's collateral`, () => {
    const { zero, small, smallUnderRedist, interestNoLog, withdrawUnderRedist, redistOnly } = OUT[fork].adjusts;
    assert.equal(zero.actionType, "adjustTrove_noChange");
    assert.equal(zero.actionKey, "adjustTrove_noChange");
    assert.equal(zero.actionLabel, "No change");
    // A debt move under 0.01 the operation log states is a small adjustment,
    // with a redistribution or without; interest alone is no change.
    assert.equal(small.actionLabel, "Small adjustment");
    assert.equal(smallUnderRedist.actionLabel, "Small adjustment");
    assert.equal(interestNoLog.actionLabel, "No change");
    // A withdrawal under a larger redistribution gain: the net change is
    // positive, the act is a withdrawal.
    assert.equal(withdrawUnderRedist.actionType, "adjustTrove");
    assert.equal(withdrawUnderRedist.actionLabel, "Withdraw");
    assert.deepEqual(withdrawUnderRedist.legs, ["adjustTrove.withdrawColl"]);
    assert.deepEqual(
      withdrawUnderRedist.flows.map((f) => f.direction),
      ["in"],
    );
    // No collateral act and no debt act, with a redistribution landing: no
    // add or withdraw leg and no flow. The row keeps the adjust type because
    // the redistribution changed the Trove's balances.
    assert.equal(redistOnly.actionType, "adjustTrove");
    assert.equal(redistOnly.legs, null);
    assert.deepEqual(redistOnly.flows, []);
  });
}

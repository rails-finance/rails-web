// The Liquity V2 forks' lifetime flows when a touch applies a pending
// redistribution (Ebisu, Asymmetry, Base Dollar): the redemption, liquidation,
// deposit and withdrawal sums take the act's collateral, the collateral the
// redistribution added is its own leg (`collFromRedist`, "Redistribution
// gains"), and the legs still reconcile to the recorded balance, on a whole
// history and on a windowed page whose opening legs carry the same names.
// The fixture's redemption row is a real Ebisu LBTC row; the histories are in
// scripts/test/liquity-fork-redist-flows.render.mjs, run through tsx because
// the economics modules import through `@/`.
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
      "scripts/test/liquity-fork-redist-flows.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);

const EPS = 1e-12;
const near = (actual, expected, what) =>
  assert.ok(Math.abs(actual - expected) < EPS, `${what}: ${actual} is not ${expected}`);
/** The collateral identity the tower's reconcile gate checks. */
const collNet = (f) => f.deposited + f.collFromRedist - f.withdrawn - f.collLiquidated - f.collRedeemed;

for (const fork of ["ebisu", "asymmetry", "basedollar"]) {
  test(`${fork}: the LBTC redemption row takes the act's collateral and keeps the redistribution gain apart`, () => {
    const { flows: f, tower, collAfter, oldRedeemed } = OUT[fork].lbtc;
    near(collAfter, 0.05988588, "coll_after");
    near(f.deposited, 0.04578239, "deposited (the opening, before = 0.04578239)");
    near(f.collRedeemed, 0.0000533, "collRedeemed");
    near(f.collFromRedist, 0.01415679, "collFromRedist");
    near(collNet(f), 0.05988588, "deposited + redistribution − withdrawn − redeemed − liquidated");
    // The old sum read the net change, which is positive here.
    assert.equal(oldRedeemed, 0);
    // The tower's lines stand only when the flows reconcile.
    near(tower.redeemed, 0.0000533, "tower redeemed line");
    near(tower.redist, 0.01415679, "tower redistribution line");
    near(tower.collTaken, 0.0000533, "redemption outcome collateral taken");
    assert.equal(tower.redistLabel, "Redistribution gains");
    assert.match(tower.redistProv, /_collIncreaseFromRedist/);
    near(f.collRedeemedUsd, 5.33, "redeemed collateral at the redemption's price");
  });

  test(`${fork}: an ordinary redemption reads as it did before`, () => {
    const { flows: f, tower, collAfter, oldRedeemed } = OUT[fork].plain;
    near(f.collRedeemed, 0.1, "collRedeemed");
    near(f.collRedeemed, oldRedeemed, "the old sum");
    assert.equal(f.collFromRedist, 0);
    assert.equal(tower.redist, null);
    near(collNet(f), collAfter, "reconcile");
    near(tower.redeemed, 0.1, "tower redeemed line");
  });

  test(`${fork}: an adjust that applies a redistribution counts the owner's deposit only`, () => {
    const { flows: f, tower, collAfter } = OUT[fork].adjust;
    near(f.deposited, 1.5, "deposited");
    near(f.collFromRedist, 0.2, "collFromRedist");
    near(collNet(f), collAfter, "reconcile");
    near(tower.redist, 0.2, "tower redistribution line");
  });

  test(`${fork}: a windowed page merges the opening's collFromRedist leg and reconciles`, () => {
    const { flows: f, tower } = OUT[fork].windowed;
    near(f.collRedeemed, 0.0000533, "collRedeemed");
    near(f.collFromRedist, 0.01415679, "collFromRedist");
    near(collNet(f), 0.05988588, "reconcile");
    near(tower.redeemed, 0.0000533, "tower redeemed line");
    near(tower.redist, 0.01415679, "tower redistribution line");
  });
}

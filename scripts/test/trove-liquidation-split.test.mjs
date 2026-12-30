// What a liquidation on Liquity V2 or a fork took and what it set aside for
// the owner (lib/shared/trove-liquidation.ts), checked against TroveManager's
// own arithmetic on made-up Troves (ui-jobs 1348). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { liquityV2LiquidationSplit, forkLiquidationSplit } = await import("../../lib/shared/trove-liquidation.ts");
const { ownLiquidations } = await import("../../lib/liquity/own-liquidation.ts");
const { eventMoves } = await import("../../lib/shared/event-moves.ts");
const { liquityV2FlowEvents, liquityForkFlowEvents } = await import("../../lib/shared/liquity-flows.ts");
const { familyLife } = await import("../../lib/liquity/family-life.ts");
const { liquityForkEventTitle } = await import("../../lib/liquity-fork/explorer.ts");
const { formatUnitsExact } = await import("../../lib/utils/format.ts");
const { isAsymmetryEvent } = await import("../../lib/shared/types/event-shape.ts");

const E18 = BigInt(10) ** BigInt(18);
const wei = (n) => BigInt(Math.round(n * 1e6)) * BigInt(10) ** BigInt(12);
const units = (w) => formatUnitsExact(w.toString(), 18);
const four = (w) => Number(Number(units(w)).toFixed(4));

/** TroveManager._getOffsetAndRedistributionVals where the Stability Pool holds
 *  enough to cover the debt, at a 5% penalty. */
function offset(coll, debt, price) {
  const gas = coll / BigInt(200);
  const most = (debt * BigInt(105) * E18) / (BigInt(100) * price);
  const left = coll - gas;
  const toPool = left > most ? most : left;
  return { gas, toPool, surplus: left - toPool };
}

const v2 = (coll, debt, price, over = {}) => {
  const { gas, toPool, surplus } = offset(wei(coll), wei(debt), wei(price));
  return {
    ...{ eventType: "trove", operation: "liquidate", troveId: "1", collateralType: "WETH", assetType: "BOLD" },
    collateralPrice: price,
    stateBefore: { coll, debt, stake: coll, annualInterestRate: 5, collateralRatio: 0, collateralInUsd: 0 },
    stateAfter: { coll: 0, debt: 0, stake: 0, annualInterestRate: 0, collateralRatio: 0, collateralInUsd: 0 },
    troveOperation: {
      ...{ annualInterestRate: 0, debtIncreaseFromRedist: 0, debtIncreaseFromUpfrontFee: 0, collIncreaseFromRedist: 0 },
      ...{ debtChangeFromOperation: -debt, collChangeFromOperation: -coll },
      raw: { collChangeFromOperation: `-${wei(coll)}`, debtChangeFromOperation: `-${wei(debt)}` },
    },
    liquidation: {
      ...{ debtOffsetBySP: debt, debtRedistributed: 0, boldGasCompensation: 0.0375, collRedistributed: 0 },
      ...{ collGasCompensation: four(gas), collSentToSP: four(toPool), collSurplus: four(surplus), price },
      ...{ scope: "trove", trovesInTransaction: 1 },
    },
    ...over,
  };
};
const event = (data, flows = []) => ({
  ...{ id: "0xe_1", txHash: "0xe", blockNumber: 2, timestamp: 2, wallet: "0xw", actionType: "liquidate", flows },
  context: { protocol: "liquity-v2-troves", data },
});

test("a V2 liquidation at 109%: what the contract took, and the owner's surplus", () => {
  const ctx = v2(100, 200_000, 2_180);
  const { gas, toPool, surplus } = offset(wei(100), wei(200_000), wei(2_180));
  const split = liquityV2LiquidationSplit(ctx);
  assert.equal(split.state, "split");
  assert.equal(split.taken.toFixed(4), Number(units(gas + toPool)).toFixed(4));
  assert.equal(split.surplus, four(surplus));
  assert.equal((split.taken + split.surplus).toFixed(9), "100.000000000");
});

test("a V2 liquidation with nothing left over takes the whole", () => {
  const split = liquityV2LiquidationSplit(v2(100, 200_000, 2_100));
  assert.deepEqual([split.state, split.takenExact, split.surplus], ["whole", "100", 0]);
});

test("the totals of several Troves are no figure of one of them", () => {
  const totals = (collSurplus) => {
    const ctx = v2(100, 200_000, 2_180);
    return { ...ctx, liquidation: { ...ctx.liquidation, collSurplus, scope: "transaction", trovesInTransaction: 3 } };
  };
  const own = (data) => ownLiquidations([event(data)])[0].context.data;
  const ctx = own(totals(250));
  assert.equal(ctx.liquidation, undefined);
  assert.equal(liquityV2LiquidationSplit(ctx).state, "unread");
  // The totals' surplus is nobody's where it is zero.
  assert.equal(liquityV2LiquidationSplit(own(totals(0))).state, "whole");
  // The event keeps the Trove's share as it came.
  const alone = event(v2(100, 200_000, 2_180));
  assert.equal(ownLiquidations([alone])[0], alone);
});

test("no surplus is possible under the 5% penalty, so nothing is unread there", () => {
  const unlogged = (price) => {
    const ctx = { ...v2(100, 200_000, 2_100), liquidation: undefined, collateralPrice: price };
    return liquityV2LiquidationSplit(ctx).state;
  };
  assert.equal(unlogged(2_060), "whole");
  assert.equal(unlogged(2_100), "unread");
  assert.equal(unlogged(0), "unread");
});

const page = (name) =>
  JSON.parse(
    readFileSync(new URL(`../fixtures/liquity-fork-trove-page/asymmetry-${name}.json`, import.meta.url), "utf8"),
  ).events;
const liquidationOf = (name) => page(name).find((e) => e.context.data.eventType === "liquidate");

test("a fork's liquidation divides to the wei, and one of several is unread", () => {
  const e = liquidationOf("liquidated");
  const log = e.context.data.liquidation;
  const raw = (s) => BigInt(s.split(".")[0] + s.split(".")[1].padEnd(18, "0"));
  const split = forkLiquidationSplit(e.context.data);
  assert.equal(split.state, "split");
  assert.equal(raw(split.takenExact), raw(log.collSentToSP) + raw(log.collGasCompensation));
  assert.equal(split.surplusExact, log.collSurplus);
  assert.equal(forkLiquidationSplit(liquidationOf("several").context.data).state, "unread");
});

test("a fork's title and files name the two parts", () => {
  const e = liquidationOf("liquidated");
  assert.deepEqual(
    liquityForkEventTitle(e, "asymmetry").amounts.map((a) => a.label),
    [undefined, "Surplus", undefined],
  );
  assert.deepEqual(
    eventMoves(e).map((m) => [m.amount, m.as]),
    [
      ["0.09490674780033102", "seized"],
      ["0.011154396630382689", "set aside for the owner"],
      ["2102.690917017514555382", "of debt cleared"],
    ],
  );
  assert.equal(eventMoves(liquidationOf("several"))[0].as, "left the position");
  assert.equal(liquityForkEventTitle(liquidationOf("several"), "asymmetry").amounts[0].label, "Left the Trove");
});

test("the lifetime figures give no seized amount where the surplus is unread", () => {
  const life = (name) => familyLife(liquityForkFlowEvents(page(name), isAsymmetryEvent)).liquidated;
  assert.equal(life("liquidated").surplus.toFixed(6), "0.011154");
  assert.deepEqual([life("several").collSeized, life("several").surplus], [null, null]);
  assert.equal(life("several").collLeft.toFixed(6), "0.106061");
  const [flow] = liquityV2FlowEvents([event({ ...v2(100, 200_000, 2_180), liquidation: undefined })]);
  assert.equal(flow.surplusUnread, true);
});

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const waiting = JSON.parse(
  execFileSync(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/liquity-waiting-liquidation.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8" },
  ),
);
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const sum = (ns) => ns.reduce((a, b) => a + b, 0);

for (const [name, how] of [
  ["with the page's replay", "replay"],
  ["with no replay", "alone"],
])
  test(`a V2 sheet counts what was waiting for the Trove once, ${name}`, () => {
    for (const [side, by] of [
      ["collateral", 0.00015],
      ["debt", 1],
    ]) {
      const s = waiting[how][side];
      near(s.before.amount + sum(s.rows.map((r) => r.amount)), s.total, by);
      near(s.before.cents + sum(s.rows.map((r) => r.cents)), 0, 0.005);
    }
    const { before, rows, parts } = waiting[how].collateral;
    assert.deepEqual(
      rows.map((r) => [r.label, r.amount]),
      [
        ["Liquidation", -130.8435],
        ["Surplus", -4.283],
        ["Redistribution", 2],
      ],
    );
    // The receipt's parts come to the figure it stands on.
    assert.equal(before.amount, 133.1265);
    near(sum(parts.map(([label, n]) => (label === "redistributed collateral" ? -n : n))), before.amount, 0.00015);
  });

test("the timeline's legs and the lifetime figures count it once too", () => {
  const { legs, life, logged } = waiting;
  near(legs["lq-coll-liquidated"] + legs["lq-surplus"], logged.coll, 1e-9);
  assert.equal(legs["lq-redist-coll"], 2);
  assert.equal(legs["lq-redist-debt"], 1500);
  near(legs["lq-interest"], 40, 0.005);
  near(life.collSeized, logged.taken, 0.0001);
  near(life.surplus, logged.surplus, 1e-9);
  near(life.debtCleared, logged.debt, 1e-6);
});

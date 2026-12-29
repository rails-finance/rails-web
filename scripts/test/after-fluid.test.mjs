// The Chart's position after a Fluid event: its row's balances, the collateral
// at the row's oracle price. Figures are worked here by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);
const file = (p) => fileURLToPath(new URL(p, root));
const got = JSON.parse(
  execFileSync(
    process.execPath,
    [
      file("node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      file("tsconfig.json"),
      file("scripts/test/after-fluid.render.mjs"),
    ],
    { cwd: fileURLToPath(root), encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
// The chart's unit here is a hundredth of a token.
const units = (side) => side.usd / 100;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const none = (why) => ({ status: "none", why });

test("a borrow: the collateral stands in the debt token at the vault's price at the event", () => {
  // 11.94970888 WBTC × 63,447.0471481515861 = 758,173.742716 USDC, against 640,757.363564 owed: 84.51%.
  const { ratio, after } = got.rows.at(-1);
  const { collateral, debt } = after.sides;
  near(units(collateral), 758_173.742716);
  near(units(debt), 640_757.363564);
  assert.equal(ratio, "84.51%");
  assert.deepEqual(
    collateral.assets.map((a) => [a.symbol, a.amount]),
    [["WBTC", 11.94970888]],
  );
  assert.deepEqual(
    collateral.prov.inputs.map((i) => i.value),
    ["11.94970888 WBTC", "63,447.0471481515861036844758361 USDC"],
  );
});

test("a liquidation: the balances and the price of its row", () => {
  // 11.94538376 WBTC × 57,758.192849735286 = 689,943.778874 USDC, against 619,902.831884 owed: 89.85%.
  const { ratio, after } = got.rows.find((r) => r.block === 25434304);
  near(units(after.sides.collateral), 689_943.778874);
  near(units(after.sides.debt), 619_902.831884);
  assert.equal(ratio, "89.85%");
});

test("on every event the chart's balances are its Figures', and its debt over its collateral their ratio", () => {
  let owing = 0;
  for (const { id, kind, ratio, totals, after } of got.rows) {
    if (kind === "mint" || kind === "transfer") {
      assert.deepEqual(after, none("this event does not state the position after it"), id);
      continue;
    }
    assert.equal(after.status, "ready", id);
    const { collateral, debt } = after.sides;
    assert.equal(collateral.assets[0]?.amount ?? 0, Number(totals[0]), id);
    near(units(debt), Number(totals[1]));
    if (!(debt.usd > 0 && collateral.usd > 0)) continue;
    owing++;
    assert.equal(`${((debt.usd / collateral.usd) * 100).toFixed(2)}%`, ratio, id);
  }
  assert.ok(owing > 5);
});

test("events in one block each take their row, in the order of their logs", () => {
  const [borrow, liquidation, transfer] = got.inBlock;
  assert.deepEqual(
    got.inBlock.map((r) => r.id),
    ["x:30:1309", "x:40:1309", "x:50:1309"],
  );
  // 10 and then 8 WBTC, at 50,000 USDC.
  assert.deepEqual([units(borrow.after.sides.collateral), units(borrow.after.sides.debt)], [500_000, 300_000]);
  assert.deepEqual(
    [units(liquidation.after.sides.collateral), units(liquidation.after.sides.debt)],
    [400_000, 200_000],
  );
  assert.deepEqual(transfer.after, none("this event does not state the position after it"));
});

test("with no price at the event the day's close stands, and the reason leaves room for the line's nearby price", () => {
  assert.deepEqual(got.gap.after, { status: "none", unpriced: ["WBTC"] });
  assert.deepEqual(got.near.after, { status: "none", unpriced: ["WBTC"] });
  // The last is on a chart where no event has a price.
  assert.deepEqual(got.said, [
    "there is no price for WBTC at this event",
    "there is no price for WBTC at this event",
    "there is no price for WBTC",
  ]);
  assert.ok(
    got.lineSays.some((s) => s.startsWith("WBTC priced at the vault oracle's price of 15 Nov 2025, the nearest")),
  );
});

test("an emptied position needs no price, and one that never borrowed is in its collateral", () => {
  assert.deepEqual([got.emptied.after.sides.collateral.usd, got.emptied.after.sides.debt.usd], [0, 0]);
  assert.deepEqual([got.emptiedNoPrice.sides.collateral.usd, got.emptiedNoPrice.sides.debt.usd], [0, 0]);
  near(units(got.supplyOnly.after.sides.collateral), 193.959765);
  assert.equal(got.supplyOnly.after.sides.debt, undefined);
});

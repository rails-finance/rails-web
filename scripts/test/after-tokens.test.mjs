// The Chart's position after an event where the chart is in a token (Morpho:
// the market's loan token). Figures are worked here by hand.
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
      file("scripts/test/after-tokens.render.mjs"),
    ],
    { cwd: fileURLToPath(root), encoding: "utf8" },
  ),
);
// The chart's unit here is a hundredth of a USDC.
const usdc = (side) => side.usd / 100;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const none = (why) => ({ status: "none", why });

test("Morpho: the collateral stands in the loan token at the price the event's LTV takes", () => {
  // 11.207624499385610544 wstETH × 3,268.4355 USDC = 36,631.397784 USDC, against 14,948.254232 owed: 40.8%.
  const { ltv, after } = got.rows.at(-1);
  const { collateral, debt } = after.sides;
  near(usdc(collateral), 36_631.397784);
  near(usdc(debt), 14_948.254232);
  assert.equal(ltv, "40.8%");
  assert.deepEqual(
    collateral.assets.map((a) => [a.symbol, a.amount]),
    [["wstETH", 11.207624499385610544]],
  );
  assert.deepEqual(
    collateral.prov.inputs.map((i) => [i.value, i.note]),
    [
      ["11.207624499385610544 wstETH", "row, after the event"],
      ["3,268.4355 USDC", "oracle, block 26,557,784"],
    ],
  );
});

test("Morpho: a liquidation takes the price it ran on", () => {
  // 8.207624499385610544 wstETH × 2,431.85 = 19,959.711639 USDC, against 16,300.097572 owed: 81.7%.
  const { ltv, after } = got.rows.find((r) => r.kind === "liquidation");
  near(usdc(after.sides.collateral), 19_959.711639);
  near(usdc(after.sides.debt), 16_300.097572);
  assert.equal(ltv, "81.7%");
  assert.match(after.sides.collateral.prov.summary, /the price the liquidation ran on/);
});

test("Morpho: on every event the chart's debt over its collateral is the LTV its Figures print", () => {
  let owing = 0;
  for (const { id, ltv, totals, after } of got.rows) {
    assert.equal(after.status, "ready", id);
    const { collateral, debt } = after.sides;
    near(usdc(debt), Number(totals[1]));
    assert.equal(collateral.assets[0]?.amount ?? 0, Number(totals[0]), id);
    if (!(debt.usd > 0)) continue;
    owing++;
    assert.equal(`${((debt.usd / collateral.usd) * 100).toFixed(1)}%`, ltv, id);
  }
  assert.equal(owing, 8);
});

test("Morpho: with no read or no price the day's close stands, with the reason", () => {
  assert.equal(got.loading, null);
  assert.deepEqual(got.failed, none("the position after this event was not read"));
  assert.deepEqual(got.noPrice, { status: "none", unpriced: ["wstETH"] });
  assert.deepEqual(got.hidden, none("the position has a debt its events do not show"));
  assert.deepEqual(got.noInterest, none("the event's Figures state no total"));
  assert.deepEqual(got.unscaled, none("wstETH was not loaded"));
  assert.deepEqual(got.both, none("the event's Figures state no total"));
});

test("Morpho: an emptied position and a supply need no price", () => {
  assert.deepEqual([got.emptied.sides.collateral.usd, got.emptied.sides.debt.usd], [0, 0]);
  near(usdc(got.supply.sides.collateral), 5000.25);
  assert.equal(got.supply.sides.debt, undefined);
});

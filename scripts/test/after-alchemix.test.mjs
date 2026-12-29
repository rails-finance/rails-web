// The Chart's position after an Alchemix V3 event: the reading on its row, the
// collateral at the share price read with it. Figures are worked here by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/after-alchemix.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const none = (why) => ({ status: "none", why });
/** Both sides in the asset under the vault, `scale` its grains. */
const worth = (row, scale) => [row.after.sides.collateral.usd / 10 ** scale, row.after.sides.debt.usd / 10 ** scale];
const at = (name, block) => got.rows[name].find((r) => r.block === block);

test("alUSD: the shares at the block's share price, against one USDC for each alUSD", () => {
  // 16,145.678034388422904774 mixUSDC × 1.035192 = 16,713.876736 USDC, against 10,900 owed: 65.2%.
  const row = at("sample", 26660800);
  const [held, owed] = worth(row, 2);
  near(held, 16_713.876736);
  near(owed, 10_900);
  assert.deepEqual(row.after.sides.collateral.assets[0].symbol, "mixUSDC");
  assert.deepEqual(row.after.sides.debt.assets[0].symbol, "alUSD");
});

test("alETH: the same in WETH", () => {
  // 17.150207850633526246 × 1.016000547945205504 = 17.424620574 WETH, against 8.64 owed: 49.6%.
  const [held, owed] = worth(at("reopened", 26524000), 6);
  near(held, 17.424620574);
  near(owed, 8.64);
});

test("events of one transaction state the position after all of them, and say so", () => {
  // 24 shares × 1.002411780821917952 = 24.05788274 WETH, against 14 owed.
  const opening = got.rows.closed.filter((r) => r.block === 25336000);
  assert.deepEqual(
    opening.map((r) => r.kind),
    ["mint", "deposit", "transfer"],
  );
  for (const row of opening) {
    const [held, owed] = worth(row, 6);
    near(held, 24.05788274);
    near(owed, 14);
    assert.equal(row.after.of, "this transaction");
  }
  assert.equal(at("sample", 26257600).after.of, undefined);
});

test("on every event the balances are its Figures', and the debt over the collateral their LTV", () => {
  let owing = 0;
  for (const [name, rows] of Object.entries(got.rows))
    for (const { kind, block, totals, ltv, after } of rows) {
      const id = `${name} ${kind} ${block}`;
      assert.equal(after.status, "ready", id);
      const { collateral, debt } = after.sides;
      near(collateral.assets[0]?.amount ?? 0, totals[0]);
      near(debt.assets[0]?.amount ?? 0, totals[1]);
      if (!(debt.usd > 0)) continue;
      owing++;
      near(Number.parseFloat(ltv), Number(((debt.usd / collateral.usd) * 100).toFixed(ltv.split(".")[1].length - 1)));
    }
  assert.ok(owing > 25, `${owing}`);
});

test("where the Figures have no reading or no price the day's close stands, with the reason", () => {
  assert.deepEqual(got.cases.unread, none("the position after this event was not read"));
  assert.deepEqual(got.cases.noPrice, { status: "none", unpriced: ["mixUSDC"] });
  assert.equal(got.cases.emptiedNoPrice.sides.collateral.usd, 0);
  assert.deepEqual(got.cases.twoTxs, none("the position has several transactions in its block"));
  assert.deepEqual(got.cases.v2, none("this event does not state the position after it"));
});

test("an event whose Figures state no total for want of the reading before has none on the chart", () => {
  assert.equal(got.cases.firstWithNoneBefore.totals, null);
  assert.deepEqual(got.cases.firstWithNoneBefore.after, none("this event does not state the position after it"));
  // An event before with no reading leaves the balances after this one stated.
  const { totals, after } = got.cases.beforeUnread;
  near(after.sides.debt.assets[0].amount, totals[1]);
});

test("a day with no reading names the day of the share price it is held at", () => {
  assert.equal(got.held.readDay, null);
  assert.deepEqual(
    got.held.noReading.map((u) => u.why),
    [
      "mixUSDC is valued at its price of 9 Nov '26: no daily share price is recorded for the vault, so a day between readings keeps the last reading's.",
    ],
  );
});

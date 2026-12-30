// The Chart's position after a Lido Lend event: its row's balances in WETH,
// the wstETH at the oracle price the event's Figures take. The worked figures
// are the fixtures', read off and multiplied by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/after-lido-lend.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const row = (name, src, nth = 0) => got.rows[name].filter((r) => r.src === src)[nth];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, b), `${a} is not ${b}`);
/** WETH in hundredths: the chart's grain here. */
const weth = (after, side) => after.sides[side].usd / 100;
const NO_PRICE = { status: "none", unpriced: ["wstETH"] };

test("the collateral takes the event's oracle price, the debt is in WETH", () => {
  // 100 wstETH × 1.2234 = 122.34 WETH against 110 WETH.
  const { after } = row("sample", "borrow");
  near(weth(after, "collateral"), 122.34);
  near(weth(after, "debt"), 110);
  assert.deepEqual([after.sides.collateral.assets[0].symbol, after.sides.collateral.assets[0].amount], ["wstETH", 100]);
  // 95.9 wstETH × 1.2234 = 117.32406 WETH after the settlement took 4.1.
  near(weth(row("sample", "settle").after, "collateral"), 117.32406);
});

test("the debt over the collateral is the LTV the Figures state", () => {
  let seen = 0;
  for (const { after, ltv } of Object.values(got.rows).flat()) {
    if (ltv == null) continue;
    seen++;
    near(weth(after, "debt") / weth(after, "collateral"), Number(ltv));
  }
  assert.ok(seen >= 5, `${seen}`);
});

test("the drawn amounts are the Figures' balances", () => {
  for (const { after, amounts } of Object.values(got.rows).flat()) {
    if (after.status !== "ready") continue;
    const sides = [after.sides.collateral, after.sides.debt].filter(Boolean);
    assert.deepEqual(
      sides.map((s) => s.assets[0]?.amount ?? 0),
      amounts.map(Number),
    );
  }
});

test("an emptied position needs no price and is 0", () => {
  const { after, waiting } = row("closed", "liquidation");
  assert.deepEqual([after.sides.collateral.usd, after.sides.debt.usd], [0, 0]);
  assert.deepEqual(waiting, after);
});

test("a vault depositor has one side, in WETH, with no price asked", () => {
  const { after, waiting, amounts } = row("vault", "vault_deposit");
  assert.equal(after.status, "ready");
  assert.equal(after.sides.debt, undefined);
  near(weth(after, "collateral"), Number(amounts[0]));
  assert.deepEqual(waiting, after);
});

test("no price keeps the day's close: none read, or none asked for by the event's Figures", () => {
  assert.equal(row("sample", "borrow").waiting, null);
  assert.deepEqual(row("unpriced", "supply_collateral").after, NO_PRICE);
  // A freeze of the market reads no price, and says so at once.
  assert.deepEqual(row("sample", "frozen").waiting, NO_PRICE);
});

test("a row states no total while another side of the position holds something", () => {
  // The deposit and the loan, then a supply; the settlement; the supply is withdrawn, and a last deposit.
  assert.deepEqual(got.others, [false, false, true, false, true, true]);
  assert.deepEqual(got.both, { status: "none", why: "the event's Figures state no total" });
  assert.deepEqual(got.foreign, { status: "none", why: "this event does not state the position after it" });
});

test("a debt that was not read is not No debt, in the Figures' total or their risk", () => {
  for (const [i, none] of ["Not loaded", "Not read at this block"].entries()) {
    const { debt, risk } = got.unread[i];
    assert.deepEqual(debt, { none });
    assert.deepEqual(risk, [
      [{ none }, null],
      [{ none }, null],
    ]);
  }
});

test("every figure of an event's sheet says in words what it is (ui-jobs 1242)", () => {
  assert.ok(got.receipts.length > 40, `${got.receipts.length} receipts`);
  assert.deepEqual(
    got.receipts.filter((r) => !r.says).map((r) => r.at),
    [],
  );
});

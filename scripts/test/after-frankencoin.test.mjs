// The Chart's position after a Frankencoin event: its row's collateral and
// debt, each in its own token. Figures are the fixtures', read off by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/after-frankencoin.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const UNSTATED = { status: "none", why: "this event does not state the position after it" };
const row = (name, block, kind) => got.rows[name].find((r) => r.block === block && r.kind === kind);
/** WETH in ten-thousandths, ZCHF in tenths: the chart's grains here. */
const held = ({ after }) => [after.sides.collateral.usd / 10_000, after.sides.debt.usd / 10];

test("each side stands in its token", () => {
  // Minted from 38,000 to 45,000 ZCHF against 20 WETH.
  const mint = row("sample", 25159344, "mint");
  assert.deepEqual(held(mint), [20, 45_000]);
  assert.deepEqual(
    [mint.after.sides.collateral, mint.after.sides.debt].map((s) => s.assets.map((a) => [a.symbol, a.amount])),
    [[["WETH", 20]], [["ZCHF", 45_000]]],
  );
});

test("a sale states what it left, on its settlement's row and on its own", () => {
  // 5 WETH sold, 10,000 ZCHF of debt cleared: 15 WETH and 30,000 ZCHF.
  assert.deepEqual(held(row("sample", 25764144, "auction_settlement")), [15, 30_000]);
  assert.deepEqual(held(row("sample", 25764144, "challenge_succeeded")), [15, 30_000]);
});

test("a challenge that moved nothing states what the position held, and its receipt says so", () => {
  const started = row("sample", 25476144, "challenge_started");
  assert.deepEqual(held(started), [20, 40_000]);
  assert.match(started.after.sides.debt.prov.summary, /^This event moved no balance\./);
});

test("an emptied side is 0, and holds no asset", () => {
  const { sides } = row("minted-again", 26300000, "repay").after;
  assert.deepEqual([sides.collateral.usd, sides.debt.usd, sides.debt.assets], [150_000, 0, []]);
  assert.deepEqual(held(row("closed", 25969944, "challenge_succeeded")), [0, 0]);
});

test("on every event the chart states its Figures' balances and receipts, or nothing where they have none", () => {
  let stated = 0;
  for (const { id, totals, after } of Object.values(got.rows).flat()) {
    if (!totals) {
      assert.deepEqual(after, UNSTATED, id);
      continue;
    }
    stated++;
    const sides = [after.sides.collateral, after.sides.debt];
    sides.forEach((s, i) => {
      assert.equal(s.assets[0]?.amount ?? 0, Number(totals[i][0].replaceAll(",", "")), id);
      assert.equal(s.prov.summary, totals[i][1], id);
    });
  }
  assert.ok(stated > 25, `${stated}`);
});

test("an original's opening states its deposit alone, as its Figures do", () => {
  const { sides } = got.opened;
  assert.deepEqual(got.openedFigures, [["collateral", "30"]]);
  assert.deepEqual([sides.collateral.usd / 10_000, sides.collateral.assets[0].amount, sides.debt], [30, 30, undefined]);
  assert.match(sides.collateral.prov.summary, /the opening transaction moved into the new position/);
});

test("a clone whose log understates its collateral, and another protocol's row, state nothing", () => {
  assert.deepEqual(got.understated, UNSTATED);
  assert.deepEqual(got.other, UNSTATED);
});

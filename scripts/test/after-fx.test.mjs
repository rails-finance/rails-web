// The Chart's position after an f(x) event, in fxUSD: the balances and the
// price the event's Figures take. The worked figures are the recorded
// positions', multiplied by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/after-fx.render.mjs"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);
const row = (name, block, kind) => got.rows[name].find((r) => r.block === block && (!kind || r.kind === kind));
/** fxUSD in hundredths: the chart's grain here. */
const held = ({ sides }) => [sides.collateral, sides.debt].map((s) => Number((s.usd / 100).toFixed(2)));

test("a withdrawal and repayment: the row's balances at the price the pool applied, with no read", () => {
  // 1.911188 stETH × 2,724.3345 = 5,206.72 against 3,054.21 fxUSD, as the receipt multiplies them.
  const { after, unread } = row("sample", 23846336);
  assert.deepEqual(held(after), [5206.72, 3054.21]);
  assert.deepEqual(held(unread), [5206.72, 3054.21]);
  assert.deepEqual([after.sides.collateral.assets[0].symbol, after.sides.debt.assets[0].symbol], ["stETH", "fxUSD"]);
});

test("a rebalance takes the read's balances at the anchor price, and nothing without the read", () => {
  // 1.280092 stETH × 2,778.6247 = 3,556.90 against 3,129.49 fxUSD.
  const { after, unread } = row("sample", 21762700);
  assert.deepEqual(held(after), [3556.9, 3129.49]);
  assert.deepEqual(unread, { status: "none", why: "the position after this event was not read" });
});

test("a liquidation that emptied the position leaves 0 on both sides, and no asset", () => {
  const { sides } = row("sample", 21763932).after;
  assert.deepEqual([sides.collateral.usd, sides.debt.usd, sides.collateral.assets, sides.debt.assets], [0, 0, [], []]);
});

test("the chart's totals are the Figures', on every event they total", () => {
  let seen = 0;
  for (const { block, totals, last, after } of Object.values(got.rows).flat()) {
    if (!totals || totals.includes(null) || !last) continue;
    seen++;
    assert.deepEqual(held(after), totals, `${block}`);
  }
  assert.ok(seen > 15, `${seen}`);
});

test("no price and no balance keep the day's close, each with its reason", () => {
  const all = Object.values(got.rows).flat();
  assert.ok(got.rows.unpriced.some((r) => r.after.unpriced?.[0] === "stETH"));
  for (const r of all.filter((r) => r.kind === "transfer"))
    assert.deepEqual(r.after, { status: "none", why: "this event does not state the position after it" });
});

test("the balances are the block's: they stand after its last transaction and keep the day's close before it", () => {
  assert.equal(got.twice, "this transaction");
  assert.deepEqual(got.earlier, { status: "none", why: "the position has several transactions in its block" });
  assert.deepEqual(held(got.later), [5206.72, 3054.21]);
  assert.equal(got.later.of, undefined);
  // Two keepers' rebalances in block 22,012,484: the second has the totals.
  const pair = got.rows.sample.filter((r) => r.block === 22012484);
  assert.deepEqual(
    pair.map((r) => r.after.status),
    ["none", "ready"],
  );
  assert.deepEqual(held(pair[1].after), [3308.6, 2901.75]);
});

test("an earlier event of the last transaction states the block's end, and nothing without the read", () => {
  const [read, missed] = got.partway;
  assert.deepEqual(held(read), [5206.72, 3054.21]);
  assert.deepEqual(missed, { status: "none", why: "the position after this event was not read" });
});

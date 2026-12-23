// Faults seen on live positions: the chart's Today price against the page's,
// dollars under one, a group's repeated kinds, and a liquidation drawn on
// several rows.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const got = JSON.parse(
  execFileSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--tsconfig", "tsconfig.json", "scripts/test/live-page-figures.render.mjs"],
    { cwd: ROOT, encoding: "utf8" },
  ),
);

test("today's price is the page's live read, the stored days before it stay", () => {
  assert.deepEqual(got.live.points, [
    [100, 80, 10],
    [101, 90.48, 26],
  ]);
  assert.match(got.live.now, /block 26/);
});

test("no live price, a carried one, a $1 face or nothing held leaves the stored day", () => {
  for (const k of ["none", "carried", "face", "empty", "otherToken"]) {
    assert.deepEqual(got[k].points.at(-1), [101, 90.95, 20], k);
    assert.equal(got[k].now, undefined, k);
  }
});

test("dollars under one print cents, as the overview does", () => {
  assert.deepEqual(got.usd, [
    "$0",
    "$0",
    "< $0.01",
    "< $0.01",
    "< $0.01",
    "$0.17",
    "$0.20",
    "−$0.17",
    "$1",
    "$363",
    "$5.5K",
  ]);
  assert.deepEqual(got.spoken, ["17 cents", "minus 17 cents", "under 1 cent"]);
});

test("a kind repeated in a group's title is counted, a borrow is called one", () => {
  assert.equal(got.borrows, "2 × 3 borrows + collateral deposit");
  assert.equal(got.besideCollateral, got.borrows);
  assert.equal(got.withdrawals, "2 × 3 withdrawals + collateral deposit");
  assert.equal(got.mixed, "2 × 3 withdrawals + collateral deposit");
  assert.equal(got.once, "Deposit + share transfer");
});

test("a served liquidation group counts its liquidations", () => {
  assert.deepEqual(got.countKeys, ["absorb_debt", "liquidation"]);
});

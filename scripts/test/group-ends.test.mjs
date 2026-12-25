// A served group's balances at its two ends, from the state the index stores
// with its first and last event (lib/shared/group-ends.ts). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { folderEnds } from "../../lib/shared/group-ends.ts";

const leg = (asset, assetKeyKind, symbol, decimals, verb = "Sent") => ({
  verb,
  asset,
  assetKeyKind,
  amount: "1",
  count: 1,
  provWhat: "",
  symbol,
  decimals,
});
const ends = (legs, stateBefore, stateAfter) =>
  folderEnds({ legs, stateBefore, stateAfter }, false).map((e) => [e.side, e.symbol, e.decimals, e.before, e.after]);

test("a balance is named and scaled by the group's own sum of the asset", () => {
  assert.deepEqual(
    ends(
      [leg("0xAA", "tokenAddress", "WETH", 18), leg("0xbb", "tokenAddress", "USDC", 6)],
      { "supply:0xaa": "10", "debt:0xbb": "5" },
      { "supply:0xaa": "0" },
    ),
    [
      ["collateral", "WETH", 18, "10", "0"],
      ["debt", "USDC", 6, "5", null],
    ],
  );
  assert.deepEqual(ends([leg("0xaa", "tokenAddress", "WETH", 18)], { "supply:0xcc": "10" }, null), []);
  assert.deepEqual(ends([leg("0xaa", "tokenAddress", null, null)], { "supply:0xaa": "10" }, null), []);
  assert.deepEqual(ends([leg("0xaa", "tokenAddress", "WETH", 18)], null, null), []);
});

test("a position that holds one of each names its sides alone", () => {
  const legs = [leg("collateral", "position", "wstETH", 18), leg("loan", "position", "USDC", 6)];
  assert.deepEqual(ends(legs, { collateral: "9", borrowed: "3", borrowShares: "2", debt: "4" }, { collateral: "8" }), [
    ["collateral", "wstETH", 18, "9", "8"],
    ["debt", "USDC", 6, "4", null],
  ]);
  assert.deepEqual(ends(legs, { ink: "7", art: "6" }, { ink: "5", art: "6" }), [
    ["collateral", "wstETH", 18, "7", "5"],
  ]);
});

test("a market's balance takes its scale from a sum in the underlying token", () => {
  const state = [{ "supply:cusdc": "10", "ctokens:cusdc": "400" }, null];
  assert.deepEqual(ends([leg("cUSDC", "marketKey", "USDC", 8, "Seized")], ...state), []);
  assert.deepEqual(ends([leg("cUSDC", "marketKey", "USDC", 6, "Supplied")], ...state), [
    ["collateral", "USDC", 6, "10", null],
  ]);
});

test("a Compound V3 base balance is owed below zero, and left out where it crosses", () => {
  const legs = [leg("usdc-v3", "marketKey", "USDC", 6, "Repaid")];
  assert.deepEqual(ends(legs, { "base:usdc-v3": "-10" }, { "base:usdc-v3": "0" }), [["debt", "USDC", 6, "10", "0"]]);
  assert.deepEqual(ends(legs, { "base:usdc-v3": "10" }, { "base:usdc-v3": "20" }), [
    ["collateral", "USDC", 6, "10", "20"],
  ]);
  assert.deepEqual(ends(legs, { "base:usdc-v3": "-10" }, { "base:usdc-v3": "20" }), []);
});

test("only Aave's stored amounts may be the principal in the balance's place", () => {
  const states = (legs, state, onAave = false) =>
    folderEnds({ legs, stateBefore: state, stateAfter: null }, onAave).map((e) => e.orPrincipal);
  const aave = [leg("0xaa", "tokenAddress", "WETH", 18), leg("0xbb", "tokenAddress", "USDC", 6)];
  const state = { "supply:0xaa": "10", "debt:0xbb": "5" };
  assert.deepEqual(states(aave, state, true), [true, true]);
  // Moonwell on Base names its balances the same way.
  assert.deepEqual(states(aave, state), [false, false]);
  assert.deepEqual(states([leg("collateral", "position", "wstETH", 18)], { collateral: "9" }), [false]);
  assert.deepEqual(states([leg("cUSDC", "marketKey", "USDC", 6, "Supplied")], { "supply:cusdc": "10" }), [false]);
});

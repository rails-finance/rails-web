// decimalSub's exact subtraction on decimal strings, and Fluid's settled impact taken with it (ui-jobs 1044):
// a liquidation's Seized and Cleared are before − after on the vault's two reads, which a float prints with noise
// (1000.1 − 999.9 = 0.200000000000045). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { decimalSub } = await import("../../lib/utils/format.ts");
const { settledImpact } = await import("../../lib/fluid/liquidation-impact.ts");

test("decimalSub: the float's noise case and plain differences", () => {
  assert.equal(1000.1 - 999.9 === 0.2, false);
  assert.equal(decimalSub("1000.1", "999.9"), "0.2");
  assert.equal(decimalSub("0.3", "0.1"), "0.2");
  assert.equal(decimalSub("5", "3"), "2");
  assert.equal(decimalSub("5", "5"), "0");
  assert.equal(decimalSub("12345678.12345678", "0"), "12345678.12345678");
  // 22 significant digits survive.
  assert.equal(decimalSub("1234.567890123456789012", "0.000000000000000001"), "1234.567890123456789011");
});

test("decimalSub: differing scales, trailing zeros dropped", () => {
  assert.equal(decimalSub("1.5", "0.25"), "1.25");
  assert.equal(decimalSub("2", "0.000000000000000001"), "1.999999999999999999");
  assert.equal(decimalSub("1.250", "0.25"), "1");
  assert.equal(decimalSub("10.10", "0.1"), "10");
});

test("decimalSub: signs and negative results", () => {
  assert.equal(decimalSub("999.9", "1000.1"), "-0.2");
  assert.equal(decimalSub("-1.5", "0.5"), "-2");
  assert.equal(decimalSub("-1.5", "-2"), "0.5");
  assert.equal(decimalSub("0.5", "-0.25"), "0.75");
  assert.equal(decimalSub("-0.1", "-0.1"), "0");
  assert.equal(decimalSub("0.001", "0.002"), "-0.001");
});

test("decimalSub: leading zeros in, none out", () => {
  assert.equal(decimalSub("007.5", "2"), "5.5");
  assert.equal(decimalSub("0.05", "0.01"), "0.04");
  assert.equal(decimalSub("000", "0.000"), "0");
});

test("decimalSub: null on what is no plain decimal", () => {
  assert.equal(decimalSub("1e-7", "0"), null);
  assert.equal(decimalSub("1,000", "1"), null);
  assert.equal(decimalSub("", "1"), null);
  assert.equal(decimalSub(".5", "0"), null);
  assert.equal(decimalSub("+1", "0"), null);
});

test("settledImpact: before − after as a string and its number, undefined on a missing read", () => {
  assert.deepEqual(settledImpact("1000.1", "999.9"), { exact: "0.2", value: 0.2 });
  assert.deepEqual(settledImpact("999.9", "1000.1"), { exact: "-0.2", value: -0.2 });
  assert.deepEqual(settledImpact("1", "1"), { exact: "0", value: 0 });
  assert.equal(settledImpact(undefined, "1"), undefined);
  assert.equal(settledImpact("1", null), undefined);
  assert.equal(settledImpact("1e3", "1"), undefined);
});

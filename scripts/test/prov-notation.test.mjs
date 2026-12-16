// The notation (?) beside a receipt's exact value (rails-ops ui-jobs 1051): a sheet's dollar cell in whole dollars
// over its cents ("$2,201" over "$2,200.88", "$0" over "$0.00") takes no link; a compact or rounded token figure
// keeps it. The rule is lib/shared/prov-notation.ts, the one the receipt runs. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();

const { isWholeDollarsOf, notationApplies } = await import("../../lib/shared/prov-notation.ts");

test("a dollar face in whole dollars over its cents takes no notation link, a zero face included", () => {
  assert.equal(notationApplies("$2,201", "$2,200.88"), false);
  assert.equal(notationApplies("$0", "$0.00"), false);
  assert.equal(notationApplies("−$12", "−$12.34"), false);
  assert.equal(notationApplies("+$2,201", "$2,201.21"), false);
  assert.equal(notationApplies("$1,235", "$1,234.50"), false);
  assert.equal(notationApplies("No change", "$0.00"), false);
  assert.equal(notationApplies("$2,001", "2,001.12"), false);
  // A bare value grouped or not, and one past the cent, rounded to the cent first.
  assert.equal(notationApplies("$235", "234.50"), false);
  assert.equal(notationApplies("$1,235", "1234.50"), false);
  assert.equal(notationApplies("$1,235", "1,234.50"), false);
  assert.equal(notationApplies("$2,001", "2,000.496"), false);
  assert.equal(notationApplies("▼ $1,000", "−$999.90"), false);
  assert.equal(notationApplies("▲ $1,000", "$999.90"), false);
});

test("a compact or rounded figure keeps its notation link; a name, an equal face or no face takes none", () => {
  assert.equal(notationApplies("43K", "43,041.84"), true);
  assert.equal(notationApplies("1,234.57", "1,234.567890123456789012"), true);
  assert.equal(notationApplies("$3.09M", "$3,086,419.73"), true);
  assert.equal(notationApplies("0xab…cd", "0xabcdef0123456789abcdef0123456789abcdefcd"), false);
  assert.equal(notationApplies("$5.43", "$5.43"), false);
  assert.equal(notationApplies(null, "$5.43"), false);
  // A face's trailing ticker is no part of the figure.
  assert.equal(notationApplies("3,086.420000 USDC", "3,086.420000", "USDC"), false);
  assert.equal(notationApplies("1.2346 WETH", "1.234567890123456789", "WETH"), true);
});

test("a whole-dollar face is its value's rounding only at the same sign and the nearest dollar", () => {
  assert.equal(isWholeDollarsOf("$2,201", "$2,200.88"), true);
  assert.equal(isWholeDollarsOf("$2,200", "$2,200.88"), false);
  assert.equal(isWholeDollarsOf("$12", "−$12.34"), false);
  assert.equal(isWholeDollarsOf("−$12", "$12.34"), false);
  assert.equal(isWholeDollarsOf("$0", "−$0.40"), true);
  assert.equal(isWholeDollarsOf("▲ $1,000", "−$999.90"), false);
  // A $1-face token's dollar cell: "$2,001" over the amount "2,001.12".
  assert.equal(isWholeDollarsOf("$2,201", "2,200.88"), true);
  assert.equal(isWholeDollarsOf("2,201", "2,200.88"), false);
  // 2,000.496 to the cent is 2,000.50, whole dollars $2,001; Math.round of the raw value gives 2,000.
  assert.equal(isWholeDollarsOf("$2,001", "2000.496"), true);
  assert.equal(isWholeDollarsOf("$2,000", "2000.496"), false);
});

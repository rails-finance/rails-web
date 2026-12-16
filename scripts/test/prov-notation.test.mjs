// The notation (?) beside a receipt's exact value (rails-ops ui-jobs 1051): a sheet's dollar cell in whole dollars
// over its cents ("$2,201" over "$2,200.88", "$0" over "$0.00") takes no link; a compact or rounded token figure
// keeps it. The rule is lib/shared/prov-notation.ts, the one the receipt runs. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { isWholeDollarsOf, notationApplies } from "../../lib/shared/prov-notation.ts";

test("a dollar face in whole dollars over its cents takes no notation link, a zero face included", () => {
  assert.equal(notationApplies("$2,201", "$2,200.88"), false);
  assert.equal(notationApplies("$0", "$0.00"), false);
  assert.equal(notationApplies("−$12", "−$12.34"), false);
  assert.equal(notationApplies("+$2,201", "$2,201.21"), false);
  assert.equal(notationApplies("$1,235", "$1,234.50"), false);
  assert.equal(notationApplies("No change", "$0.00"), false);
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
});

test("a whole-dollar face is its value's rounding only at the same sign and the nearest dollar", () => {
  assert.equal(isWholeDollarsOf("$2,201", "$2,200.88"), true);
  assert.equal(isWholeDollarsOf("$2,200", "$2,200.88"), false);
  assert.equal(isWholeDollarsOf("$12", "−$12.34"), false);
  assert.equal(isWholeDollarsOf("−$12", "$12.34"), false);
  assert.equal(isWholeDollarsOf("$0", "−$0.40"), true);
  assert.equal(isWholeDollarsOf("▲ $1,000", "−$999.90"), false);
  assert.equal(isWholeDollarsOf("$2,201", "2,200.88"), false);
});

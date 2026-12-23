// A health factor reads "Below 1" only under 1, as the Pool liquidates (ui-jobs 611).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { healthFactorFromWad, isBelowOne } from "../../lib/aave-family/health.ts";

test("exactly 1 is not below 1", () => assert.equal(isBelowOne(1), false));
test("just below 1 is", () => assert.equal(isBelowOne(0.9999999), true));
test("just above 1 is not", () => assert.equal(isBelowOne(1.0000001), false));

test("a raw factor one unit off the line keeps its side of 1", () => {
  const line = 10n ** 18n;
  assert.equal(isBelowOne(healthFactorFromWad(line - 1n)), true);
  assert.equal(healthFactorFromWad(line), 1);
  assert.equal(healthFactorFromWad(line + 1n) > 1, true);
  assert.equal(healthFactorFromWad((line * 5n) / 4n), 1.25);
});

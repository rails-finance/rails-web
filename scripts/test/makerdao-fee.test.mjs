// lib/sources/chain/makerdao-fee.ts: MakerDAO's per-second stability fee,
// compounded to the yearly figure its vault pages state (rails-ops ui-jobs 897;
// Miles, 29 Nov 2026). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { compoundedYearlyRate } = await import("../../lib/sources/chain/makerdao-fee.ts");

const YEAR = 31536000;
// The per-second rate of a 50% yearly fee, compounded: p = e^(ln 1.5 / yr).
const p = Math.exp(Math.log(1.5) / YEAR);

test("the fee a year is compounded: 50.00%, where the simple form reads 40.5%", () => {
  assert.equal((compoundedYearlyRate(p) * 100).toFixed(2), "50.00");
  assert.equal(((p - 1) * YEAR * 100).toFixed(1), "40.5");
  assert.equal(compoundedYearlyRate(0.99), null);
  assert.equal(compoundedYearlyRate(1), 0);
});

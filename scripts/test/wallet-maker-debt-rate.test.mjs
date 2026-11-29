// lib/sources/chain/makerdao-fee.ts: the wallet's Debt tile takes MakerDAO's
// stability fee compounded, the figure its vault pages state (rails-ops
// ui-jobs 897; Miles, 29 Nov 2026). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";

const { compoundedYearlyRate, makerWalletDebtRate } = await import("../../lib/sources/chain/makerdao-fee.ts");

const YEAR = 31536000;
// The per-second rate of a 50% yearly fee, compounded: p = e^(ln 1.5 / yr).
const p = Math.exp(Math.log(1.5) / YEAR);

test("the tile's rate is the vault page's 50.00%, not the simple 40.5%", () => {
  const apr = compoundedYearlyRate(p);
  // The vault page's risk slot: (stabilityFeeApr × 100).toFixed(2).
  assert.equal((apr * 100).toFixed(2), "50.00");
  const tile = makerWalletDebtRate({ debtDai: 1000, stabilityFeeApr: apr });
  assert.equal(tile, apr);
  assert.equal((tile * 100).toFixed(2), "50.00");
  // The simple form the tile used before: (p − 1) × yr = ln 1.5 ≈ 40.5%.
  assert.equal(((p - 1) * YEAR * 100).toFixed(1), "40.5");
});

test("a vault that owes nothing, or a fee the read did not name, has no rate", () => {
  assert.equal(makerWalletDebtRate({ debtDai: 0, stabilityFeeApr: 0.5 }), undefined);
  assert.equal(makerWalletDebtRate({ debtDai: 10, stabilityFeeApr: null }), undefined);
  assert.equal(compoundedYearlyRate(0.99), null);
  assert.equal(compoundedYearlyRate(1), 0);
});

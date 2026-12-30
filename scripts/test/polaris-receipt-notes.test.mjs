// Polaris's receipts open on words (rails-ops ui-jobs 1242), pick them by the
// condition the figure is read under, and list every amount their formula names
// with its value (1320). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { POLARIS_2026_08: D } = await import("../../lib/polaris/deployments.ts");
const { untracedInputs } = await import("../../lib/shared/prov-untraced.ts");
const notes = await import("../../lib/polaris/receipt-notes.ts");
const live = await import("../../lib/polaris/live-provenance.ts");
const { latestStateProv, lifetimeLegProv, peakProv } = await import("../../lib/polaris/event-provenance.ts");
const { polarisPethUsd, polarisDebtUsd } = await import("../../lib/polaris/usd-receipt.ts");
const sp = await import("../../lib/polaris/sp-loan-provenance.ts");
const N = notes.POLARIS_CDP_NOTES;

/** The formula's words are all rows, and each row has its value. */
const whole = (prov) => {
  assert.deepEqual(untracedInputs(prov.formula, prov.inputs), [], prov.formula);
  for (const row of prov.inputs) assert.ok(row.value, `${prov.formula}: ${row.label} has no value`);
};

test("a formula's amounts are all listed, each with its value", () => {
  const legs = {
    accruedInterest: 1,
    accruedStables: 2,
    bcTokenGain: 3,
    mintRedeemCollChange: 4,
    mintRedeemDebtChange: 5,
  };
  const price = { curve: 0.5, ethUsd: 3000, xauUsd: 4000 };
  for (const market of ["usdp", "goldp"]) {
    whole(live.livePendingToSettleProv(D, market, legs, 2));
    whole(live.liveIcrProv(D, market, { pethInDebt: 2, block: 1 }, { coll: 3, debt: 4 }));
    whole(live.liveRateProv(D, "combined", market, false, { primary: 0.01, secondary: 0.02 }));
    whole(live.polarisAnnualCostProv(market, { debt: 100, rate: 0.03 }));
    whole(live.livePethInDebtProv(D, market, true, 1, null, null, price));
    whole(live.listingIcrProv(D, market, { coll: 3, debt: 4, pethInDebt: 2 }));
    whole(live.holderDebtSumProv(D, market, 2));
  }
  whole(live.holderCollProv(2));
  whole(sp.spPendingLossProv(D, "usdp", "2", "1"));
  whole(sp.loanCostProv(D, "2", "1"));
  whole(sp.loanAtFloorProv(D, "2", "1"));
});

test("against holding names the terms the position has", () => {
  const none = { surplusClaimed: 0, surplusOwed: 0, surplusUnread: 0, escrowLost: 0, settled: 0 };
  const base = { collNow: 1, withdrawn: 2, deposited: 3, borrowed: 4, repaid: 5, debtNow: 6, touches: 7, gain: 1 };
  const feed = { block: 1, pethInDebt: 2 };
  const plain = live.againstHoldingProv(D, { ...base, ...none, feed }, "usdp");
  whole(plain);
  assert.doesNotMatch(plain.formula, /surplus|escrow|minted/);
  const all = { surplusClaimed: 1, surplusOwed: 1, surplusUnread: 1, escrowLost: 1, settled: 1 };
  const full = live.againstHoldingProv(D, { ...base, ...all, feed }, "usdp");
  whole(full);
  assert.equal(full.formula.match(/surplus/g).length, 3);
});

test("the words follow the condition the figure is read under", () => {
  assert.equal(live.liveEntireProv(D, "debt", "usdp").words, N.debt);
  assert.equal(latestStateProv(D, "debt", "usdp").words, N.debtLogged);
  assert.equal(peakProv(D, "coll", "usdp").words, N.peakCollateral);
  assert.equal(peakProv(D, "coll", "usdp", true).words, N.peakCollateralLiquidated);
  assert.equal(lifetimeLegProv(D, "stability gains", "USDp", "usdp").words, notes.POLARIS_LIFE_NOTES.stabilityGains);
});

test("a figure at a testnet price says so once", () => {
  const at = { what: "x", coll: 1, amountNote: "", curve: 0.5, ethUsd: 3000, block: 1, via: "" };
  const dollars = [
    polarisPethUsd(D, at),
    polarisDebtUsd(D, { market: "usdp", debt: 1, xauUsd: null, block: 1, via: "" }),
    polarisDebtUsd(D, { market: "goldp", debt: 1, xauUsd: 4000, block: 1, via: "" }),
  ];
  for (const { prov } of dollars) {
    assert.match(prov.words.says, /est tokens have no market value\.$/);
    assert.doesNotMatch(prov.summary, /test/i);
  }
});

test("PSM is spelled out in every note that names it", () => {
  for (const set of Object.values(notes))
    for (const [key, { says }] of Object.entries(set))
      if (says.includes("PSM")) assert.match(says, /peg stability module \(PSM\)/, key);
});

test("a loan event's receipt names the loans manager and its address", () => {
  const { contract } = sp.touchProv(D, "x", "0x1", "1", "loans");
  assert.deepEqual(contract, { name: "Polaris ReserveLoansManager", address: D.contracts.core.reserveLoansManager });
});

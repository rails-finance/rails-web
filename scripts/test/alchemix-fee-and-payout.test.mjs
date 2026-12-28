// The Alchemist's protocolFee by block, what a Transmuter claim's
// payout was worth with and without its convertToAssets read (ui-jobs 646), and
// what has vested before a claim.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  BASE_FEE_CHANGE_BLOCK,
  feeCharged,
  feeListed,
  protocolFeeAt,
  protocolFeeNow,
} from "../../lib/alchemix/protocol-fee.ts";
import { claimWorth } from "../../lib/alchemix/claim-payout.ts";
import { transmuterVested } from "../../lib/alchemix/transmuter-vested.ts";
import { sumRedemptionNets } from "../../lib/alchemix/redemption-net-sum.ts";

// Read 13 Nov 2026: ProtocolFeeUpdated(0) on the Base Alchemist at block 53,552,996.
test("Base: a redemption before the change block pays 10 bps", () => {
  assert.equal(protocolFeeAt(8453, "base-alusdb", 52_492_070)?.bps, 10);
  assert.equal(protocolFeeAt(8453, "base-alusdb", 53_030_294)?.bps, 10);
  assert.equal(protocolFeeAt(8453, "base-alusdb", BASE_FEE_CHANGE_BLOCK - 1)?.bps, 10);
});

test("Base: at the change block and after, the fee is 0", () => {
  assert.equal(BASE_FEE_CHANGE_BLOCK, 53_552_996);
  assert.equal(protocolFeeAt(8453, "base-alusdb", BASE_FEE_CHANGE_BLOCK)?.bps, 0);
  assert.equal(protocolFeeAt(8453, "base-alusdb", 56_535_333)?.bps, 0);
  assert.equal(protocolFeeNow(8453, "base-alusdb")?.bps, 0);
});

test("Ethereum stays 25 bps; an unknown line has no fee", () => {
  assert.equal(protocolFeeAt(1, "eth-alusd", 25_754_203)?.bps, 25);
  assert.equal(protocolFeeNow(1, "eth-aleth")?.bps, 25);
  assert.equal(protocolFeeAt(8453, "eth-alusd", 1), null);
});

// eth-alusd 103: 2,229.465925612387298562 mixUSDC paid; convertToAssets at block
// 25,754,203 = 2,261,350,288 (USDC, 6 dp).
const PAID = "2229465925612387298562";
const USDC = (assetsRaw) => ({ assetsRaw, symbol: "USDC", decimals: 6 });

test("a claim's worth: with the read, the value at the claim's block in every digit", () => {
  assert.deepEqual(claimWorth(PAID, USDC("2261350288")), {
    unread: false,
    amount: 2261.350288,
    exact: "2261.350288",
    symbol: "USDC",
  });
  assert.equal(claimWorth(PAID, USDC("2500000")).exact, "2.5");
  assert.equal(claimWorth(PAID, USDC("50")).exact, "0.00005");
});

test("a claim's worth: a failed read is unread and never a zero; a claim that paid nothing has none", () => {
  assert.deepEqual(claimWorth(PAID, null), { unread: true });
  assert.equal(claimWorth("0", null), null);
  assert.equal(claimWorth(null, null), null);
});

const deposit = (referenceBlock, status = "outstanding") => ({
  status,
  staked: { raw: "36694071707400000003669" },
  maturity: { startBlock: 25_632_625, maturationBlock: 27_605_425, referenceBlock },
});

test("vested before a claim: the rule position 103's claim was paid by, at its block", () => {
  const v = transmuterVested(deposit(25_754_203));
  assert.equal(v.vestedRaw, "2261350288950870438183");
  assert.equal(BigInt(v.vestedRaw) + BigInt(v.unvestedRaw), BigInt("36694071707400000003669"));
});

test("vested before a claim: all of it from maturity on, none before the start, null where not known", () => {
  assert.equal(transmuterVested(deposit(27_605_425)).unvestedRaw, "0");
  assert.equal(transmuterVested(deposit(28_000_000)).vestedRaw, "36694071707400000003669");
  assert.equal(transmuterVested(deposit(25_000_000)).vestedRaw, "0");
  assert.equal(transmuterVested(deposit(null)), null);
  assert.equal(transmuterVested(deposit(25_754_203, "claimed")), null);
});

// Base position 14's redemptions either side of block 53,552,996: one at 10 bps
// (block 53,030,294) and one at 0 (block 56,535,333). Figures shaped like the
// card's; 18-decimal raws.
const stated = (atBlock, bps, netRaw, feeSharesRaw, feeValueRaw) => ({
  status: "stated",
  fromBlock: atBlock - 100,
  atBlock,
  clearedRaw: "1000000000000000000000",
  takenRaw: "1000000000000000000000",
  sharePriceRaw: "1006405",
  underlyingDecimals: 6,
  takenValueRaw: "0",
  netRaw,
  fee: { bps, sharesRaw: feeSharesRaw, valueRaw: feeValueRaw, read: null },
  restRaw: (BigInt(netRaw) + BigInt(feeValueRaw)).toString(),
});

test("redemptions on both sides of the fee change keep the fee breakdown, at mixed rates", () => {
  const before = stated(53_030_294, 10, "-291000000000000000", "290000000000000000", "291000000000000000");
  const after = stated(56_535_333, 0, "-370000000000000", "0", "0");
  const t = sumRedemptionNets([before, after]);
  assert.equal(t.counted, 2);
  assert.equal(t.netRaw, (BigInt("-291000000000000000") + BigInt("-370000000000000")).toString());
  assert.equal(t.fee?.bps, null);
  assert.equal(t.fee?.sharesRaw, "290000000000000000");
  assert.equal(t.fee?.valueRaw, "291000000000000000");
  assert.equal(t.restRaw, "-370000000000000");
});

test("redemptions all at 0 bps carry a known fee of zero; an unknown fee drops the breakdown", () => {
  const zero = sumRedemptionNets([stated(56_535_333, 0, "-370000000000000", "0", "0")]);
  assert.equal(zero.fee?.bps, 0);
  assert.equal(zero.fee?.sharesRaw, "0");
  const unknown = sumRedemptionNets([{ ...stated(56_535_333, 0, "-1", "0", "0"), fee: null, restRaw: null }]);
  assert.equal(unknown.fee, null);
  assert.equal(unknown.netRaw, "-1");
});

test('a repay\'s logged fee of "0" (Base at 0 bps) states no fee; a positive one does', () => {
  assert.equal(feeCharged("0"), false);
  assert.equal(feeCharged(null), false);
  assert.equal(feeCharged(undefined), false);
  assert.equal(feeCharged("2500000000000000"), true);
});

test("an event sheet leaves out a logged fee of zero and keeps a present one it cannot read as zero", () => {
  assert.equal(feeListed("0"), false);
  assert.equal(feeListed(null), false);
  assert.equal(feeListed(undefined), false);
  assert.equal(feeListed("2500000000000000"), true);
  assert.equal(feeListed("0.5"), true);
});

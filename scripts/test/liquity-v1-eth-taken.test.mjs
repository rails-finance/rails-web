// A Liquity V1 full redemption's ETH taken is LUSD redeemed ÷ price on the decimal strings, floored to the wei as
// TroveManager._redeemCollateralFromTrove floors it; and the receipts' collateral, debt and redistribution operands
// print grouped (ui-jobs 1052), the forks' liquidation legs too; the ETH taken and the surplus add up to the
// collateral to the digit (ui-jobs 1051). Once the CollSurplusPool read lands, the ETH taken is the collateral less
// its credit, and the leg receipts carry the operands their formulas name (ui-jobs 1054). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { redemptionSplit } = await import("../../lib/liquity-v1/event-figures.ts");
const { decimalSub } = await import("../../lib/utils/format.ts");
const {
  collUsdAtBlockProv,
  ratioAtBlockProv,
  liqSeizedUsdProv,
  liqClearedFaceProv,
  redemptionLegProv,
  redemptionLegVals,
} = await import("../../lib/liquity-v1/event-provenance.ts");
const {
  redistProv,
  liqSeizedUsdProv: forkSeizedUsdProv,
  liqClearedFaceProv: forkClearedFaceProv,
} = await import("../../lib/basedollar/event-provenance.ts");

const redemption = (over) => ({
  eventType: "redemption",
  collAfter: "0",
  debtAfter: "0",
  priceAtBlock: { usd: 2500, source: "pricefeed-lastgoodprice" },
  ...over,
});

test("a dust full redemption's ETH taken is 0.0002 ÷ 2500, the inputs it prints beside", () => {
  const split = redemptionSplit(
    redemption({ collDelta: "-1", debtDelta: "-200.0002", collBefore: "1", debtBefore: "200.0002" }),
  );
  assert.equal(split.full, true);
  assert.equal(split.lusdRedeemedExact, "0.0002");
  assert.equal(split.ethToRedeemerExact, "0.00000008");
  assert.equal(split.ethToRedeemer, 8e-8);
});

test("a full redemption's ETH taken is the quotient floored at 18 decimals", () => {
  const split = redemptionSplit(
    redemption({
      collDelta: "-3.506172839506172839",
      debtDelta: "-5878.123456789012345678",
      collBefore: "3.506172839506172839",
      debtBefore: "5878.123456789012345678",
    }),
  );
  assert.equal(split.lusdRedeemedExact, "5678.123456789012345678");
  // 5678.123456789012345678 ÷ 2500 = 2.2712493827156049382712: the wei's floor drops the 2712.
  assert.equal(split.ethToRedeemerExact, "2.271249382715604938");
  // The ETH taken and the surplus add up to the collateral to the digit.
  assert.equal(split.ethSurplusExact, "1.234923456790567901");
  assert.equal(decimalSub(split.ethSurplusExact, `-${split.ethToRedeemerExact}`), "3.506172839506172839");
});

const FULL = {
  collDelta: "-3.506172839506172839",
  debtDelta: "-5878.123456789012345678",
  collBefore: "3.506172839506172839",
  debtBefore: "5878.123456789012345678",
};

test("with the surplus read landed, a full redemption's ETH taken is the collateral less the pool's credit", () => {
  // The pool credited what 5678.123456789012345678 LUSD left at an in-transaction $2,499.50; the row's price is the
  // block-end $2,500, over which the quotient is 2.271249382715604938.
  // The contract's floor at $2,499.50: ETHLot = LUSDLot × 10^18 ÷ price, in wei, and the pool credits the rest.
  const lot = (BigInt("5678123456789012345678") * BigInt(10) ** BigInt(18)) / BigInt("2499500000000000000000");
  assert.equal(lot, BigInt("2271703723460296997"));
  assert.equal(BigInt("3506172839506172839") - lot, BigInt("1234469116045875842"));
  const split = redemptionSplit(redemption(FULL), "1234469116045875842");
  assert.equal(split.ethFrom, "surplus");
  assert.equal(split.ethSurplusExact, "1.234469116045875842");
  assert.equal(split.ethToRedeemerExact, "2.271703723460296997");
  assert.equal(split.ethToRedeemer, 2.271703723460297);
  assert.equal(decimalSub(split.ethSurplusExact, `-${split.ethToRedeemerExact}`), "3.506172839506172839");
  // A credit above the collateral is no reading of this Trove: the quotient stands.
  const over = redemptionSplit(redemption(FULL), "9000000000000000000");
  assert.equal(over.ethFrom, "price");
  assert.equal(over.ethToRedeemerExact, "2.271249382715604938");
  // A partial redemption keeps the row's change whatever the caller passes.
  const partial = redemptionSplit(
    redemption({
      collDelta: "-0.4",
      debtDelta: "-1000",
      collBefore: "2",
      collAfter: "1.6",
      debtBefore: "3000",
      debtAfter: "2000",
    }),
    "1",
  );
  assert.equal(partial.ethToRedeemerExact, "0.4");
});

test("a redemption's leg receipts carry the operands their formulas name", () => {
  const coords = { txHash: "0x" + "ab".repeat(32), blockNumber: 1 };
  const labels = (p) => p.inputs.map((i) => i.label).filter((l) => !/^(block|tx)/.test(l));
  // Before the read: ETH taken is LUSD ÷ price; the surplus is collateral − ETH taken, with no price among its inputs.
  const ctx = redemption(FULL);
  const before = redemptionLegVals(ctx, redemptionSplit(ctx));
  const takenBy = redemptionLegProv(coords, "redeemer", before);
  assert.match(takenBy.summary, /^ETH taken from the Trove — /);
  assert.match(takenBy.summary, /less the redemption fee/);
  assert.equal(takenBy.formula, "LUSD redeemed ÷ price at block");
  assert.deepEqual(labels(takenBy), ["LUSD redeemed", "price at block"]);
  const leftBy = redemptionLegProv(coords, "surplus", before);
  assert.equal(leftBy.formula, "collateral − ETH taken");
  assert.deepEqual(labels(leftBy), ["collateral", "ETH taken"]);
  assert.equal(leftBy.inputs.find((i) => i.label === "ETH taken").value, "2.271249382715604938");
  // With the read: ETH taken is collateral − surplus credited; the surplus is the pool's credit.
  const after = redemptionLegVals(ctx, redemptionSplit(ctx, "1234469116045875842"));
  const takenRead = redemptionLegProv(coords, "redeemer", after);
  assert.equal(takenRead.formula, "collateral − surplus credited");
  assert.deepEqual(labels(takenRead), ["collateral", "surplus credited"]);
  assert.equal(takenRead.inputs.find((i) => i.label === "surplus credited").value, "1.234469116045875842");
  const leftRead = redemptionLegProv(coords, "surplus", after);
  assert.equal(leftRead.formula, undefined);
  assert.equal(leftRead.contract.name, "Liquity V1 CollSurplusPool");
});

test("a full redemption whose quotient passes the Trove's collateral takes the collateral", () => {
  const split = redemptionSplit(
    redemption({ collDelta: "-0.1", debtDelta: "-1200", collBefore: "0.1", debtBefore: "1200" }),
  );
  // 1000 ÷ 2500 = 0.4 ETH against 0.1 in the Trove.
  assert.equal(split.ethToRedeemerExact, "0.1");
  assert.equal(split.ethSurplus, 0);
});

test("a partial redemption's ETH taken stays the row's collateral change", () => {
  const split = redemptionSplit(
    redemption({
      collDelta: "-0.4",
      debtDelta: "-1000",
      collBefore: "2",
      collAfter: "1.6",
      debtBefore: "3000",
      debtAfter: "2000",
    }),
  );
  assert.equal(split.full, false);
  assert.equal(split.ethToRedeemerExact, "0.4");
});

const inputOf = (prov, label) => prov.inputs.find((i) => i.label === label)?.value;
const coords = { txHash: "0x" + "ab".repeat(32), blockNumber: 1 };

test("the collateral, debt and redistribution operands print grouped, values unchanged", () => {
  const coll = "12345.678901234567890123";
  const debt = "9876543.21";
  const before = collUsdAtBlockProv(coords, { coll, priceUsd: 2500, side: "before" });
  assert.equal(inputOf(before, "collateral"), "12,345.678901234567890123");
  const ratio = ratioAtBlockProv(coords, { coll, debt, priceUsd: 2500, side: "after" });
  assert.equal(inputOf(ratio, "collateral"), "12,345.678901234567890123");
  assert.equal(inputOf(ratio, "debt"), "9,876,543.21");
  const seized = liqSeizedUsdProv(coords, { amount: `${coll} ETH`, priceUsd: 2500, split: false });
  assert.equal(inputOf(seized, "collateral taken"), "12,345.678901234567890123 ETH");
  const cleared = liqClearedFaceProv(coords, { amount: `${debt} LUSD` });
  assert.equal(inputOf(cleared, "debt cleared"), "9,876,543.21 LUSD");
  // A fork's liquidation legs, as V1's.
  const forkSeized = forkSeizedUsdProv(coords, { amount: `${coll} WETH`, priceUsd: 2500 });
  assert.equal(inputOf(forkSeized, "collateral"), "12,345.678901234567890123 WETH");
  const forkCleared = forkClearedFaceProv(coords, { amount: `${debt} BD` });
  assert.equal(inputOf(forkCleared, "debt cleared"), "9,876,543.21 BD");
  const redist = redistProv(coords, { leg: "debt", amount: "1234.000000000000000001" });
  assert.equal(inputOf(redist, "_debtIncreaseFromRedist"), "1,234.000000000000000001");
  const redistColl = redistProv(coords, { leg: "coll", amount: "0.5" });
  assert.equal(inputOf(redistColl, "_collIncreaseFromRedist"), "0.5");
});

test("no Liquity V1 string says the redeemer took or was paid the ETH a redemption takes from the Trove", () => {
  // The figure is the ETH lot before the redemption fee: the redeemer receives it less the fee.
  const BANNED = /redeemers? took|they took|paying the redeemer|paid (to )?the redeemer|to the redeemer/i;
  const root = new URL("../../", import.meta.url).pathname;
  const files = (dir, ext) =>
    readdirSync(join(root, dir), { recursive: true })
      .map(String)
      .filter((f) => ext.test(f))
      .map((f) => join(dir, f));
  const scanned = [
    ...files("content/liquity-v1", /\.ya?ml$/),
    ...files("lib/liquity-v1", /\.tsx?$/),
    ...files("components/protocol/liquity-v1", /\.tsx?$/),
  ];
  assert.ok(scanned.length > 10, `scanned ${scanned.length} files`);
  const hits = scanned.flatMap((f) =>
    readFileSync(join(root, f), "utf8")
      .split("\n")
      .flatMap((line, i) => (BANNED.test(line) ? [`${f}:${i + 1}: ${line.trim()}`] : [])),
  );
  assert.deepEqual(hits, []);
});

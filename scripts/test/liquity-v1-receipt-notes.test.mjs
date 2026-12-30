// A Liquity V1 receipt's words follow the case its figure is in, and its rows
// carry every amount its formula names, with a value (rails-ops ui-jobs 1242,
// 1320). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const P = await import(ROOT + "lib/liquity-v1/position-provenance.ts");
const E = await import(ROOT + "lib/liquity-v1/event-provenance.ts");
const {
  V1_TROVE_NOTES: V1,
  V1_EVENT_NOTES: V1E,
  V1_DEPOSIT_NOTES: V1D,
} = await import(ROOT + "lib/liquity-v1/receipt-notes.ts");
const { EVENT_NOTES } = await import(ROOT + "lib/liquity/event-notes.ts");
const SP = await import(ROOT + "lib/liquity-v1/sp-provenance.ts");
const { TROVE_NOTES } = await import(ROOT + "lib/liquity/receipt-notes.ts");
const { liquityV1HolderStrip } = await import(ROOT + "lib/liquity-v1/holder-strip.ts");
const { untracedInputs } = await import(ROOT + "lib/shared/prov-untraced.ts");

const TROVE = { coll: 10, debt: 9000, price: 2000 };
const surplus = { pool: "0xp", blockNumber: 9, claimableRaw: "1", claimed: null };

test("a note follows the case its figure is in", () => {
  const cases = [
    [P.icrProv({ ...TROVE, recoveryMode: false }), V1.ratio],
    [P.icrProv({ ...TROVE, recoveryMode: true }), V1.ratioInRecovery],
    [P.liquidationPriceProv({ debt: 1, coll: 1, recoveryMode: false }), V1.liquidationPrice],
    [P.liquidationPriceProv({ debt: 1, coll: 1, recoveryMode: true }), V1.liquidationPriceInRecovery],
    [P.borrowHeadroomProv("110%", { ...TROVE, recoveryMode: false }), V1.roomToBorrow],
    [P.borrowHeadroomProv("150%", { ...TROVE, recoveryMode: true }), V1.roomToBorrowInRecovery],
    [P.protocolPriceProv(null), V1.ethPrice],
    [P.protocolPriceProv(null, true), V1.ethPriceStored],
    [P.collateralUsdProv(10, 2000), TROVE_NOTES.collateralUsd],
    [P.collateralUsdProv(10, 2000, true), V1.collateralUsdStored],
    [P.entireCollateralProv(), TROVE_NOTES.collateral],
    [E.positionCollateralProv(), TROVE_NOTES.collateralLogged],
    [P.entireDebtProv(), V1.debt],
    [E.positionDebtProv(), V1.debtLogged],
    [E.surplusClaimableProv(surplus), V1.surplus],
    [E.surplusClaimableProv({ ...surplus, claimed: { block: 1, txHash: null } }), V1.surplusClaimed],
    [E.surplusUsdProv(1, 2000), V1.surplusUsd],
    [E.drawReceivedProv({}, { debtAdded: "2010", fee: "10", open: false }), V1E.received],
    [E.drawReceivedProv({}, { debtAdded: "2210", fee: "10", open: true }), V1E.receivedOnOpen],
    [E.lusdReceivedProv({}, "2000", { debtAdded: "2210", fee: "10", open: true }), V1E.receivedOnOpen],
    [E.reserveProv({}, "held"), V1E.reserveHeld],
    [E.reserveProv({}, "burned"), V1E.reserveBurned],
    [E.reserveProv({}, "redeemed"), V1E.reserveRedeemed],
    [E.reserveProv({}, "paid"), V1E.reservePaid],
    [E.redemptionNetProv({}, { debt: 1, eth: 1, priceUsd: 1, when: "redemption" }), EVENT_NOTES.redemptionNet],
    [E.redemptionNetProv({}, { debt: 1, eth: 1, priceUsd: 1, when: "today" }), EVENT_NOTES.redemptionNetNow],
    [E.redemptionNetProv({}, { debt: 1, eth: 1, priceUsd: 1, when: "today", stale: true }), V1E.redemptionNetStored],
    [E.liqPremiumProv({}, { seizedUsd: "$108", clearedUsd: "$100", aboveMinimum: false }), V1E.overDebt],
    // Recovery Mode: 130% of the debt in collateral, of which 110% is taken.
    [E.liqPremiumProv({}, { seizedUsd: "$130", clearedUsd: "$100", aboveMinimum: true }), V1E.overDebtCapped],
    ...["1", null].flatMap((surplus) => {
      const vals = { debt: 1, priceUsd: 1, coll: "2", taken: 1, surplus };
      return [
        [E.redemptionLegProv({}, "redeemer", vals), V1E.redemptionTaken],
        [E.redemptionLegProv({}, "surplus", vals), V1E.leftAfterRedemption],
      ];
    }),
    [E.sheetRatioChangeProv({ after: "2", before: "1" }), EVENT_NOTES.changeAtPrice],
    [E.liquityV1EthUsdCell("move", 1, 2000, 9).info, EVENT_NOTES.collateralMovedUsd],
    [E.liquityV1EthUsdCell("after", 1, 2000, 9).info, EVENT_NOTES.collateralUsd],
    [E.sheetMoveUsdProv({}, { amount: "1 ETH", priceUsd: 2000 }), EVENT_NOTES.collateralMovedUsd],
    [E.liquityV1EthUsdCell("move", 1, null, 9).info, undefined],
    [P.systemPriceProv(true), V1.ethPriceStored],
    [SP.spFeedProv(true), V1.ethPriceStored],
    [SP.spLiveProv("compounded"), V1D.now],
    [SP.spSumProv("recorded"), V1D.recorded],
    [E.surplusUsdProv(1, 2000, true), V1.surplusUsdStored],
  ];
  for (const [info, words] of cases) assert.equal(info.words, words, info.summary);
});

test("a price that was not read is named the stored one", () => {
  const stored = P.protocolPriceProv(null, true);
  assert.match(stored.summary, /the last price a Liquity operation stored/);
  assert.match(stored.via, /lastGoodPrice/);
  assert.match(P.icrProv({ ...TROVE, stale: true, recoveryMode: false }).inputs[1].note, /lastGoodPrice/);
});

test("every amount a formula names has a row with its value", () => {
  const across = { after: "2", before: "1" };
  const receipts = [
    P.spCoverageProv({ deposits: 5, debt: 10 }),
    P.queueDebtTotalProv(80),
    P.queueBelowMinimumProv(80),
    P.debtInFrontProv(3),
    P.icrProv({ ...TROVE, recoveryMode: false }),
    P.liquidationPriceProv({ debt: 9000, coll: 10 }),
    P.borrowHeadroomProv("110%", { ...TROVE, recoveryMode: false }),
    ...["received", "repaid", "kept", "extra"].map((what) => P.ownerKeptProv(what, "2,000", "500")),
    E.surplusUsdProv(1, 2000),
    E.closeRepaidProv({}, "2,000"),
    E.redemptionDebtSplitProv("2,000"),
    E.drawReceivedProv({}, { debtAdded: "2010", fee: "10", open: true }),
    E.sheetRatioChangeProv(across),
    E.sheetLiqPriceChangeProv(across),
    E.sheetToMinimumChangeProv(across),
  ];
  for (const { formula, inputs, summary } of receipts) {
    assert.deepEqual(untracedInputs(formula, inputs), [], summary);
    for (const row of inputs) assert.ok(row.value, `${row.label} has no value: ${summary}`);
  }
});

test("a sum the page does not hold says so in its row", () => {
  const [added] = P.debtInFrontProv(null).inputs;
  assert.equal(added.value, "—");
  assert.match(added.note, /does not hold/);
});

test("a wallet's totals count the Troves added, and its deposit and stake are no sum", () => {
  const { legs } = liquityV1HolderStrip(
    { rows: [1, 2].map((epoch) => ({ wallet: "0xw", epoch, status: "open", collateral: 4, debt: 2000 })), total: 2 },
    { rows: [{ depositor: "0xw", status: "open", deposit_raw: "5000000000000000000" }], total: 1 },
    20,
    "0xw",
    { rows: [{ staker: "0xw", status: "open", stake_raw: "5000000000000000000" }], total: 1 },
  );
  const prov = Object.fromEntries(legs.map((l) => [l.id, l.prov]));
  for (const id of ["collateral", "debt"]) {
    assert.deepEqual(untracedInputs(prov[id].formula, prov[id].inputs), []);
    assert.equal(prov[id].inputs[0].value, "2");
  }
  for (const id of ["deposit", "stake"]) {
    assert.equal(prov[id].formula, undefined);
    assert.match(prov[id].rule, /after its last event/);
  }
});

// lib/polaris/peth-provenance.ts and components/protocol/polaris/
// polaris-peth-sheet.ts — the via lines of a Polaris pETH timeline row's
// receipts and of the card's ledger sums (ui-jobs 901): each names the log
// and field, or the calls at the row's block, its figure comes from, after the
// custody segment the receipt drops. The receipts import through `@/`, so they
// run in tsx (polaris-peth-row-vias.render.mjs).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const { via, blocks, swept, sheetVias } = JSON.parse(
  execFileSync(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/polaris-peth-row-vias.render.mjs",
    ],
    { cwd: REPO, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  ),
);

const LEAD = "GET /api/polaris/peth/<address>";
// What the receipt shows: the via less its first " · " segment
// (components/shared/provenance.tsx).
const shown = (v) => v.split(" · ").slice(1).join(" · ");

const ETH_IN = "BcTokensBought.reserveIn, MultiSwap.amountIn and BuyFpToken.reserveAmount";
const ETH_OUT = "BcTokensSold.reserveOut, MultiSwap.amountOut and Redeem.reserveAmount";
const FEES = "BcTokensBought.feeAmount and BcTokensSold.feeAmount";
const WANT = {
  sumEthIn: ETH_IN,
  sumEthOut: ETH_OUT,
  sumCurveFees: FEES,
  sumEthInUnchecked: ETH_IN,
  lineTransfer: "Transfer log #307 · value",
  lineZapStored: "Transfer log #145 · value",
  lineEthLegPaid: "MultiSwap · amountIn",
  lineEthLegReceived: "MultiSwap · amountOut",
  lineSwapLegReceived: "MultiSwap · amountOut",
  lineFallbackIn: "MultiSwap · amountOut",
  lineFallbackOut: "MultiSwap · amountIn",
  lineNoIndexNotZap: "Transfer · value",
  lineLiquidated: "Liquidation log #41 · _collLiquidated",
  liquidation: "Liquidation log #41 · _collLiquidated",
  ethInCurve: "BcTokensBought · reserveIn",
  feeCurveBuy: "BcTokensBought · feeAmount",
  ethOutCurve: "BcTokensSold · reserveOut",
  feeCurveSell: "BcTokensSold · feeAmount",
  ethInZap: "MultiSwap · amountIn",
  feeZap: FEES,
  ethInFpBuy: "BuyFpToken · reserveAmount",
  ethOutFpRedeem: "Redeem · reserveAmount",
  ethInCurveAndZap: "BcTokensBought.reserveIn and MultiSwap.amountIn",
  ethInAllThree: ETH_IN,
  ethOutNone: ETH_OUT,
  ethInShape2Uncounted: "BcTokensBought · reserveIn",
  ethInShape2Counted: "MultiSwap · amountIn",
  priceCurveBuy: "BcTokensBought · reserveIn, bcTokenOut and feeAmount",
  priceCurveSell: "BcTokensSold · reserveOut, bcTokenIn and feeAmount",
  priceZap: "MultiSwap · amountIn and amountOut",
  valuedUsdpMint: `Minted.stablesOut, Minted.feeAmount and previewReservePriceInDebt() @ block ${blocks.psmMint}`,
  valuedGoldpMint: `Minted.stablesOut, Minted.feeAmount, XAU/USD previewExternalPrice() and ETH/USD previewExternalPrice() @ block ${blocks.psmMint}`,
  valuedPolar: `Transfer.value and floorPrice() @ block ${blocks.polar}`,
  valuedArrivalSpot: `Transfer.value and currentPrice() @ block ${blocks.arrival}`,
  valuedArrivalFloor: `Transfer.value and floorPrice() @ block ${blocks.arrival}`,
};

test("every row and ledger receipt's via: the custody lead, then the figure's log and field or calls at its block", () => {
  assert.deepEqual(Object.keys(via).sort(), Object.keys(WANT).sort());
  for (const [k, v] of Object.entries(via)) {
    assert.equal(v, `${LEAD} · ${WANT[k]}`, k);
    assert.equal(shown(v), WANT[k], k);
  }
});

test("the sheet's balances and figures to date name their logs", () => {
  assert.deepEqual(sheetVias, {
    before: `${LEAD} · Transfer · value`,
    after: `${LEAD} · Transfer · value`,
    toDateEthIn: `${LEAD} · ${ETH_IN}`,
    toDateEthOut: `${LEAD} · ${ETH_OUT}`,
    toDateFees: `${LEAD} · ${FEES}`,
    changeEthIn: `${LEAD} · MultiSwap · amountIn`,
    changeFees: `${LEAD} · ${FEES}`,
  });
});

test("every via a row's cells, spine and sheet carry keeps the lead and names no table, tool or response field", () => {
  assert.ok(swept.length > 40, `swept ${swept.length} vias`);
  const all = [...Object.values(via), ...Object.values(sheetVias), ...swept.map((s) => s.via)];
  for (const v of all) {
    assert.ok(v.startsWith(`${LEAD} · `), v);
    assert.doesNotMatch(shown(v), /polaris_|Multicall3|stored ledger|\bbalances\b|to_date|GET \/api/, v);
  }
});

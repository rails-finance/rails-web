// Run by scripts/test/liquity-family-first-view.test.mjs through tsx: the
// Liquity family's position overview (Ebisu, Asymmetry, Base Dollar and
// Liquity V1) drawn to static markup in each state, open with and without
// the live read, closed, liquidated and fully redeemed. The rows take the
// listing summary's shape (`viewFromSummary`) and the fork live read's
// (`LiquityForkTroveChainResponse`); the Ebisu Trove is the real LBTC Trove
// of scripts/test/liquity-fork-act-coll.render.mjs, its collateral the
// 0.05988588 LBTC its redemption row left. Prints each state's text.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
// The strings files (content/<protocol>/*.yaml), parsed as the app's loader
// parses them (scripts/yaml-loader.cjs).
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { LiquityForkFirstView } = await import("@/components/protocol/liquity-fork/liquity-fork-first-view");
const { LiquityV1FirstView } = await import("@/components/protocol/liquity-v1/liquity-v1-first-view");
const { viewFromForkSummary, liveFromForkChain } = await import(
  "@/components/protocol/liquity-family/liquity-position-card"
);
const { liquityForkPanelColumns } = await import("@/components/protocol/liquity-fork/liquity-fork-risk-slot");
const h = React.createElement;

const TROVE = "21781166688714527500296530723073532367309289490170189364186000463222194334739";
const T0 = 1_769_000_000;

function summary(o) {
  return {
    id: TROVE,
    status: "open",
    collateralType: "LBTC",
    collateral: 0.05988588,
    debt: 3200,
    peakCollateral: 0.08,
    peakDebt: 4100,
    interestRate: 5,
    isBatched: false,
    lastActivityAt: T0 + 86400 * 40,
    txCount: 6,
    liquidationCount: 0,
    redemptionCount: 1,
    owner: "0x0000000000000000000000000000000000000001",
    lastOwner: "0x0000000000000000000000000000000000000001",
    ownerEns: null,
    priceUsd: 98000,
    priceStale: false,
    collateralUsd: 0.05988588 * 98000,
    collateralRatio: (0.05988588 * 98000) / 3200,
    ...o,
  };
}

function chain(protocol, symbol, dec, o = {}) {
  return {
    protocol,
    branch: symbol.toLowerCase(),
    symbol,
    troveId: TROVE,
    blockNumber: 24_400_000,
    status: "active",
    entireDebtRaw: "3201000000000000000000",
    entireDebt: 3201,
    entireCollRaw: (5988588n * 10n ** BigInt(dec - 8)).toString(),
    entireColl: 0.05988588,
    collDecimals: dec,
    accruedInterest: 1,
    accruedBatchManagementFee: 0,
    redistDebtGain: 0,
    redistCollGain: 0,
    recordedDebt: 3200,
    annualInterestRatePct: 5,
    annualInterestRateRaw: "50000000000000000",
    priceUsd: 98000,
    priceStale: false,
    oracleDown: false,
    icr: (0.05988588 * 98000) / 3201,
    mcr: 1.1,
    ccr: 1.5,
    scr: 1.1,
    liqPriceUsd: (3201 * 1.1) / 0.05988588,
    branchDebt: null,
    branchColl: null,
    branchTcr: null,
    inSortedList: true,
    redeemedFirst: false,
    debtInFront: 120000,
    trovesAhead: 14,
    chainStale: false,
    ...o,
  };
}

const assets = [{ symbol: "BTC", price: 98000 }];
const text = (el) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const markup = (el) => renderToStaticMarkup(el);

function fork(protocol, s, live) {
  const v = viewFromForkSummary(protocol, summary(s));
  const c = live ? chain(protocol, v.collateralType, live) : null;
  const el = h(LiquityForkFirstView, {
    protocol,
    v,
    live: c ? liveFromForkChain(c) : null,
    panel: c ? liquityForkPanelColumns(c) : undefined,
    priceAssets: assets,
    readBlock: c?.blockNumber ?? null,
    menu: null,
  });
  return { text: text(el), html: markup(el) };
}

function v1(o, endedBy) {
  const v = {
    wallet: "0x0000000000000000000000000000000000000002",
    status: "open",
    collateral: 12.5,
    debt: 9000,
    peakCollateral: 14,
    peakDebt: 11000,
    liquidationCount: 0,
    redemptionCount: 0,
    txCount: 4,
    lastActivityAt: T0,
    ...o,
  };
  const el = h(LiquityV1FirstView, {
    v,
    priceUsd: 3000,
    endedBy,
    priceAssets: [{ symbol: "ETH", price: 3000 }],
    readBlock: null,
    menu: null,
  });
  return { text: text(el), html: markup(el) };
}

process.stdout.write(
  JSON.stringify({
    // Asymmetry's tBTC branch at 18 decimals, read live.
    asymmetryLive: fork("asymmetry", { collateralType: "tBTC" }, 18),
    // Every Ebisu branch is shut down (lib/ebisu/asset-catalog.ts).
    ebisuShut: fork("ebisu", {}, 8),
    basedollarUnread: fork(
      "basedollar",
      { collateralType: "WETH", collateral: 2.5, priceUsd: 3000, collateralUsd: 7500, collateralRatio: 7500 / 3200 },
      0,
    ),
    basedollarClosed: fork(
      "basedollar",
      { status: "closed", collateral: 0, debt: 0, collateralType: "WETH", lastActivityAt: T0 },
      0,
    ),
    ebisuLiquidated: fork("ebisu", { status: "liquidated", collateral: 0, debt: 0, liquidationCount: 1 }, 0),
    v1Open: v1({}),
    v1Redeemed: v1({ status: "closed", collateral: 0, debt: 0, redemptionCount: 3 }, "redemption"),
  }),
);

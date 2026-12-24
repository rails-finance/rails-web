// Run by scripts/test/llamalend-not-read.test.mjs through tsx: LlamaLend's
// listing and a market's page, drawn with each figure read, zero and not read.
// Prints JSON.
import * as React from "react";
import Module, { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { LlamalendMarketPage, LlamalendRosterPage } = await import("@/lib/llamalend/product");

const addr = (kind, i) => `0x${kind}${String(i).padStart(39, "0")}`;
const CRVUSD = "0xf939e0a03fb07f59a73314e73794be0e57ac1b4e";

/** A lend market (i < 3) or a mint market, figures `over` replaces. */
const row = (i, over = {}) => ({
  controller: addr("a", i),
  amm: addr("b", i),
  version: "v1",
  factory: i < 3 ? "oneway" : "crvusd",
  index: i,
  collateralToken: addr("c", i),
  collateralSymbol: `COL${i}`,
  collateralDecimals: 18,
  borrowedToken: CRVUSD,
  borrowedSymbol: "crvUSD",
  borrowedDecimals: 18,
  borrowedIsCrvusd: true,
  A: 100,
  totalDebt: 500,
  totalDebtRaw: "500",
  nLoans: 7,
  loanDiscount: 0.09,
  liquidationDiscount: 0.06,
  monetaryPolicy: addr("d", i),
  borrowAprPct: 5,
  minRateRaw: null,
  maxRateRaw: null,
  priceOracle: 2500,
  priceOracleRaw: "2500",
  basePriceRaw: "3000",
  utilisation: 0.5,
  utilisationBasis: i < 3 ? "lender deposits" : "crvUSD debt ceiling",
  totalDebtUsd: 500,
  available: 500,
  debtCeiling: i < 3 ? null : 1000,
  ...over,
});
const UNREAD = {
  totalDebt: null,
  totalDebtRaw: null,
  totalDebtUsd: null,
  nLoans: null,
  loanDiscount: null,
  liquidationDiscount: null,
  monetaryPolicy: null,
  borrowAprPct: null,
  priceOracle: null,
  priceOracleRaw: null,
  basePriceRaw: null,
  utilisation: null,
  utilisationBasis: null,
  available: null,
  debtCeiling: null,
};
const ZERO = { totalDebt: 0, totalDebtUsd: 0, nLoans: 0, loanDiscount: 0, liquidationDiscount: 0, utilisation: 0 };

const text = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const roster = (markets, summary) => {
  const html = renderToStaticMarkup(
    React.createElement(LlamalendRosterPage, {
      data: {
        blockNumber: 24_000_000,
        markets,
        summary: { total: markets.length, v1Lend: 2, v1Mint: 1, v2: 0, nonCrvusdBorrow: 0, ...summary },
        chainStale: false,
      },
    }),
  );
  return {
    text: text(html),
    // Each market's place in the table, one table a screen width: the first is enough.
    order: [...new Set([...html.matchAll(/data-llamalend-market="(0x[0-9a-f]+)"/g)].map((m) => Number(m[1].slice(3))))],
    rows: Object.fromEntries(
      [...html.matchAll(/<tr[^>]*data-llamalend-market="(0x[0-9a-f]+)".*?<\/tr>/gs)].map((m) => [
        Number(m[1].slice(3)),
        text(m[0]),
      ]),
    ),
  };
};
const page = (m, over = {}) => {
  const html = renderToStaticMarkup(
    React.createElement(LlamalendMarketPage, {
      pair: "LlamaLend market",
      data: {
        blockNumber: 24_000_000,
        market: m,
        vault: null,
        lendAprPct: 3,
        chargedAprPct: 5,
        policySharers: 1,
        ...over,
      },
    }),
  );
  return { text: text(html), notRead: (html.match(/data-not-read=""/g) ?? []).length };
};

// The semi-log policy whose 50% rate is sqrt(min × max).
const perSecond = (pct) => String(Math.round((pct / 100 / 31_536_000) * 1e18));
const semilog = { minRateRaw: perSecond(1), maxRateRaw: perSecond(25), borrowAprPct: 5 };

const { llamalendRowSheet } = await import("@/components/protocol/llamalend/llamalend-sheet");
/** A repayment's sheet with its position read missed: `over` replaces what its
 *  logs state. */
const rowSheet = (over) => {
  const s = llamalendRowSheet({
    ctx: {
      eventType: "repay",
      collateralSymbol: "WETH",
      borrowedSymbol: "crvUSD",
      borrowedIsCrvusd: true,
      debtDelta: "-3000",
      collateralDelta: "0",
      ...over,
    },
    coords: { txHash: "0x1", blockNumber: 1 },
  });
  return s
    ? s.sides.map((x) => ({
        rows: x.rows.map((r) => r.amount?.text),
        none: x.total?.none ?? null,
        amount: x.totalAmount?.text ?? null,
        tip: x.totalTip,
      }))
    : null;
};
const rowSheets = {
  noBalance: rowSheet({}),
  logged: rowSheet({ collateralAfter: "2", debtAfter: "500" }),
  nothing: rowSheet({ debtDelta: "0" }),
};
process.stdout.write(
  JSON.stringify({
    read: roster([row(0), row(1), row(3)], { live: 3, totalLoans: 21, totalDebtCrvusd: 1500 }),
    unread: roster([row(0, UNREAD), row(1, ZERO), row(2), row(3, UNREAD)], {
      live: null,
      totalLoans: null,
      totalDebtCrvusd: null,
    }),
    zero: roster([row(0, ZERO)], { live: 0, totalLoans: 0, totalDebtCrvusd: 0 }),
    lendRead: page(row(0)),
    lendUnread: page(row(0, UNREAD), { lendAprPct: null, chargedAprPct: null, policySharers: null }),
    lendZero: page(row(0, ZERO), { lendAprPct: 0 }),
    lendEmpty: page(row(0, { ...ZERO, utilisation: null, available: 0 })),
    mintUnread: page(row(3, UNREAD), { lendAprPct: null, chargedAprPct: null, policySharers: null }),
    curve: page(row(0, semilog)),
    rowSheets,
    curveUnread: page(row(0, semilog), { lendAprPct: null }),
  }),
);

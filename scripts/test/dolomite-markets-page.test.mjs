// Dolomite's markets page (lib/dolomite/product.tsx) drawn from the reader's
// answer (lib/sources/chain/dolomite-markets.ts), with a stub in place of the
// chain client and of rails-server's token names. Three markets: a base one,
// WLFI with its 27.5% margin premium, and one priced on WLFI's feed.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import "tsx";
import "../verify/lib/server-only-hook.mjs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx compiles to React.createElement under tsx.
globalThis.React = React;
process.env.RAILS_API_URL = "http://rails.invalid";

const WAD = 10n ** 18n;
const BLOCK = 25_500_000;
const token = (n) => `0x${String(n).repeat(40)}`;
const MARKETS = [
  { symbol: "WETH", price: 3000n * WAD, premium: 0n, closing: false },
  { symbol: "WLFI", price: WAD / 5n, premium: 275n * 10n ** 15n, closing: false },
  { symbol: "WLFIcx", price: WAD / 5n, premium: 275n * 10n ** 15n, closing: true },
];

globalThis.fetch = async (url) => {
  assert.equal(String(url), "http://rails.invalid/api/reference/erc20", "no other request leaves the page's read");
  const tokens = Object.fromEntries(
    MARKETS.map((m, i) => [token(i + 1), { symbol: m.symbol, name: m.symbol, decimals: 18 }]),
  );
  return Response.json({ tokens, missing: [] });
};

function answer({ functionName, args }) {
  const m = args && MARKETS[Number(args[0])];
  switch (functionName) {
    case "getNumMarkets":
      return BigInt(MARKETS.length);
    case "getMarginRatio":
      return { value: 176470588235294117n };
    case "getLiquidationSpread":
      return { value: WAD / 20n };
    case "getEarningsRate":
      return { value: (WAD * 4n) / 5n };
    case "getDefaultAccountRiskOverrideSetter":
      return token(9);
    case "getMarketTokenAddress":
      return token(Number(args[0]) + 1);
    case "getMarketPrice":
      return { value: m.price };
    case "getMarketMarginPremium":
      return { value: m.premium };
    case "getMarketSpreadPremium":
      return { value: 0n };
    case "getMarketTotalPar":
      return { borrow: 10n * WAD, supply: 100n * WAD };
    case "getMarketCurrentIndex":
      return { borrow: WAD, supply: WAD, lastUpdate: 1 };
    case "getMarketInterestRate":
      return { value: 10n ** 9n };
    case "getMarketIsClosing":
      return m.closing;
  }
  throw new Error(`no answer for ${functionName}`);
}

// tsx loads the app's modules through require, so every one shares one copy.
const require = createRequire(import.meta.url);
const { overrideHeadReadsClient } = require("../../lib/sources/api/head-reads-client.ts");
const { loadDolomiteMarkets } = require("../../lib/sources/chain/dolomite-markets.ts");
const { DolomiteMarketsPage } = require("../../lib/dolomite/product.tsx");

overrideHeadReadsClient(() => ({
  getBlockNumber: async () => BigInt(BLOCK),
  multicall: async ({ contracts }) => contracts.map((c) => ({ status: "success", result: answer(c) })),
}));
const html = renderToStaticMarkup(React.createElement(DolomiteMarketsPage, { data: await loadDolomiteMarkets() }));
const row = (id) => {
  const at = html.indexOf(`data-dolomite-market="${id}"`);
  assert.ok(at > 0, `market ${id} has a row`);
  const end = html.indexOf("data-dolomite-market=", at + 1);
  return html.slice(at, end < 0 ? undefined : end);
};

test("a margin premium multiplies the minimum: WLFI's 27.5% makes 150.0%", () => {
  assert.match(row(0), /117\.6%/);
  assert.match(row(1), /150\.0%/);
  assert.ok(!html.includes("145.1"), "the premium added to the ratio");
});

test("the terms some accounts carry are stated, and their figure is left to the position page", () => {
  assert.match(html, /Some accounts carry special collateral terms/);
  assert.ok(!html.includes("111.11%"));
});

test('a market on another\'s price feed is tagged "priced as", the earlier one is not', () => {
  assert.match(row(2), /data-dolomite-priced-as="WLFI"[^>]*>priced as WLFI</);
  assert.ok(!row(1).includes("data-dolomite-priced-as"));
  assert.ok(!row(0).includes("data-dolomite-priced-as"));
});

test("the read stamp carries the block the figures were read at", () => {
  assert.match(html, new RegExp(`data-read-stamp=""[^>]*data-read-block="${BLOCK}"`));
});

test("a market closed to new borrowing says so", () => {
  assert.match(row(2), /data-dolomite-closing=""/);
  assert.ok(!row(1).includes("data-dolomite-closing"));
});

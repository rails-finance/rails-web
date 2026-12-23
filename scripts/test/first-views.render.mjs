// Run by scripts/test/first-views.test.mjs through tsx: the position
// overviews built on the shared first view from each family's card (1124),
// drawn to static markup in their states with live reads blocked. The views
// take the listing summary's shape (`SparkPositionView`) and the live read's
// (`SparkPositionChainResponse`). Prints each state's text and markup.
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
const { SparkFirstView } = await import("@/components/protocol/spark/spark-first-view");
const h = React.createElement;

const draw = (el) => {
  const html = renderToStaticMarkup(el);
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return { text, html };
};

const T0 = 1_769_000_000;
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const DAI = "0x6b175474e89094c44da98b954eedeac495271d0f";
const reserve = (symbol, address, decimals, amount) => ({
  symbol,
  address,
  decimals,
  amount,
  amountRaw: BigInt(Math.round(amount * 1e6)).toString() + "0".repeat(decimals - 6),
  balanceSource: "reduced",
});

function sparkView(o = {}) {
  return {
    wallet: "0x0000000000000000000000000000000000000003",
    status: "open",
    supplies: [reserve("WETH", WETH, 18, 10)],
    borrows: [reserve("DAI", DAI, 18, 12000)],
    peakSupplies: [reserve("WETH", WETH, 18, 12)],
    peakBorrows: [reserve("DAI", DAI, 18, 15000)],
    liquidationCount: 0,
    txCount: 5,
    lastActivityAt: T0,
    priceByAddress: { [WETH]: 3000, [DAI]: 1 },
    healthFactor: 2.06,
    chainHfStale: false,
    ...o,
  };
}

const sparkChain = {
  wallet: "0x0000000000000000000000000000000000000003",
  pool: "0xc13e21b648a5ee794902342038ff3adab66be987",
  blockNumber: 24_400_000,
  healthFactor: 2.06,
  avgLiquidationThreshold: 0.825,
  ltv: 0.8,
  totalCollateralUsd: 30000,
  totalDebtUsd: 12000,
  availableBorrowsUsd: 12000,
  supplyAssetCount: 1,
  debtAssetCount: 1,
  chainStale: false,
  reserves: [],
};

const spark = (v, chain, lives = null) =>
  draw(
    h(SparkFirstView, {
      v,
      chain,
      lives,
      priceAssets: [{ symbol: "WETH", price: 3000 }],
      menu: null,
    }),
  );

process.stdout.write(
  JSON.stringify({
    sparkLive: spark(sparkView(), sparkChain),
    // The Pool read is out: the health factor waits, the glance dims.
    sparkReading: spark(sparkView({ chainHfStale: true, hfRead: "reading", healthFactor: null }), null),
    // No debt: the debt side and the debt's figures drop out.
    sparkNoDebt: spark(sparkView({ borrows: [], healthFactor: null }), {
      ...sparkChain,
      totalDebtUsd: 0,
      healthFactor: null,
      debtAssetCount: 0,
    }),
    sparkClosed: spark(
      sparkView({ status: "closed", supplies: [], borrows: [], healthFactor: null, chainHfStale: true }),
      null,
      [
        { from: T0 - 86400 * 400, to: T0 - 86400 * 300 },
        { from: T0 - 86400 * 100, to: T0 },
      ],
    ),
  }),
);

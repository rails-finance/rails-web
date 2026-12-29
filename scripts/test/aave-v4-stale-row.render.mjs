// An Aave V4 listing row whose spoke read is missing or older than its last
// event, drawn as the card and as the table's row.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { createElement } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { renderToStaticMarkup } from "react-dom/server";
import "../verify/lib/server-only-hook.mjs";
const { AaveV4PositionListingCard } = await import("../../components/aave-v4/AaveV4PositionListingCard.tsx");
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { AAVE_V4_WALLET_TABLE } = await import("../../components/wallet/tables/aave-v4.ts");
const { AAVE_V4_POSITIONS_TABLE } = await import("../../components/protocol/aave-v4/positions-table.tsx");
const { AaveV4DeploymentProvider, BASE_AAVE_V4 } = await import("../../lib/aave-v4/deployment.tsx");
const { aaveV4Base, aaveV4Ethereum } = await import("../../lib/wallet/families/aave-v4.ts");
const { PositionsTable } = await import("../../components/shared/positions-table.tsx");

const reserve = (symbol, n, more) => ({
  symbol,
  address: `0x${String(n).repeat(40)}`,
  decimals: 6,
  supplyBalanceRaw: "0",
  debtBalanceRaw: "0",
  isCollateral: false,
  lt: 0.8,
  usdPrice: 1,
  priceSource: "chainlink",
  ...more,
});
const row = (stale, status = "open") => ({
  wallet: "0x0000000000000000000000000000000000000001",
  spoke: "0x0000000000000000000000000000000000000002",
  spokeName: "Main",
  healthFactor: 1.6,
  chainHfStale: stale,
  lastActivityAt: 1_800_000_000,
  txCount: 3,
  liquidationCount: 0,
  status,
  ensName: null,
  reserves: [
    reserve("USDC", 1, { supplyBalanceRaw: "2000000000", isCollateral: true }),
    reserve("USDT", 2, { debtBalanceRaw: "1000000000" }),
  ],
});
// The server's balances after the last event: 1,050 owed where the events add up to 1,000.
const dated = {
  ...row(true),
  reserves: row(true).reserves.map((r, i) => ({ ...r, reserveId: i })),
  balancesAtLastEvent: {
    blockNumber: 25_000_000,
    timestamp: 1_796_600_000,
    reserves: [
      { reserveId: 0, supplyBalanceRaw: "2100000000", debtBalanceRaw: "0" },
      { reserveId: 1, supplyBalanceRaw: "0", debtBalanceRaw: "1050000000" },
    ],
  },
};
// USDT owed with no price, beside a debt that has one.
const part = (stale, healthFactor, more = {}) => {
  const r = row(stale);
  return {
    ...r,
    healthFactor,
    reserves: [
      r.reserves[0],
      { ...r.reserves[1], usdPrice: null, priceSource: null, ...more },
      reserve("GHO", 3, { debtBalanceRaw: "100000000" }),
    ],
  };
};
const risk = async (r, lane = aaveV4Ethereum) => {
  const [p] = await lane.shape([{ card: r, status: "open", positionId: "p", href: "/x" }]);
  return { risk: p.riskFigure ?? null, buffer: p.buffer ?? null, liquidatable: p.liquidatable ?? null };
};
const router = { push() {}, replace() {}, prefetch() {}, refresh() {}, back() {}, forward() {} };
const draw = (node) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router }, node));
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const card = (r) => text(draw(createElement(AaveV4PositionListingCard, { row: r })));
// Base's server sends its figure over the priced assets alone, on a fresh row too.
const baseHtml = (r) =>
  draw(
    createElement(
      AaveV4DeploymentProvider,
      { value: BASE_AAVE_V4 },
      createElement(AaveV4PositionListingCard, { row: r }),
    ),
  );
const freshNoCollPrice = {
  ...row(false),
  healthFactor: 0.4,
  reserves: [
    ...row(false).reserves,
    reserve("ODD", 4, { supplyBalanceRaw: "5000000", isCollateral: true, usdPrice: null }),
  ],
};
const table = (r) =>
  text(
    draw(
      createElement(PositionsTable, {
        rows: [r],
        parts: AAVE_V4_POSITIONS_TABLE,
        hrefFor: () => "/x",
        keyFor: () => "k",
      }),
    ),
  );
console.log(
  JSON.stringify({
    card: {
      stale: card(row(true)),
      read: card(row(false)),
      dated: card(dated),
      wallet: card({ ...row(true), healthFactor: null }),
      walletDated: card({
        ...dated,
        healthFactor: null,
        reserves: dated.reserves.map((r) => ({ ...r, reserveId: String(r.reserveId) })),
      }),
    },
    unpriced: {
      figure: card(part(true, 0.9)),
      empty: card(part(true, null)),
      chain: card(part(false, 1.4)),
      collateral: card({
        ...row(true),
        reserves: [{ ...row(true).reserves[0], usdPrice: null }, row(true).reserves[1]],
      }),
      // A supply that backs nothing leaves the figure whole.
      idle: card({
        ...row(true),
        reserves: [...row(true).reserves, reserve("ODD", 4, { supplyBalanceRaw: "5", usdPrice: null })],
      }),
      chainEmpty: card({ ...row(false), healthFactor: null }),
    },
    base: {
      debt: text(baseHtml(part(false, 16))),
      collateral: text(baseHtml(freshNoCollPrice)),
      priced: text(baseHtml(row(false))),
    },
    walletRisk: {
      baseDebt: await risk(part(false, 16), aaveV4Base),
      baseCollateral: await risk(freshNoCollPrice, aaveV4Base),
      basePriced: await risk(row(false), aaveV4Base),
      figure: await risk(part(true, 0.9)),
      chain: await risk(part(false, 1.4)),
      dated: await risk({ ...dated, healthFactor: null }),
      unread: await risk({ ...row(true), healthFactor: null }),
      debtFree: await risk({ ...row(false), healthFactor: null, reserves: [row(false).reserves[0]] }),
    },
    walletTable: Object.fromEntries(
      ["ethereum", "base"].map((lane) => [
        lane,
        AAVE_V4_WALLET_TABLE.parts.sides.map((s) =>
          s.leavesOut({ card: { kind: "aave-v4", lane, row: { ...row(true), chainBlock: 38_000_000 } } }),
        ),
      ]),
    ),
    table: { stale: table(row(true)), read: table(row(false)), ended: table(row(true, "closed")), dated: table(dated) },
  }),
);

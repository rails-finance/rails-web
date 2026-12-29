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
const router = { push() {}, replace() {}, prefetch() {}, refresh() {}, back() {}, forward() {} };
const draw = (node) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router }, node));
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const card = (r) => text(draw(createElement(AaveV4PositionListingCard, { row: r })));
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

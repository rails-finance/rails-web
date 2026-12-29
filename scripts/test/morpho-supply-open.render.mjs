// Run by scripts/test/morpho-supply-open.test.mjs through tsx: Morpho Blue's
// listing rows built as the listing builds them, drawn by the position card, by
// the listing's table and by the share image's model. The token route is stubbed. Prints one JSON line.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
// The row builder is a server module; the marker package throws outside one.
const load = Module._load;
Module._load = (id, ...rest) => (id === "server-only" ? {} : load(id, ...rest));
process.env.RAILS_API_URL = "http://box.test";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const WSTETH = "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0";
globalThis.fetch = async (input) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.pathname !== "/api/reference/erc20") throw new Error(`unexpected fetch ${url}`);
  const tokens = {
    [USDC]: { symbol: "USDC", decimals: 6, name: "USD Coin" },
    [WSTETH]: { symbol: "wstETH", decimals: 18, name: "Wrapped liquid staked Ether 2.0" },
  };
  return new Response(JSON.stringify({ tokens, missing: [] }), { status: 200 });
};

const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
const { buildMorphoPositionRows } = await import("@/lib/sources/api/morpho-positions");
const { MorphoPositionCard, viewFromSummary } = await import("@/components/protocol/morpho/morpho-position-card");
const { morphoShareCardModel } = await import("@/lib/morpho/share-card");
const { PositionsTable } = await import("@/components/shared/positions-table");
const { MORPHO_POSITIONS_TABLE } = await import("@/components/protocol/morpho/positions-table");
const { morphoSupplyHeldProv } = await import("@/lib/morpho/event-provenance");

const MARKET = "b323495f7e4148be5643a4ea4a8221eef163e4bccfdedc2a6f4696baacbc86cc";
const W = "0x1111111111111111111111111111111111111111";
const base = {
  market: MARKET,
  borrower: W,
  coll_raw: "0",
  borr_raw: "0",
  bsh_raw: "0",
  status: "open",
  liquidated: true,
  market_params: `(Address(${USDC}), Address(${WSTETH}), Address(0x48f7e36eb6b826b2df4b2e630b62cd25e89e40e2), Address(0x870ac11d48b15db9a138cf899d20f13f79ba00bc), Uint(860000000000000000, 256))`,
  event_count: "3",
  first_block: "20000000",
  last_block: "21000000",
  last_ts: "1730000000",
  last_tx_hash: null,
  total_borrow_assets: "5",
  total_borrow_shares: "5",
  state_block: "26400000",
  state_read_at: "2026-12-20T10:00:00.000Z",
  state_stale: true,
  peak_coll_raw: "2000000000000000000",
  peak_borr_raw: "3900000000",
  tx_count: 3,
  bad_debt_raw: null,
};
// 2,000 USDC at two shares' worth: 1e15 shares of 2e15 over totals of 4,000 USDC.
const held = {
  supply_shares_raw: "1000000000000000",
  total_supply_assets: "4000000000",
  total_supply_shares: "2000000000000000",
  supply_state_stale: false,
};
const CASES = {
  supplies: held,
  stale: { ...held, supply_state_stale: true },
  unpriced: { ...held, total_supply_assets: null, total_supply_shares: null, supply_state_stale: null },
  dust: { ...held, supply_shares_raw: "1000000", status: "closed", liquidated: false },
  oldPayload: {},
  unread: { ...held, status: null },
  collateralOnly: { ...held, coll_raw: "2000000000000000000" },
  debtOnly: { ...held, bsh_raw: "4000000000000", borr_raw: "3900000000" },
  noSymbol: { ...held, coll_raw: "2000000000000000000" },
  debtFresh: { coll_raw: "2000000000000000000", bsh_raw: "4000000000000", borr_raw: "3900000000", state_stale: false },
  debtNoTotals: {
    coll_raw: "2000000000000000000",
    bsh_raw: "4000000000000",
    borr_raw: "3900000000",
    total_borrow_assets: null,
    total_borrow_shares: null,
    state_block: null,
    state_read_at: null,
    state_stale: null,
  },
  borrowsToo: { ...held, coll_raw: "2000000000000000000", bsh_raw: "4000000000000", borr_raw: "3900000000" },
};
const { alone: _alone, ...WITHOUT_ALONE } = MORPHO_POSITIONS_TABLE;
const table = (row, parts) =>
  renderToStaticMarkup(
    React.createElement(
      AppRouterContext.Provider,
      { value: {} },
      React.createElement(PositionsTable, { rows: [row], parts, hrefFor: () => "/x", keyFor: (r) => r.positionId }),
    ),
  );
const cell = (html, col) => html.match(new RegExp(`<td[^>]*data-col="${col}"[^>]*>.*?</td>`))[0];
const words = (html) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const out = {};
for (const [name, over] of Object.entries(CASES)) {
  const [row] = await buildMorphoPositionRows([{ ...base, ...over }]);
  if (name === "noSymbol") row.collateralSymbol = null;
  const html = renderToStaticMarkup(
    React.createElement(
      AppRouterContext.Provider,
      { value: {} },
      React.createElement(MorphoPositionCard, { v: viewFromSummary(row) }),
    ),
  );
  const share = morphoShareCardModel(row, row.positionId);
  out[name] = {
    supply: row.supply ?? null,
    heads: [...html.matchAll(/data-card-head="([^"]+)"/g)].map((m) => m[1]),
    text: words(html),
    share: { status: share.status, stats: share.stats, asOf: share.asOf.toISOString() },
    table: (() => {
      const html = table(row, MORPHO_POSITIONS_TABLE);
      return {
        supplied: words(cell(html, "supplied")),
        suppliedValue: words(cell(html, "supplied-value")),
        debt: words(cell(html, "debt")),
        status: words(cell(html, "status")),
        debtOffPhone: cell(html, "debt").includes("data-dt-stack-hidden"),
        sameWithoutAlone: html === table(row, WITHOUT_ALONE),
      };
    })(),
    receipt: row.supply ? morphoSupplyHeldProv("USDC", row.supply) : null,
  };
}
console.log("OUT" + JSON.stringify(out));

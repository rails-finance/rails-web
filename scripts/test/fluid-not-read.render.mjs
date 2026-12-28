// The rows fluid-not-read.test.mjs reads. Run through tsx, because the
// components import through `@/`.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { buildFluidPositionRows } = await import("@/lib/sources/api/fluid-positions");
const { fluidHeldNow } = await import("@/lib/fluid/asset-catalog");
const { FLUID_POSITIONS_TABLE } = await import("@/components/protocol/fluid/positions-table");
const { fluidCardSlots, viewFromSummary } = await import("@/components/protocol/fluid/fluid-position-card");
const { settledNowProv } = await import("@/lib/fluid/event-provenance");
const { fluidShareCardModel } = await import("@/lib/fluid/share-card");
const { fluidPositionToMarkdown } = await import("@/lib/fluid/position-to-markdown");

const AT = Date.UTC(2026, 11, 1, 12) / 1000;
const raw = (o) => ({
  nft_id: "1",
  vault: "0x" + "b".repeat(40),
  vault_id: "1",
  vault_type: 10000,
  supply_symbol: "WETH",
  borrow_symbol: "USDC",
  supply_decimals: 0,
  borrow_decimals: 0,
  owner: "0x" + "a".repeat(40),
  col_net: "5",
  debt_net: "20",
  status: "open",
  was_liquidated: false,
  fully_liquidated: false,
  event_count: 2,
  liq_count: 0,
  last_liq_ts: null,
  first_block: "1",
  first_ts: String(AT - 86_400),
  last_block: "2",
  last_ts: String(AT),
  last_tx_hash: "0x1",
  peak_col: "5",
  peak_debt: "20",
  chain: null,
  ...o,
});
const drawn = (o) => {
  const [row] = buildFluidPositionRows([raw(o)]);
  const v = viewFromSummary(row);
  return {
    status: row.status,
    now: [fluidHeldNow(row, "supply"), fluidHeldNow(row, "borrow")],
    table: FLUID_POSITIONS_TABLE.sides.map((s) =>
      s.held(row).map(({ symbol, amount, note }) => ({ symbol, amount, note })),
    ),
    share: fluidShareCardModel(row, "1").stats.map((s) => s.value),
    markdown: fluidPositionToMarkdown({ view: v, chain: null, events: [], generatedAt: new Date(AT * 1000) }),
    card: fluidCardSlots({ v })
      .heads.map((h) => renderToStaticMarkup(h.value))
      .join(" ")
      .replace(/<[^>]+>/g, ""),
  };
};
process.stdout.write(
  JSON.stringify({
    unread: drawn({ unread: true }),
    never: drawn({}),
    read: drawn({ unread: false, chain: { nft_id: "1", supply: "5", borrow: "21", owner: null, updated_block: "2" } }),
    lastBlock: viewFromSummary(buildFluidPositionRows([raw({})])[0]).lastBlockNumber,
    receipts: [
      settledNowProv("borrow", "USDC", 25_000_000, true),
      settledNowProv("borrow", "USDC", 25_000_009),
      settledNowProv("borrow", "USDC", 2, true),
    ].map((p) => ({
      summary: p.summary,
      via: p.via,
      check: p.verify.text,
    })),
  }),
);

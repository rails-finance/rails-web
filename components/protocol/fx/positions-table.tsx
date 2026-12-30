// What f(x) hands the shared positions table. A row is one position in one
// pool, its amounts and LTV the pool's settled figures. The collateral is in
// the pool's rate-normalized unit, valued at the price the pool's last
// position event logged.

import type { FxPositionSummary } from "@/lib/sources/api/fx-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { fxEndedLiquidated } from "@/lib/fx/loans";
import { FX_TABLE_NOTES } from "@/lib/fx/receipt-notes";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { NO_LATER_EVENT, NO_LIQUIDATIONS, NO_REDEMPTIONS, POSITION_STATUS } from "@/lib/shared/positions-table-words";

const held = (symbol: string, amount: number | null): HeldAsset[] =>
  amount === 0 ? [] : [{ symbol, address: null, amount }];

export const FX_POSITIONS_TABLE: PositionsTableParts<FxPositionSummary> = {
  caption: "f(x) positions",
  phone: { tags: ["ID", "Pool"] },
  sorts: { supplied: "collateral", debt: "debt", measure: "debtRatio", "last-activity": "lastActivity" },
  owner: (r) => r.owner,
  tags: (r) => [r.positionId, r.poolSymbol],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      word: "collateral",
      note: FX_TABLE_NOTES.collateral,
      empty: "No collateral",
      held: (r) => held(r.normalizedSymbol, r.settled.colls),
      value: {
        of: (r) => (r.oracle.priceBlock == null ? null : r.settled.collUsd),
        title: (r) =>
          `At the pool oracle's price at block ${r.oracle.priceBlock?.toLocaleString("en-US")}, as Rails last read it.`,
        missing: "No stored price for this pool.",
      },
      peak: { off: "The index keeps no peak for an f(x) position.", standard: "S23" },
    },
    {
      label: CARD_VOCAB.debt,
      word: "debt",
      note: FX_TABLE_NOTES.debt,
      empty: "No debt",
      held: (r) => held("fxUSD", r.settled.debts),
      value: { none: "fxUSD is not pinned to a dollar, so the debt has no dollar value.", standard: "S42" },
      peak: { off: "The index keeps no peak for an f(x) position.", standard: "S23" },
    },
  ],
  measure: {
    label: "LTV",
    note: FX_TABLE_NOTES.ltv,
    of: (r) =>
      r.status !== "closed" && r.settled.debtRatio != null
        ? { text: `${(r.settled.debtRatio * 100).toFixed(1)}%` }
        : null,
  },
  status: (r) =>
    r.status === "open"
      ? POSITION_STATUS.open
      : r.status === "unknown"
        ? POSITION_STATUS.unsettled
        : fxEndedLiquidated(r)
          ? POSITION_STATUS.liquidated
          : POSITION_STATUS.closed,
  transactions: {
    label: "Events",
    tip: NO_LIQUIDATIONS,
    of: (r) => r.activity.eventCount - r.liquidationCount,
  },
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: (r) => r.liquidationCount,
  lastActivity: (r) => r.activity.lastTs,
  changedSince: NO_LATER_EVENT,
};

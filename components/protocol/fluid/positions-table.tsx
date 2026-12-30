// What Fluid hands the shared positions table. A row is one position NFT. The
// amounts are the vault's settled figures where the index holds them, else the
// events' sum, or "—" where nothing was read since the last event; a smart side
// is a count of its DEX pool's shares.

import type { FluidPositionSummary } from "@/lib/sources/api/fluid-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { fluidHeldNow, fluidLegAddress, fluidUnscaled, pairLabel, poolShareLabel } from "@/lib/fluid/asset-catalog";
import { fluidNotReadSince } from "@/lib/fluid/live-view";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  NO_LATER_EVENT,
  NO_LIQUIDATIONS,
  NO_MEASURE,
  NO_REDEMPTIONS,
  POSITION_STATUS,
  transactionCount,
} from "@/lib/shared/positions-table-words";
import { FLUID_TABLE_NOTES } from "@/lib/fluid/receipt-notes";

const held = (symbol: string | null, pool: [string, string] | null, exact: string, note?: string): HeldAsset[] =>
  fluidUnscaled(exact) || Number(exact) > 0
    ? [
        {
          symbol: symbol ?? poolShareLabel(pool) ?? "DEX shares",
          address: fluidLegAddress(symbol) ?? null,
          amount: fluidUnscaled(exact) ? null : Number(exact),
          note,
        },
      ]
    : [];
const supply = (r: FluidPositionSummary, exact: string, note?: string) =>
  held(r.supplySymbol, r.supplyPoolPair, exact, note);
const borrow = (r: FluidPositionSummary, exact: string, note?: string) =>
  held(r.borrowSymbol, r.borrowPoolPair, exact, note);

export const FLUID_POSITIONS_TABLE: PositionsTableParts<FluidPositionSummary> = {
  caption: "Fluid positions",
  phone: { tags: ["ID", "Pair"] },
  // The amounts sort while the listing offers it: filtered to one token on that side.
  sorts: { supplied: "collateral", debt: "debt", "last-activity": "lastActivity" },
  owner: (r) => r.owner,
  tags: (r) => [r.nftId, pairLabel(r.supplySymbol, r.borrowSymbol, r.supplyPoolPair, r.borrowPoolPair)],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      note: FLUID_TABLE_NOTES.collateral,
      word: "collateral",
      empty: "No collateral",
      held: (r) => supply(r, fluidHeldNow(r, "supply"), fluidNotReadSince(r)),
      value: {
        none: "The index stores no price for a Fluid position.",
        standard: "S41",
      },
      peak: { label: CARD_VOCAB.peakCollateral, held: (r) => supply(r, r.peakCol) },
    },
    {
      label: CARD_VOCAB.debt,
      note: FLUID_TABLE_NOTES.debt,
      word: "debt",
      empty: "No debt",
      held: (r) => borrow(r, fluidHeldNow(r, "borrow"), fluidNotReadSince(r)),
      value: {
        none: "The index stores no price for a Fluid position.",
        standard: "S42",
      },
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => borrow(r, r.peakDebt) },
    },
  ],
  measure: NO_MEASURE,
  status: (r) =>
    r.status === "open"
      ? POSITION_STATUS.open
      : r.lastLifeLiquidated
        ? POSITION_STATUS.liquidated
        : POSITION_STATUS.closed,
  transactions: transactionCount((r) => r.txCount, NO_LIQUIDATIONS),
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: (r) => r.liquidationCount,
  lastActivity: (r) => r.lastActivityAt,
  changedSince: NO_LATER_EVENT,
};

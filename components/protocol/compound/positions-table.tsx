// What Compound V3 on Ethereum hands the shared positions table. A row is one
// account in one Comet. Its base balance is signed: lent, it sits beside the
// collateral; borrowed, it is the debt. The balance is the chain refresher's,
// with interest, or the replayed principal where that read is missing.

import { COMET_TABLE_NOTES } from "@/lib/compound/receipt-notes";
import type { CompoundAssetAmount, CompoundPositionSummary } from "@/lib/sources/api/compound-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  interestTo,
  NO_LATER_EVENT,
  NO_LIQUIDATIONS,
  NO_MEASURE,
  NO_REDEMPTIONS,
  POSITION_STATUS,
  storedValue,
  transactionCount,
} from "@/lib/shared/positions-table-words";

const collateral = (lines: CompoundAssetAmount[]): HeldAsset[] =>
  lines.map((c) => ({ symbol: c.symbol, address: c.address, amount: c.decimalsUnread ? null : c.amount }));

const base = (r: CompoundPositionSummary, amount: number, note?: string): HeldAsset[] =>
  amount > 0 ? [{ symbol: r.base.symbol, address: r.base.address, amount, note }] : [];

/** The base balance on one side; none where the account sits on the other. */
const baseOn = (r: CompoundPositionSummary, side: "lend" | "borrow"): HeldAsset[] => {
  const b = r.current ?? { ...r, amount: r.base.amount, block: null };
  if (b.side !== side) return [];
  return base(r, Math.abs(b.amount), r.current ? interestTo(b.block) : "Before interest.");
};

export const COMPOUND_POSITIONS_TABLE: PositionsTableParts<CompoundPositionSummary> = {
  caption: "Compound V3 accounts",
  phone: { tags: ["Market"] },
  sorts: { "supplied-usd": "coll", "debt-usd": "debt", "last-activity": "recent" },
  owner: (r) => r.account,
  tags: (r) => [r.marketLabel],
  sides: [
    {
      label: "Supplied",
      word: "supplied",
      note: COMET_TABLE_NOTES.supplied,
      empty: "Nothing supplied",
      held: (r) => [...baseOn(r, "lend"), ...collateral(r.collateral)],
      value: storedValue("supplyUsd"),
      peak: {
        label: CARD_VOCAB.peakSupplied,
        held: (r) => [...base(r, r.peak.lentBase), ...collateral(r.peak.collateral)],
      },
    },
    {
      label: CARD_VOCAB.debt,
      word: "debt",
      note: COMET_TABLE_NOTES.debt,
      empty: "No debt",
      held: (r) => baseOn(r, "borrow"),
      value: storedValue("debtUsd"),
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => base(r, r.peak.borrowedBase) },
    },
  ],
  measure: NO_MEASURE,
  status: (r) => POSITION_STATUS[r.status],
  transactions: transactionCount((r) => r.txCount, NO_LIQUIDATIONS),
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: (r) => r.liquidationCount,
  lastActivity: (r) => r.lastActivityAt,
  changedSince: NO_LATER_EVENT,
};

// What Liquity V2 hands the shared positions table. A row is one Trove, its
// amounts as of its last event.

import type { TroveSummary } from "@/types/api/trove";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { listingTagId } from "@/lib/shared/position-name";
import {
  NO_LATER_EVENT,
  passedOn,
  POSITION_STATUS,
  REDEMPTIONS_APART,
  transactionCount,
} from "@/lib/shared/positions-table-words";

const held = (symbol: string, amount: number): HeldAsset[] => (amount > 0 ? [{ symbol, address: null, amount }] : []);

export const LIQUITY_V2_POSITIONS_TABLE: PositionsTableParts<TroveSummary> = {
  caption: "Liquity V2 Troves",
  owner: (t) => t.formerHold?.movedTo ?? t.owner ?? t.lastOwner,
  tags: (t) => [t.collateralType, listingTagId(t.id), t.formerHold && passedOn(t.formerHold.movedAt)],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      word: "collateral",
      empty: "No collateral",
      held: (t) => held(t.collateral.symbol, t.collateral.amount),
      value: {
        none: "The index stores no current price for a branch.",
        standard: "S41",
      },
      peak: { label: CARD_VOCAB.peakCollateral, held: (t) => held(t.collateral.symbol, t.collateral.peakAmount) },
    },
    {
      label: CARD_VOCAB.debt,
      word: "debt",
      empty: "No debt",
      held: (t) => held("BOLD", t.debt.current),
      value: {
        of: (t) => t.debt.current,
        title: "At $1 each, the face Liquity V2 redeems BOLD at.",
        missing: "The debt did not load.",
      },
      peak: { label: CARD_VOCAB.peakDebt, held: (t) => held("BOLD", t.debt.peak) },
    },
  ],
  measure: {
    label: "Interest rate",
    of: (t) => (t.status === "open" ? { text: `${t.metrics.interestRate.toFixed(2)}%` } : null),
  },
  status: (t) => POSITION_STATUS[t.status === "open" && t.isZombie ? "dormant" : t.status],
  // The route counts a redemption as one of the Trove's transactions, and sends the count as text.
  transactions: transactionCount(
    (t) => Number(t.activity.transactionCount) - t.activity.redemptionCount,
    REDEMPTIONS_APART,
  ),
  redemptions: (t) => t.activity.redemptionCount,
  pastLiquidations: { none: "A liquidation ends a Trove, so an open one has none.", standard: "S23" },
  lastActivity: (t) => t.activity.lastActivityAt,
  changedSince: NO_LATER_EVENT,
};

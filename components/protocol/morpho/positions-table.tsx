// What Morpho Blue hands the shared positions table (Base adds to it
// in components/protocol/morpho-base/positions-table.tsx).
// A row is one account in one market. The debt is what the account owes with
// interest, from the market totals the server stores; no dollars, since a
// Morpho market prices its collateral in the loan token alone (rails-ops
// decisions/0041, point 6).

import { MORPHO_TABLE_NOTES } from "@/lib/morpho/receipt-notes";
import type { MorphoPositionSummary } from "@/lib/sources/api/morpho-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { formatDate } from "@/lib/date";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { lltvTag } from "@/lib/shared/position-name";
import { morphoDebtAsOf } from "@/lib/morpho/debt-as-of";
import { asOfWords, type AsOf } from "@/lib/shared/as-of";
import {
  NO_LATER_EVENT,
  NO_LIQUIDATIONS,
  NO_MEASURE,
  NO_REDEMPTIONS,
  POSITION_STATUS,
  transactionCount,
} from "@/lib/shared/positions-table-words";

const collateral = (r: MorphoPositionSummary, amount: number): HeldAsset[] =>
  amount > 0 && r.collateralSymbol
    ? [
        {
          symbol: r.collateralSymbol,
          address: r.collateralToken ?? null,
          amount: r.collateralDecimalsUnread ? null : amount,
        },
      ]
    : [];
const loan = (r: MorphoPositionSummary, amount: number): HeldAsset[] =>
  amount > 0 ? [{ symbol: r.loanSymbol, address: r.loanToken, amount: r.loanDecimalsUnread ? null : amount }] : [];

const NO_DOLLARS = { none: "A Morpho market has no dollar price.", standard: "S41" } as const;

/** The pair and the liquidation LTV: two markets can share a pair. */
export const morphoPositionTags = (r: MorphoPositionSummary) => [r.marketLabel, lltvTag(r.lltv)];

export const MORPHO_POSITIONS_TABLE: PositionsTableParts<MorphoPositionSummary> = {
  caption: "Morpho Blue positions",
  phone: { tags: ["Market", "LLTV"] },
  // The amounts sort while the listing offers it: filtered to one token on that side.
  sorts: { supplied: "coll", debt: "debt", "last-activity": "lastActivity" },
  owner: (r) => r.owner,
  tags: morphoPositionTags,
  sides: [
    {
      label: CARD_VOCAB.collateral,
      word: "collateral",
      note: MORPHO_TABLE_NOTES.collateral,
      empty: "No collateral",
      held: (r) => collateral(r, r.collateral.amount),
      value: NO_DOLLARS,
      peak: { label: CARD_VOCAB.peakCollateral, held: (r) => collateral(r, r.peak.collateral) },
    },
    {
      label: CARD_VOCAB.debt,
      word: "debt",
      note: MORPHO_TABLE_NOTES.debt,
      empty: "No debt",
      held: (r) => loan(r, r.currentDebt?.amount ?? r.borrowed.amount),
      leavesOut: (r) => {
        const from = morphoDebtAsOf({ currentDebt: r.currentDebt, lastTs: r.activity.lastTs }, true);
        // The table gives the day; the card has the block.
        return (
          from &&
          `${asOfWords({ ...from.asOf, block: undefined } as AsOf)}${from.noInterest ? ", interest left out" : ""}`
        );
      },
      value: NO_DOLLARS,
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => loan(r, r.peak.borrowed) },
    },
  ],
  // After ending its borrowing an account can still supply the market
  // (rails-server mig 554). The words are the card's.
  alone: ({ supply, collateral, loanSymbol, loanToken, loanDecimalsUnread }) => {
    // A collateral with no symbol leaves its side empty and is still held.
    if (!supply || collateral.amount > 0) return null;
    const { amount, index } = supply;
    return {
      held: { symbol: loanSymbol, address: loanToken, amount: loanDecimalsUnread ? null : amount },
      short: "Supplied",
      words:
        amount == null
          ? "Supplied, market totals not read"
          : index && !index.atHead
            ? `Supplied, as of ${formatDate(index.readAt)}`
            : "Supplied",
    };
  },
  measure: NO_MEASURE,
  status: (r) => POSITION_STATUS[r.status],
  transactions: transactionCount((r) => r.activity.txCount, NO_LIQUIDATIONS),
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: (r) => r.everLiquidated,
  lastActivity: (r) => r.activity.lastTs,
  changedSince: NO_LATER_EVENT,
};

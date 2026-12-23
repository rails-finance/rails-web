// What Morpho Blue hands the shared positions table, on Ethereum and on Base.
// A row is one account in one market. The debt is what the account owes with
// interest, from the market totals the server stores; no dollars, since a
// Morpho market prices its collateral in the loan token alone (rails-ops
// decisions/0041, point 6).

import type { MorphoPositionSummary } from "@/lib/sources/api/morpho-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { morphoBaseVaultOwnerNote } from "@/lib/morpho-base/vault-owner-note";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { NO_LATER_EVENT, NO_MEASURE, POSITION_STATUS } from "@/lib/shared/positions-table-words";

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

const NO_DOLLARS = { none: "A Morpho market has no dollar price of its own.", standard: "S41" } as const;

export const MORPHO_POSITIONS_TABLE: PositionsTableParts<MorphoPositionSummary> = {
  caption: "Morpho Blue positions",
  owner: (r) => r.owner,
  tags: (r) => [r.marketLabel],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      word: "collateral",
      empty: "No collateral",
      held: (r) => collateral(r, r.collateral.amount),
      value: NO_DOLLARS,
      peak: { label: CARD_VOCAB.peakCollateral, held: (r) => collateral(r, r.peak.collateral) },
    },
    {
      label: CARD_VOCAB.debt,
      word: "debt",
      empty: "No debt",
      held: (r) => loan(r, r.currentDebt?.amount ?? r.borrowed.amount),
      value: NO_DOLLARS,
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => loan(r, r.peak.borrowed) },
    },
  ],
  measure: NO_MEASURE,
  status: (r) => POSITION_STATUS[r.status],
  pastLiquidations: (r) => r.everLiquidated,
  lastActivity: (r) => r.activity.lastTs,
  changedSince: NO_LATER_EVENT,
};

/** Base: a holder that is a catalogued vault carries its name. */
export const MORPHO_BASE_POSITIONS_TABLE: PositionsTableParts<MorphoPositionSummary> = {
  ...MORPHO_POSITIONS_TABLE,
  tags: (r) => [r.marketLabel, morphoBaseVaultOwnerNote(r.owner)?.name],
};

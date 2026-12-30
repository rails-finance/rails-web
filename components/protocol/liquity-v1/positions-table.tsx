// What Liquity V1 hands the shared positions table. A row is one life of a
// wallet's Trove, its ETH valued at the price the index last stored.

import type { LiquityV1PositionSummary } from "@/lib/sources/api/liquity-v1-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { COLLATERAL_ADDRESS, COLLATERAL_SYMBOL } from "@/lib/liquity-v1/asset-catalog";
import { V1_TABLE_NOTES } from "@/lib/liquity-v1/receipt-notes";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  NO_MEASURE,
  NO_LATER_EVENT,
  NO_REDEMPTIONS_OR_LIQUIDATIONS,
  POSITION_STATUS,
  transactionCount,
} from "@/lib/shared/positions-table-words";

const held = (symbol: string, amount: number, address: string | null = null): HeldAsset[] =>
  amount > 0 ? [{ symbol, address, amount }] : [];
const eth = (amount: number) => held(COLLATERAL_SYMBOL, amount, COLLATERAL_ADDRESS);

export const LIQUITY_V1_POSITIONS_TABLE: PositionsTableParts<LiquityV1PositionSummary> = {
  caption: "Liquity V1 Troves",
  phone: { tags: [] },
  sorts: { supplied: "collateral", debt: "debt", "last-activity": "recent" },
  owner: (r) => r.wallet,
  tags: { none: "A wallet holds one Trove at a time.", standard: "S23" },
  sides: [
    {
      label: CARD_VOCAB.collateral,
      note: V1_TABLE_NOTES.collateral,
      word: "collateral",
      empty: "No collateral",
      held: (r) => eth(r.collateral),
      value: {
        of: (r) => r.collateralUsd ?? null,
        title: (r) => `At the ETH price at block ${r.priceBlock?.toLocaleString("en-US")}, as Rails last read it.`,
        missing: "No stored ETH price.",
      },
      peak: { label: CARD_VOCAB.peakCollateral, held: (r) => eth(r.peakCollateral) },
    },
    {
      label: CARD_VOCAB.debt,
      note: V1_TABLE_NOTES.debt,
      word: "debt",
      empty: "No debt",
      held: (r) => held("LUSD", r.debt),
      value: {
        of: (r) => r.debt,
        title: "At $1 each, the face Liquity V1 redeems LUSD at.",
        missing: "The debt did not load.",
      },
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => held("LUSD", r.peakDebt) },
    },
  ],
  measure: NO_MEASURE,
  status: (r) => POSITION_STATUS[r.closedByRedemption && r.status === "closed" ? "redeemed" : r.status],
  transactions: transactionCount((r) => r.txCount, NO_REDEMPTIONS_OR_LIQUIDATIONS),
  redemptions: (r) => r.redemptionCount,
  pastLiquidations: (r) => r.liquidationCount,
  lastActivity: (r) => r.lastActivityAt,
  changedSince: NO_LATER_EVENT,
};

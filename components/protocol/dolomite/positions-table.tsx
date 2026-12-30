// What Dolomite hands the shared positions table. A row is one numbered
// account of an owner. An amount is the account's par at the market's stored
// interest index; a peak the index holds in par alone has no token amount.

import type {
  DolomiteBalanceAmount,
  DolomitePeakAmount,
  DolomitePositionSummary,
} from "@/lib/sources/api/dolomite-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { accountLabelTip, accountTag } from "@/lib/dolomite/asset-catalog";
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
import { DOLOMITE_TABLE_NOTES } from "@/lib/dolomite/receipt-notes";

const held = (legs: DolomiteBalanceAmount[]): HeldAsset[] =>
  legs.map((l) => ({
    symbol: l.symbol,
    address: l.token ?? null,
    amount: l.decimalsUnread ? null : l.current,
    note: interestTo(l.rateBlock),
  }));

const peaks = (legs: DolomitePeakAmount[]): HeldAsset[] =>
  legs.map((l) => ({ symbol: l.symbol, address: l.token ?? null, amount: l.tokens ? l.amount : null }));

export const DOLOMITE_POSITIONS_TABLE: PositionsTableParts<DolomitePositionSummary> = {
  caption: "Dolomite accounts",
  phone: { tags: ["Account"] },
  sorts: { "supplied-usd": "coll", "debt-usd": "debt", "last-activity": "recent" },
  owner: (r) => r.owner,
  tags: (r) => [{ word: accountTag(r.accountNumber), tip: accountLabelTip(r.accountNumber) }],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      note: DOLOMITE_TABLE_NOTES.supplied,
      word: "collateral",
      empty: "No collateral",
      held: (r) => held(r.supplies),
      value: storedValue("supplyUsd"),
      peak: { label: CARD_VOCAB.peakCollateral, held: (r) => peaks(r.peakSupplies) },
    },
    {
      label: CARD_VOCAB.debt,
      note: DOLOMITE_TABLE_NOTES.owed,
      word: "debt",
      empty: "No debt",
      held: (r) => held(r.borrows),
      value: storedValue("debtUsd"),
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => peaks(r.peakBorrows) },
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

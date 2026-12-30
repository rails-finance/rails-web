// What SparkLend hands the shared positions table. "Supplied" is every supply,
// whether or not it backs the borrowing: which of them do is a chain read, made
// on the position page.

import { AAVE_V3_CHANGED_SINCE_REFRESH } from "@/lib/aave-v3/listing-visibility";
import type { SparkPositionSummary, SparkReserveAmount } from "@/lib/sources/api/spark-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  NO_LIQUIDATIONS,
  NO_MEASURE,
  NO_REDEMPTIONS,
  POSITION_STATUS,
  storedValue,
  transactionCount,
} from "@/lib/shared/positions-table-words";
import { AAVE_TABLE_NOTES } from "@/lib/aave-family/receipt-notes";

const held = (reserves: SparkReserveAmount[]): HeldAsset[] =>
  reserves.map((r) => ({ symbol: r.symbol, address: r.address, amount: r.decimalsUnread ? null : r.amount }));

export const SPARK_POSITIONS_TABLE: PositionsTableParts<SparkPositionSummary> = {
  caption: "SparkLend positions",
  phone: { tags: [] },
  sorts: { "supplied-usd": "coll", "debt-usd": "debt", "last-activity": "recent" },
  owner: (r) => r.wallet,
  tags: { none: "SparkLend is one pool, so a wallet has one position.", standard: "S23" },
  sides: [
    {
      label: "Supplied",
      note: AAVE_TABLE_NOTES.supplied,
      word: "supplied",
      empty: "Nothing supplied",
      held: (r) => held(r.supplies),
      value: storedValue("supplyUsd"),
      peak: { label: CARD_VOCAB.peakSupplied, held: (r) => held(r.peakSupplies) },
    },
    {
      label: CARD_VOCAB.debt,
      note: AAVE_TABLE_NOTES.debt,
      word: "debt",
      empty: "No debt",
      held: (r) => held(r.borrows),
      value: storedValue("debtUsd"),
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => held(r.peakBorrows) },
    },
  ],
  measure: NO_MEASURE,
  status: (r) => POSITION_STATUS[r.status],
  transactions: transactionCount((r) => r.txCount, NO_LIQUIDATIONS),
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: (r) => r.liquidationCount,
  lastActivity: (r) => r.lastActivityAt,
  changedSince: {
    words: AAVE_V3_CHANGED_SINCE_REFRESH,
    block: (r) => (r.latestEventBlock != null && r.latestEventBlock > r.lastBlockNumber ? r.latestEventBlock : null),
  },
};

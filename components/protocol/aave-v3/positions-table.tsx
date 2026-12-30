// What Aave V3 on Ethereum hands the shared positions table. "Supplied" is
// every supply, whether or not it backs the borrowing: which of them do is a
// chain read, made on the position page.

import type { AaveV3PositionRow, AaveV3ReserveSummary } from "@/lib/api/fetch-aave-v3-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { ETHEREUM_CARD_DEPLOYMENT } from "@/lib/aave-v3/card-deployment";
import { AAVE_V3_CHANGED_SINCE_REFRESH } from "@/lib/aave-v3/listing-visibility";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  NO_LIQUIDATIONS,
  NO_MEASURE,
  NO_REDEMPTIONS,
  POSITION_STATUS,
  STORED_VALUE_WORDS,
  transactionCount,
} from "@/lib/shared/positions-table-words";
import { AAVE_TABLE_NOTES } from "@/lib/aave-family/receipt-notes";

const side =
  (raw: "supplyBalanceRaw" | "debtBalanceRaw") =>
  (reserves: AaveV3ReserveSummary[]): HeldAsset[] =>
    reserves
      .filter((r) => r[raw] !== "0")
      .map((r) => ({
        symbol: r.symbol,
        address: r.address,
        amount: r.decimalsUnread ? null : Number(r[raw]) / 10 ** r.decimals,
      }));
const supplied = side("supplyBalanceRaw");
const debt = side("debtBalanceRaw");

export const AAVE_V3_POSITIONS_TABLE: PositionsTableParts<AaveV3PositionRow> = {
  caption: "Aave V3 positions",
  phone: { tags: ["Market"] },
  sorts: { "supplied-usd": "coll", "debt-usd": "debt", "last-activity": "recent" },
  owner: (r) => r.wallet,
  tags: (r) => [ETHEREUM_CARD_DEPLOYMENT.marketLabel(r.market)],
  sides: [
    {
      label: "Supplied",
      note: AAVE_TABLE_NOTES.supplied,
      word: "supplied",
      empty: "Nothing supplied",
      held: (r) => supplied(r.reserves),
      value: { of: (r) => r.supplyUsd, ...STORED_VALUE_WORDS },
      peak: { label: CARD_VOCAB.peakSupplied, held: (r) => supplied(r.peakReserves) },
    },
    {
      label: "Debt",
      note: AAVE_TABLE_NOTES.debt,
      word: "debt",
      empty: "No debt",
      held: (r) => debt(r.reserves),
      value: { of: (r) => r.debtUsd, ...STORED_VALUE_WORDS },
      peak: { label: CARD_VOCAB.peakDebt, held: (r) => debt(r.peakReserves) },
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

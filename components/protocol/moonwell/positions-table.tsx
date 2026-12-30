// What Moonwell on Ethereum hands the shared positions table. A supply is the
// mToken balance at the market's stored exchange rate; a debt is what the
// wallet's last debt event stated.

import { COMPTROLLER_TABLE_NOTES } from "@/lib/comptroller/receipt-notes";
import type { MoonwellPositionSummary } from "@/lib/sources/api/moonwell-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  AT_LAST_DEBT_EVENT,
  interestTo,
  NO_LATER_EVENT,
  NO_LIQUIDATIONS,
  NO_MEASURE,
  NO_REDEMPTIONS,
  POSITION_STATUS,
  storedValue,
  transactionCount,
} from "@/lib/shared/positions-table-words";

const held = (lines: HeldAsset[]): HeldAsset[] =>
  lines.map(({ symbol, address, amount, note }) => ({ symbol, address, amount, note }));

export const MOONWELL_POSITIONS_TABLE: PositionsTableParts<MoonwellPositionSummary> = {
  caption: "Moonwell positions",
  phone: { tags: [] },
  sorts: { "supplied-usd": "coll", "debt-usd": "debt", "last-activity": "recent" },
  owner: (r) => r.wallet,
  tags: { none: "Moonwell on Ethereum is one pool, so a wallet has one position.", standard: "S23" },
  sides: [
    {
      label: "Supplied",
      word: "supplied",
      note: COMPTROLLER_TABLE_NOTES.supplied,
      empty: "Nothing supplied",
      held: (r) => held(r.supplies.map((s) => ({ ...s, amount: s.current, note: interestTo(s.rateBlock) }))),
      value: storedValue("supplyUsd"),
      peak: { label: CARD_VOCAB.peakSupplied, held: (r) => held(r.peakSupplies) },
    },
    {
      label: CARD_VOCAB.debt,
      word: "debt",
      note: COMPTROLLER_TABLE_NOTES.debt,
      empty: "No debt",
      held: (r) => held(r.borrows.map((b) => ({ ...b, note: AT_LAST_DEBT_EVENT }))),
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
  changedSince: NO_LATER_EVENT,
};

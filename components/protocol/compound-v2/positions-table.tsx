// What Compound V2 hands the shared positions table. A supply is the cToken
// balance at the market's stored exchange rate; a debt is what the wallet's
// last debt event stated.

import { COMPTROLLER_TABLE_NOTES } from "@/lib/comptroller/receipt-notes";
import type { CompoundV2PositionSummary } from "@/lib/sources/api/compound-v2-positions";
import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import { NATIVE } from "@/lib/shared/asset-roster";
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

const held = (lines: { market: string; symbol: string; amount: number | null; note?: string }[]): HeldAsset[] =>
  lines.map(({ market, ...a }) => {
    const m = COMPOUND_V2_MARKET_BY_KEY[market];
    // cETH alone has no underlying token: it holds native ETH.
    return { ...a, address: m ? (m.underlying ?? NATIVE) : null };
  });

export const COMPOUND_V2_POSITIONS_TABLE: PositionsTableParts<CompoundV2PositionSummary> = {
  caption: "Compound V2 positions",
  phone: { tags: [] },
  sorts: { "supplied-usd": "coll", "debt-usd": "debt", "last-activity": "recent" },
  owner: (r) => r.wallet,
  tags: { none: "Compound V2 is one pool, so a wallet has one position.", standard: "S23" },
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

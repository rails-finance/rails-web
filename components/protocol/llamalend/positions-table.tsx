// What LlamaLend hands the shared positions table. A row is one loan in one
// market, its amounts as its last event stated them. A V2 market's events state
// the collateral the AMM had converted by then, a V1 market's do not, and none
// state what it converted since, which shows on the position page.

import type { LlamalendPositionSummary } from "@/lib/sources/api/llamalend-positions";
import type { PositionsTableParts } from "@/components/shared/positions-table";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import {
  NO_LATER_EVENT,
  NO_MEASURE,
  NO_REDEMPTIONS,
  POSITION_STATUS,
  storedValue,
  transactionCount,
} from "@/lib/shared/positions-table-words";
import { LLAMALEND_TABLE_NOTES } from "@/lib/llamalend/receipt-notes";

const AT_LAST_EVENT = "As of the loan's last event.";
const COLLATERAL_NOTE = `${AT_LAST_EVENT} Collateral the AMM has converted since then shows on the loan's page.`;
const STORED_COLLATERAL = storedValue("supplyUsd");
const leavesConvertedOut = (r: LlamalendPositionSummary) => r.convertedAtEvent != null && !r.storedCountsConverted;
const NO_PEAK = { none: "The listing's route returns no peaks.", standard: "S3" } as const;

export const LLAMALEND_POSITIONS_TABLE: PositionsTableParts<LlamalendPositionSummary> = {
  caption: "LlamaLend positions",
  phone: { tags: ["Market"] },
  sorts: { "supplied-usd": "coll", "debt-usd": "debt", "last-activity": "recent" },
  owner: (r) => r.user,
  tags: (r) => [r.marketLabel],
  sides: [
    {
      label: CARD_VOCAB.collateral,
      note: LLAMALEND_TABLE_NOTES.collateral,
      word: "collateral",
      empty: "No collateral",
      // Null is a balance the event did not state, drawn "— wstETH".
      held: (r) => [
        ...(r.collateral === 0
          ? []
          : [{ symbol: r.collateralSymbol, address: null, amount: r.collateral, note: COLLATERAL_NOTE }]),
        ...(r.convertedAtEvent != null
          ? [{ symbol: r.borrowedSymbol, address: null, amount: r.convertedAtEvent, note: COLLATERAL_NOTE }]
          : []),
      ],
      // From an index that leaves the converted part out of the stored value,
      // a part-converted loan has no dollars.
      value: {
        ...STORED_COLLATERAL,
        of: (r) => (leavesConvertedOut(r) ? null : STORED_COLLATERAL.of(r)),
        missing: (r) =>
          leavesConvertedOut(r)
            ? "No dollar value while part of the collateral is converted."
            : STORED_COLLATERAL.missing,
      },
      peak: NO_PEAK,
    },
    {
      label: CARD_VOCAB.debt,
      note: LLAMALEND_TABLE_NOTES.debt,
      word: "debt",
      empty: "No debt",
      held: (r) =>
        r.debt > 0 ? [{ symbol: r.borrowedSymbol, address: null, amount: r.debt, note: AT_LAST_EVENT }] : [],
      value: storedValue("debtUsd"),
      peak: NO_PEAK,
    },
  ],
  measure: NO_MEASURE,
  status: (r) => POSITION_STATUS[r.status],
  transactions: transactionCount((r) => r.txCount),
  redemptions: NO_REDEMPTIONS,
  pastLiquidations: (r) => r.liquidationCount,
  lastActivity: (r) => r.lastActivityAt,
  changedSince: NO_LATER_EVENT,
};

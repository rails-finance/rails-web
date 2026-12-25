"use client";

// An event's row with its interest worked from the debt the page holds: this
// row's debt before, less the debt after the account's last borrow-side row
// before it. Where the page does not hold that row, the served interest stands.

import { usePreviousEvent } from "@/components/shared/chain-truth-event";
import type { LidoLendCoords } from "@/lib/lido-lend/provenance";
import { isLidoLendEvent, type BaseActivityEvent, type LidoLendTimelineRow } from "@/lib/shared/types/event-shape";

/** The event's last row on the borrow side, the activation steps logged in its
 *  transaction included. */
const lastBorrowRow = (e: BaseActivityEvent): LidoLendTimelineRow | null =>
  isLidoLendEvent(e)
    ? [e.context.data, ...(e.context.riders ?? []).map((r) => r.data)]
        .filter((r) => r.side === "borrow")
        .reduce<LidoLendTimelineRow | null>((a, r) => (a && a.log_index > r.log_index ? a : r), null)
    : null;
const borrowSide = (e: BaseActivityEvent) => lastBorrowRow(e) != null;

export function useLidoLendRow(
  id: string,
  row: LidoLendTimelineRow,
): { row: LidoLendTimelineRow; previous?: LidoLendCoords["previous"] } {
  const event = usePreviousEvent(id, borrowSide);
  const last = event ? lastBorrowRow(event) : null;
  if (row.side !== "borrow" || row.debt_before == null || last?.debt_after == null) return { row };
  const interest = (BigInt(row.debt_before) - BigInt(last.debt_after)).toString();
  return {
    row: interest === row.interest_prev ? row : { ...row, interest_prev: interest },
    previous: { debtAfter: last.debt_after, block: Number(last.block_number) },
  };
}

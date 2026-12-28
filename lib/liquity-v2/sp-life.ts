// When a Stability Pool deposit was opened and emptied, from its events. Pure:
// scripts/test loads it.

import type { LiquityV2DepositEventRow } from "@/lib/sources/api/liquity-v2-sp";
import { big } from "./sp-math";

export interface DepositLife {
  /** Unix seconds of the event that opened it, the last time it was opened. */
  from: number;
  /** Unix seconds of the event that emptied it; null while it is open. */
  to: number | null;
  /** It had been emptied before. */
  again: boolean;
}

type Row = Pick<LiquityV2DepositEventRow<string>, "deposit_before" | "deposit_after" | "block_timestamp">;

/** The deposit's last life; null where the rows, oldest first, do not reach the
 *  event that opened it. */
export function depositLife(rowsAsc: readonly Row[]): DepositLife | null {
  const ZERO = BigInt(0);
  const opened = rowsAsc.findLastIndex((r) => big(r.deposit_before) === ZERO && big(r.deposit_after) > ZERO);
  if (opened < 0) return null;
  const emptied = rowsAsc.slice(opened + 1).find((r) => big(r.deposit_after) === ZERO);
  return {
    from: Number(rowsAsc[opened].block_timestamp),
    to: emptied ? Number(emptied.block_timestamp) : null,
    again: rowsAsc.slice(0, opened).some((r) => big(r.deposit_after) > ZERO),
  };
}

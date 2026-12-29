// When a Morpho debt is from, where the market was not read at the head (ui-jobs
// 1270): the read of the market's totals it is valued at, or the last event
// where it is what was borrowed less what was repaid. Client-safe.

import type { AsOf } from "@/lib/shared/as-of";
import type { MorphoIndexRead } from "@/lib/sources/api/morpho-positions";

export interface MorphoDebtAsOf {
  asOf: AsOf;
  /** The amount holds no interest. */
  noInterest: boolean;
}

/** `listed`: a listing row, where totals inside their read cycle need no date. */
export function morphoDebtAsOf(
  { currentDebt, lastTs }: { currentDebt: { index?: MorphoIndexRead } | null; lastTs: number | null },
  listed: boolean,
): MorphoDebtAsOf | null {
  if (!currentDebt) return lastTs == null ? null : { asOf: { at: lastTs }, noInterest: true };
  const index = currentDebt.index;
  if (!index || index.atHead || (listed && !index.stale)) return null;
  return { asOf: { at: Date.parse(index.readAt) / 1000, block: index.block }, noInterest: false };
}

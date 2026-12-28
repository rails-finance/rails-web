// A balance that is not today's: the page's read of it did not answer, so the
// figure is an earlier one, and says when (ui-jobs 1269). Client-safe.

import { formatDate } from "@/lib/date";

export interface AsOf {
  /** Unix seconds and block of what the balance rests on. */
  at: number;
  block: number;
}

/** "as of 7 Dec 2026, block 23,456,789". */
export const asOfWords = (a: AsOf): string => `as of ${formatDate(a.at)}, block ${a.block.toLocaleString("en-US")}`;

// A balance that is not today's: the page's read of it did not answer, so the
// figure is an earlier one, and says when (ui-jobs 1269, 1270). Client-safe.

import { formatDate } from "@/lib/date";

/** What the balance rests on: its time (unix seconds), its block, or both,
 *  as far as the page knows. */
export type AsOf = ({ at: number; block?: number } | { at?: number; block: number }) & {
  /** The date is the account's last event; the balance's interest runs later. */
  events?: true;
};

/** "as of 7 Dec 2026, block 23,456,789", or for `events`,
 *  "not read today; includes events up to 7 Dec 2026, block 23,456,789". */
export const asOfWords = (a: AsOf): string =>
  `${a.events ? "not read today; includes events up to" : "as of"} ${[
    ...(a.at == null ? [] : [formatDate(a.at)]),
    ...(a.block == null ? [] : [`block ${a.block.toLocaleString("en-US")}`]),
  ].join(", ")}`;

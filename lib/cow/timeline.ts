// The CoW wallet page's trades on the shared timeline (ui-jobs 988): each
// row's event number, and what the list slot draws.

/** A trade's event number, counted as the shared timeline counts: the oldest
 *  trade of the list's set is 1, the newest is the set's count. `count` is the
 *  match count of the read the list starts from (`CowTradesPage.matched`),
 *  `index` the row's place in the loaded list, newest first. A list read from
 *  a cursor (a `?at=` landing) carries no count, so its rows draw no number. */
export function cowTradeNumber(count: number | null, index: number): number | undefined {
  if (count == null || index < 0) return undefined;
  const n = count - index;
  return n >= 1 ? n : undefined;
}

/** Which read of the trades failed: the list's first page, or the next one. */
export type CowTradesFailure = "first" | "more" | null;

/** What the trades slot draws under the chooser. "failed": the first page was
 *  not read, so the slot offers a retry in place of the rows; "empty": the
 *  read answered with no trade; "none": the focus leaves no token to read, and
 *  the focus note says so. */
export function cowTradesSlot(s: {
  failed: CowTradesFailure;
  loading: boolean;
  rows: number;
  nothingInFocus: boolean;
}): "rows" | "failed" | "empty" | "none" {
  if (s.rows > 0) return "rows";
  if (s.failed === "first") return "failed";
  if (s.nothingInFocus) return "none";
  return s.loading ? "rows" : "empty";
}

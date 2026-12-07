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

/** The Kind and Date filters (ui-jobs 988): the route a trade took, and a span of unix seconds, inclusive. Until the
 *  trades route serves them (lib/cow/trades-query.ts `COW_TRADES_SERVER_FILTERS`) they narrow the trades loaded
 *  on the page. */
export interface CowLoadedFilter {
  kind: "direct" | "aave_adapter" | "ethflow" | null;
  range: readonly [number, number] | null;
}

/** Whether a filter is set. */
export const cowLoadedFilterOn = (f: CowLoadedFilter): boolean => f.kind != null || f.range != null;

/** The loaded trades the filter keeps, in their order. `kindOf` reads a trade's route. */
export function cowFilterLoaded<T extends { timestamp: number }>(
  trades: readonly T[],
  f: CowLoadedFilter,
  kindOf: (t: T) => string,
): T[] {
  return trades.filter(
    (t) =>
      (f.kind == null || kindOf(t) === f.kind) &&
      (f.range == null || (t.timestamp >= f.range[0] && t.timestamp <= f.range[1])),
  );
}

/** A row's number (ui-jobs 988): the server's wallet-wide `n` where the row carries it (a numbered read), else on
 *  the plain list its place counted from the list's match count (`cowTradeNumber`); under a Kind or Date filter,
 *  which narrows the loaded rows, none. */
export function cowRowNumber(
  row: { n?: number | null },
  count: number | null,
  index: number,
  narrowed: boolean,
): number | undefined {
  if (row.n != null) return row.n;
  return narrowed ? undefined : cowTradeNumber(count, index);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A Date filter's span as the empty line words it (UTC): a whole month "in Feb 2023", any other span "from 3 Feb
 *  to 9 Feb" (with the years where they differ: "from 30 Dec 2022 to 2 Jan 2023"). */
export function cowRangeWords(range: readonly [number, number]): string {
  const a = new Date(range[0] * 1000);
  const b = new Date(range[1] * 1000);
  const monthStart = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 1) / 1000;
  const monthEnd = Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + 1, 1) / 1000 - 1;
  if (range[0] === monthStart && range[1] === monthEnd) return `in ${MONTHS[a.getUTCMonth()]} ${a.getUTCFullYear()}`;
  const years = a.getUTCFullYear() !== b.getUTCFullYear();
  const day = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${years ? ` ${d.getUTCFullYear()}` : ""}`;
  return `from ${day(a)} to ${day(b)}`;
}

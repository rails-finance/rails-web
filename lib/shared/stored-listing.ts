// A listing page that shows stored values only (rails-ops decisions/0041): what
// the page asks its route for, and the dollars a row then carries.

export interface StoredListingParams {
  /** The rows with the values the index stores, and no chain or price read. */
  stored?: boolean;
  /** The selection's total, with no rows read. */
  countOnly?: boolean;
}

/** A row's dollars as the index stored them. */
export interface StoredValues {
  /** Null where the refresh had no price for the side; absent where the route
   *  sends none. */
  supplyUsd?: number | null;
  debtUsd?: number | null;
  /** ISO time of the refresh they are from; null where none is logged. */
  refreshedAt: string | null;
  /** The newest event those figures include, on a route that logs no refresh. */
  asOfBlock?: number | null;
}

/** What the index's envelope says of the figures' age. */
export interface StoredAge {
  refreshedAt?: string | null;
  asOfBlock?: number | null;
}

/** What the index's rows carry. */
type StoredRaw = Pick<StoredValues, "supplyUsd" | "debtUsd">;

/** Write the params onto the browser's request. */
export function askStored(qs: URLSearchParams, p: StoredListingParams): void {
  if (p.stored) qs.set("stored", "1");
  if (p.countOnly) qs.set("countOnly", "1");
}

/** Pass the params on to the index. True where stored rows were asked. */
export function forwardStored(sp: URLSearchParams, qs: URLSearchParams): boolean {
  askStored(qs, { stored: sp.get("stored") === "1", countOnly: sp.get("countOnly") === "1" });
  return qs.has("stored");
}

/** The built rows with the dollars of the raw rows they were built from, in the
 *  same order. */
export function withStoredValues<T extends object>(
  rows: T[],
  raw: readonly object[],
  { refreshedAt = null, asOfBlock }: StoredAge,
): (T & { stored: StoredValues })[] {
  return rows.map((row, i) => {
    const { supplyUsd, debtUsd } = raw[i] as StoredRaw;
    return { ...row, stored: { supplyUsd, debtUsd, refreshedAt, asOfBlock } };
  });
}

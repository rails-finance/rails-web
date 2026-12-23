// Whether a position's borrowing ended in a liquidation: the last row that
// moved its debt was one. A debt its owner repaid later did not.

/** `rows` oldest first; `debt`: the row moved the debt, `before` being the row
 *  ahead of it. */
export function endedInLiquidation<T>(
  rows: readonly T[],
  debt: (row: T, before: T | undefined) => boolean,
  liquidation: (row: T) => boolean,
): boolean {
  const last = rows.findLast((r, i) => debt(r, rows[i - 1]));
  return last !== undefined && liquidation(last);
}

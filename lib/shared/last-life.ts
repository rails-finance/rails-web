// A position's last life in its rows, oldest first in block and log order:
// from the row that left an empty position holding something to the row
// that emptied it, or to the last row while it is open. A row after the
// emptying (a surplus claim, a toggle on an empty account) is not part of
// it, and a position that emptied and filled again is told from the
// filling.

/** The last life's first and last row indexes, `emptied` true where the
 *  last row emptied it; null where no row left it holding anything. */
export function lastLife<T>(
  rows: readonly T[],
  holds: (row: T) => boolean,
): { start: number; end: number; emptied: boolean } | null {
  let start = -1;
  let end = -1;
  let held = false;
  rows.forEach((r, i) => {
    const now = holds(r);
    if (now && !held) {
      start = i;
      end = -1;
    }
    if (!now && held) end = i;
    held = now;
  });
  if (start < 0) return null;
  return end >= 0 ? { start, end, emptied: true } : { start, end: rows.length - 1, emptied: false };
}

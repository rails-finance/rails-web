// A position's latest life, for a page that words an ended position by it: a
// closed position reads Liquidated where its latest life holds a liquidation,
// and an earlier life's liquidations are one dated line (rails-ops
// reference/events-and-liquidations-across-protocols.md). Client-safe.

import { accountLifeRows } from "../aave-family/account-lives";
import { formatDate } from "../date";

/** One log of the position, oldest first. */
export interface LifeRow {
  timestamp: number;
  /** The position holds or owes something after it. */
  holds: boolean;
  /** A liquidation of the position. */
  liquidated: boolean;
}

export interface LatestLife {
  /** The first row of the latest life, in the rows given; their count where
   *  the position is open and its rows have not reached the new life yet. */
  first: number;
  /** Its first row's time; null where the rows have not reached it. */
  from: number | null;
  /** Its end; null while the position holds something. */
  to: number | null;
  /** The liquidations within it. */
  liquidations: number;
  /** The liquidations of the lives before it; null where there were none.
   *  `last`: the last one's time (unix seconds), null where its row has none. */
  earlier: { liquidations: number; last: number | null } | null;
}

/** Null where no row left the position holding anything. A life ends when the
 *  position empties, however soon it starts again. `open`: the position holds
 *  something now. */
export function latestLife(rows: readonly LifeRow[], open: boolean): LatestLife | null {
  const life = accountLifeRows(rows, 0).at(-1);
  if (!life) return null;
  const unseen = open && life.to != null;
  const first = unseen ? rows.length : life.first;
  const before = rows.slice(0, first).filter((r) => r.liquidated);
  return {
    first,
    from: unseen ? null : life.from,
    to: unseen ? null : life.to,
    liquidations: rows.slice(first).filter((r) => r.liquidated).length,
    earlier: before.length ? { liquidations: before.length, last: before[before.length - 1].timestamp || null } : null,
  };
}

/** "on 14 Jun 2026"; "3" and " times, last on 14 Jun 2026", the count apart
 *  for a pane to bold. The date drops where it is not known. */
export function earlierTimes(e: NonNullable<LatestLife["earlier"]>): { count: number | null; when: string } {
  const on = e.last != null ? formatDate(e.last) : null;
  if (e.liquidations === 1) return { count: null, when: on ? `on ${on}` : "once" };
  return { count: e.liquidations, when: ` times${on ? `, last on ${on}` : ""}` };
}

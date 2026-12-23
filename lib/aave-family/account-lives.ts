// A pooled lending account's lives: the stretches between the account starting
// from nothing and returning to it. Client-safe.

import type { TimelineWindow } from "../shared/timeline-opening-balance";

export interface AccountLife {
  from: number;
  /** Unix seconds of the event that left the account empty; null while open. */
  to: number | null;
}

/** A stretch that starts again within this long of the last one ending is the
 *  same life (0x76be…4395 on SparkLend supplied USDS, withdrew it and began
 *  its sUSDS loan within four minutes). */
const SAME_LIFE_GAP = 24 * 60 * 60;

/** A life, with the positions in `rows` of its first and last events. The last
 *  is the newest row while the account is open. */
export interface AccountLifeRows extends AccountLife {
  first: number;
  last: number;
}

/** Each life starts at the first event that leaves the account holding
 *  something and ends at the event that left every supply and debt empty. `rows` ascend;
 *  `holds`: the account has a supply or a debt after the row. `gap`: the
 *  seconds within which a restart continues the life before; at 0 every
 *  restart is a new life, in the same second too. */
export function accountLifeRows(
  rows: readonly { timestamp: number; holds: boolean }[],
  gap = SAME_LIFE_GAP,
): AccountLifeRows[] {
  const lives: AccountLifeRows[] = [];
  let open: { from: number; first: number } | null = null;
  for (const [i, r] of rows.entries()) {
    // A row that leaves an empty account empty starts no life and moves no end.
    if (open == null && !r.holds) continue;
    if (open == null) {
      const last = lives[lives.length - 1];
      if (last?.to != null && r.timestamp - last.to < gap) open = lives.pop()!;
      else open = { from: r.timestamp, first: i };
    }
    if (!r.holds) {
      lives.push({ from: open.from, to: r.timestamp, first: open.first, last: i });
      open = null;
    }
  }
  if (open != null) lives.push({ from: open.from, to: null, first: open.first, last: rows.length - 1 });
  return lives;
}

/** The lives' dates alone. */
export const accountLives = (rows: readonly { timestamp: number; holds: boolean }[], gap?: number): AccountLife[] =>
  accountLifeRows(rows, gap).map(({ from, to }) => ({ from, to }));

/** When the account's first event was, where the page knows it: the opening
 *  balance's on a windowed page, else the oldest row or folder it holds. */
export function accountOpenedAt(
  window: TimelineWindow,
  events: readonly { timestamp: number }[],
  folders: readonly { firstAt: number }[] | null,
): number | null {
  if (window.state === "ready") return window.opening.firstTimestamp || null;
  if (window.state !== "whole") return null;
  const firsts = [...events.map((e) => e.timestamp), ...(folders ?? []).map((f) => f.firstAt)];
  return firsts.length ? firsts.reduce((a, b) => Math.min(a, b)) : null;
}

// A pooled lending account's lives: the stretches between the account starting
// from nothing and returning to it. Client-safe.

export interface AccountLife {
  from: number;
  /** Unix seconds of the event that left the account empty; null while open. */
  to: number | null;
}

/** A stretch that starts again within this long of the last one ending is the
 *  same life (0x76be…4395 on SparkLend supplied USDS, withdrew it and began
 *  its sUSDS loan within four minutes). */
const SAME_LIFE_GAP = 24 * 60 * 60;

/** Each life starts at the first event that leaves the account holding
 *  something and ends at the event that left every supply and debt empty. `rows` ascend;
 *  `holds`: the account has a supply or a debt after the row. */
export function accountLives(rows: readonly { timestamp: number; holds: boolean }[]): AccountLife[] {
  const lives: AccountLife[] = [];
  let open: number | null = null;
  for (const r of rows) {
    // A row that leaves an empty account empty starts no life and moves no end.
    if (open == null && !r.holds) continue;
    if (open == null) {
      const last = lives[lives.length - 1];
      if (last?.to != null && r.timestamp - last.to < SAME_LIFE_GAP) open = lives.pop()!.from;
      else open = r.timestamp;
    }
    if (!r.holds) {
      lives.push({ from: open, to: r.timestamp });
      open = null;
    }
  }
  if (open != null) lives.push({ from: open, to: null });
  return lives;
}

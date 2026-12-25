// Which price stands for an event with none of its own: the one read nearest in
// time within 7 days, before or after it, the earlier of two as near.

/** How far a price can be from the event, by UTC days, either side of it. */
export const NEAR_DAYS = 7;
const DAY_S = 86_400;

/** Collateral with no recent price is left out of a day's figure, and named
 *  beside it, where all of it together is worth less than this at each asset's
 *  last recorded price. Never debt. */
export const SMALL_USD = 0.01;

/** `last`: the asset's last price recorded by then, if it ever had one. */
export const smallWithout = (xs: readonly { amount: number; last: number | undefined }[]): boolean =>
  xs.length > 0 && xs.every((x) => (x.last ?? 0) > 0) && xs.reduce((a, x) => a + x.amount * x.last!, 0) < SMALL_USD;

export interface DatedRead {
  /** Unix seconds. */
  at: number;
  /** The UTC day, where it is known: a time worked out from a block has none. */
  day: number | null;
}

/** `reads` oldest first. With none near enough, `far` is the nearest there is. */
export function nearestRead<T extends DatedRead>(reads: readonly T[], ts: number): { read?: T; far?: T } {
  let lo = 0;
  let hi = reads.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (reads[mid].at <= ts) lo = mid + 1;
    else hi = mid;
  }
  const around = [reads[lo - 1], reads[lo]]
    .filter((r) => r != null)
    .sort((a, b) => Math.abs(a.at - ts) - Math.abs(b.at - ts) || a.at - b.at);
  const on = Math.floor(ts / DAY_S);
  const read = around.find((r) =>
    r.day != null ? Math.abs(r.day - on) <= NEAR_DAYS : Math.abs(r.at - ts) <= NEAR_DAYS * DAY_S,
  );
  return read ? { read } : { far: around[0] };
}

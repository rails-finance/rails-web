// The date of a vault's holder census, in words. A census runs once a day; one
// that stops short leaves some vaults' figures at an earlier day's, so a holder
// figure over two days old states its date where it stands
// (components/vaults/census-as-of.tsx). `loadedAt` is when the census row was
// written, minutes after its block.

import { formatDate, formatDayMonth } from "../date";

export const CENSUS_OLD_MS = 2 * 86_400_000;

/** "as of 14 Dec" (with the year where it is not this one's); null for a
 *  census of the last two days, or with no date. */
export function censusAsOf(loadedAt: string | null | undefined, nowMs: number): string | null {
  const at = Date.parse(loadedAt ?? "");
  if (Number.isNaN(at) || nowMs - at <= CENSUS_OLD_MS) return null;
  const date = new Date(at);
  const thisYear = date.getUTCFullYear() === new Date(nowMs).getUTCFullYear();
  return `as of ${thisYear ? formatDayMonth(date) : formatDate(date)}`;
}

/** The days a set of census rows were written: "14 Dec 2026", or "9 Nov 2026
 *  to 14 Dec 2026"; null where none carries a date. */
export function censusDays(rows: readonly { loadedAt?: string | null }[]): string | null {
  const times = rows.map((r) => Date.parse(r.loadedAt ?? "")).filter((t) => !Number.isNaN(t));
  if (times.length === 0) return null;
  const first = formatDate(new Date(Math.min(...times)));
  const last = formatDate(new Date(Math.max(...times)));
  return first === last ? last : `${first} to ${last}`;
}

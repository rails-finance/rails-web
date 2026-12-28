// What a list that holds part of a history says of itself: how many events, of
// how many where the page knows, and the dates they run between.

import { formatDate } from "@/lib/date";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

const n = (v: number) => v.toLocaleString("en-US");

/** "The list holds 1,000 of 3,412 events, 4 Mar 2025 to 28 Dec 2026." `total` null where
 *  the page does not know it; `least` where it is a floor. */
export function heldSentence(
  rows: readonly Pick<BaseActivityEvent, "timestamp">[],
  total: number | null = null,
  least = false,
): string {
  const of = total ?? rows.length;
  const count = `The list holds ${n(rows.length)}${total == null ? "" : ` of ${least ? "at least " : ""}${n(total)}`} event${of === 1 ? "" : "s"}`;
  if (rows.length === 0) return `${count}.`;
  const times = rows.map((e) => e.timestamp);
  const from = formatDate(times.reduce((a, b) => Math.min(a, b)));
  const to = formatDate(times.reduce((a, b) => Math.max(a, b)));
  return `${count}, ${from === to ? from : `${from} to ${to}`}.`;
}

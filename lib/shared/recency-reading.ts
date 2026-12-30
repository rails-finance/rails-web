// H6's readings (components/shared/recency-stamp.tsx, components/wallet/read-stamp.tsx):
// the age behind the block-and-clock icon, the block behind the cube, and the
// block's UTC time behind the calendar-clock (ui-jobs 602). A press steps to the
// next; the choice holds across pages for the browser, shared by both stamps.

import { readTimeText } from "@/lib/shared/position-read";
import { steppedReading } from "@/lib/shared/stepped-reading";

export type Reading = "age" | "block" | "time";

const READING = steppedReading<Reading>("rails.recency-reading", ["age", "block", "time"]);

export const storedReading = READING.stored;
export const storeReading = READING.store;
export const nextReading = READING.next;

/** "12 Nov 10:52 UTC": the stamp's time, the year left to the accessible name. */
export function stampTime(at: number): string {
  return readTimeText(at).replace(/ \d{4} /, " ");
}

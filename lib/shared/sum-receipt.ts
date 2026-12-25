// The rows of a receipt whose figure adds up many events or days: how many it
// adds, the first and last date, and what it leaves out for want of a price.
// The events are the timeline's to list, so the receipt names its rule in words
// and the untraced-input audit takes these rows in place of the sum's terms
// (lib/shared/prov-untraced.ts).

import type { ProvInput } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { SUMMED } from "@/lib/shared/prov-untraced";

export interface SumSpan {
  /** How many events (or days) the figure adds. */
  events: number;
  /** Unix seconds of the first and the last of them. */
  first?: number | null;
  last?: number | null;
  /** The events left out for want of a price, in words ("2 ETH events"). */
  leftOut?: string;
  /** What is added, where it is not events ("days"). */
  of?: string;
}

export function sumRows({ events, first, last, leftOut, of = "events" }: SumSpan): ProvInput[] {
  const row = (label: string, value: string): ProvInput => ({ label, value, kind: "derived" });
  const day = (ts: number) => formatDate(ts);
  return [
    row(`${of} ${SUMMED}`, events.toLocaleString("en-US")),
    ...(first && events > 0 ? [row("first", day(first))] : []),
    ...(last && events > 1 ? [row("last", day(last))] : []),
    ...(leftOut ? [row("left out", leftOut)] : []),
  ];
}

/** `sumRows` over the events' times, in any order. */
export function sumRowsOf(times: readonly number[], more: Pick<SumSpan, "leftOut" | "of"> = {}): ProvInput[] {
  let first = Infinity;
  let last = -Infinity;
  for (const t of times) {
    if (t < first) first = t;
    if (t > last) last = t;
  }
  return sumRows({ events: times.length, ...(times.length ? { first, last } : {}), ...more });
}

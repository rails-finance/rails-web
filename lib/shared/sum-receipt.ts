// The rows of a receipt whose figure adds up many events or days: how many it
// adds, the first and last date, and what it leaves out for want of a price.
// The events are the timeline's to list, so the receipt names its rule in words
// and the untraced-input audit takes these rows in place of the sum's terms
// (lib/shared/prov-untraced.ts).

import type { ProvInput } from "@/components/shared/provenance";
import { formatDate } from "../date.ts";
import { FIRST, LAST, SUMMED, WITHIN } from "./prov-untraced.ts";

/** The row of what a running total adds after its last event. */
export const SINCE_LAST = "since the last event";

export interface SumSpan {
  /** How many events (or days) the figure adds; null where the page does not
   *  hold them all. */
  events: number | null;
  /** Unix seconds of the first and the last of them. */
  first?: number | null;
  last?: number | null;
  /** The events left out for want of a price, in words ("2 ETH events"). */
  leftOut?: string;
  /** Where all of them stand at one block, in words ("one transaction"): in
   *  the dates' place. */
  within?: string;
  /** What is added, where it is not events ("days"). */
  of?: string;
}

/** A line's span as the ledgers and the chart count it: the events with no
 *  price its dollars leave out, by asset, for the receipt to word. */
export type LineSpan = Omit<SumSpan, "leftOut"> & { out?: { symbol: string; events: number }[] };

export function sumRows({ events, first, last, leftOut, within, of = "events" }: SumSpan): ProvInput[] {
  const row = (label: string, value: string, note?: string): ProvInput => ({
    label,
    value,
    kind: "derived",
    ...(note ? { note } : {}),
  });
  const day = (ts: number) => formatDate(ts);
  return [
    events == null
      ? row(`${of} ${SUMMED}`, "—", `the page does not hold every one of the ${of}`)
      : row(`${of} ${SUMMED}`, events.toLocaleString("en-US")),
    within
      ? row(WITHIN, within)
      : first && events !== 0
        ? row(FIRST, day(first))
        : row(FIRST, events === 0 ? "none" : "—", events === 0 ? undefined : "the page does not hold the dates"),
    ...(last && events !== 0 && events !== 1 ? [row(LAST, day(last))] : []),
    ...(!last && !within && events != null && events > 1 ? [row(LAST, "—", "the page does not hold the dates")] : []),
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

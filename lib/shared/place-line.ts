// What the pane's place line says (components/shared/lifetime-flows-combined.tsx
// `PlaceLine`; rails-ops reference/app-anatomy.md Z2.2).

import { formatTimestamp, shortDate, shortDateYear } from "@/lib/shared/format-event";
import type { PaneTab } from "@/lib/shared/pane-tabs";

const DAY = 86_400;
const utcDay = (ts: number) => Math.floor(ts / DAY);
const dayStamp = (ts: number) => `${shortDate(ts)} ${shortDateYear(ts)}`;

/** The row at the reading line: one event, or a run from its first to its
 *  last. Unix seconds. */
export interface PlaceAt {
  lo: number;
  hi: number;
  ts: number | null;
  from: number;
  to: number;
}

/** What the Chart tab states of the selected event, or of a run's last: the
 *  position right after it, or the day's close, and `why`. "reading" until the
 *  page knows which. */
export type PlaceAfter =
  | "reading"
  | {
      why: string | null;
      /** What the event is a part of, where the position is right after that. */
      of?: string;
      /** What the collateral's figure leaves out ("without MORPHO"). */
      without?: string;
    };

/** What the charts show, as a sentence under the date they stand by. `word` is
 *  a day's, or the last point's ("Today", "As of 7 Dec '26"). */
export const chartShows = (word: string) =>
  `Chart shows ${word.replace(/^As of /, "").replace(/^(Today|Close|Last)\b/, (w) => (w === "Today" ? "today" : `the ${w.toLowerCase()}`))}`;
const DAYS_CLOSE = "Chart shows the day’s close";

/** Whether the event, or the whole run, is older than the first day drawn. */
export const beforeStart = (at: PlaceAt | null, start: number) => at != null && utcDay(at.to) < start;

/** The line's date, and the time it was, as unix seconds, where the figures
 *  under it are one event's. The Chart and activity tabs draw the cursor's
 *  day, `word`, with `start` the first day drawn (absolute UTC); at today
 *  (`day` null, a closed position's `last` day)
 *  they keep the event's date. `note` says what the chart shows where that is
 *  not the position right after the event: today, the day's close, or, for an
 *  event before the first day, that day. Every other tab describes the
 *  selected event, or its run. */
export function placeWords(
  at: PlaceAt | null,
  tab: PaneTab,
  day: number | null,
  word: string,
  {
    start = null,
    last = null,
    after = null,
  }: { start?: number | null; last?: number | null; after?: PlaceAfter | null } = {},
): { word: string; time: number | null; note?: string } {
  // One transaction drawn as one card has its moment, as an event does.
  const run = at != null && at.ts == null;
  const own = at && (run ? daySpan(at.from, at.to) : dayStamp(at.ts!));
  if (tab !== "chart" && tab !== "activity") return own ? { word: own, time: at!.ts } : { word, time: null };
  if (!at || !own) return { word, time: null };
  if (tab === "chart" && after) {
    if (after === "reading") return { word: own, time: null };
    if (after.why != null) {
      const shown = day == null && last == null ? chartShows(word) : closeOf(run);
      const why = run ? after.why.replace("this event", "its last event") : after.why;
      return { word: own, time: null, note: `${shown}; ${why}` };
    }
    const out = after.without?.replace(/^without /, "leaves out ");
    const part = !run && after.of ? `Chart shows the position after ${after.of}` : null;
    const note = part ? (out ? `${part} and ${out}` : part) : out && `Chart ${out}`;
    return { word: own, time: at.ts, ...(note ? { note } : {}) };
  }
  if (day == null) {
    if (last == null) return { word: own, time: null, note: chartShows(word) };
    if (tab === "activity") return { word: own, time: null };
    return { word: own, time: null, note: utcDay(at.to) === last ? closeOf(run) : chartShows(dayStamp(last * DAY)) };
  }
  if (start != null && beforeStart(at, start))
    return { word: own, time: null, ...(tab !== "activity" ? { note: chartShows(dayStamp(start * DAY)) } : {}) };
  const close = tab !== "activity" && utcDay(at.to) === day ? { note: closeOf(run) } : {};
  return { word: run ? own : word, time: null, ...close };
}

const closeOf = (run: boolean) => (run ? "Chart shows the last day’s close" : DAYS_CLOSE);

/** "12 Sep – 12 Oct '25", or "17 – 20 Dec '26" in one month: a run's first
 *  and last day. */
export function daySpan(from: number, to: number): string {
  const [a, b] = [dayStamp(from), dayStamp(to)];
  if (a === b) return b;
  if (a.replace(/^\d+ /, "") === b.replace(/^\d+ /, "")) return `${a.split(" ")[0]} – ${b}`;
  const [year, other] = [a.slice(-4), b.slice(-4)];
  return `${year === other ? a.slice(0, -4) : a} – ${b}`;
}

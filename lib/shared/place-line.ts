// What the pane's place line says (components/shared/lifetime-flows-combined.tsx
// `PlaceLine`; rails-ops reference/app-anatomy.md Z2.2).

import { shortDate, shortDateYear } from "@/lib/shared/format-event";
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

/** Whether the event, or the whole run, is older than the first day drawn. */
export const beforeStart = (at: PlaceAt | null, start: number) => at != null && utcDay(at.to) < start;

/** The line's date, and the time it was, as unix seconds, where the figures
 *  under it are one event's. The Chart, Flows and activity tabs draw the
 *  cursor's day, `word` ("Today" at today): `after` is the moment the Flows
 *  tab's figures stand at, where they are the position just after the event,
 *  and `start` the first day drawn (absolute UTC). `note` says what the
 *  figures are where the event's own are not drawn: the day's last, or, for an
 *  event before the first day, that day's. Every other tab describes the
 *  selected event, or its run. */
export function placeWords(
  at: PlaceAt | null,
  tab: PaneTab,
  day: number | null,
  word: string,
  { after = null, start = null }: { after?: number | null; start?: number | null } = {},
): { word: string; time: number | null; note?: string } {
  // One transaction drawn as one card has its moment, as an event does.
  const run = at != null && at.ts == null;
  const own = at && (run ? daySpan(at.from, at.to) : dayStamp(at.ts!));
  if (tab !== "chart" && tab !== "flows" && tab !== "activity")
    return own ? { word: own, time: at!.ts } : { word, time: null };
  if (!at || !own || day == null)
    return after != null && !run ? { word: dayStamp(after), time: after } : { word, time: null };
  if (start != null && beforeStart(at, start))
    return { word: own, time: null, ...(tab !== "activity" ? { note: `figures at ${dayStamp(start * DAY)}` } : {}) };
  if (run) return { word: own, time: null };
  if (tab === "flows" && after != null) return { word: dayStamp(after), time: after };
  const close = tab !== "activity" && utcDay(at.ts!) === day;
  return { word, time: null, ...(close ? { note: "at the day’s close" } : {}) };
}

/** "12 Sep – 12 Oct '25": a run's first and last day. */
export function daySpan(from: number, to: number): string {
  const [a, b] = [dayStamp(from), dayStamp(to)];
  if (a === b) return b;
  const [year, other] = [a.slice(-4), b.slice(-4)];
  return `${year === other ? a.slice(0, -4) : a} – ${b}`;
}

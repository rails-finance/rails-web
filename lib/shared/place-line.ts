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

/** The Chart tab states the position right after the event, or a run's last;
 *  or keeps the day's close, and `why`. */
export interface PlaceAfter {
  why: string | null;
  /** What the event is a part of, where the position is right after that. */
  of?: string;
  /** What the collateral's figure leaves out ("without MORPHO"). */
  without?: string;
}

/** Whether the event, or the whole run, is older than the first day drawn. */
export const beforeStart = (at: PlaceAt | null, start: number) => at != null && utcDay(at.to) < start;

/** The line's date, and the time it was, as unix seconds, where the figures
 *  under it are one event's. The Chart and activity tabs draw the cursor's
 *  day, `word`, with `start` the first day drawn (absolute UTC); at today
 *  (`day` null, a closed position's `last` day)
 *  they keep the event's date. `note` says what the figures are
 *  where the event's own are not drawn: today's, the day's last, or, for an
 *  event before the first day, that day's. Every other tab describes the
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
    without: dayWithout,
  }: {
    start?: number | null;
    last?: number | null;
    after?: PlaceAfter | null;
    /** What the day's collateral leaves out, where the Chart tab draws the day. */
    without?: string;
  } = {},
): PlaceSaid {
  const said = wordsAt(at, tab, day, word, start, last, after);
  if (tab !== "chart" || !dayWithout || after?.why === null) return said;
  // The line has room for one reason: the part left out, before why the event's own is not drawn.
  const [note] = said.note?.split(": ") ?? [];
  return { ...said, ...(said.note ? { note, full: `${said.note}, ${dayWithout}` } : {}), without: dayWithout };
}

/** `full`: the whole note, where the line drops a part of it. */
type PlaceSaid = { word: string; time: number | null; note?: string; without?: string; full?: string };

function wordsAt(
  at: PlaceAt | null,
  tab: PaneTab,
  day: number | null,
  word: string,
  start: number | null,
  last: number | null,
  after: PlaceAfter | null,
): PlaceSaid {
  // One transaction drawn as one card has its moment, as an event does.
  const run = at != null && at.ts == null;
  const own = at && (run ? daySpan(at.from, at.to) : dayStamp(at.ts!));
  if (tab !== "chart" && tab !== "activity") return own ? { word: own, time: at!.ts } : { word, time: null };
  if (!at || !own) return { word, time: null };
  if (tab === "chart" && after) {
    const drawn = day == null && word === "Today" ? "figures at today" : "at the day’s close";
    if (after.why != null) return { word: own, time: null, note: `${drawn}: ${after.why}` };
    const without = after.without ? { without: after.without } : {};
    return run
      ? { word: own, time: null, note: `after its last event, ${formatTimestamp(at.to)}`, ...without }
      : { word: own, time: at.ts, ...(after.of ? { note: `after ${after.of}` } : {}), ...without };
  }
  if (day == null) {
    if (word === "Today") return { word: own, time: null, note: "figures at today" };
    const closing = tab !== "activity" && !run && utcDay(at.ts!) === last;
    return { word: own, time: null, ...(closing ? { note: "at the day’s close" } : {}) };
  }
  if (start != null && beforeStart(at, start))
    return { word: own, time: null, ...(tab !== "activity" ? { note: `figures at ${dayStamp(start * DAY)}` } : {}) };
  if (run) return { word: own, time: null };
  const close = tab !== "activity" && utcDay(at.ts!) === day;
  return { word, time: null, ...(close ? { note: "at the day’s close" } : {}) };
}

/** The line under an event's date where the charts stand over its figures: the
 *  moment they show, from the Chart tab's words for it (a time there is the
 *  event's), and `pressed` the day read on them. A group's charts stand on
 *  its last day until its last event is read. */
export function chartsNote(
  { time, note, without }: { time: number | null; note?: string; without?: string },
  pressed: string | null,
  onGroupsLastDay = false,
  /** What the day's collateral leaves out, where the charts draw a day. */
  dayWithout?: string,
): string | null {
  const any = note != null || time != null || onGroupsLastDay || dayWithout;
  // One line of a phone: with a part left out, it says little else.
  if (pressed) return !any ? null : dayWithout ? `${pressed}, ${dayWithout}` : `charts at ${pressed}`;
  if (without && without === dayWithout) return `charts ${without}`;
  const said = note ?? (time != null ? "right after this event" : onGroupsLastDay ? "at its last day’s close" : null);
  return said == null ? null : `charts ${said.replace(/^figures /, "")}${without ? `, ${without}` : ""}`;
}

/** "12 Sep – 12 Oct '25", or "17 – 20 Dec '26" in one month: a run's first
 *  and last day. */
export function daySpan(from: number, to: number): string {
  const [a, b] = [dayStamp(from), dayStamp(to)];
  if (a === b) return b;
  if (a.replace(/^\d+ /, "") === b.replace(/^\d+ /, "")) return `${a.split(" ")[0]} – ${b}`;
  const [year, other] = [a.slice(-4), b.slice(-4)];
  return `${year === other ? a.slice(0, -4) : a} – ${b}`;
}

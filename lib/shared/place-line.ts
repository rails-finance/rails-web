// What the pane's place line says (components/shared/lifetime-flows-combined.tsx
// `PlaceLine`; rails-ops reference/app-anatomy.md Z2.2).

import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import type { PaneTab } from "@/lib/shared/pane-tabs";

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

/** The line's date, and the time it was, as unix seconds, where the figures
 *  under it are one event's. The Chart, Flows and activity tabs draw the
 *  cursor's day, `word` ("Today" at today). `after` is the moment the Flows
 *  tab's figures stand at, where it draws the position just after the event;
 *  `close` says the figures are the day's last and the event may not be. Every
 *  other tab describes the selected event, or its run. */
export function placeWords(
  at: PlaceAt | null,
  tab: PaneTab,
  day: number | null,
  word: string,
  after: number | null = null,
): { word: string; time: number | null; close?: true } {
  const run = at != null && at.lo !== at.hi;
  const moment = tab === "chart" || tab === "flows" || tab === "activity";
  if (tab === "flows" && after != null && !run) return { word: dayStamp(after), time: after };
  if (!at || (moment && (day == null || !run))) {
    const here = day != null && at?.ts != null && Math.floor(at.ts / 86_400) === day;
    return { word, time: null, ...(here && tab !== "activity" ? { close: true as const } : {}) };
  }
  if (run) return { word: daySpan(at.from, at.to), time: null };
  return { word: dayStamp(at.ts ?? at.from), time: at.ts };
}

/** "12 Sep – 12 Oct '25": a run's first and last day. */
export function daySpan(from: number, to: number): string {
  const [a, b] = [dayStamp(from), dayStamp(to)];
  if (a === b) return b;
  const [year, other] = [a.slice(-4), b.slice(-4)];
  return `${year === other ? a.slice(0, -4) : a} – ${b}`;
}

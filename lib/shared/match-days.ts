// The UTC days that hold an event the timeline's filters leave, for the
// scrubber's fade (rails-ops reference/lifetime-flows-scrubber.md). Every one is
// known or none is stated: a day faded by guess would say it holds no match.

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { folderMatchDays, type FolderFilterAxes } from "@/lib/shared/timeline-folder-filter";

const DAY = 86_400;
const dayOf = (e: { timestamp: number }) => Math.floor(e.timestamp / DAY);

export interface MatchRow {
  folder: ServedFolder;
  /** How many of the group's events match; null where its header cannot say. */
  matched: number | null;
  /** The matches the answer carried. */
  members?: readonly { event: BaseActivityEvent }[];
}

/** A read group's events where the read holds every one: a group read in pages
 *  has more on a side whose cursor stands, and a stale answer is of another
 *  group than the page drew. */
export const wholeGroup = (
  read:
    | {
        status: string;
        events?: BaseActivityEvent[];
        stale?: boolean;
        pages?: { older: string | null; newer: string | null };
      }
    | undefined,
): readonly BaseActivityEvent[] | undefined =>
  read?.status === "ready" && !read.stale && !read.pages?.older && !read.pages?.newer ? read.events : undefined;

type Found = ReadonlySet<number> | "unread" | null;
/** The two name the same days. */
export const sameDays = (a: Found, b: Found): boolean =>
  a === b || (a instanceof Set && b instanceof Set && a.size === b.size && [...a].every((d) => b.has(d)));

/** Null where a group's matches are not known by day. */
export function matchDays(p: {
  /** The matches that stand outside a group. */
  events: readonly BaseActivityEvent[];
  groups: readonly MatchRow[];
  axes: FolderFilterAxes;
  /** A group's events, where the page has read every one (`wholeGroup`). */
  membersOf: (folder: ServedFolder) => readonly BaseActivityEvent[] | undefined;
  passes: (e: BaseActivityEvent) => boolean;
}): ReadonlySet<number> | null {
  const days = new Set(p.events.map(dayOf));
  for (const { folder, matched, members } of p.groups) {
    const known =
      members?.map((m) => dayOf(m.event)) ??
      p.membersOf(folder)?.filter(p.passes).map(dayOf) ??
      (matched == null ? null : folderMatchDays(folder, matched, p.axes));
    if (!known) return null;
    for (const d of known) days.add(d);
  }
  return days;
}

/** Why every day stands at full strength under a filter, and what the reader
 *  can do about it. */
export function allDaysWords(p: {
  /** The filter's answer, a group's events or the older ones are on their way. */
  reading: boolean;
  /** Matches not held load as the reader scrolls. */
  scrolls: boolean;
  /** Events not held load at a press: those in a gap, or the older ones, whose
   *  read can have failed. */
  press: "more" | "older" | "failed" | null;
  /** The list holds every event, and a group's matches have no known day. */
  groups: boolean;
}): string {
  if (p.reading) return "All days shown until every match is loaded.";
  if (p.scrolls) return "All days shown. Scroll to load more matches.";
  if (p.press === "failed") return "All days shown. The older events did not load.";
  if (p.press) return `All days shown. Load ${p.press === "more" ? "more" : "the older"} events to find every match.`;
  if (p.groups) return "All days shown. Load every event in the groups to find every match.";
  return "All days shown. This page does not hold every match.";
}

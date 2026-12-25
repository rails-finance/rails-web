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

/** Null where a group's matches are not known by day. */
export function matchDays(p: {
  /** The matches that stand outside a group. */
  events: readonly BaseActivityEvent[];
  groups: readonly MatchRow[];
  axes: FolderFilterAxes;
  /** A group's events, where the page has read them. */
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

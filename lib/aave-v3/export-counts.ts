// What an Aave V3 or SparkLend copy counts: the rows the timeline numbers, an
// account's e-mode changes among them.

import { emodeChangesNote } from "@/lib/aave-v3/markdown-sections";
import { numberedRows, type HeldTimeline } from "@/lib/shared/export-page";
import { countedTo, markdownTotalEvents, scopeNote, type MarkdownHistoryScope } from "@/lib/shared/markdown-history";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

export function aaveFamilyExportCounts({
  events,
  drawn,
  numbers,
  history,
  switchesRead,
}: {
  /** The account's events the page holds, oldest first. */
  events: BaseActivityEvent[];
  /** The same with the e-mode changes among them, and those with no number. */
  drawn: { rows: BaseActivityEvent[]; unnumbered?: ReadonlySet<string> };
  numbers: ReadonlyMap<string, number>;
  /** The scope of `events` alone. */
  history: MarkdownHistoryScope | undefined;
  switchesRead: "reading" | "failed" | "done";
}) {
  const eventNumberOf = (e: BaseActivityEvent) => numbers.get(e.id) ?? 0;
  const held = { sortedEvents: events, eventNumberOf, drawn };
  const rows = numberedRows(held);
  const counted = rows.length > events.length;
  const missing = emodeChangesNote(switchesRead, { any: drawn.rows.length > events.length, numbered: counted });
  const scope = countedTo(history, rows.length > 0 ? eventNumberOf(rows[rows.length - 1]) : 0);
  return {
    timeline: { ...held, missing } satisfies HeldTimeline,
    history: scope,
    scopeNote: scopeNote(
      scope,
      rows.length,
      "this wallet's whole history",
      false,
      counted ? "e-mode changes" : undefined,
    ),
    /** The rows the CSV holds, which e-mode changes are not among; null while the older events are uncounted. */
    csvEvents: markdownTotalEvents(events, history),
    /** The senders' sentence counts the account's events alone, and says so. */
    senders: (said: string | null) => (said && counted ? `${said} E-mode changes are not counted there.` : said),
  };
}

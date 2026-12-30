// How many of a position's events another address sent, for the sentence in its
// Learn more and in its Copy for LLM (ui-jobs 1287): each event card's own
// verdict (`externalActor`), counted over the rows the page holds, the folders
// the index served and the opening balance of the events before them. It reads nothing.

import {
  summariseExternalActors,
  withOpeningActors,
  type ActorFacts,
  type ExternalActorSummary,
} from "@/lib/shared/external-actor";
import type { MarkdownHistoryScope } from "@/lib/shared/markdown-history";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { folderMembers, withFolderActors } from "@/lib/shared/timeline-folder-reductions";

/** One row's facts, with its event kind in the index's word. */
export type SenderRow = ActorFacts & { wallet: string; kind: string };

export interface OtherSenders extends ExternalActorSummary {
  /** There can be more: older events' senders are not held, or an event's is not judged. */
  atLeast: boolean;
}

export interface HeldSenders {
  rows: readonly SenderRow[];
  /** What the page holds of the history: undefined where that is all of it. */
  history: MarkdownHistoryScope | undefined;
  folders?: readonly ServedFolder[] | null;
  /** The events before the rows, once read. */
  opening?: TimelineOpeningBalance | null;
  /** A row whose facts leave open who sent it. */
  unsaid: (row: SenderRow) => boolean;
  /** The kinds of event that can be such a row, for the events held only as counts. */
  unsaidKind: (kind: string) => boolean;
}

/** Null where none is known, and where the position's event count is not read. */
export function otherSenders({
  rows,
  history,
  folders,
  opening,
  unsaid,
  unsaidKind,
}: HeldSenders): OtherSenders | null {
  // An opening balance with no actor split leaves its events' senders open.
  const before = opening?.actors ? opening : null;
  const held = withOpeningActors(
    withFolderActors(summariseExternalActors([...rows]), folders),
    before?.actors,
    before?.totalEvents ?? 0,
  );
  const total = history ? history.totalEvents : held.total;
  if (held.external === 0 || total == null) return null;
  const open = (f: ServedFolder) => !f.actors || f.other > 0 || f.counts.some((c) => unsaidKind(c.key));
  return {
    ...held,
    total: Math.max(total, held.total),
    atLeast:
      total > rows.length + folderMembers(folders) + (before?.totalEvents ?? 0) ||
      rows.some(unsaid) ||
      (folders ?? []).some(open) ||
      (before?.byAction ?? []).some((c) => c.count > 0 && unsaidKind(c.key)),
  };
}

const n = (v: number) => v.toLocaleString("en-US");

/** The count as the sentence states it: "3", "at least 3". */
export const sendersCount = (s: OtherSenders): string => `${s.atLeast ? "at least " : ""}${n(s.external)}`;
export const sendersTotal = (s: OtherSenders): string => n(s.total);

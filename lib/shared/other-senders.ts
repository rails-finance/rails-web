// How many of a position's events another address sent, for the sentence in its
// Learn more and in its Copy for LLM (ui-jobs 1287): each event card's own
// verdict (`externalActor`), counted over the rows the page holds and the
// folders the index served. It reads nothing.

import { summariseExternalActors, type ActorFacts, type ExternalActorSummary } from "@/lib/shared/external-actor";
import type { MarkdownHistoryScope } from "@/lib/shared/markdown-history";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { folderMembers, withFolderActors } from "@/lib/shared/timeline-folder-reductions";

/** One row's facts, with its event kind in the index's own word. */
export type SenderRow = ActorFacts & { wallet: string; kind: string };

export interface OtherSenders extends ExternalActorSummary {
  /** There can be more: older events are not loaded, or a row's sender is not judged. */
  atLeast: boolean;
}

export interface HeldSenders {
  rows: readonly SenderRow[];
  /** What the page holds of the history: undefined where that is all of it. */
  history: MarkdownHistoryScope | undefined;
  folders?: readonly ServedFolder[] | null;
  /** A row whose facts leave open who sent it. */
  unsaid: (row: SenderRow) => boolean;
  /** The kinds of event that can be such a row, for a folder's members. */
  unsaidKind: (kind: string) => boolean;
}

/** Null where none is known, and where the position's event count is not read. */
export function otherSenders({ rows, history, folders, unsaid, unsaidKind }: HeldSenders): OtherSenders | null {
  const held = withFolderActors(summariseExternalActors([...rows]), folders);
  const total = history ? history.totalEvents : held.total;
  if (held.external === 0 || total == null) return null;
  const open = (f: ServedFolder) => !f.actors || f.other > 0 || f.counts.some((c) => unsaidKind(c.key));
  return {
    ...held,
    total: Math.max(total, held.total),
    atLeast: total > rows.length + folderMembers(folders) || rows.some(unsaid) || (folders ?? []).some(open),
  };
}

const n = (v: number) => v.toLocaleString("en-US");

/** The count as the sentence states it: "3", "at least 3". */
export const sendersCount = (s: OtherSenders): string => `${s.atLeast ? "at least " : ""}${n(s.external)}`;
export const sendersTotal = (s: OtherSenders): string => n(s.total);

// The newest events of a Pendle position in its page's sentences, for the
// page's copy (lib/shared/position-exports.ts; ui-jobs 1244).

import type { TellEvent } from "@/lib/shared/export-page";
import { eventLabel } from "@/lib/pendle/event-label";
import { pendleEventSentences } from "@/lib/pendle/event-sentences";
import type { PendleMarketTokens, PendleTimelineRow, PendleTokenMeta } from "@/lib/pendle/types";
import { EXPORT_SENTENCE_EVENTS, type ExportedEvent } from "@/lib/shared/export-sentences";
import { sentenceWords } from "@/lib/shared/sentence-words";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** One of the timeline's rows in its card's sentences, for its copy and the position's. */
export const tellPendleEvent =
  (
    rowOf: (e: BaseActivityEvent) => PendleTimelineRow | undefined,
    { tokens, meta }: { tokens: PendleMarketTokens; meta: Record<string, PendleTokenMeta> },
  ): TellEvent =>
  (e, notes) => {
    const row = rowOf(e);
    if (!row) return null;
    const said = pendleEventSentences(row, tokens, meta, "wallet").map((s) => sentenceWords(s, notes));
    return { title: eventLabel(row), sentences: said.every((s) => s != null) ? said : null };
  };

/** `held` oldest first; `notes` takes the key of each note a marked word opens. */
export function pendleExportEvents(
  held: readonly BaseActivityEvent[],
  numberOf: (e: BaseActivityEvent) => number,
  tell: TellEvent,
  notes: Set<string>,
): ExportedEvent[] {
  return held.slice(-EXPORT_SENTENCE_EVENTS).map((e) => ({
    n: numberOf(e) || null,
    timestamp: e.timestamp,
    ...(tell(e, notes) ?? { title: e.actionLabel, sentences: null }),
  }));
}

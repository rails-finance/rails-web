// The newest events of a Pendle position in its page's sentences, for the
// page's copy (lib/shared/position-exports.ts; ui-jobs 1244).

import { eventLabel } from "@/lib/pendle/event-label";
import { pendleEventSentences } from "@/lib/pendle/event-sentences";
import type { PendleMarketTokens, PendleTimelineRow, PendleTokenMeta } from "@/lib/pendle/types";
import { EXPORT_SENTENCE_EVENTS, type ExportedEvent } from "@/lib/shared/export-sentences";
import { sentenceWords } from "@/lib/shared/sentence-words";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** `held` oldest first; `notes` takes the key of each note a marked word opens. */
export function pendleExportEvents(
  held: readonly BaseActivityEvent[],
  numberOf: (e: BaseActivityEvent) => number,
  rowOf: (e: BaseActivityEvent) => PendleTimelineRow | undefined,
  { tokens, meta }: { tokens: PendleMarketTokens; meta: Record<string, PendleTokenMeta> },
  notes: Set<string>,
): ExportedEvent[] {
  return held.slice(-EXPORT_SENTENCE_EVENTS).map((e): ExportedEvent => {
    const at = { n: numberOf(e) || null, timestamp: e.timestamp };
    const row = rowOf(e);
    if (!row) return { ...at, title: e.actionLabel, sentences: null };
    const said = pendleEventSentences(row, tokens, meta, "wallet").map((s) => sentenceWords(s, notes));
    return { ...at, title: eventLabel(row), sentences: said.every((s) => s != null) ? said : null };
  });
}

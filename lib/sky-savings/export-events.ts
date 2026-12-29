// The newest events of a Sky Savings position in its page's sentences, for the
// page's copy (lib/shared/position-exports.ts; ui-jobs 1244).

import type { TellEvent } from "@/lib/shared/export-page";
import { EXPORT_SENTENCE_EVENTS, type ExportedEvent } from "@/lib/shared/export-sentences";
import { sentenceWords } from "@/lib/shared/sentence-words";
import { isSkySavingsEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { skyT1Caption } from "@/lib/sky-savings/event-label";
import { skyEventBullets, type SkyPreviousEvent } from "@/lib/sky-savings/explainer-clauses";

/** One of the timeline's rows in its card's sentences, for its copy and the position's. */
export const tellSkyEvent =
  (previousOf: ReadonlyMap<string, SkyPreviousEvent | null | undefined>): TellEvent =>
  (e, notes) => {
    if (!isSkySavingsEvent(e)) return null;
    const said = skyEventBullets(e.context.data, previousOf.get(e.id)).map((b) => sentenceWords(b, notes));
    return {
      title: skyT1Caption(e.context.data),
      sentences: said.some((s) => s == null) ? null : (said as string[]),
    };
  };

/** `held` oldest first; `notes` takes the key of each note a marked word opens. */
export function skyExportEvents(
  held: readonly BaseActivityEvent[],
  numberOf: (e: BaseActivityEvent) => number,
  previousOf: ReadonlyMap<string, SkyPreviousEvent | null | undefined>,
  notes: Set<string>,
): ExportedEvent[] {
  const tell = tellSkyEvent(previousOf);
  return held.slice(-EXPORT_SENTENCE_EVENTS).map((e) => ({
    n: numberOf(e),
    timestamp: e.timestamp,
    ...(tell(e, notes) ?? { title: e.actionLabel, sentences: null }),
  }));
}

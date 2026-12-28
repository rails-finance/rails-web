// A Liquity V2 Trove's newest events in the page's sentences, for the position's
// copy (lib/liquity/trove-to-markdown.ts; ui-jobs 1244). Each from the rows and
// the replay the page holds.

import {
  claimSentences,
  type CollSurplusClaimEvent,
} from "@/components/protocol/liquity-family/coll-surplus-claim-words";
import type { CollSurplusState } from "@/components/protocol/liquity-family/coll-surplus-context";
import { explanationRuns } from "@/lib/liquity/event-prose";
import { liquityEventProseHeld, type LiquityEvent, type LiquityHeld } from "@/lib/liquity/event-prose-held";
import { troveEventLabel } from "@/lib/liquity/trove-to-markdown";
import { EXPORT_SENTENCE_EVENTS, type ExportedEvent } from "@/lib/shared/export-sentences";
import { sentenceWords } from "@/lib/shared/sentence-words";
import { isCollSurplusClaimEvent, isLiquityEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** A claim's sentences; null where one cannot be read. */
function claimWords(event: CollSurplusClaimEvent): string[] | null {
  const said = claimSentences(event).map((s) => sentenceWords(s));
  return said.every((s) => s != null) ? said : null;
}

/** The newest `EXPORT_SENTENCE_EVENTS` of `events` (oldest first), each before
 *  its table row's number and under its action. */
export function troveExportEvents(
  events: BaseActivityEvent[],
  numberOf: (e: BaseActivityEvent) => number,
  held: LiquityHeld,
  surplus: CollSurplusState | null,
): ExportedEvent[] {
  const from = Math.max(0, events.length - EXPORT_SENTENCE_EVENTS);
  return events.slice(from).flatMap((e, i) => {
    const at = { n: numberOf(e), timestamp: e.timestamp, title: troveEventLabel(e) ?? "" };
    if (isCollSurplusClaimEvent(e)) return [{ ...at, sentences: claimWords(e) }];
    if (!isLiquityEvent(e)) return [];
    const credited = surplus?.creditTx.toLowerCase() === e.txHash.toLowerCase() ? surplus.claimed : null;
    const claim = e.context.data.operation === "liquidate" ? credited : null;
    const prose = liquityEventProseHeld(e as LiquityEvent, events[from + i - 1], claim?.timestamp, held);
    return [{ ...at, sentences: explanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)) }];
  });
}

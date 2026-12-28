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

/** The sentences that need the read of the surplus: whether it was claimed, and
 *  the loss counted after it. */
const OF_SURPLUS = new Set(["liq.surplus", "liq.loss"]);

/** A liquidation that left the borrower collateral, whose claim is not read. */
const awaitsSurplus = (e: BaseActivityEvent, surplus: CollSurplusState | null): boolean =>
  isLiquityEvent(e) &&
  e.context.data.operation === "liquidate" &&
  (e.context.data.liquidation?.collSurplus ?? 0) > 0 &&
  surplus?.creditTx.toLowerCase() !== e.txHash.toLowerCase();

/** What the sentences of `troveExportEvents` were written without, for the head
 *  of the copy. `replayed`: the page's running totals are worked out. */
export function troveExportUnread(
  events: BaseActivityEvent[],
  surplus: CollSurplusState | null,
  replayed: boolean,
): string[] {
  const told = events.slice(-EXPORT_SENTENCE_EVENTS);
  return [
    ...(replayed
      ? []
      : [
          "The Trove's running totals weren't ready when this was copied, so each event's sentences take their amounts from that event alone.",
        ]),
    ...(told.some((e) => awaitsSurplus(e, surplus))
      ? [
          "Whether the collateral left after the liquidation was claimed wasn't read when this was copied, so the sentences on it are left out.",
        ]
      : []),
  ];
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
  return events.slice(from).map((e, i): ExportedEvent => {
    const at = { n: numberOf(e), timestamp: e.timestamp, title: troveEventLabel(e) ?? "" };
    if (isCollSurplusClaimEvent(e)) return { ...at, sentences: claimWords(e) };
    if (!isLiquityEvent(e)) return { ...at, title: at.title || e.actionLabel, sentences: null };
    const credited = surplus?.creditTx.toLowerCase() === e.txHash.toLowerCase() ? surplus.claimed : null;
    const claim = e.context.data.operation === "liquidate" ? credited : null;
    const prose = liquityEventProseHeld(e as LiquityEvent, events[from + i - 1], claim?.timestamp, held);
    const said = explanationRuns(prose).flatMap((run) => run.sentences);
    const open = awaitsSurplus(e, surplus);
    return { ...at, sentences: said.filter((s) => !open || !OF_SURPLUS.has(s.sentence_id)).map((s) => s.text) };
  });
}

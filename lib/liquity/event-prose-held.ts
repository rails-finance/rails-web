// A Liquity V2 event's prose from what the Trove's page holds: the card draws it
// (components/protocol/liquity/event-prose-render.tsx) and the position's copy
// words it (lib/liquity/trove-export-events.ts).

import { liquityEventProse, type LiquityEventProse, type LiquityProseInput } from "@/lib/liquity/event-prose";
import { liquityEventDecimals } from "@/lib/liquity/event-ledgers";
import { focusEventOf, type FocusEvent } from "@/lib/shared/flow-focus";
import type { FlowModel } from "@/lib/shared/flows-timeline";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";

export type LiquityEvent = BaseActivityEvent & { context: { protocol: "liquity-v2-troves"; data: LiquityContext } };

export interface LiquityHeld {
  /** The page's replay; null until it is worked out. */
  model: FlowModel | null;
  events?: FocusEvent[];
  /** Today's oracle price for the collateral. */
  currentPrice?: number;
  /** The branch's shutdown time, where the page read one. */
  shutdownAt: number | null;
}

/** `claim`: of the surplus this event credited (`LiquityProseInput.surplusClaimed`). */
export function liquityEventProseHeld(
  event: LiquityEvent,
  previousEvent: BaseActivityEvent | undefined,
  claim: LiquityProseInput["surplusClaimed"],
  { model, events, currentPrice, shutdownAt }: LiquityHeld,
): LiquityEventProse {
  return liquityEventProse({
    ctx: event.context.data,
    event,
    previousEvent,
    currentEvent: event,
    currentPrice,
    ledger: events ? focusEventOf(events, event.id) : null,
    collDecimals: model && events ? liquityEventDecimals(model, events, event.id, "collateral") : null,
    debtDecimals: model && events ? liquityEventDecimals(model, events, event.id, "debt") : null,
    surplusClaimed: claim,
    shutdownAt,
  });
}

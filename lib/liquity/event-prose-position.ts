// A Liquity V2 trove's events run through the prose generator, the way the
// trove page runs them: the replay (lib/shared/liquity-flows.ts), each event's
// ledgers and decimals, then liquityEventProse. The test exports
// (scripts/exports-liquity-v2.mjs) and the JSON route
// (app/api/liquity-v2/event-prose/route.ts) call it with what they read; it
// reads nothing.

import { settleRunMoves } from "@/lib/liquity/run-moves";
import { liquityV2PriceNote } from "@/lib/liquity-v2/price-notes";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import type { TroveSummary } from "@/types/api/trove";
import { isLiquityEvent } from "@/lib/shared/types/event-shape";
import { liquityFlowTimeline, liquityFocusEvents, liquityV2FlowEvents } from "@/lib/shared/liquity-flows";
import { buildFlowModel } from "@/lib/shared/flows-timeline";
import { liquityEventDecimals, liquityEventLedger } from "@/lib/liquity/event-ledgers";
import { liquityEventProse, type LiquityEventContext, type LiquityEventProse } from "@/lib/liquity/event-prose";
import type { LiquityEventLedgers } from "@/lib/liquity/event-markdown";
import type { DayObs } from "@/lib/shared/price-series";
import { compareEventsInOrder } from "@/lib/shared/event-order";

type LiquityEvent = BaseActivityEvent & { context: { protocol: "liquity-v2-troves"; data: LiquityContext } };

export interface LiquityProseRow {
  event: LiquityEvent;
  p: LiquityEventProse;
  l3: LiquityEventLedgers | null;
  c: LiquityEventContext;
}

/** A trove's Liquity V2 events in the trove page's order, the order they
 *  happened (lib/shared/event-order.ts). */
export function liquityTroveHistory(events: BaseActivityEvent[]): LiquityEvent[] {
  return settleRunMoves(events).filter(isLiquityEvent).sort(compareEventsInOrder);
}

export interface LiquityPositionInput {
  branch: string;
  troveId: string;
  /** The trove's whole history, in liquityTroveHistory's order. */
  events: LiquityEvent[];
  trove: TroveSummary | null;
  /** The branch's daily price, `[UTC day, usd, block?]` ascending, where read. */
  dailyColl: DayObs[] | null;
  /** Today's oracle price for the branch's collateral. */
  priceToday: number | undefined;
  /** Unix seconds now. */
  now: number;
  /** The site the event links point at. */
  site: string;
}

/** Every event of the trove, as the page's generator sees it. */
export function liquityPositionProse(input: LiquityPositionInput): LiquityProseRow[] {
  const { branch, troveId, events, trove, priceToday } = input;
  const collSym = trove?.collateralType ?? branch;
  const debtSym = events[0]?.context.data.assetType || "BOLD";
  const flowEvents = liquityV2FlowEvents(events);
  const tl = liquityFlowTimeline(flowEvents, {
    collSymbol: collSym,
    debtSymbol: debtSym,
    surplusClaimed: false,
    now: input.now,
    dailyColl: input.dailyColl,
    priceNote: liquityV2PriceNote(collSym),
    live: trove?.status === "open" ? { price: priceToday ?? null } : null,
  });
  const model = tl ? buildFlowModel(tl) : null;
  const focusEvents = liquityFocusEvents(flowEvents, collSym, debtSym);
  const owner = trove ? (trove.status === "open" ? trove.owner : trove.lastOwner) : null;
  return events.map((event, i) => {
    const p = liquityEventProse({
      ctx: event.context.data,
      event,
      previousEvent: i > 0 ? events[i - 1] : undefined,
      currentEvent: event,
      currentPrice: priceToday,
      ledger: focusEvents.find((e) => e.id === event.id) ?? null,
      collDecimals: model ? liquityEventDecimals(model, focusEvents, event.id, "collateral") : null,
      debtDecimals: model ? liquityEventDecimals(model, focusEvents, event.id, "debt") : null,
    });
    const l3 = model
      ? {
          collateral: liquityEventLedger(model, focusEvents, event.id, "collateral"),
          debt: liquityEventLedger(model, focusEvents, event.id, "debt"),
        }
      : null;
    const url = `${input.site}/ethereum/liquity-v2/trove/${branch}/${troveId}/event/${encodeURIComponent(event.id)}`;
    const c = { troveId, owner, n: i + 1, total: events.length, url, timestamp: event.timestamp };
    return { event, p, l3, c };
  });
}

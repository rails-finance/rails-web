"use client";

// A Sky Savings position on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): Sky's parts, from what the page has read.

import { copiedCards, type EventTelling } from "@/components/shared/event-copy-context";
import type { ReactNode } from "react";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import {
  PositionPage,
  type PositionFlows,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { SKY_READ_AFTER } from "@/components/protocol/sky-savings/read-after";
import { SkySavingsEventCard } from "@/components/protocol/sky-savings/sky-savings-event-card";
import { isSkySavingsEvent } from "@/lib/shared/types/event-shape";
import type { SkyPreviousEvent } from "@/lib/sky-savings/explainer-clauses";
import { skySavingsExplorer } from "@/lib/sky-savings/explorer";
import type { SkyLifetimeTotals } from "@/lib/sky-savings/flows";
import { skyFlowsExplanation } from "@/lib/sky-savings/flows-explanation";
import { skyFlowsContent } from "@/lib/sky-savings/learn-more";
import type { SkyPosition } from "@/lib/sky-savings/types";

export interface SkySavingsPositionPageProps extends Pick<PositionTimeline, "tl" | "notice" | "notes" | "liveNotes"> {
  position: SkyPosition;
  heading: ReactNode;
  overview: ReactNode;
  previousOf: ReadonlyMap<string, SkyPreviousEvent | null | undefined>;
  totals: SkyLifetimeTotals | null;
  /** The block the gate compared every balance at. */
  checkedBlock: number;
  /** Null where the day rows or the rates were not read. */
  flowTimeline: FlowTimeline | null;
  flowsRead: boolean;
  over: PositionFlows["over"];
  /** An event in words, for its Copy for LLM. */
  copies: EventTelling;
}

export function SkySavingsPositionPage({
  position,
  heading,
  overview,
  previousOf,
  totals,
  checkedBlock,
  flowTimeline,
  flowsRead,
  over,
  copies,
  ...served
}: SkySavingsPositionPageProps) {
  const timeline: PositionTimeline = {
    ...served,
    closed: position.status !== "open",
    liveWindow: { none: "Sky Savings has no rate-change cooldown.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    persistKeyPrefix: "sky-savings",
    eventPage: (slot) => skySavingsExplorer.eventPage({ ...slot, holder: position.holder }),
    emptyLabel: "No sUSDS event names this address.",
    renderCard: copiedCards(copies, (event, meta) =>
      isSkySavingsEvent(event) ? (
        <SkySavingsEventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          previous={previousOf.get(event.id)}
        />
      ) : null,
    ),
  };
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={null}
      focus={null}
      map={{ none: "Not a lending or CDP explorer, so no rail map.", standard: "S280" }}
      activity={{ off: "The Savings Rate's changes have no tab yet.", standard: "S87" }}
      flows={{
        read: flowsRead ? "done" : "failed",
        timeline: flowTimeline,
        over,
        after: SKY_READ_AFTER,
        explanation: skyFlowsExplanation(position, totals, checkedBlock),
        inText: "all",
        learnMore: skyFlowsContent(),
        againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
      }}
      around={null}
      timeline={timeline}
    />
  );
}

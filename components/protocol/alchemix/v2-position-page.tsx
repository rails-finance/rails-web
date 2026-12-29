"use client";

// An Alchemix V2 account on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): V2's parts, from what the page has read.

import { copiedCards, type EventTelling } from "@/components/shared/event-copy-context";
import type { ReactNode } from "react";
import { PositionPage, type PositionTimeline } from "@/components/shared/position-page/position-page";
import { AlchemixV2EventCard } from "@/components/protocol/alchemix/v2-event-card";
import { alchemixExplorer } from "@/lib/alchemix/explorer";
import type { AlchemixDeployment } from "@/lib/alchemix/lines";
import { alchemixMarketWord } from "@/lib/alchemix/naming";
import type { AlchemixV2Event } from "@/lib/alchemix/v2-lines";
import { isAlchemixV2Event } from "@/lib/shared/types/event-shape";
import type { AlchemixV2PositionSummary } from "@/types/api/alchemix";

export function AlchemixV2PositionPage({
  deployment,
  position,
  events,
  heading,
  overview,
  tl,
  copies,
}: {
  deployment: AlchemixDeployment;
  position: AlchemixV2PositionSummary;
  events: AlchemixV2Event[];
  heading: ReactNode;
  overview: ReactNode;
  /** An event in words, for its Copy for LLM. */
  copies: EventTelling;
} & Pick<PositionTimeline, "tl">) {
  const timeline: PositionTimeline = {
    tl,
    closed: true,
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    persistKeyPrefix: "alchemix-v2",
    emptyLabel: "No events recorded for this position",
    eventPage: (slot) =>
      alchemixExplorer.eventPage({
        ...slot,
        deployment,
        kind: "v2",
        lineName: alchemixMarketWord(position.syntheticSymbol, "v2"),
        syntheticSymbol: position.syntheticSymbol,
        id: position.account,
        owner: null,
        rows: events,
      }),
    renderCard: copiedCards(copies, (event, meta) =>
      isAlchemixV2Event(event) ? (
        <AlchemixV2EventCard event={event as AlchemixV2Event} isLast={meta.isLast} eventNumber={meta.eventNumber} />
      ) : null,
    ),
  };
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={null}
      focus={null}
      flows={{
        none: "V2's events do not say what an account held or owed after each, and yield paid its debt down with no event.",
        standard: "S70",
      }}
      map={{ none: "V2 has closed, so it has no market to map.", standard: "S280" }}
      activity={{ none: "V2 has closed, so nothing the whole market does can change this account.", standard: "S87" }}
      around={null}
      timeline={timeline}
    />
  );
}

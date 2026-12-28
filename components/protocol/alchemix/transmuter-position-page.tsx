"use client";

// A Transmuter position on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): the Transmuter's parts, from what the page
// has read.

import { useMemo, type ReactNode } from "react";
import { PositionPage, type PositionTimeline } from "@/components/shared/position-page/position-page";
import { TransmuterEventCard } from "@/components/protocol/alchemix/transmuter-event-card";
import type { TimelineRunSpec } from "@/components/shared/chain-truth-timeline";
import { alchemixExplorer } from "@/lib/alchemix/explorer";
import type { AlchemixDeployment } from "@/lib/alchemix/lines";
import { logIndexOf, withRiders } from "@/lib/alchemix/riding-transfers";
import type { TransmuterEarlyClaim } from "@/lib/alchemix/transmuter-early-claim";
import type { TransmuterEvent } from "@/lib/alchemix/transmuter-lines";
import { isTransmuterEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { AlchemixTransmuterPositionSummary } from "@/types/api/alchemix";

export function TransmuterPositionPage({
  deployment,
  position: p,
  events,
  ridersByTx,
  mytSymbol,
  holders,
  early,
  heading,
  overview,
  tl,
}: {
  deployment: AlchemixDeployment;
  position: AlchemixTransmuterPositionSummary;
  events: TransmuterEvent[];
  /** The NFT's transfers that ride a deposit's or a claim's card. */
  ridersByTx: Parameters<typeof withRiders<TransmuterEvent>>[1];
  mytSymbol: string;
  /** Who held the position, lower case: a leg one of them sent paid the gas. */
  holders: string[];
  early: TransmuterEarlyClaim | null;
  heading: ReactNode;
  overview: ReactNode;
} & Pick<PositionTimeline, "tl">) {
  // One transaction, one card: a deposit's mint and PositionCreated, a claim's
  // hop, burn and PositionClaimed.
  const runs: TimelineRunSpec[] = useMemo(
    () => [
      {
        asOneEvent: true,
        match: isTransmuterEvent,
        min: 2,
        sameRun: (prev: BaseActivityEvent, next: BaseActivityEvent) => prev.txHash === next.txHash,
        render: (run, meta) => {
          const legs = withRiders(
            (run.filter(isTransmuterEvent) as TransmuterEvent[]).sort((a, b) => logIndexOf(a) - logIndexOf(b)),
            ridersByTx,
          );
          return (
            <TransmuterEventCard
              key={legs[0].id}
              legs={legs}
              mytSymbol={mytSymbol}
              holders={holders}
              isLast={meta.isLast}
              early={early}
            />
          );
        },
      },
    ],
    [mytSymbol, ridersByTx, early, holders],
  );
  const timeline: PositionTimeline = {
    tl,
    runs,
    boundary: null,
    closed: p.status === "claimed",
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    persistKeyPrefix: "alchemix-v3",
    emptyLabel: "No events recorded for this position",
    eventPage: (slot) =>
      alchemixExplorer.eventPage({
        ...slot,
        deployment,
        kind: "transmuter",
        lineName: p.lineDisplayName,
        syntheticSymbol: p.syntheticSymbol,
        id: p.nftId,
        owner: p.owner ?? p.claim?.claimer ?? null,
        claimed: p.owner == null,
        rows: events,
      }),
    renderCard: (event, meta) =>
      isTransmuterEvent(event) ? (
        <TransmuterEventCard
          legs={withRiders([event as TransmuterEvent], ridersByTx)}
          mytSymbol={mytSymbol}
          holders={holders}
          isLast={meta.isLast}
          eventNumber={meta.eventNumber}
          early={early}
        />
      ) : null,
  };
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={null}
      focus={null}
      flows={{
        none: "A position is one deposit and one claim, and what it holds does not change between them.",
        standard: "S70",
      }}
      map={{ none: "Nothing the market does moves a deposit, so there is no map of it.", standard: "S280" }}
      activity={{ none: "Nothing the whole market does changes this position.", standard: "S87" }}
      around={null}
      timeline={timeline}
    />
  );
}

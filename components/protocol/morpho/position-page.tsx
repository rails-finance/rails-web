"use client";

// A Morpho Blue market position on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address. Ethereum's
// page alone: Base and Arbitrum draw morpho-market-position-page.tsx.

import type { ReactNode } from "react";
import type { useMorphoFlows } from "@/hooks/useMorphoFlows";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isMorphoEvent } from "@/lib/shared/types/event-shape";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { MorphoEventCard } from "@/components/protocol/morpho/morpho-event-card";
import { MorphoFlowsNote, morphoFlowsContent } from "@/components/protocol/morpho/morpho-flows-note";
import { morphoExplorer } from "@/lib/morpho/explorer";
import { splitMorphoPositionId } from "@/lib/morpho/position-id";
import { MorphoNeighboursProvider } from "@/lib/morpho/timeline-neighbours";
import { MORPHO_FOLDER_REGISTER, MORPHO_LIQUIDATION_RUNS } from "@/lib/morpho/timeline-runs";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the pane and the event cards, which hold the receipts scopes";

export interface MorphoPositionPageProps
  extends Pick<PositionTimeline, "tl" | "closed" | "segments" | "readFolderMembers" | "emptyLabel"> {
  /** `<marketId>-<user>`, as it appears in the URL. */
  positionId: string;
  /** The market and its tokens; null where the index holds no row. */
  market: { label: string; loanSymbol: string; collateralSymbol: string | null } | null;
  /** The chain shows a supply and no borrowing. */
  supplyOnly: boolean;
  heading: ReactNode;
  /** The overview, or the position's slot while its read is out. */
  overview: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  events: BaseActivityEvent[];
  folders: readonly ServedFolder[] | null;
  flows: ReturnType<typeof useMorphoFlows>;
}

export function MorphoPositionPage({
  positionId,
  market,
  supplyOnly,
  heading,
  overview,
  onEventPage,
  events,
  folders,
  flows,
  ...served
}: MorphoPositionPageProps) {
  const { market: marketId, user } = splitMorphoPositionId(positionId);
  const timeline: PositionTimeline = {
    ...served,
    liveWindow: { off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    csvExportCeiling: INDEX_ROW_CEILING,
    // `MorphoEventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "morpho",
    eventPage: (slot) =>
      morphoExplorer.eventPage({
        ...slot,
        marketId,
        marketLabel: market?.label ?? null,
        wallet: user,
        deployment: "ethereum",
      }),
    // The spec groups the flat answer; the register draws the folders the
    // index served. One is in force on a given load.
    runs: MORPHO_LIQUIDATION_RUNS,
    folderRegister: MORPHO_FOLDER_REGISTER,
    renderCard: (event, meta) =>
      isMorphoEvent(event) ? (
        <MorphoEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
      ) : null,
  };
  const around = (list: ReactNode) => (
    <MorphoNeighboursProvider events={events} folders={folders}>
      {list}
    </MorphoNeighboursProvider>
  );
  if (onEventPage)
    return <PositionEventPage heading={heading} timeline={timeline} around={around} focus={flows.focus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={null}
      focus={flows.focus}
      map={{ off: "The account's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Redemptions are a Liquity V2 mechanism.", standard: "S87" }}
      flows={
        market
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over: flows.over,
              explanation: (
                <div className="space-y-2 text-sm text-rb-500">
                  <MorphoFlowsNote
                    facts={flows.facts}
                    loanSymbol={market.loanSymbol}
                    collSymbol={market.collateralSymbol}
                    name="Morpho Blue"
                  />
                </div>
              ),
              learnMore: morphoFlowsContent("Morpho Blue"),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : supplyOnly
            ? { none: "The index lists no events for a supply, so no flows are drawn.", standard: "S70" }
            : undefined
      }
      around={around}
      timeline={timeline}
    />
  );
}

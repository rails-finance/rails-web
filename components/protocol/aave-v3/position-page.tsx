"use client";

// Aave V3's account on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import { useCallback, type ComponentProps, type ReactNode } from "react";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAaveV3Event } from "@/lib/shared/types/event-shape";
import type { ChainTruthTowerData } from "@/lib/shared/chain-truth-economics";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import type { FlowSeriesSource } from "@/components/shared/lifetime-flows-scrubber";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import {
  PositionEventPage,
  PositionPage,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { AaveFamilyEmodeSwitchCard } from "@/components/protocol/aave-v3/aave-family-emode-switch-card";
import { AaveV3CtEventCard } from "@/components/protocol/aave-v3/aave-v3-ct-event-card";
import { MARKET_NAME, type AaveV3MarketKey } from "@/lib/aave-v3/asset-catalog";
import { aaveV3EconomicsContent, aaveV3EconomicsExplanation } from "@/lib/aave-v3/economics-explanation";
import type { aaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
import { aaveV3Explorer } from "@/lib/aave-v3/explorer";
import { aaveV3FlowMarks } from "@/lib/aave-v3/flows-timeline";
import { hfLabelV3 } from "@/lib/aave-v3/position-state";
import { AAVE_V3_FOLDER_REGISTER, AAVE_V3_TIMELINE_RUNS } from "@/lib/aave-v3/timeline-runs";

type AaveV3Event = ComponentProps<typeof AaveV3CtEventCard>["event"];

export interface AaveV3PositionPageProps
  extends Pick<
    PositionTimeline,
    | "tl"
    | "closed"
    | "notice"
    | "notes"
    | "liveNotes"
    | "liveNotesPending"
    | "segments"
    | "readFolderMembers"
    | "emptyLabel"
  > {
  wallet: string;
  market: AaveV3MarketKey;
  heading: ReactNode;
  /** The overview, or the position's slot while its read is out. */
  overview: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  events: BaseActivityEvent[];
  neighbours: ReturnType<typeof aaveV3Neighbours<AaveV3Event>>;
  /** The blocks holding several of the owner's transactions. */
  sharedBlocks: ReadonlySet<number>;
  pool: ComponentProps<typeof AaveFamilyEmodeSwitchCard>["pool"];
  /** The ledger's figures; null until the position is read. */
  tower: ChainTruthTowerData | null;
  flowTimeline: FlowTimeline | null;
  flowSeries: FlowSeriesSource;
  flowFocus: FlowFocusValue;
  flowsRead: FlowsRead;
  levels: FlowsLevelsAsk;
}

export function AaveV3PositionPage({
  wallet,
  market,
  heading,
  overview,
  onEventPage,
  events,
  neighbours,
  sharedBlocks,
  pool,
  tower,
  flowTimeline,
  flowSeries,
  flowFocus,
  flowsRead,
  levels,
  ...served
}: AaveV3PositionPageProps) {
  const over = useCallback(
    (only: ReadonlySet<string>) => aaveV3FlowMarks(events.filter((e) => only.has(e.id))),
    [events],
  );
  const timeline: PositionTimeline = {
    ...served,
    liveWindow: { off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    // The queued export (rails-ops decision 0029) has no row cap: the card
    // offers the CSV whenever the total is known.
    csvExportCeiling: null,
    // `AaveV3CtEventCard`'s persist prefix: a landed card opens on its first
    // mount.
    persistKeyPrefix: "aave-v3",
    eventPage: (slot) =>
      aaveV3Explorer.eventPage({
        ...slot,
        market: MARKET_NAME[market] ?? "Core",
        wallet,
        deployment: "ethereum",
        siblings: neighbours.get(slot.event.id)?.siblings,
      }),
    // The specs group the flat answer; the register draws the folders the
    // index served. One is in force on a given load.
    runs: AAVE_V3_TIMELINE_RUNS,
    folderRegister: AAVE_V3_FOLDER_REGISTER,
    renderCard: (event, meta) => {
      if (!isAaveV3Event(event)) return null;
      const shared = sharedBlocks.has(event.blockNumber);
      const sw = event.context.data.emodeSwitch;
      return sw ? (
        <AaveFamilyEmodeSwitchCard
          event={event}
          sw={sw}
          pool={pool}
          persistPrefix="aave-v3"
          hfFormat={hfLabelV3}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          market={shared ? undefined : `chain:${market}`}
        />
      ) : (
        <AaveV3CtEventCard
          event={event as AaveV3Event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          market={market}
          siblings={neighbours.get(event.id)?.siblings}
          previous={neighbours.get(event.id)?.previous}
          sharedBlock={shared}
        />
      );
    },
  };
  if (onEventPage) return <PositionEventPage heading={heading} timeline={timeline} around={null} focus={flowFocus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={null}
      focus={flowFocus}
      map={{ off: "The account's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Redemptions are a Liquity V2 mechanism.", standard: "S87" }}
      flows={
        tower
          ? {
              read: flowsRead,
              timeline: flowTimeline,
              over,
              series: flowSeries,
              levels,
              explanation: aaveV3EconomicsExplanation(tower),
              learnMore: aaveV3EconomicsContent({}, tower),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={null}
      timeline={timeline}
    />
  );
}

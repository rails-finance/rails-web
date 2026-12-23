"use client";

// SparkLend's account on the shared position page
// (components/shared/position-page/position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import { useCallback, type ReactNode } from "react";
import { usePageFixture } from "@/components/shared/page-fixture";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isSparkEvent } from "@/lib/shared/types/event-shape";
import type { AaveV3TowerData } from "@/lib/aave-v3/chain-truth-tower";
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
import { SparkEventCard } from "@/components/protocol/spark/spark-event-card";
import type { aaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
import { sparkEconomicsContent, sparkEconomicsExplanation } from "@/lib/spark/economics-explanation";
import { sparkExplorer } from "@/lib/spark/explorer";
import { sparkFlowMarks } from "@/lib/spark/flows-timeline";
import { isGatewayWithdrawal, type SparkTimelineEvent } from "@/lib/spark/liquidation-fee";
import { SPARK_POOL_IDENTITY } from "@/lib/spark/pool-identity";
import { SPARK_FOLDER_REGISTER, SPARK_TIMELINE_RUNS } from "@/lib/spark/timeline-runs";

export interface SparkPositionPageProps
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
  heading: ReactNode;
  /** The overview, or the position's slot while its read is out. */
  overview: ReactNode;
  /** What the account's state means for its holder now. */
  accountNotice: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
  events: BaseActivityEvent[];
  /** `events` is the account's whole history. */
  wholeHistory: boolean;
  neighbours: ReturnType<typeof aaveV3Neighbours<SparkTimelineEvent>>;
  /** The blocks holding several of the owner's transactions. */
  sharedBlocks: ReadonlySet<number>;
  /** The ledger's figures; null until the position is read. */
  tower: AaveV3TowerData | null;
  /** The symbols of the debts the account holds now. */
  heldDebts: string[];
  flowTimeline: FlowTimeline | null;
  flowSeries: FlowSeriesSource;
  flowFocus: FlowFocusValue;
  flowsRead: FlowsRead;
  levels: FlowsLevelsAsk;
}

export function SparkPositionPage({
  wallet,
  heading,
  overview,
  accountNotice,
  onEventPage,
  events,
  wholeHistory,
  neighbours,
  sharedBlocks,
  tower,
  heldDebts,
  flowTimeline,
  flowSeries,
  flowFocus,
  flowsRead,
  levels,
  ...served
}: SparkPositionPageProps) {
  const fixture = usePageFixture() != null;
  const over = useCallback(
    (only: ReadonlySet<string>) => sparkFlowMarks(events.filter((e) => only.has(e.id))),
    [events],
  );
  const timeline: PositionTimeline = {
    ...served,
    liveWindow: { off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    // The queued export (rails-ops decision 0029) has no row cap: the card
    // offers the CSV whenever the total is known.
    csvExportCeiling: null,
    // `SparkEventCard`'s persist prefix: a landed card opens on its first mount.
    persistKeyPrefix: "spark",
    eventPage: (slot) =>
      sparkExplorer.eventPage({ ...slot, wallet, siblings: neighbours.get(slot.event.id)?.siblings }),
    // The specs group the flat answer; the register draws the folders the
    // index served. One is in force on a given load.
    runs: SPARK_TIMELINE_RUNS,
    folderRegister: SPARK_FOLDER_REGISTER,
    renderCard: (event, meta) => {
      if (!isSparkEvent(event)) return null;
      // A fixture page makes no account read, so its cards state their rows.
      const market = fixture || sharedBlocks.has(event.blockNumber) ? undefined : "spark";
      const sw = event.context.data.emodeSwitch;
      return sw ? (
        <AaveFamilyEmodeSwitchCard
          event={event}
          sw={sw}
          pool={SPARK_POOL_IDENTITY}
          persistPrefix="spark"
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          market={market}
        />
      ) : (
        <SparkEventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          market={market}
          siblings={neighbours.get(event.id)?.siblings}
          previous={neighbours.get(event.id)?.previous}
        />
      );
    },
  };
  if (onEventPage) return <PositionEventPage heading={heading} timeline={timeline} around={null} focus={flowFocus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={accountNotice}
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
              explanation: sparkEconomicsExplanation(
                tower,
                events.some((e) => isSparkEvent(e) && isGatewayWithdrawal(e.context.data)),
                wholeHistory ? events : null,
                heldDebts,
              ),
              learnMore: sparkEconomicsContent(tower),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={null}
      timeline={timeline}
    />
  );
}

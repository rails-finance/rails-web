"use client";

// Aave V3's account on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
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
import { type TextPageServed, LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import { AfterHistory, BeforeUnread, type CardWaits } from "@/components/protocol/aave-family/card-waits";
import { AaveFamilyEmodeSwitchCard } from "@/components/protocol/aave-v3/aave-family-emode-switch-card";
import { AaveV3CtEventCard } from "@/components/protocol/aave-v3/aave-v3-ct-event-card";
import { useAaveV3ReadAfter } from "@/components/protocol/aave-v3/read-after";
import { MARKET_NAME, type AaveV3MarketKey } from "@/lib/aave-v3/asset-catalog";
import { aaveV3EconomicsContent, aaveV3EconomicsExplanation } from "@/lib/aave-v3/economics-explanation";
import type { aaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
import { aaveV3Explorer } from "@/lib/aave-v3/explorer";
import { aaveV3FlowMarks } from "@/lib/aave-v3/flows-timeline";
import { hfLabelV3 } from "@/lib/aave-v3/position-state";
import { AAVE_V3_FOLDER_REGISTER, AAVE_V3_TIMELINE_RUNS } from "@/lib/aave-v3/timeline-runs";

type AaveV3Event = ComponentProps<typeof AaveV3CtEventCard>["event"];

export interface AaveV3PositionPageProps extends TextPageServed, CardWaits {
  wallet: string;
  market: AaveV3MarketKey;
  /** The rows the timeline holds. */
  listed: BaseActivityEvent[];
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
  readFlowsAgain: () => void;
  levels: FlowsLevelsAsk;
  positionNotice: ReactNode;
  /** Learn more's words on an account past its liquidation line. */
  pastLine: string | null;
}

export function AaveV3PositionPage({
  wallet,
  market,
  listed,
  history,
  counted,
  noted,
  readBefore,
  neighbours,
  sharedBlocks,
  pool,
  tower,
  flowTimeline,
  flowSeries,
  flowFocus,
  flowsRead,
  readFlowsAgain,
  levels,
  liveOut,
  pastLine,
  ...page
}: AaveV3PositionPageProps) {
  const over = useCallback(
    (only: ReadonlySet<string>) => aaveV3FlowMarks(listed.filter((e) => only.has(e.id))),
    [listed],
  );
  const after = useAaveV3ReadAfter(wallet, market, sharedBlocks, neighbours);
  return (
    <LendingPositionPage
      {...page}
      focus={flowFocus}
      flows={
        tower
          ? {
              read: flowsRead,
              again: readFlowsAgain,
              timeline: flowTimeline,
              over,
              series: flowSeries,
              after,
              levels,
              explanation: aaveV3EconomicsExplanation(tower),
              // The Explanation names what only the events state, at the prices
              // the flows read gives them.
              standing: flowsRead === "reading" ? { read: "reading", ask: readFlowsAgain } : undefined,
              inText: "flows",
              liveOut,
              learnMore: aaveV3EconomicsContent({ pastLine }, tower),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      csvExportCeiling={null}
      persistKeyPrefix="aave-v3"
      eventPage={(slot) =>
        aaveV3Explorer.eventPage({
          ...slot,
          market: MARKET_NAME[market] ?? "Core",
          wallet,
          deployment: "ethereum",
          siblings: neighbours.get(slot.event.id)?.siblings,
        })
      }
      runs={AAVE_V3_TIMELINE_RUNS}
      folderRegister={AAVE_V3_FOLDER_REGISTER}
      renderCard={(event, meta) => {
        if (!isAaveV3Event(event)) return null;
        const shared = sharedBlocks.has(event.blockNumber);
        const sw = event.context.data.emodeSwitch;
        const near = neighbours.get(event.id);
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
          <AfterHistory id={event.id} history={history} counted={counted} noted={noted}>
            <AaveV3CtEventCard
              event={event as AaveV3Event}
              eventNumber={meta.eventNumber}
              isLast={meta.isLast}
              market={market}
              siblings={near?.siblings}
              previous={near?.previous}
              beforeUnread={
                near?.before ? <BeforeUnread id={event.id} read={readBefore(near.before + 1)} /> : undefined
              }
              sharedBlock={shared}
            />
          </AfterHistory>
        );
      }}
    />
  );
}

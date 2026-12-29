"use client";

// SparkLend's account on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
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
import { type LendingPageServed, LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import { AfterHistory, BeforeUnread, type CardWaits } from "@/components/protocol/aave-family/card-waits";
import { AaveFamilyEmodeSwitchCard } from "@/components/protocol/aave-v3/aave-family-emode-switch-card";
import { useStateReadAfter } from "@/components/protocol/aave-v3/read-after";
import { SparkEventCard } from "@/components/protocol/spark/spark-event-card";
import type { aaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
import { sparkEconomicsContent, sparkEconomicsExplanation } from "@/lib/spark/economics-explanation";
import { sparkExplorer } from "@/lib/spark/explorer";
import { sparkFlowMarks } from "@/lib/spark/flows-timeline";
import { isGatewayWithdrawal, sparkFeeLiquidation, type SparkTimelineEvent } from "@/lib/spark/liquidation-fee";
import { SPARK_POOL_IDENTITY } from "@/lib/spark/pool-identity";
import { SPARK_FOLDER_REGISTER, SPARK_TIMELINE_RUNS } from "@/lib/spark/timeline-runs";

const sparkMarket = () => "spark";

export interface SparkPositionPageProps extends LendingPageServed, CardWaits {
  wallet: string;
  /** What the account's state means for its holder now. */
  positionNotice: ReactNode;
  /** Learn more's words on an account past its liquidation line. */
  pastLine: string | null;
  events: BaseActivityEvent[];
  /** The rows the timeline holds. */
  listed: BaseActivityEvent[];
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
  readFlowsAgain: () => void;
  levels: FlowsLevelsAsk;
  /** The live read of the account is still out. */
  liveOut: boolean;
}

export function SparkPositionPage({
  wallet,
  events,
  listed,
  history,
  counted,
  noted,
  readBefore,
  wholeHistory,
  neighbours,
  sharedBlocks,
  tower,
  heldDebts,
  flowTimeline,
  flowSeries,
  flowFocus,
  flowsRead,
  readFlowsAgain,
  levels,
  liveOut,
  pastLine,
  ...page
}: SparkPositionPageProps) {
  const fixture = usePageFixture();
  const over = useCallback(
    (only: ReadonlySet<string>) => sparkFlowMarks(listed.filter((e) => only.has(e.id))),
    [listed],
  );
  const after = useStateReadAfter(
    wallet,
    sparkMarket,
    sharedBlocks,
    useCallback(
      (event) =>
        isSparkEvent(event) && sparkFeeLiquidation(event.context.data, neighbours.get(event.id)?.siblings) != null,
      [neighbours],
    ),
    SPARK_POOL_IDENTITY,
  );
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
              after,
              series: flowSeries,
              levels,
              explanation: sparkEconomicsExplanation(
                tower,
                events.some((e) => isSparkEvent(e) && isGatewayWithdrawal(e.context.data)),
                wholeHistory ? events : null,
                heldDebts,
              ),
              // The Explanation names what only the events state, at the prices
              // the flows read gives them. Where the page does not hold them all it
              // keeps its "More", which reads them.
              standing:
                history && history.read !== "done"
                  ? { read: history.read, ask: history.retry }
                  : flowsRead === "reading"
                    ? { read: "reading", ask: readFlowsAgain }
                    : undefined,
              inText: "flows",
              liveOut,
              learnMore: sparkEconomicsContent(tower, pastLine),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      csvExportCeiling={null}
      persistKeyPrefix="spark"
      eventPage={(slot) =>
        sparkExplorer.eventPage({ ...slot, wallet, siblings: neighbours.get(slot.event.id)?.siblings })
      }
      runs={SPARK_TIMELINE_RUNS}
      folderRegister={SPARK_FOLDER_REGISTER}
      renderCard={(event, meta) => {
        if (!isSparkEvent(event)) return null;
        // A fixture page with no account read has its cards state their rows.
        const market =
          (fixture && !fixture.positionStates) || sharedBlocks.has(event.blockNumber) ? undefined : "spark";
        const sw = event.context.data.emodeSwitch;
        const near = neighbours.get(event.id);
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
          <AfterHistory id={event.id} history={history} counted={counted} noted={noted}>
            <SparkEventCard
              event={event}
              eventNumber={meta.eventNumber}
              isLast={meta.isLast}
              market={market}
              siblings={near?.siblings}
              previous={near?.previous}
              beforeUnread={
                near?.before ? <BeforeUnread id={event.id} read={readBefore(near.before + 1)} /> : undefined
              }
            />
          </AfterHistory>
        );
      }}
    />
  );
}

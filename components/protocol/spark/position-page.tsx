"use client";

// SparkLend's account on the shared position page
// (components/shared/position-page/lending-position-page.tsx): its parts, from what
// the page has read; and one event of it at the event's address.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { TryAgain } from "@/components/shared/try-again";
import { usePageFixture } from "@/components/shared/page-fixture";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isSparkEvent } from "@/lib/shared/types/event-shape";
import type { AaveV3TowerData } from "@/lib/aave-v3/chain-truth-tower";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { FlowFocusContext, useFlowFocus, type FlowFocusValue } from "@/components/shared/flow-focus-context";
import { paneShowsBody, useEventPaneState } from "@/components/shared/event-pane";
import type { AskedRead } from "@/hooks/useAskedRead";
import type { PlacedTimeline } from "@/hooks/usePlacedTimeline";
import type { FlowSeriesSource } from "@/components/shared/lifetime-flows-scrubber";
import type { FlowsLevelsAsk } from "@/components/shared/flows-charts-shown";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { type LendingPageServed, LendingPositionPage } from "@/components/shared/position-page/lending-position-page";
import { AaveFamilyEmodeSwitchCard } from "@/components/protocol/aave-v3/aave-family-emode-switch-card";
import { SparkEventCard } from "@/components/protocol/spark/spark-event-card";
import type { aaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
import { sparkEconomicsContent, sparkEconomicsExplanation } from "@/lib/spark/economics-explanation";
import { sparkExplorer } from "@/lib/spark/explorer";
import { sparkFlowMarks } from "@/lib/spark/flows-timeline";
import { isGatewayWithdrawal, type SparkTimelineEvent } from "@/lib/spark/liquidation-fee";
import { SPARK_POOL_IDENTITY } from "@/lib/spark/pool-identity";
import { SPARK_FOLDER_REGISTER, SPARK_TIMELINE_RUNS } from "@/lib/spark/timeline-runs";

export interface SparkPositionPageProps extends LendingPageServed {
  wallet: string;
  /** What the account's state means for its holder now. */
  positionNotice: ReactNode;
  events: BaseActivityEvent[];
  /** The rows the timeline holds. */
  listed: BaseActivityEvent[];
  /** The read of the history that a page opened on its newest rows makes when a
   *  card's Figures ask for it; null where the page holds those events. */
  history: Pick<AskedRead<unknown>, "read" | "ask" | "retry"> | null;
  /** The events whose running totals the page can state. */
  counted: ReadonlySet<string>;
  /** Those it opened on, whose rate notes it has. */
  noted: ReadonlySet<string>;
  /** Reads the rows before an event the page holds, by its number; "group"
   *  where that event is in one, which the reader opens, and "tooLong" where
   *  the backend no longer reads the history by place. */
  readBefore: (number: number) => (() => ReturnType<PlacedTimeline["readBefore"]>) | "group" | "tooLong";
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

const useCardShown = (id: string) => useEventPaneState((s) => s.card?.endsWith(`:${id}`) === true && paneShowsBody(s));

/** A card whose event before it the page does not hold: opened, it reads that
 *  one, and says so where it cannot. */
function BeforeUnread({ id, read }: { id: string; read: ReturnType<SparkPositionPageProps["readBefore"]> }) {
  const shown = useCardShown(id);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const never = typeof read === "string" ? read : null;
  // `read` is a new function every render; the event is what it is made for.
  useEffect(() => {
    if (!shown || typeof read === "string") return;
    let live = true;
    setFailed(false);
    const { done, leave } = read();
    void done.then((ok) => live && setFailed(!ok));
    return () => {
      live = false;
      leave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, never, id, tries]);
  return (
    <p className="text-sm text-rb-500" data-before-unread={never ?? (failed ? "failed" : "reading")}>
      {never === "group" ? (
        "The event before this one is in a group and is not loaded, so what changed since it is left out."
      ) : never ? (
        "The event before this one cannot be loaded here, so what changed since it is left out."
      ) : failed ? (
        <TryAgain ask={() => setTries((n) => n + 1)}>
          The event before this one was not read, so what changed since it is left out.
        </TryAgain>
      ) : (
        <span role="status">Reading the event before this one…</span>
      )}
    </p>
  );
}

/** A card that needs events the page has not read: opened, it asks for the
 *  history, and its Figures wait where they need it (`waits`). `history` is
 *  null for a card that needs none. */
function AfterHistory({
  id,
  history,
  waits,
  children,
}: {
  id: string;
  history: SparkPositionPageProps["history"];
  waits: boolean;
  children: ReactNode;
}) {
  const page = useFlowFocus();
  const shown = useCardShown(id);
  const { read = "done", ask } = history ?? {};
  useEffect(() => {
    if (shown) ask?.();
  }, [shown, ask]);
  const store = page?.store;
  const waiting = useMemo<FlowFocusValue | null>(
    () =>
      waits && read !== "done" && store
        ? { store, model: null, events: [], read: read === "failed" ? "failed" : "reading" }
        : null,
    [waits, read, store],
  );
  return <FlowFocusContext.Provider value={waiting ?? page}>{children}</FlowFocusContext.Provider>;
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
  levels,
  ...page
}: SparkPositionPageProps) {
  const fixture = usePageFixture() != null;
  const over = useCallback(
    (only: ReadonlySet<string>) => sparkFlowMarks(listed.filter((e) => only.has(e.id))),
    [listed],
  );
  return (
    <LendingPositionPage
      {...page}
      focus={flowFocus}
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
              // The Explanation names what only the events state.
              standing: history ? { read: history.read, ask: history.retry } : undefined,
              learnMore: sparkEconomicsContent(tower),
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
        // A fixture page makes no account read, so its cards state their rows.
        const market = fixture || sharedBlocks.has(event.blockNumber) ? undefined : "spark";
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
          <AfterHistory
            id={event.id}
            history={counted.has(event.id) && noted.has(event.id) ? null : history}
            waits={!counted.has(event.id)}
          >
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

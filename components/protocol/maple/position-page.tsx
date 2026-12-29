"use client";

// A Maple lender's position on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): Maple's parts, from what the page has read.
// A wallet in both pools has a chart per pool, in that pool's token; the one
// drawn is the chosen event's (`PoolFollowsEvent`).

import { copiedCards, type EventTelling } from "@/components/shared/event-copy-context";
import { useEffect, useMemo, type ReactNode } from "react";
import {
  PositionPage,
  type PositionFlows,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import type { ReadAfter } from "@/components/shared/chart-after";
import { useEventPaneState } from "@/components/shared/event-pane";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import { MapleEventCard } from "@/components/protocol/maple/maple-event-card";
import { MapleFlowsNote, mapleFlowsContent } from "@/components/protocol/maple/maple-flows-note";
import { MapleFlowsPoolContext } from "@/components/protocol/maple/maple-ledger";
import type { useMapleFlows } from "@/hooks/useMapleFlows";
import type { AfterRead } from "@/lib/shared/after-event";
import { isMapleEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { claimAfterProv } from "@/lib/maple/event-provenance";
import { mapleExplorer } from "@/lib/maple/explorer";
import type { MapleRowTimes } from "@/lib/maple/row-times";
import { MAPLE_FOLDER_REGISTER, MAPLE_QUEUE_FILL_RUNS } from "@/lib/maple/timeline-runs";

type Flows = ReturnType<typeof useMapleFlows>;

/** Draws the pool of the event the pane holds. */
function PoolFollowsEvent({ poolOf, setPool }: { poolOf: ReadonlyMap<string, string>; setPool: (p: string) => void }) {
  const id = useEventPaneState((s) => s.events[0] ?? null);
  const pool = id ? poolOf.get(id) : undefined;
  useEffect(() => {
    if (pool) setPool(pool);
  }, [pool, setPool]);
  return null;
}

/** The claim an event left, which its row states: no request. */
function useMapleReadAfter(flows: Flows): ReadAfter {
  const unit = flows.timeline?.unit;
  const { pool } = flows;
  return useMemo(() => {
    const after = (event: BaseActivityEvent): AfterRead | null => {
      if (!isMapleEvent(event)) return { status: "none", why: "this event does not state the position after it" };
      const c = event.context.data;
      // The chart is about to draw this event's pool.
      if (!unit || c.pool !== pool) return null;
      if (c.valueAfter == null) return { status: "none", why: "the pool has no rate in this block" };
      const amount = Number(c.valueAfter);
      const usd = amount * 10 ** unit.scale;
      return {
        status: "ready",
        sides: {
          collateral: {
            usd,
            prov: claimAfterProv(
              c.assetSymbol,
              c.poolSymbol,
              c.rateSource,
              { txHash: event.txHash, blockNumber: event.blockNumber, pool: c.pool, account: event.wallet },
              c.raw?.valueAfter,
            ),
            assets: amount > 0 ? [{ symbol: c.assetSymbol, amount, usd }] : [],
          },
        },
      };
    };
    const held = new Map<string, AfterRead | null>();
    const read = (e: BaseActivityEvent) => {
      if (!held.has(e.id)) held.set(e.id, after(e));
      return held.get(e.id) ?? null;
    };
    return { held: (e) => read(e) != null, useRead: (e) => (e ? read(e) : null) };
  }, [unit, pool]);
}

export interface MaplePositionPageProps
  extends Pick<
    PositionTimeline,
    "tl" | "closed" | "retryHistory" | "segments" | "readFolderMembers" | "liveWindow" | "csvExportCeiling"
  > {
  wallet: string;
  heading: ReactNode;
  overview: ReactNode;
  notice: ReactNode;
  /** The position's own lines, after its flows'. */
  explanation: ReactNode;
  /** Null where the page has no position to draw a chart for. */
  flows: Flows | null;
  focus: FlowFocusValue | null;
  /** Each event's pool, for the chart to follow. */
  poolOf: ReadonlyMap<string, string>;
  /** An event in words, for its Copy for LLM. */
  copies: EventTelling;
  rowTimes: ReadonlyMap<string, MapleRowTimes>;
}

const EMPTY = { timeline: null, pool: null } as unknown as Flows;

export function MaplePositionPage({
  wallet,
  heading,
  overview,
  notice,
  explanation,
  flows,
  focus,
  poolOf,
  rowTimes,
  copies,
  ...served
}: MaplePositionPageProps) {
  const after = useMapleReadAfter(flows ?? EMPTY);
  const timeline: PositionTimeline = {
    ...served,
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    persistKeyPrefix: "maple",
    eventPage: (slot) => mapleExplorer.eventPage({ ...slot, wallet }),
    emptyLabel: "Maple has recorded no event for this wallet.",
    runs: MAPLE_QUEUE_FILL_RUNS,
    folderRegister: MAPLE_FOLDER_REGISTER,
    renderCard: copiedCards(copies, (event, meta) =>
      isMapleEvent(event) ? (
        <MapleEventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          times={rowTimes.get(event.id)}
        />
      ) : null,
    ),
  };
  const over: PositionFlows["over"] = () => undefined;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={notice}
      focus={focus}
      map={{ none: "Not a lending or CDP explorer, so no rail map.", standard: "S280" }}
      activity={{ off: "The pools' own events have no tab yet.", standard: "S87" }}
      flows={
        flows
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over,
              after,
              explanation: <MapleFlowsNote facts={flows.facts}>{explanation}</MapleFlowsNote>,
              inText: "all",
              learnMore: mapleFlowsContent(),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={(list) => (
        <MapleFlowsPoolContext.Provider value={focus ? (flows?.pool ?? null) : null}>
          {flows && flows.pools.length > 1 && <PoolFollowsEvent poolOf={poolOf} setPool={flows.setPool} />}
          {list}
        </MapleFlowsPoolContext.Provider>
      )}
      timeline={timeline}
    />
  );
}

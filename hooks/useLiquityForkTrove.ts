"use client";

// A Liquity V2 fork's Trove page's reads (Ebisu, Asymmetry): the tail the
// server seeded or the browser reads, its opening balance, the branch's live
// read, the liquidation's surplus, the shutdown, the timeline and the flows.
// The page draws them (components/protocol/liquity-fork/position-page.tsx).
//
// Identity is (branch, troveId): a V2 troveId is keccak(owner, index) with no
// branch, so it is unique only within one.
//
// The live read (/api/chain/<fork>/position) is a separate effect, so the
// first paint never waits on it; a stale answer leaves its figures off. A page
// opened from a fixture is handed its live read and makes none.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BaseActivityEvent, AsymmetryContext, EbisuContext } from "@/lib/shared/types/event-shape";
import type { ForkGroupedTimeline } from "@/lib/shared/liquity-fork-trove-page-data";
import type { LiquityForkLevel } from "@/lib/shared/liquity-flows";
import {
  viewFromForkSummary,
  type LiquityForkTroveSummaryLike,
} from "@/components/protocol/liquity-family/liquity-position-card";
import type { LiquityTroveView } from "@/components/protocol/liquity-family/types";
import { useRateCooldownWindow } from "@/components/protocol/liquity-family/rate-cooldown-row";
import { startLiveRead } from "@/lib/shared/live-read";
import { usePageFixture } from "@/components/shared/page-fixture";
import { useReportPositionRead } from "@/components/shared/position-read";
import { useBranchShutdown } from "@/hooks/useBranchShutdown";
import { useLiquityCollSurplus } from "@/hooks/useLiquityCollSurplus";
import { useLiquityForkFlows } from "@/hooks/useLiquityForkFlows";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { fetchLiquityForkPosition, type LiquityForkTroveChainResponse } from "@/lib/api/fetch-liquity-fork-position";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import { forkPaceSource } from "@/lib/liquity-v2/redemption-pace";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { LiquityForkLearnMoreParams } from "@/lib/shared/learn-more-content";
import { collSurplusClaimEvent } from "@/lib/shared/liquity-coll-surplus-claim";
import { LIQUITY_FORK_CARD_CONFIGS } from "@/lib/shared/liquity-fork-card-config";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { interleaveRowPlan, servedFoldersEnabled, type ServedFolder } from "@/lib/shared/timeline-folder";
import {
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";

/** An event of either fork: their contexts are structural twins. */
export type LiquityForkEvent = BaseActivityEvent &
  (
    | { context: { protocol: "ebisu"; data: EbisuContext } }
    | { context: { protocol: "asymmetry"; data: AsymmetryContext } }
  );

/** A fork's reads and names, one object in its route's `trove-view.tsx`. */
export interface LiquityForkTroveReads {
  protocol: "ebisu" | "asymmetry";
  is: (e: BaseActivityEvent) => e is LiquityForkEvent;
  words: LiquityForkLearnMoreParams;
  /** The branch as the fork's catalog names it, and its minimum for the price
   *  view's level; undefined for an unknown branch. */
  branch: (collateralType: string) => { symbol: string; level: LiquityForkLevel } | undefined;
  fetchTroves: (p: {
    troveId: string;
    collateralTypes: string[];
    limit: number;
    former: boolean;
  }) => Promise<{ data: LiquityForkTroveSummaryLike[] }>;
  fetchTimeline: (
    collateralType: string,
    troveId: string,
    o?: { recent?: number; span?: [number, number] },
  ) => Promise<{ events: BaseActivityEvent[]; cutoffBlock?: number | null; rowCeiling?: { total: number } | null }>;
  fetchGrouped: (
    collateralType: string,
    troveId: string,
    o?: { span?: [number, number]; signal?: AbortSignal },
  ) => Promise<ForkGroupedTimeline>;
}

/** The server read's tail. A null `initialTrove` is a read that did not
 *  answer: the browser then makes it. */
export interface LiquityForkTroveSeed {
  collateralType: string;
  troveId: string;
  initialTrove: LiquityForkTroveSummaryLike | null;
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer whole, when the load read the history as rows (the
   *  default; `?folders=0` reads the flat window). */
  initialGrouped: ForkGroupedTimeline | null;
  /** A fixture's live read. */
  initialChain?: LiquityForkTroveChainResponse | null;
}

export function useLiquityForkTrove(fork: LiquityForkTroveReads, seed: LiquityForkTroveSeed) {
  const { collateralType, troveId } = seed;
  const { protocol, is } = fork;
  const { name, debtSymbol } = LIQUITY_FORK_CARD_CONFIGS[protocol];
  const route = `/api/${protocol}/${encodeURIComponent(collateralType)}/${encodeURIComponent(troveId)}/timeline`;
  const fixture = usePageFixture() != null;
  // The tail arrives whole (summary and timeline) or not at all.
  const seeded = seed.initialTrove != null;
  const [view, setView] = useState<LiquityTroveView | null>(() =>
    seed.initialTrove ? viewFromForkSummary(protocol, seed.initialTrove) : null,
  );
  // On a grouped answer `events` holds the ungrouped events and `grouped` the
  // row plan and the folders, which carry their members' sums.
  const [events, setEvents] = useState<BaseActivityEvent[]>(seed.initialEvents ?? []);
  const [grouped, setGrouped] = useState<ForkGroupedTimeline | null>(seed.initialGrouped);
  // Where the window opened; null where the rows are the whole history.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(seed.initialCutoffBlock);
  const [opening, setOpening] = useState<TimelineOpeningBalance | null>(seed.initialOpening);
  const [openingFailed, setOpeningFailed] = useState(false);
  const [loading, setLoading] = useState(!seeded);
  // The browser's read failed after the server's: the history slot says so,
  // with a retry (`tailTry`).
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  const [chain, setChain] = useState<LiquityForkTroveChainResponse | null>(seed.initialChain ?? null);
  // The live read has ended, whatever came; a fixture's is in from the start.
  const [chainSettled, setChainSettled] = useState(fixture);
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  // The ref keeps React's development double-invoke from reading twice.
  const startedTail = useRef(false);
  useEffect(() => {
    if (seeded || (startedTail.current && tailTry === 0)) return;
    startedTail.current = true;
    (async () => {
      setLoading(true);
      setTailFailed(false);
      try {
        // One timeline read, in the shape the URL asked for.
        const asked = servedFoldersEnabled();
        const [troves, flat, rows] = await Promise.all([
          fork.fetchTroves({ troveId, collateralTypes: [collateralType], limit: 1, former: true }),
          asked ? null : fork.fetchTimeline(collateralType, troveId, { recent: TIMELINE_WINDOW_ROWS }),
          asked ? fork.fetchGrouped(collateralType, troveId) : null,
        ]);
        const answer = rows ?? flat;
        const summary = troves.data[0] ?? null;
        setView(summary ? viewFromForkSummary(protocol, summary) : null);
        setEvents(answer?.events ?? []);
        setCutoffBlock(answer?.cutoffBlock ?? null);
        setGrouped(rows);
      } catch (err) {
        console.error(`${protocol} position: the tail read failed`, err);
        setTailFailed(true);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tailTry]);

  // The opening balance is a separate read: the rows show while it is out,
  // and every whole-history figure waits for it.
  useEffect(() => {
    if (opening != null) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({ path: `${route}/summary`, params: {}, cutoffBlock, signal: ac.signal })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, cutoffBlock]);
  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  const open = view?.status === "open";
  useEffect(() => {
    // The live figures are an open Trove's.
    if (fixture || !open) return;
    setChainSettled(false);
    return startLiveRead(() => fetchLiquityForkPosition({ protocol, branch: collateralType, troveId }), {
      answer: setChain,
      settled: () => setChainSettled(true),
    });
  }, [fixture, open, protocol, collateralType, troveId]);

  const forkEvents = useMemo(() => events.filter(is), [events, is]);
  const servedRows = useMemo(
    () => (grouped ? interleaveRowPlan(grouped.rowPlan, forkEvents) : undefined),
    [grouped, forkEvents],
  );
  /** The folders the index served, whole and unfiltered: every whole-history
   *  sum adds them to the opening balance and the events. */
  const folders = useMemo<ServedFolder[] | null>(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  /** The page holds every event as a row. */
  const wholeRows = historyWindow.state === "whole" && !folders?.length;

  // The liquidation's surplus at the head, and the claim that paid it out as
  // a row of its own: the index records the credit alone.
  const liquidation = forkEvents.find((e) => e.context.data.eventType === "liquidate");
  const surplus = useLiquityCollSurplus({
    protocol,
    branch: collateralType,
    owner: !fixture && view?.status === "liquidated" ? (view.lastOwner ?? view.owner) : null,
    liquidationTx: liquidation?.txHash,
  });
  const claimRow = useMemo(
    () =>
      collSurplusClaimEvent({
        source: surplus,
        family: protocol,
        protocolName: name,
        chainId: MAINNET_CHAIN_ID,
        symbol: view?.collateralType ?? collateralType,
        owner: view?.lastOwner ?? view?.owner,
        creditTx: liquidation?.txHash,
        creditKind: "liquidation",
        creditAt: liquidation?.timestamp ?? null,
      }),
    [surplus, protocol, name, view?.collateralType, collateralType, view?.lastOwner, view?.owner, liquidation],
  );
  const timelineEvents = useMemo(() => (claimRow ? [...forkEvents, claimRow] : forkEvents), [forkEvents, claimRow]);
  const timelineRows = useMemo(
    () => (servedRows && claimRow ? [...servedRows, { kind: "event" as const, event: claimRow }] : servedRows),
    [servedRows, claimRow],
  );
  const timelineTail = useMemo(
    () => (grouped && claimRow ? { ...grouped, eventsServed: grouped.eventsServed + 1 } : grouped),
    [grouped, claimRow],
  );
  // A month the loaded rows do not hold is read as its segment
  // (hooks/useTimelineSegment.ts); the preload stays the whole-history record.
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: timelineEvents,
    groupedTail: timelineTail,
    servedRows: timelineRows,
    servedFolders: folders,
    opening,
    historyWindow,
    isEvent: is,
    readGrouped: (span, signal) => fork.fetchGrouped(collateralType, troveId, { span, signal }),
    readFlat: (span) => fork.fetchTimeline(collateralType, troveId, { span }),
    folderPath: `${route}/folder`,
    folderParams: {},
    storageKey: `${protocol}-${collateralType}-${troveId}`,
    protocolKey: protocol,
  });

  // The whole flat history, for the CSV and the flows of a page that holds a
  // window or folders. `missing`: the rows the index's ceiling cut.
  const fetchAllHistory = useCallback(async () => {
    const res = await fork.fetchTimeline(collateralType, troveId);
    const served = (res.events ?? []).filter(is);
    return { events: served, missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0) };
  }, [fork, collateralType, troveId, is]);

  // The branch's shutdown: the catalog's record at once, the live read
  // confirming it.
  const shutdown = useBranchShutdown(protocol, collateralType, open);
  // The 7-day rate-change cooldown while it runs: none on a closed or dormant
  // Trove or a shut-down branch, where a rate change reverts.
  const cooldown = useRateCooldownWindow({
    events: forkEvents,
    folders,
    active: open && chain != null && chain.status !== "zombie" && shutdown == null,
    positionPath: `/ethereum/${protocol}/${collateralType}/${troveId}`,
    fork: fork.words,
  });

  const branch = useMemo(() => fork.branch(collateralType), [fork, collateralType]);
  // The branch's redemptions per day, read once their tab opens.
  const [paceAsked, setPaceAsked] = useState(false);
  const askPace = useCallback(() => setPaceAsked(true), []);
  const pace = useMemo(
    () => (paceAsked && branch ? forkPaceSource(protocol, branch.symbol, debtSymbol) : null),
    [paceAsked, protocol, branch, debtSymbol],
  );
  const flows = useLiquityForkFlows({
    wholeEvents: wholeRows ? forkEvents : null,
    fetchAll: fetchAllHistory,
    is,
    collSymbol: view?.collateralType ?? null,
    debtSymbol,
    open,
    chain,
    price: view?.priceUsd ?? null,
    surplusClaimed: surplus?.claimed != null,
    fork: branch?.level ?? null,
    pace,
    shutdownAt: shutdown?.at ?? null,
  });

  return {
    view,
    loading,
    tailFailed,
    retry: useCallback(() => setTailTry((n) => n + 1), []),
    /** The branch's live read, on an open Trove. */
    chain: open ? chain : null,
    /** That read is still out. */
    chainPending: open && !chainSettled,
    events: forkEvents,
    folders,
    opening,
    historyWindow,
    wholeRows,
    fetchAllHistory,
    liquidation,
    surplus,
    claimRow,
    shutdown,
    cooldown,
    flows,
    /** Undefined where the branch has no series, and on a fixture page. */
    redemptions: branch && !fixture && flows.timeline ? { read: flows.paceRead, onOpen: askPace } : undefined,
    tl,
    segments,
    readFolderMembers,
  };
}

"use client";

// A Polaris CDP page's reads: the history and the listing row the server
// seeded or the browser reads, the live contract read, and what the page works
// out of them. The page draws them (components/protocol/polaris/position-page.tsx).
//
// The live read (/api/chain/polaris/position) is the page's primary truth: the
// figures an event recorded leave out what has built up since. The wait for it
// ends as lib/shared/live-read.ts says, and the page then stands on the last
// event and says so. A page opened from a fixture is handed its live read and
// makes no read.

import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePageFixture } from "@/components/shared/page-fixture";
import { useReportPositionRead } from "@/components/shared/position-read";
import {
  mergeChainAndSummary,
  viewFromChain,
  viewFromSummary,
  type PolarisPositionView,
} from "@/components/protocol/polaris/polaris-position-card";
import { useLivePosition } from "@/hooks/useLivePosition";
import { usePolarisFlows } from "@/hooks/usePolarisFlows";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { fetchPolarisChainPosition, type PolarisChainResponse } from "@/lib/api/fetch-polaris-position";
import { fetchPolarisPositionSummary } from "@/lib/api/fetch-polaris-positions";
import { fetchPolarisTimeline, PolarisTimelineHttpError } from "@/lib/api/fetch-polaris-timeline";
import { polarisAgainstHolding } from "@/lib/polaris/against-holding";
import { POLARIS_MARKET_CONFIG, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { polarisLifetime } from "@/lib/polaris/economics";
import { holdsNothing, noRecordWords } from "@/lib/polaris/no-record";
import { polarisPsmGapNotes } from "@/lib/polaris/psm-gap";
import { polarisSinceLastTouch } from "@/lib/polaris/since-last-touch";
import { polarisSummaryFromEvents } from "@/lib/polaris/summary-from-events";
import { polarisHoldersAt, polarisTouchRuns } from "@/lib/polaris/touch-runs";
import { previousEventById } from "@/lib/shared/event-order";
import { liveRateStepNote, rateStepNotesFor, type MarketNote } from "@/lib/shared/market-note";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { isPolarisEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { PolarisPositionSummary } from "@/lib/sources/api/polaris-positions";

/** The server read's tail. */
export interface PolarisCdpSeed {
  market: PolarisMarket;
  cdpId: string;
  initialSummary: PolarisPositionSummary | null;
  /** Null where the server could not read the history: the browser reads it.
   *  An empty list is an answer. */
  initialEvents: BaseActivityEvent[] | null;
  /** The server's positions read failed beside a timeline that answered: the
   *  browser reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A fixture's live read; null where it did not answer. */
  fixtureChain?: PolarisChainResponse | null;
  /** When a fixture's CDP was saved, in unix seconds. */
  fixtureNow?: number;
}

/** The view with the liquidation's own state in its peaks: the index takes a
 *  peak over the figures each event left, and a liquidation leaves zero. */
function withLiquidation(v: PolarisPositionView, events: BaseActivityEvent[]): PolarisPositionView {
  let { peakColl, peakDebt } = v;
  let surplus = 0;
  let surplusInfo: PolarisPositionView["surplusInfo"];
  let found = false;
  for (const e of events) {
    if (!isPolarisEvent(e) || e.context.data.eventType !== "liquidate") continue;
    const d = e.context.data;
    found = true;
    peakColl = Math.max(peakColl, Number(d.collLiquidated ?? 0) || 0);
    peakDebt = Math.max(peakDebt, Number(d.debtLiquidated ?? 0) || 0);
    surplus += Number(d.collSurplus ?? 0) || 0;
    surplusInfo = { ctx: d.surplus, txHash: e.txHash, blockNumber: e.blockNumber };
  }
  return found ? { ...v, peakColl, peakDebt, peaksCountLiquidation: true, surplus, surplusInfo } : v;
}

export function usePolarisCdp(seed: PolarisCdpSeed) {
  const { market, cdpId, fixtureChain, fixtureNow } = seed;
  const deployment = usePolarisDeployment();
  const fixture = usePageFixture() != null;
  const stable = POLARIS_MARKET_CONFIG[market].stable.symbol;

  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(seed.initialEvents, seed.initialPositionsFailed));
  // The listing row once a read of it answers (null: no row), kept across
  // retries, and the history a missing row is worked out from.
  const row = useRef<PolarisPositionSummary | null | undefined>(undefined);
  const history = useRef<BaseActivityEvent[]>(seed.initialEvents ?? []);
  const [summary, setSummary] = useState(seed.initialSummary);
  const [events, setEvents] = useState<BaseActivityEvent[]>(seed.initialEvents ?? []);
  const [indexPending, setIndexPending] = useState(seed.initialEvents == null);
  const [tailFailed, setTailFailed] = useState(false);
  const [tries, setTries] = useState(0);
  // The index answered that it holds no such CDP, so its history is not in
  // hand. Any 404 the proxy passes on counts, as in position-page-data.ts.
  const [noRecord, setNoRecord] = useState(false);

  const {
    chain,
    settled: chainSettled,
    again: readChainAgain,
  } = useLivePosition<PolarisChainResponse>({
    position: `${deployment.apiId}:${market}:${cdpId}`,
    fixture: fixture ? (fixtureChain ?? null) : undefined,
    read: () => fetchPolarisChainPosition(deployment, { market, cdpId }),
  });
  const chainUnread = chainSettled && chain == null;
  const retry = useCallback(() => {
    setTries((n) => n + 1);
    if (chainUnread) readChainAgain();
  }, [chainUnread, readChainAgain]);
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));
  // The wait ended before the read did, and the read has landed since.
  const [waitedOut, setWaitedOut] = useState(false);
  if (chainSettled && chain == null && !waitedOut) setWaitedOut(true);

  useEffect(() => {
    if (fixture || (!need.current.positions && !need.current.timeline)) return;
    let cancelled = false;
    (async () => {
      const got = await readTailLegs(need.current, {
        positions: () => fetchPolarisPositionSummary(deployment, market, cdpId),
        timeline: () => fetchPolarisTimeline(deployment, market, cdpId),
      });
      if (cancelled) return;
      need.current = got.failed;
      if (got.positions !== undefined) row.current = got.positions;
      const unheld = got.errors.some((e) => e instanceof PolarisTimelineHttpError && e.status === 404);
      setNoRecord(unheld);
      if (unheld) setSummary(row.current ?? null);
      else if (got.failed.positions || got.failed.timeline) console.error("polaris index read failed:", ...got.errors);
      setTailFailed(got.failed.timeline);
      if (got.failed.timeline) return;
      if (got.timeline) {
        history.current = got.timeline.events ?? [];
        setEvents(history.current);
        setIndexPending(false);
      }
      setSummary(row.current ?? polarisSummaryFromEvents(market, cdpId, history.current));
    })();
    return () => {
      cancelled = true;
    };
  }, [fixture, deployment, market, cdpId, tries]);

  const view = useMemo<PolarisPositionView | null>(() => {
    if (chain) {
      if (noRecord && !summary && holdsNothing(chain)) return null;
      const v = viewFromChain(deployment, chain);
      return summary ? withLiquidation(mergeChainAndSummary(v, summary), events) : v;
    }
    return summary ? withLiquidation(viewFromSummary(deployment, summary, undefined, !chainSettled), events) : null;
  }, [chain, summary, chainSettled, events, noRecord]);
  const open = view?.status === "open";

  const polarisEvents = useMemo(() => events.filter(isPolarisEvent), [events]);
  const changedHands = useMemo(
    () => polarisEvents.some((e) => e.context.data.eventType === "transfer"),
    [polarisEvents],
  );
  // Each card's previous event, a transfer passed over: it moves no figure.
  const previousById = useMemo(
    () => previousEventById(polarisEvents, (e) => e.context.data.eventType !== "transfer"),
    [polarisEvents],
  );
  const lifetime = useMemo(() => (polarisEvents.length > 0 ? polarisLifetime(polarisEvents) : null), [polarisEvents]);
  const sinceTouch = useMemo(
    () => (chain && polarisEvents.length > 0 ? polarisSinceLastTouch(chain, polarisEvents) : null),
    [chain, polarisEvents],
  );
  const againstHolding = useMemo(
    () =>
      tailFailed || indexPending
        ? null
        : !chainSettled
          ? ("pending" as const)
          : polarisAgainstHolding(polarisEvents, chain),
    [chain, chainSettled, indexPending, tailFailed, polarisEvents],
  );

  const ownerAtOpen = summary?.ownerAtOpen;
  const holders = useMemo(() => polarisHoldersAt(polarisEvents, ownerAtOpen), [polarisEvents, ownerAtOpen]);
  const runs = useMemo(() => polarisTouchRuns(deployment, (id) => holders.get(id)), [holders]);

  const tl = useTimelineEvents(polarisEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `${deployment.session}-${market}-${cdpId}`,
    protocolKey: "polaris",
  });

  const rateKey = useMemo(
    () => ({ key: market, stableSymbol: stable, cdpManager: deployment.contracts.markets[market].cdpManager }),
    [market, stable],
  );
  // The market's rate steps between two of the CDP's events, and its trades in
  // each gap an event closed.
  const notes = useMemo<MarketNote[]>(
    () => [...rateStepNotesFor(tl.sortedEvents, rateKey), ...polarisPsmGapNotes(deployment, tl.sortedEvents, cdpId)],
    [tl.sortedEvents, rateKey, cdpId],
  );
  // The rate now against the last event's, on an open CDP.
  const liveNotes = useMemo<MarketNote[]>(() => {
    if (!chain?.isOpen || !chain.price || chain.primaryRate == null) return [];
    const note = liveRateStepNote(tl.sortedEvents, rateKey, {
      rate: chain.primaryRate,
      block: chain.blockNumber,
      timestamp: chain.blockTimestamp || undefined,
    });
    return note ? [note] : [];
  }, [chain, tl.sortedEvents, rateKey]);

  const flows = usePolarisFlows({
    events: indexPending ? null : polarisEvents,
    chain,
    chainSettled,
    stable,
    open,
    holders,
    now: fixtureNow,
  });

  return {
    stable,
    view,
    chain,
    chainSettled,
    /** The page stood on the last event before the live read landed. */
    late: waitedOut && chain != null,
    summary,
    events: polarisEvents,
    indexPending,
    tailFailed,
    /** The line in the history's place where the index holds no such CDP. */
    noRecord: noRecord ? noRecordWords({ shown: view != null, chainRead: chain != null }) : null,
    /** The first read of a history the server did not seed is out. */
    loading: view == null ? !chainSettled || (indexPending && !tailFailed) : indexPending && !tailFailed && tries === 0,
    retry,
    changedHands,
    previousById,
    lifetime,
    sinceTouch,
    againstHolding,
    holders,
    runs,
    tl,
    notes,
    liveNotes,
    flows,
  };
}

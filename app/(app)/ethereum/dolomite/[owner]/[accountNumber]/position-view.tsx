"use client";

// Dolomite position detail — reference depth, chain-state-first, the
// 3-section anatomy (card → economics → timeline). The route is TWO segments
// because that is literally Account.Info = (owner, uint256 accountNumber):
// Dolomite is cross-margin WITHIN an account number and isolated ACROSS them,
// so one page per owner would assert a single collateralisation across
// accounts that are independently liquidated. /dolomite/[owner] alone 404s
// deliberately — no page exists for it.
//
// Every value is chain-direct or chain-derived: position state + timeline
// replayed from the captured margin-core events (the emitted newPar absolutes
// — the slot itself), and the risk surfaces (runway, margin card, the
// narration) read live from the core via /api/chain/dolomite/position —
// getAccountBalances (par + wei at the accruing index), the core's own raw
// and adjusted values, getAccountStatus, and ⚠️ the account's own margin line
// (getAccountRiskOverrideByAccount — the LST/ETH carve-out — else the global
// ratio, cross-checked against getMarginRatioForAccount). The first paint
// (card + timeline from the index) never waits on RPC round-trips;
// the risk surfaces stream in when the read lands, and a chainStale response
// simply leaves them unrendered. The balance legs upgrade from the listing's
// market-state read to the live getAccountBalances wei when the chain read
// lands.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DRAINED_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import { useParams } from "next/navigation";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isDolomiteEvent } from "@/lib/shared/types/event-shape";
import { fetchDolomitePositions } from "@/lib/api/fetch-dolomite-positions";
import type { DolomitePositionSummary } from "@/lib/sources/api/dolomite-positions";
import { fetchDolomiteTimeline } from "@/lib/api/fetch-dolomite-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { fetchDolomiteChainPosition, type DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { IndexNotice } from "@/components/shared/index-notice";
import { DOLOMITE_LIQUIDATION_RUNS } from "@/lib/dolomite/timeline-runs";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { dolomiteExplorer } from "@/lib/dolomite/explorer";
import { DolomiteEventCard } from "@/components/protocol/dolomite/dolomite-event-card";
import {
  DolomitePositionCard,
  viewFromSummary,
  type DolomitePositionView,
} from "@/components/protocol/dolomite/dolomite-position-card";
import {
  DolomitePositionExplanation,
  DolomiteClosedPositionExplanation,
} from "@/components/protocol/dolomite/dolomite-position-explanation";
import { dolomiteLiquidationStories, withTokenPeaks } from "@/lib/dolomite/closed-record";
import type { PositionCardExports } from "@/components/shared/position-card";
import { dolomiteLatestLife } from "@/lib/dolomite/latest-life";
import { dolomitePositionToMarkdown } from "@/lib/dolomite/position-to-markdown";
import { computeDolomiteCardCaptions } from "@/lib/dolomite/economics";
import { FlowsChartsShownContext } from "@/components/shared/flows-charts-shown";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { CTokenLedgerContext, type CTokenLedgerData } from "@/components/shared/ctoken-event-ledger";
import { DolomiteFlowsNote, dolomiteFlowsContent } from "@/components/protocol/dolomite/dolomite-flows-note";
import { useDolomiteFlows } from "@/hooks/useDolomiteFlows";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { TimelineActivityHeader } from "@/components/shared/timeline-toolbar";
import type { PriceStripAsset } from "@/components/shared/price-strip";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { summariseExternalActors, withOpeningActors } from "@/lib/shared/external-actor";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes (DetailTopRow, DolomitePositionCard, LifetimeFlowsPanel and the timeline's cards), which hold the receipts scopes";

/** How the account cells' receipts name a market's balance. */
const LEDGER_WORDS: CTokenLedgerData["words"] = {
  held: {
    collateral: "balance above zero (the par × the market's supply index)",
    debt: "balance below zero (the par × the market's borrow index)",
  },
  token: {
    collateral: "balance (the par × the market's supply index at the block)",
    debt: "debt (the par below zero × the market's borrow index at the block)",
  },
};

interface DolomitePositionViewProps {
  /** Already lower-cased and address-shaped — the server route rejected
   *  anything else with a 404 before this component existed. */
  owner: string;
  /** Canonical decimal form. The URL accepts decimal or 0x-hex and the API
   *  speaks decimal strings; the route normalises once, and NEVER through
   *  Number() — this is a uint256, often hash-derived past 2^53. */
  accountNumber: string;
  initialPosition: DolomitePositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — an account with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
}

export default function DolomitePositionView({
  owner,
  accountNumber,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialPositionsFailed = false,
}: DolomitePositionViewProps) {
  // Seeded by leg. The timeline is keyed on its events; the row on the
  // timeline too, since an unseen key is a real answer the server can seed
  // (`initialPosition` null), unless the server's positions read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  // The event route draws the sub-nav and the event's card beside the shared
  // column (ui-jobs 236): no position card, no flows panel.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const [view, setView] = useState<DolomitePositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on an account that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On an account that does not — the
  // overwhelming majority — `cutoffBlock` comes back null, no second request
  // is made and the page is byte-for-byte what it was.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(initialCutoffBlock);
  const [opening, setOpening] = useState<TimelineOpeningBalance | null>(initialOpening);
  const [openingFailed, setOpeningFailed] = useState(false);
  // The body waits for the timeline; a row read alone lands in place.
  const [loading, setLoading] = useState(initialEvents == null);
  // The client read of the tail failed too (the server's had already): the
  // history slot says the index did not answer, until a retry lands
  // (ui-jobs 461). Bumping `tailTry` re-runs the read.
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  const [chain, setChain] = useState<DolomiteChainResponse | null>(null);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));
  // The core read is in flight: the card's margin ratio waits behind a pulsing bar.
  const [chainPending, setChainPending] = useState(true);
  // Standing display framing (risk view) — a global preference, so the
  // reader's choice on one position carries to the next.

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A
  // retry (`tailTry`) reads the legs that failed.
  useEffect(() => {
    if (!owner || accountNumber == null) return;
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      const got = await readTailLegs(need.current, {
        positions: () => fetchDolomitePositions({ owner, accountNumber, limit: 1 }),
        timeline: () => fetchDolomiteTimeline(owner, accountNumber, { recent: TIMELINE_WINDOW_ROWS }),
      });
      if (cancelled) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) {
        const summary = got.positions.data[0] ?? null;
        setView(summary ? viewFromSummary(summary) : null);
      }
      if (got.timeline) {
        setEvents(got.timeline.events ?? []);
        setCutoffBlock(got.timeline.cutoffBlock ?? null);
      }
      // The chain lane below is independent and still reads.
      if (got.errors.length) {
        console.error("dolomite detail index fetch failed:", ...got.errors);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [owner, accountNumber, tailTry]);

  // The opening balance — the second of the windowed page's two requests, and
  // deliberately not merged into the first: the rows land and the list is
  // readable while this is in flight, and every whole-history figure declares
  // itself unknown until it arrives rather than stating the window's
  // arithmetic as a lifetime. A failure is a stated failure for the same
  // reason.
  useEffect(() => {
    // A seeded opening balance is already the answer — only a server-side
    // failure leaves it null with a cutoff block set, which is exactly the
    // case this still covers.
    if (opening != null) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({
      path: "/api/dolomite/timeline/summary",
      params: { owner, accountNumber },
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, accountNumber, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The live per-account read (balances at the accruing index, the core's own
  // values, the account's own margin line) — off the critical path; a failure
  // returns chainStale and the risk surfaces simply stay unrendered.
  useEffect(() => {
    if (!owner || accountNumber == null) return;
    let cancelled = false;
    setChainPending(true);
    (async () => {
      try {
        const data = await fetchDolomiteChainPosition({ owner, accountNumber });
        if (!cancelled && !data.chainStale) setChain(data);
      } catch {
        // Index-derived surfaces already render; the risk layer just stays off.
      } finally {
        if (!cancelled) setChainPending(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [owner, accountNumber]);

  // Upgrade the balance legs to the live getAccountBalances wei when the
  // chain read landed — same slots, one head, exact integers.
  const liveView = useMemo<DolomitePositionView | null>(() => {
    if (!view || !chain || view.status !== "open") return view;
    const upgrade = (legs: DolomitePositionView["supplies"], side: 1 | -1) =>
      legs.map((l) => {
        const m = chain.balances.find((b) => b.marketId === l.marketId);
        // Upgrade only when the live leg sits on the SAME side of zero — a
        // sign flip since the index snapshot is a real state change the
        // replayed row should keep narrating until the index catches up.
        if (!m || Math.sign(m.wei) !== side) return l;
        return {
          ...l,
          current: Math.abs(m.wei),
          currentRaw: m.weiRaw.replace("-", ""),
          readBy: serverReadOf(chain),
        };
      });
    return { ...view, supplies: upgrade(view.supplies, 1), borrows: upgrade(view.borrows, -1) };
  }, [view, chain]);

  const dolomiteEvents = useMemo(() => events.filter(isDolomiteEvent), [events]);

  // The tx-sibling seam: each card reaches its same-tx legs so the liquidation
  // narrator (the debt leg) can name the collateral seized on a sibling leg.
  const siblingsByTx = useMemo(() => groupEventsByTx(dolomiteEvents), [dolomiteEvents]);

  // Who executed this account's events — the SAME externalActor() verdict each
  // event card renders on its spine (txFrom vs the leg's own party), reduced
  // over the whole history so the Explanation can state it once. Derived from
  // the events already on the page; no new field on the position response.
  const externalActivity = useMemo(
    () =>
      summariseExternalActors(
        dolomiteEvents.map((e) => ({
          txFrom: e.context.data.txFrom,
          poolCaller: e.context.data.caller,
          wallet: e.wallet,
        })),
      ),
    [dolomiteEvents],
  );

  // On a windowed page the opening balance's own split is added: rails-server
  // reconstructs the same externalActor(txFrom, caller) verdict against the
  // owner, with no action exclusions — exactly this reduction — so both
  // halves judge on the same fact and never count one event twice.
  const externalActivityWithOpening = useMemo(
    () => withOpeningActors(externalActivity, opening?.actors, opening?.totalEvents ?? 0),
    [externalActivity, opening],
  );

  const tl = useTimelineEvents(dolomiteEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `dolomite-${owner}-${accountNumber}`,
    protocolKey: "dolomite",
    window: historyWindow,
  });

  const lastLife = useMemo(
    () =>
      historyWindow.state === "whole" && liveView
        ? dolomiteLatestLife(dolomiteEvents, liveView.status === "open")
        : null,
    [historyWindow.state, liveView, dolomiteEvents],
  );

  // A closed card's peaks as each row's token balance before and after it,
  // and what each liquidation did, where the page holds every row. The card's
  // count gives the timeline's rows beside the owner's transactions once the
  // whole history is known.
  const eventTotal = lifetimeFiguresKnown(historyWindow) ? tl.totalCount : undefined;
  const cardView = useMemo<DolomitePositionView | null>(() => {
    if (!liveView) return liveView;
    // Each market's token address from the rows (the core's roster), so the
    // card draws the same logo as the rows.
    const tokenByMarket = new Map<number, string>();
    for (const e of dolomiteEvents) {
      const d = e.context.data;
      if (d.marketToken && !tokenByMarket.has(d.marketId)) tokenByMarket.set(d.marketId, d.marketToken);
    }
    const withToken = <T extends { marketId: number; token?: string }>(lines: T[]): T[] =>
      lines.map((l) =>
        l.token == null && tokenByMarket.has(l.marketId) ? { ...l, token: tokenByMarket.get(l.marketId) } : l,
      );
    const counted = {
      ...liveView,
      eventTotal,
      supplies: withToken(liveView.supplies),
      borrows: withToken(liveView.borrows),
      peakSupplies: withToken(liveView.peakSupplies),
      peakBorrows: withToken(liveView.peakBorrows),
    };
    if (liveView.status === "open" || cutoffBlock != null || dolomiteEvents.length === 0) return counted;
    return {
      ...counted,
      liquidations: dolomiteLiquidationStories(dolomiteEvents),
      peakSupplies: withTokenPeaks(counted.peakSupplies, dolomiteEvents, "supply"),
      peakBorrows: withTokenPeaks(counted.peakBorrows, dolomiteEvents, "debt"),
    };
  }, [liveView, eventTotal, cutoffBlock, dolomiteEvents]);

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchDolomiteTimeline(owner, accountNumber);
    const served = (res.events ?? []).filter(isDolomiteEvent);
    // The proxy's page cap, passed through rather than absorbed: a download
    // that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.totalEvents ?? served.length) - served.length, 0),
    };
  }, [owner, accountNumber]);

  // The Lifetime flows panel replays the account's whole history
  // (lib/dolomite/flows.ts): the page's rows where they are all of it, else
  // the flat history read once (the CSV's read); a read the row ceiling cut
  // short is a failed read.
  // The health view's reads wait for the charts (lib/shared/health-read-gate.ts).
  const [flowChartsShown, setFlowChartsShown] = useState(false);
  const flows = useDolomiteFlows({
    owner,
    accountNumber,
    pending: loading,
    wholeEvents: historyWindow.state === "whole" ? dolomiteEvents : null,
    fetchAll: fetchAllHistory,
    chain,
    chartsShown: flowChartsShown,
  });
  const ledgerData = useMemo<CTokenLedgerData>(
    () => ({ states: flows.states, brand: "Dolomite", words: LEDGER_WORDS }),
    [flows.states],
  );

  const captions = liveView ? computeDolomiteCardCaptions(liveView) : null;

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exports: PositionCardExports | null = liveView
    ? {
        buildMarkdown: () =>
          dolomitePositionToMarkdown({
            owner,
            accountNumber,
            view: cardView ?? liveView,
            chain,
            events: dolomiteEvents,
            lastLife,
            history: markdownHistoryScope(historyWindow, dolomiteEvents),
            generatedAt: new Date(),
          }),
        events: dolomiteEvents,
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
        csvFilename: `dolomite-${owner.slice(0, 10)}-${accountNumber.slice(0, 8)}-activity.csv`,
        scopeNote: exportScopeNote(historyWindow, dolomiteEvents, "this account's whole history"),
      }
    : null;

  // The top row's price dropdown: the core's own oracle price of each
  // market the account currently touches, deduped by token.
  const stripAssets = useMemo<PriceStripAsset[]>(() => {
    if (!chain || chain.chainStale) return [];
    const seen = new Set<string>();
    const out: PriceStripAsset[] = [];
    for (const b of chain.balances) {
      if (seen.has(b.token)) continue;
      seen.add(b.token);
      if (typeof b.priceUsd === "number" && b.priceUsd > 0)
        out.push({ symbol: b.symbol, address: b.token, price: b.priceUsd });
    }
    return out;
  }, [chain]);

  if (accountNumber == null) {
    return (
      <div className="py-8">
        <p className="text-sm text-rb-500">Not a Dolomite account: the account number is not a uint256.</p>
      </div>
    );
  }

  return (
    <FlowFocusContext.Provider value={flows.focus}>
      <CTokenLedgerContext.Provider value={ledgerData}>
        <div className="py-8 space-y-6">
          <DetailTopRow
            closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
            session="dolomite"
            wallet={owner}
            owner={{ wallet: owner }}
            assets={stripAssets}
            closed={liveView != null && liveView.status !== "open"}
            // The card's ⋮ carries the menu; an event page draws no Tools.
            tools={false}
          />

          {loading ? (
            <DetailBodySkeleton />
          ) : (
            <>
              {!onEventPage && !(liveView && cardView) && (
                <PositionsLegSlot status={positionsLeg} onRetry={() => setTailTry((n) => n + 1)} />
              )}
              {!onEventPage && liveView && cardView && (
                <DolomitePositionCard
                  // A closed card's peak value per side reads the panel's timeline.
                  flows={{ read: flows.read, timeline: flows.timeline }}
                  v={cardView}
                  surface="detail"
                  captions={captions ?? undefined}
                  // The margin ratio from the core read is the third headline;
                  // its line and the fall to it are panel rows.
                  chain={chain}
                  chainPending={chainPending}
                  exports={exports}
                  // The Explanation is layman prose about the face figures; it
                  // states the adjusted debt and the borrow capacity. The
                  // per-market rates live on the market view.
                  // Passed whatever the status and before the chain read lands:
                  // the pane, and the copy-view link at its foot, mount with the
                  // card. A closed account, or an open one whose read is pending,
                  // narrates nothing.
                  explanation={
                    liveView.status === "open" ? (
                      <DolomitePositionExplanation
                        chain={chain}
                        liquidationCount={liveView.liquidationCount}
                        txCount={liveView.txCount}
                        eventTotal={eventTotal}
                        externalActivity={externalActivityWithOpening}
                        lastLife={lastLife}
                      />
                    ) : (
                      <DolomiteClosedPositionExplanation v={cardView} lastLife={lastLife} />
                    )
                  }
                />
              )}
              {/* Lifetime flows: the bars and the line over the account's replay
          (lib/dolomite/flows.ts), in place of the tower (TO-DO-ui-jobs 206). */}
              {!onEventPage && liveView && (
                <FlowsChartsShownContext.Provider value={setFlowChartsShown}>
                  <LifetimeFlowsPanel
                    againstHolding={{
                      off: "No against-holding line is stated for this position yet.",
                      standard: "S86",
                    }}
                    scrubber={flows.timeline ? <LifetimeFlowsScrubber timeline={flows.timeline} /> : null}
                    read={flows.read}
                    explanation={
                      <div className="space-y-2 text-sm text-rb-500">
                        <DolomiteFlowsNote facts={flows.facts} />
                      </div>
                    }
                    learnMore={dolomiteFlowsContent()}
                  />
                </FlowsChartsShownContext.Provider>
              )}
              <ChainTruthTimeline
                liveWindow={{
                  off: "No live row is built for this family's head yet.",
                  standard: "S106",
                }}
                loadOlder={{
                  off: "No read of the events past the cut is offered here yet.",
                  standard: "S109",
                }}
                emptyLabel={
                  tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined
                }
                csvExportCeiling={DRAINED_ROW_CEILING}
                // Matches `DolomiteEventCard`'s own `persistKey={`dolomite:${event.id}`}`
                // — lets pinned mode (the per-event share route) force a landed
                // card's detail panel open on its first mount.
                persistKeyPrefix="dolomite"
                eventPage={(slot) => dolomiteExplorer.eventPage({ ...slot, owner, accountNumber })}
                closed={liveView ? liveView.status !== "open" : undefined}
                tl={tl}
                runs={DOLOMITE_LIQUIDATION_RUNS}
                toolbarLeading={
                  liveView ? (
                    <TimelineActivityHeader
                      events={dolomiteEvents}
                      closed={liveView.status !== "open"}
                      // When the account actually opened, not when the window does.
                      firstAt={opening?.firstTimestamp}
                      tenurePending={!lifetimeFiguresKnown(historyWindow)}
                    />
                  ) : undefined
                }
                renderCard={(event, meta) =>
                  isDolomiteEvent(event) ? (
                    <DolomiteEventCard
                      event={event}
                      eventNumber={meta.eventNumber}
                      isLast={meta.isLast}
                      siblings={siblingsByTx.get(event.txHash) ?? [event]}
                      accountNumber={accountNumber ?? undefined}
                    />
                  ) : null
                }
              />
              {/* Ambient oracle-price pill, fixed bottom-right. */}
              <ProvInspectorLayer />
            </>
          )}
        </div>
      </CTokenLedgerContext.Provider>
    </FlowFocusContext.Provider>
  );
}

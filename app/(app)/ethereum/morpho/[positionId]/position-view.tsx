"use client";

// Morpho position detail — a reference-depth explorer at reference depth: one view,
// the chain's own values.
// Two lanes feed it: the live index (position summary + replayed
// timeline) and the LIVE chain lane (/api/chain/morpho/position — the
// singleton's own slots at head, the market's own oracle and IRM), which powers
// the risk surfaces (narration, HF runway, borrow-capacity strip, market rates)
// and upgrades the current-debt figure to head. Morpho exposes no public
// health getter, so the health surfaces replicate the internal _isHealthy
// arithmetic — verified against mainnet by scripts/verify-morpho-chain.mjs.
// Provenance: the position card and the Lifetime flows panel are each a
// receipts scope, read by the page-level inspector.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";
import { useParams } from "next/navigation";
import { morphoExplorer } from "@/lib/morpho/explorer";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isMorphoEvent } from "@/lib/shared/types/event-shape";
import { summariseExternalActors, withOpeningActors } from "@/lib/shared/external-actor";
import { morphoAdapterRule } from "@/lib/morpho/adapters";
import { fetchMorphoPositions } from "@/lib/api/fetch-morpho-positions";
import { splitMorphoPositionId } from "@/lib/morpho/position-id";
import type { MorphoPositionSummary } from "@/lib/sources/api/morpho-positions";
import {
  fetchMorphoTimeline,
  fetchMorphoGroupedTimeline,
  type MorphoGroupedTimelineResult,
} from "@/lib/api/fetch-morpho-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  lifetimeFiguresKnown,
  scaleBaseUnits,
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { fetchMorphoPosition, type MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import { TimelineActivityHeader } from "@/components/shared/timeline-toolbar";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { IndexNotice } from "@/components/shared/index-notice";
import { MORPHO_FOLDER_REGISTER, MORPHO_LIQUIDATION_RUNS } from "@/lib/morpho/timeline-runs";
import { interleaveRowPlan, servedFoldersEnabled } from "@/lib/shared/timeline-folder";
import { withFolderActors } from "@/lib/shared/timeline-folder-reductions";
import { closingPricesAt, DetailTopRow } from "@/components/shared/detail-back-row";
import { morphoTrail } from "@/components/protocol/morpho/morpho-trail";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { oraclePriceProv } from "@/lib/morpho/position-provenance";
import { atBlockOraclePriceProv } from "@/lib/morpho/event-provenance";
import { ORACLE_USD_REASON } from "@/lib/shared/oracle-usd-reasons";
import { MorphoEventCard } from "@/components/protocol/morpho/morpho-event-card";
import {
  MorphoPositionCard,
  viewFromSummary,
  type MorphoPositionView,
} from "@/components/protocol/morpho/morpho-position-card";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { MorphoFlowsNote, morphoFlowsContent } from "@/components/protocol/morpho/morpho-flows-note";
import { morphoRisk, useMorphoFlows } from "@/hooks/useMorphoFlows";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { morphoExports } from "@/components/protocol/morpho/morpho-export-menu";
import {
  MorphoPositionExplanation,
  MorphoClosedPositionExplanation,
} from "@/components/protocol/morpho/morpho-position-explanation";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { MorphoNeighboursProvider } from "@/lib/morpho/timeline-neighbours";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes (DetailTopRow, MorphoPositionCard, LifetimeFlowsPanel and the timeline's cards), which hold the receipts scopes";

interface MorphoPositionViewProps {
  /** `<marketId>-<user>`, as it appears in the URL. */
  positionId: string;
  initialPosition: MorphoPositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — a (market, user) pair with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when the load read its history as ROWS (the
   *  default; `?folders=0` reads the flat window). Its row plan puts the
   *  folders back between the ungrouped events, and its folders carry the
   *  arithmetic the whole-history reductions read. */
  initialGrouped: MorphoGroupedTimelineResult | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
}

export default function MorphoPositionView({
  positionId,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  initialPositionsFailed = false,
}: MorphoPositionViewProps) {
  // The event route (rails-ops TO-DO-ui-jobs 236): the sub-nav and the event's
  // card in page mode with the shared column; no position card, no flows panel.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  // Seeded by leg. The row is keyed on the timeline too, since a pair the
  // singleton has never seen is a real answer the server can seed
  // (`initialPosition` null), unless the server's positions read failed beside
  // it. The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  const [view, setView] = useState<MorphoPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // The same history as ROWS (decision 0019's evening amendment): the index
  // groups this family, because every row carries the position's own running
  // collateral and debt, so a folder leaves nothing here to reconstruct. The
  // grouped answer REPLACES the flat window: `events` holds its ungrouped
  // events and this its row plan and folders.
  const [groupedTail, setGroupedTail] = useState<MorphoGroupedTimelineResult | null>(initialGrouped);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on a position that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On a position that does not — the
  // overwhelming majority — `cutoffBlock` comes back null, no second request
  // is made and the page is byte-for-byte what it was.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(initialCutoffBlock);
  const [opening, setOpening] = useState<TimelineOpeningBalance | null>(initialOpening);
  const [openingFailed, setOpeningFailed] = useState(false);
  const [chain, setChain] = useState<MorphoChainPositionResponse | null>(null);
  // The body waits for the timeline; a row read alone lands in place.
  const [loading, setLoading] = useState(initialEvents == null);
  // The client read of the tail failed too (the server's had already): the
  // history slot says the index did not answer, until a retry lands
  // (ui-jobs 461). Bumping `tailTry` re-runs the read.
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  // Standing display framing (risk view) — a global preference, so the
  // reader's choice on one position carries to the next.

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A retry
  // (`tailTry`) reads the legs that failed.
  useEffect(() => {
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      const { market: mkt, user: usr } = splitMorphoPositionId(positionId);
      // The same choice the server half made (`position-page-data.ts`): ONE
      // timeline read, in the shape the URL asked for.
      const asked = servedFoldersEnabled();
      const got = await readTailLegs(need.current, {
        positions: () => fetchMorphoPositions({ market: mkt, user: usr, limit: 1 }),
        timeline: async () => {
          const [flat, grouped] = await Promise.all([
            asked ? null : fetchMorphoTimeline(positionId, { recent: TIMELINE_WINDOW_ROWS }),
            asked ? fetchMorphoGroupedTimeline(positionId) : null,
          ]);
          return { tData: grouped ?? flat, grouped };
        },
      });
      if (cancelled) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) {
        const summary = got.positions.data[0] ?? null;
        setView(summary ? viewFromSummary(summary) : null);
      }
      if (got.timeline) {
        setEvents(got.timeline.tData?.events ?? []);
        setCutoffBlock(got.timeline.tData?.cutoffBlock ?? null);
        setGroupedTail(got.timeline.grouped);
      }
      if (got.errors.length) {
        console.error("morpho position: the tail read failed", ...got.errors);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [positionId, tailTry]);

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
      path: "/api/morpho/timeline/summary",
      params: { positionId },
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positionId, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // Live chain lane — off the critical render path. Reads the singleton's own
  // slots at head (+ the market's oracle and IRM) for the risk surfaces; on
  // failure the response is a chainStale stub and the surfaces simply stay off.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { market: mkt, user: usr } = splitMorphoPositionId(positionId);
        if (!mkt || !usr) return;
        const res = await fetchMorphoPosition({ market: mkt, user: usr });
        if (!cancelled) setChain(res.chainStale ? null : res);
      } catch {
        if (!cancelled) setChain(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [positionId]);

  const morphoEvents = useMemo(() => events.filter(isMorphoEvent), [events]);
  // The served list as ROWS, from the same answer as `morphoEvents`.
  const servedRows = useMemo(
    () => (groupedTail ? interleaveRowPlan(groupedTail.rowPlan, morphoEvents) : undefined),
    [groupedTail, morphoEvents],
  );
  /** The folders the index served, whole and unfiltered: the third
   *  contributor to the page's partition, which every whole-history reduction
   *  below adds to `opening + events`. */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  /** The oldest member any folder stands for, so a page whose oldest row is a
   *  folder still dates the position from inside it. */
  const oldestFolderAt = useMemo(
    () =>
      servedFolders?.reduce<number | undefined>(
        (min, f) => (min == null || f.firstAt < min ? f.firstAt : min),
        undefined,
      ),
    [servedFolders],
  );

  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: a month the loaded
  // rows do not hold is read from the index as its segment
  // (hooks/useTimelineSegment.ts). The preload stays the page's whole-history
  // record; the timeline alone swaps.
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: morphoEvents,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isMorphoEvent,
    readGrouped: (span, signal) => fetchMorphoGroupedTimeline(positionId, { span, signal }),
    readFlat: (span) => fetchMorphoTimeline(positionId, { span }),
    folderPath: `/api/morpho/position/${encodeURIComponent(positionId)}/timeline/folder`,
    folderParams: {},
    storageKey: `morpho-${positionId}`,
    protocolKey: "morpho",
  });

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchMorphoTimeline(positionId);
    const served = (res.events ?? []).filter(isMorphoEvent);
    // The index's own row ceiling, passed through rather than absorbed: a
    // download that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
    };
  }, [positionId]);

  // Who executed this position's events — the SAME externalActor() verdict each
  // event card renders on its spine, reduced over the whole history so the
  // Explanation can state it once. Derived from the events already on the page;
  // no new field on the position response.
  const externalActivity = useMemo(
    () =>
      summariseExternalActors(
        morphoEvents.map((e) => ({
          txFrom: e.context.data.txFrom,
          poolCaller: e.context.data.caller,
          action: e.context.data.eventType,
          wallet: e.wallet,
        })),
        morphoAdapterRule(MAINNET_CHAIN_ID),
      ),
    [morphoEvents],
  );

  // On a windowed page the opening balance's own split is added: rails-server
  // reconstructs the same two-fact verdict from the base tables (liquidation
  // excluded, exactly as the rows exclude it), so both halves judge on the
  // same fact and never count one event twice.
  //
  // The folders add theirs the same way: rails-server judges a member by the
  // route's own two-fact verdict, liquidations excluded.
  const externalActivityWithOpening = useMemo(() => {
    const withOpening = withOpeningActors(externalActivity, opening?.actors, opening?.totalEvents ?? 0);
    return servedFolders && servedFolders.length > 0 ? withFolderActors(withOpening, servedFolders) : withOpening;
  }, [externalActivity, opening, servedFolders]);

  // The liquidations in the whole history: the loaded rows plus the members
  // of any served liquidation folder.
  const liquidationCount = useMemo(
    () =>
      morphoEvents.filter((e) => e.context.data.eventType === "liquidation").length +
      (servedFolders ?? []).reduce((n, f) => n + (f.counts.find((c) => c.key === "liquidation")?.count ?? 0), 0),
    [morphoEvents, servedFolders],
  );

  // Upgrade the card's current-debt figure to the live head read when the chain
  // lane agrees with the index wei-exact on borrow shares (the verified normal
  // case — scripts/verify-morpho-chain.mjs) — the same toAssetsUp conversion,
  // fresher operands (interest accrued to head in view). On any disagreement
  // the backend pairing stays untouched.
  // A terminal card's peak debt: the highest debt OWED at any event, before
  // or after it (the share-derived figure each event shows, interest
  // included), where the page holds the whole history; the index's principal
  // peak stands otherwise. A liquidation run only lowers the debt, so its
  // highest is the debt going into it (the folder's `stateBefore`); a run of
  // the owner's own events can peak inside, and the principal peak stands.
  const peakDebtOwed = useMemo(() => {
    if (historyWindow.state !== "whole") return undefined;
    let peak = 0;
    for (const e of morphoEvents) {
      const after = Number(e.context.data.debtAfter);
      if (!Number.isFinite(after)) return undefined;
      const before = e.context.data.debtBefore != null ? Number(e.context.data.debtBefore) : 0;
      peak = Math.max(peak, after, Number.isFinite(before) ? before : 0);
    }
    for (const f of servedFolders ?? []) {
      if (f.kind !== "liquidation") return undefined;
      const decimals = f.legs.find((l) => l.asset === "loan")?.decimals;
      const before = f.stateBefore?.debt;
      if (decimals == null || before == null) return undefined;
      const d = scaleBaseUnits(before, decimals);
      if (d == null) return undefined;
      if (d > peak) peak = d;
    }
    return peak > 0 ? peak : undefined;
  }, [historyWindow, servedFolders, morphoEvents]);

  const liveView = useMemo(() => {
    if (view && view.status !== "open") return peakDebtOwed != null ? { ...view, peakDebtOwed } : view;
    if (!view || !chain || view.status !== "open") return view;
    if (chain.borrowSharesRaw !== view.borrowSharesRaw || chain.currentDebt <= 0) return view;
    return {
      ...view,
      borrowApr: chain.borrowApr,
      currentDebt: {
        amount: chain.currentDebt,
        accruedAmount: Math.max(0, chain.currentDebt - view.borrowed),
        totalBorrowAssets: chain.totalBorrowAssetsRaw,
        totalBorrowShares: chain.totalBorrowSharesRaw,
      },
    };
  }, [view, chain, peakDebtOwed]);
  // The card's stamp follows the singleton's read once the debt stands on it (ui-jobs 512).
  const liveRead = useMemo(
    () => (view?.status === "open" && liveView !== view && chain ? readOfHeadAnswer(chain) : null),
    [liveView, view, chain],
  );
  useReportPositionRead(liveRead);

  // The Lifetime flows panel replays the position's whole history
  // (lib/morpho/flows.ts): the page's rows where they are all of it, else the
  // flat history read once (the CSV's read); a read the row ceiling cut short
  // is a failed read.
  const flowWhole = historyWindow.state === "whole" && !servedFolders?.length;
  const flowLive = useMemo(
    () =>
      chain && !chain.chainStale
        ? {
            price: chain.oraclePrice > 0 ? chain.oraclePrice : null,
            coll: chain.collateral,
            debt: chain.currentDebt,
            borrowApr: chain.borrowApr,
          }
        : null,
    [chain],
  );
  const flows = useMorphoFlows({
    wholeEvents: flowWhole ? morphoEvents : null,
    fetchAll: fetchAllHistory,
    marketId: splitMorphoPositionId(positionId).market,
    chainId: MAINNET_CHAIN_ID,
    loanSymbol: view && !view.loanDecimalsUnread ? view.loanSymbol : null,
    collSymbol: view && !view.collateralDecimalsUnread ? view.collateralSymbol : null,
    loanAddress: view?.loanToken ?? null,
    collAddress: view?.collateralToken ?? null,
    lltv: view?.lltv ?? null,
    open: view?.status === "open",
    live: flowLive,
    risk: morphoRisk(chain && !chain.chainStale ? chain : null),
  });

  // The top row's price dropdown. Morpho Blue runs no USD oracle: a market's
  // oracle prices the collateral in that market's own loan token, which is the
  // space the liquidation engine judges in, so that is what the collateral row
  // carries. The loan token is the unit it is quoted in and has no price of its
  // own, so its row names the asset and stops there.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    const v = liveView;
    if (!v) return [];
    const out: LatestPriceAsset[] = [];
    if (v.collateralSymbol) {
      const oracle = chain && !chain.chainStale && chain.oraclePrice > 0 ? chain.oraclePrice : undefined;
      out.push({
        symbol: v.collateralSymbol,
        address: v.collateralToken,
        price: oracle,
        unit: oracle ? v.loanSymbol : undefined,
        label: `${v.collateralSymbol} in ${v.loanSymbol} (the market's oracle)`,
        info:
          oracle && chain
            ? oraclePriceProv(
                {
                  collSym: v.collateralSymbol,
                  loanSym: v.loanSymbol,
                  oracle: chain.oracle,
                  block: chain.blockNumber,
                  lane: "GET /api/chain/morpho/position",
                },
                { marketId: splitMorphoPositionId(positionId).market },
              )
            : undefined,
      });
    }
    out.push({ symbol: v.loanSymbol, address: v.loanToken, label: `${v.loanSymbol}, the market's loan asset` });
    return out;
  }, [liveView, chain, positionId]);

  // A closed position's prices: the market oracle at the closing block, which
  // the index carries on liquidation rows only. A position its owner closed
  // has no read there, and the dropdown is left out.
  const closing = useMemo(() => {
    const v = liveView;
    if (!v || v.status === "open" || !v.collateralSymbol) return undefined;
    const collateralSymbol = v.collateralSymbol;
    return closingPricesAt(morphoEvents, (row) => {
      const price = row.context.data.oraclePriceAtBlock?.loanPerCollateral;
      if (price == null || !(price > 0)) return undefined;
      return [
        {
          symbol: collateralSymbol,
          address: v.collateralToken,
          price,
          unit: v.loanSymbol,
          label: `${collateralSymbol} in ${v.loanSymbol} (the market's oracle)`,
          info: atBlockOraclePriceProv(
            collateralSymbol,
            v.loanSymbol,
            { txHash: row.txHash, blockNumber: row.blockNumber, marketId: splitMorphoPositionId(positionId).market },
            price,
          ),
        },
        { symbol: v.loanSymbol, address: v.loanToken, label: `${v.loanSymbol}, the market's loan asset` },
      ];
    });
  }, [liveView, morphoEvents, positionId]);

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exports = liveView
    ? morphoExports({
        view: liveView,
        chain,
        events: morphoEvents,
        csvFilename: `morpho-${positionId.slice(0, 10)}-activity.csv`,
        // A folder's members are not in `morphoEvents`, so a grouped page
        // reads the whole history for the CSV as a windowed one does.
        fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        history: markdownHistoryScope(historyWindow, morphoEvents, servedFolders),
        scopeNote: exportScopeNote(historyWindow, morphoEvents, "this position's whole history", servedFolders),
      })
    : null;

  return (
    <FlowFocusContext.Provider value={flows.focus}>
      <div className="py-8 space-y-6">
        <DetailTopRow
          session="morpho"
          owner={{
            wallet: liveView?.owner,
            pending: loading,
            vault: liveView?.vaultOwner,
            // The protocol menu leads with the owner's Morpho map (ui-jobs 963).
            trail: morphoTrail(liveView?.owner),
          }}
          assets={stripAssets}
          priceReason={ORACLE_USD_REASON.morpho}
          closed={liveView != null && liveView.status !== "open"}
          closing={closing}
          // The card's ⋮ carries the menu; an event page draws no Tools.
          tools={false}
        />

        {loading ? (
          <DetailBodySkeleton />
        ) : (
          <>
            {!onEventPage && !liveView && (
              <PositionsLegSlot status={positionsLeg} onRetry={() => setTailTry((n) => n + 1)} />
            )}
            {!onEventPage && liveView && (
              <MorphoPositionCard
                v={
                  historyWindow.state === "whole" && liquidationCount > 0 ? { ...liveView, liquidationCount } : liveView
                }
                surface="detail"
                // The LTV, the rate and the room left to borrow come from the
                // live market read.
                live={chain}
                exports={exports}
                // The Explanation is layman prose about the card's figures; the
                // market rates live on the market view.
                // A terminal position narrates from the replay + the timeline
                // already on the page (no chain overlay needed); the open pane
                // still needs the live overlay for the oracle and health facts
                // and declines without it.
                explanation={
                  liveView.status !== "open" ? (
                    <MorphoClosedPositionExplanation
                      v={liveView}
                      events={morphoEvents}
                      folders={servedFolders}
                      {...(historyWindow.state === "whole"
                        ? { eventCount: liveView.eventCount, liquidationCount: liquidationCount }
                        : {})}
                    />
                  ) : chain ? (
                    <MorphoPositionExplanation
                      chain={chain}
                      txCount={liveView.txCount}
                      {...(historyWindow.state === "whole"
                        ? { eventCount: liveView.eventCount, liquidationCount: liquidationCount }
                        : {})}
                      everLiquidated={liveView.everLiquidated}
                      externalActivity={externalActivityWithOpening}
                    />
                  ) : undefined
                }
              />
            )}
            {/* Lifetime flows: the bars and the line over the position's replay
              (lib/morpho/flows.ts), in the loan asset, in place of the tower
              (TO-DO-ui-jobs 206). */}
            {!onEventPage && liveView && (
              <LifetimeFlowsPanel
                againstHolding={{
                  off: "No against-holding line is stated for this position yet.",
                  standard: "S86",
                }}
                scrubber={flows.timeline ? <LifetimeFlowsScrubber timeline={flows.timeline} /> : null}
                read={flows.read}
                explanation={
                  <div className="space-y-2 text-sm text-rb-500">
                    <MorphoFlowsNote
                      facts={flows.facts}
                      loanSymbol={liveView.loanSymbol}
                      collSymbol={liveView.collateralSymbol}
                      name="Morpho Blue"
                    />
                  </div>
                }
                learnMore={morphoFlowsContent("Morpho Blue")}
              />
            )}
            <MorphoNeighboursProvider events={morphoEvents} folders={servedFolders}>
              <ChainTruthTimeline
                liveWindow={{ off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" }}
                loadOlder={{
                  off: "No read of the events past the cut is offered here yet.",
                  standard: "S109",
                }}
                emptyLabel={
                  tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined
                }
                csvExportCeiling={INDEX_ROW_CEILING}
                // Matches `MorphoEventCard`'s own `persistKey={`morpho:${event.id}`}`
                // — lets pinned mode (the per-event share route) force a landed
                // card's detail panel open on its first mount.
                persistKeyPrefix="morpho"
                eventPage={(slot) => {
                  const { market, user } = splitMorphoPositionId(positionId);
                  return morphoExplorer.eventPage({
                    ...slot,
                    marketId: market,
                    marketLabel: liveView?.marketLabel ?? null,
                    wallet: user,
                    deployment: "ethereum",
                  });
                }}
                closed={liveView?.status !== "open"}
                tl={tl}
                runs={MORPHO_LIQUIDATION_RUNS}
                folderRegister={MORPHO_FOLDER_REGISTER}
                readFolderMembers={readFolderMembers}
                segments={segments}
                toolbarLeading={
                  <TimelineActivityHeader
                    events={tl.sortedEvents}
                    folders={servedFolders}
                    closed={liveView?.status !== "open"}
                    // When the position actually opened, not when the window does.
                    firstAt={opening?.firstTimestamp ?? oldestFolderAt}
                    tenurePending={!lifetimeFiguresKnown(historyWindow)}
                  />
                }
                renderCard={(event, meta) =>
                  isMorphoEvent(event) ? (
                    <MorphoEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
                  ) : null
                }
              />
            </MorphoNeighboursProvider>
            <ProvInspectorLayer />
          </>
        )}
      </div>
    </FlowFocusContext.Provider>
  );
}

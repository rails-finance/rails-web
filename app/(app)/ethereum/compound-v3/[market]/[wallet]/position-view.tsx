"use client";

// Compound V3 (Comet) position detail — the addressable per-(market, wallet)
// deep view. Comet is siloed per base asset (cUSDCv3 / cWETHv3 / cUSDTv3 are
// separate contracts, each with its own shared health), and a wallet holds AT
// MOST ONE position per market — so (market, wallet) is the clean unit for
// "this position," the same shape Aave V4 uses for its spokes. The wallet's
// other markets live on the listing-filtered view at /compound?q=<wallet> —
// that page is the market chooser.
//
// Ported from the now-removed /compound/[wallet] page, which stacked ALL of a
// wallet's markets as equal-weight cards over one merged cross-market timeline.
// The only structural change is that the market comes from the URL and both the
// position fetch and the timeline are scoped to it, so this renders one position
// card + risk surfaces + the Lifetime flows panel + a market-scoped timeline.
//
// Every value below is chain-direct or chain-derived: position state + timeline
// replayed from the captured Comet events, and the risk surfaces (health factor,
// runway, borrow capacity, market rates, the position narration) read live from
// the market's Comet contract via /api/chain/compound/position (balanceOf /
// collateralBalanceOf / getAssetInfo / getPrice — plus the contract's OWN
// isBorrowCollateralized / isLiquidatable verdicts, verified against the derived
// arithmetic by scripts/verify-compound-v3-chain.mjs). The Lifetime flows panel
// replays the position's whole history (lib/compound/flows.ts), each flow at
// Comet's own oracle price at its block, in place of the tower
// (rails-ops TO-DO-ui-jobs 206).

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import Link from "next/link";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isCompoundEvent } from "@/lib/shared/types/event-shape";
import { fetchCompoundPositions } from "@/lib/api/fetch-compound-positions";
import type { CompoundPositionSummary } from "@/lib/sources/api/compound-positions";
import {
  fetchCompoundTimeline,
  fetchCompoundGroupedTimeline,
  type CompoundGroupedTimelineResult,
} from "@/lib/api/fetch-compound-timeline";
import {
  fetchCompoundPosition,
  scaleCompoundChainBalance,
  type CompoundMarketChainResponse,
} from "@/lib/api/fetch-compound-position";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { useParams } from "next/navigation";
import { compoundExplorer } from "@/lib/compound/explorer";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { IndexNotice } from "@/components/shared/index-notice";
import { COMPOUND_FOLDER_REGISTER, COMPOUND_LIQUIDATION_RUNS } from "@/lib/compound/timeline-runs";
import { interleaveRowPlan, servedFoldersEnabled, type ServedFolder } from "@/lib/shared/timeline-folder";
import { withFolderActors } from "@/lib/shared/timeline-folder-reductions";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { RailRouteFilterNotice, useRailRouteFilter } from "@/components/shared/rail-map/route-filter";
import type { CompoundBoxFilter } from "@/lib/compound-v3/rail-one-map";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { previousEventById, previousEventByTx, previousPastFolders } from "@/lib/compound/row-facts";
import { TimelineActivityHeader } from "@/components/shared/timeline-toolbar";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { cometPriceProv } from "@/lib/compound/event-provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { useWalletContext } from "@/components/nav/wallet-context";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { shortAddr } from "@/lib/shared/format-event";
import { marketOf } from "@/lib/compound/asset-catalog";
import {
  CompoundPositionCard,
  cardSideUsd,
  viewFromSummary,
  type CompoundPositionView,
} from "@/components/protocol/compound/compound-position-card";
import type { CompoundLiveRead } from "@/components/protocol/compound/compound-risk-slot";
import { CompoundEventCard } from "@/components/protocol/compound/compound-event-card";
import {
  CompoundPositionExplanation,
  CompoundClosedPositionExplanation,
} from "@/components/protocol/compound/compound-position-explanation";
import { FlowsChartsShownContext } from "@/components/shared/flows-charts-shown";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { CompoundFlowsNote, compoundFlowsContent } from "@/components/protocol/compound/compound-flows-note";
import { CompoundFlowReplayContext } from "@/components/protocol/compound/compound-ledger";
import { useCompoundFlows } from "@/hooks/useCompoundFlows";
import { compoundFlowsSides, type CompoundLive } from "@/lib/compound/flows";
import { summariseExternalActors, withOpeningActors } from "@/lib/shared/external-actor";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import type { PositionCardExports } from "@/components/shared/position-card";
import { compoundExports } from "@/components/protocol/compound/compound-export-menu";
import { COMPOUND_V3_TERMS } from "@/lib/compound/product";
import { compoundV3Trail } from "@/components/protocol/compound/compound-v3-trail";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes (CompoundPositionCard, DetailTopRow, LifetimeFlowsPanel and the timeline's cards), which hold the receipts scopes";

/** Renders the single (market, wallet) position: the card, the live risk
 *  surfaces for that market (when its chain read landed), and the Lifetime
 *  flows panel (`flows`). */
function Position({
  view: indexView,
  events,
  chain,
  live,
  folders,
  opening,
  flows,
  pagePath,
  exports,
}: {
  view: CompoundPositionView;
  events: BaseActivityEvent[];
  /** The folders the index served, whole and unfiltered: their flows and
   *  actors are the third half of the partition, beside the opening balance
   *  and `events`. Null on a flat page. */
  folders: readonly ServedFolder[] | null;
  chain: CompoundMarketChainResponse | null;
  /** The live read as the card takes it (`CompoundLiveRead`). */
  live: CompoundLiveRead;
  /** A windowed page's opening balance: its actors join the Explanation's. */
  opening: TimelineOpeningBalance | null;
  /** The Lifetime flows panel. */
  flows: ReactNode;
  /** This position's page, for the card's ⋮ link row. */
  pagePath: string;
  /** The card ⋮'s export shapes. */
  exports: PositionCardExports | null;
}) {
  // One live read for the whole card: where the Comet read at head has landed,
  // its balance is the card's, the tower's and the pane's, so the three
  // cannot disagree in the last digits (interest ticks between two reads).
  const view = useMemo<CompoundPositionView>(() => {
    if (!chain || indexView.status !== "open") return indexView;
    const borrowRaw = BigInt(chain.borrowBalanceRaw || "0");
    const supplyRaw = BigInt(chain.supplyBalanceRaw || "0");
    const borrowing = borrowRaw > BigInt(0);
    const raw = borrowing ? borrowRaw : supplyRaw;
    const amount = scaleCompoundChainBalance(raw.toString(), chain.baseDecimals);
    return {
      ...indexView,
      current: {
        amount: borrowing ? -amount : amount,
        amountRaw: borrowing ? `-${raw.toString()}` : raw.toString(),
        side: borrowing ? "borrow" : raw > BigInt(0) ? "lend" : "flat",
        block: chain.blockNumber,
      },
    };
  }, [indexView, chain]);
  const sideUsd = cardSideUsd(view);
  // Who executed this position's events — the SAME externalActor() verdict each
  // event card renders on its spine, reduced over the whole market-scoped
  // timeline so the Explanation can state it once. Derived from the events
  // already on the page; no new field on the position response. Comet's party
  // param is the Supply/SupplyCollateral `from` (the funder).
  //
  // On a windowed page the opening balance's own split is added: rails-server
  // reads the same funder column under the same two-action filter, so both
  // halves judge on the same fact and neither counts an event the other did.
  const externalActivity = useMemo(
    () =>
      withFolderActors(
        withOpeningActors(
          summariseExternalActors(
            events.filter(isCompoundEvent).map((e) => ({
              txFrom: e.context.data.txFrom,
              poolCaller: e.context.data.funder,
              wallet: e.wallet,
            })),
          ),
          opening?.actors,
          opening?.totalEvents ?? 0,
        ),
        folders,
      ),
    [events, opening, folders],
  );
  return (
    <div className="space-y-6">
      <CompoundPositionCard
        v={view}
        surface="detail"
        pagePath={pagePath}
        exports={exports}
        // The borrowing-limit headline and the panel's room and absorb rows
        // come from the live Comet read: a bar while it is out, a dash where
        // it failed.
        live={live}
        // The Explanation is layman prose about the same face figures; the
        // card's USD side figures ride along so the pane restates them.
        explanation={
          // A terminal position narrates from the index alone (its live read
          // answers zeros) — the pane must never wait on the chain lane.
          view.status !== "open" ? (
            <CompoundClosedPositionExplanation v={view} />
          ) : chain ? (
            <CompoundPositionExplanation
              chain={chain}
              collateralUsd={sideUsd.supplyUsd}
              debtUsd={sideUsd.borrowUsd}
              externalActivity={externalActivity}
            />
          ) : undefined
        }
      />
      {flows}
    </div>
  );
}

interface CompoundPositionViewProps {
  /** Already lower-cased and address-shaped — the server route turned anything
   *  else away with a 404 before this component existed. */
  wallet: string;
  /** The Comet slug, lower-cased. Deliberately NOT gated against the catalog:
   *  `marketOf` synthesises an entry for a slug it has not seen so a
   *  newly-captured market never crashes the UI, and a 404 here would take that
   *  back. */
  market: string;
  initialPosition: CompoundPositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — an account with no captured events on this Comet — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when the load read its history as ROWS (the
   *  default; `?folders=0` reads the flat window). Its row plan puts the
   *  folders back between the ungrouped events. */
  initialGrouped: CompoundGroupedTimelineResult | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A one map line's filter (`?box=<selection>&by=<address>`, ui-jobs
   *  998): the line's transactions, resolved on the server from the map's
   *  answer. */
  boxFilter?: CompoundBoxFilter | null;
  /** The query named a line's filter: the page reads the flat history. */
  boxAsked?: boolean;
}

export default function CompoundPositionView({
  wallet,
  market,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  initialPositionsFailed = false,
  boxFilter = null,
  boxAsked = false,
}: CompoundPositionViewProps) {
  const marketLabel = marketOf(market).label;
  // The event route draws the sub-nav and the event's card in page mode with
  // the shared column; no position card, no flows panel.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  // Seeded by leg. The timeline is keyed on its events; the row on the
  // timeline too, since an account this Comet has never seen is a real answer
  // the server can seed (`initialPosition` null), unless the server's
  // positions read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  // The wallet's other positions = the listing filtered to this wallet. The
  // listing's free-text search decodes from the `q` param (BaseListFilters.q →
  // decodeListFilters), so `?q=<wallet>` is what actually pre-fills the search
  // and filters the rows — and it trips the listing's onFilters wallet-pill
  // dispatch. (The listing has no `wallet`/`ownerAddress` param.)
  const walletFilterHref = `/ethereum/compound-v3?q=${wallet}`;

  const [view, setView] = useState<CompoundPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // The same history as ROWS (decision 0019's evening amendment): the index
  // groups this family, because every row carries its own replayed base and
  // collateral, so a folder leaves nothing here to reconstruct. The grouped
  // answer REPLACES the flat window, and the two move together.
  const [groupedTail, setGroupedTail] = useState<CompoundGroupedTimelineResult | null>(initialGrouped);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on a position that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On a position that does not — the great
  // majority of the index's Comet positions — `cutoffBlock` comes back null, no
  // second request is made and the page is byte-for-byte what it was.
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
  const [chain, setChain] = useState<CompoundMarketChainResponse | null>(null);
  const [chainSettled, setChainSettled] = useState(false);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  // Surface the wallet in the header pill (the Aave V4 treatment), so the nav
  // chrome reads the same on the detail page as on the wallet-filtered chooser.
  const { setWallets } = useWalletContext();
  useEffect(() => {
    if (!/^0x[a-f0-9]{40}$/.test(wallet ?? "")) return;
    setWallets([wallet], { [wallet]: null });
  }, [wallet, setWallets]);

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A retry
  // (`tailTry`) reads the legs that failed.
  useEffect(() => {
    if (!wallet || !market) return;
    if (!need.current.positions && !need.current.timeline) return;
    let cancelled = false;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      // The same choice the server half made: ONE timeline read, in the
      // shape the URL asked for.
      const asked = servedFoldersEnabled() && !boxAsked;
      // Both scoped to the one market — the backend filters on `market`, so
      // the position list is 0-or-1 row and the timeline is this market only.
      const got = await readTailLegs(need.current, {
        positions: () => fetchCompoundPositions({ wallet, market, limit: 1 }),
        timeline: async () => {
          const [flat, grouped] = await Promise.all([
            asked ? null : fetchCompoundTimeline(wallet, { market, recent: TIMELINE_WINDOW_ROWS }),
            asked ? fetchCompoundGroupedTimeline(wallet, market) : null,
          ]);
          return { flat, grouped };
        },
      });
      if (cancelled) return;
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) setView(got.positions.data[0] ? viewFromSummary(got.positions.data[0]) : null);
      if (got.timeline) {
        const { grouped } = got.timeline;
        const tData = grouped ?? got.timeline.flat;
        setEvents(tData?.events ?? []);
        setCutoffBlock(tData?.cutoffBlock ?? null);
        setGroupedTail(grouped);
      }
      if (got.errors.length) {
        console.error("compound-v3 position: the tail read failed", ...got.errors);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet, market, tailTry, boxAsked]);

  // The opening balance — the second of the windowed page's two requests, and
  // deliberately not merged into the first: the rows land and the list is
  // readable while this is in flight, and every whole-history figure declares
  // itself unknown until it arrives rather than stating the window's arithmetic
  // as a lifetime. A failure is a stated failure for the same reason.
  useEffect(() => {
    // A seeded opening balance is already the answer — re-requesting it would
    // blank the whole-history figures for a round trip and put them back
    // unchanged. Only a server-side failure leaves it null with a cutoff block
    // set, which is exactly the case this still covers.
    if (opening != null) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({
      path: "/api/compound/timeline/summary",
      // A Comet position is (market, wallet) and the summary route requires
      // both: an all-markets opening balance attached to one market's rows
      // would be a wrong number rather than a partial one.
      params: { wallet, market },
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet, market, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The live Comet read (health / capacity / rates) for this market, off the
  // critical path. Its wait ends on an answer, on a stale one and on a
  // throw: the figures it feeds then draw a dash while the index-derived
  // layer still renders.
  useEffect(() => {
    if (!wallet || !market) return;
    let cancelled = false;
    setChainSettled(false);
    (async () => {
      try {
        const data = await fetchCompoundPosition({ wallet, market });
        if (!cancelled && !data.chainStale) setChain(data);
      } catch {
        // The indexed figures stand.
      } finally {
        if (!cancelled) setChainSettled(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet, market]);
  const live: CompoundLiveRead = chain ?? (chainSettled ? "failed" : null);

  const compoundEvents = useMemo(() => events.filter(isCompoundEvent), [events]);
  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the window
  // under a whole-history filename. The same narrowing the page applies to its
  // own events applies here, so the spreadsheet and the timeline agree.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchCompoundTimeline(wallet, { market });
    const served = res.events ?? [];
    // The index's own row ceiling, passed through rather than absorbed: a
    // download that is short must not happen at all.
    return {
      events: served.filter(isCompoundEvent),
      missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
    };
  }, [wallet, market]);

  // The tx-sibling seam: each card reaches its same-tx peers so an AbsorbCollateral
  // leg can cross-reference the AbsorbDebt narrator (the whole-account absorption).
  const siblingsByTx = useMemo(() => groupEventsByTx(compoundEvents), [compoundEvents]);
  // Each row's previous row in this market: the interest line's yearly rate
  // and the absorb's "what moved" read from them.
  const previousById = useMemo(() => previousEventById(compoundEvents), [compoundEvents]);
  const previousByTx = useMemo(() => previousEventByTx(compoundEvents), [compoundEvents]);
  // The served list as ROWS, from the same answer as `compoundEvents`.
  const servedRows = useMemo(
    () => (groupedTail ? interleaveRowPlan(groupedTail.rowPlan, compoundEvents) : undefined),
    [groupedTail, compoundEvents],
  );
  /** The folders the index served, whole and unfiltered: the third
   *  contributor to the page's partition. */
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
  // A one map line's filter (ui-jobs 998): the other rows hide after
  // numbering, as on the Aave V3 wallet page.
  const lineFilter = useRailRouteFilter(compoundEvents, boxFilter?.txs, ["box", "by"]);
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    hideIds: lineFilter.hideIds,
    onClearHideIds: lineFilter.clear,
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: compoundEvents,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isCompoundEvent,
    readGrouped: (span, signal) => fetchCompoundGroupedTimeline(wallet, market, { span, signal }),
    readFlat: (span) => fetchCompoundTimeline(wallet, { market, span }),
    folderPath: "/api/compound/timeline/folder",
    folderParams: { wallet, market },
    storageKey: `compound-${market}-${wallet}`,
    protocolKey: "compound",
  });

  // The Lifetime flows panel replays the position's whole history
  // (lib/compound/flows.ts): the page's rows where they are all of it, else
  // the flat history read once (the CSV's read); a read the row ceiling cut
  // short is a failed read.
  const flowWhole = historyWindow.state === "whole" && !servedFolders?.length;
  const flowLive = useMemo<CompoundLive | null>(() => {
    if (!chain || chain.chainStale || !view || view.status !== "open") return null;
    const supply = scaleCompoundChainBalance(chain.supplyBalanceRaw || "0", chain.baseDecimals);
    const borrow = scaleCompoundChainBalance(chain.borrowBalanceRaw || "0", chain.baseDecimals);
    return {
      base: supply - borrow,
      coll: Object.fromEntries(
        chain.collateral.map((c) => [c.address.toLowerCase(), scaleCompoundChainBalance(c.balanceRaw, c.decimals)]),
      ),
      prices: Object.fromEntries(Object.entries(view.priceByAddress ?? {}).map(([a, p]) => [a.toLowerCase(), p])),
      block: view.priceBlock ?? null,
      supplyApr: chain.supplyApr,
      borrowApr: chain.borrowApr,
    };
  }, [chain, view]);
  const cometMarket = useMemo(() => marketOf(market), [market]);
  const exports = view
    ? compoundExports({
        wallet,
        views: [view],
        chainByMarket: chain ? { [market]: chain } : {},
        events: compoundEvents,
        csvFilename: `compound-${market}-${wallet.slice(0, 10)}-activity.csv`,
        // A folder's members are not in the page's events, so a grouped page
        // reads the whole history for the CSV as a windowed one does.
        fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        queued: {
          protocol: "compound-v3",
          params: { wallet, market },
          totalEvents: lifetimeFiguresKnown(historyWindow) ? tl.totalCount : null,
        },
        history: markdownHistoryScope(historyWindow, compoundEvents, servedFolders),
        scopeNote: exportScopeNote(
          historyWindow,
          compoundEvents,
          "this wallet's whole history in this market",
          servedFolders,
        ),
      })
    : null;
  // The health view's reads wait for the charts (lib/shared/health-read-gate.ts).
  const [flowChartsShown, setFlowChartsShown] = useState(false);
  const flows = useCompoundFlows({
    wholeEvents: flowWhole ? compoundEvents : null,
    fetchAll: fetchAllHistory,
    deployment: "ethereum",
    market: cometMarket,
    open: view?.status === "open",
    live: flowLive,
    chain,
    chartsShown: flowChartsShown,
  });

  // The top row's price dropdown: the open market's base +
  // held collateral at Comet's own oracle price.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view || view.status !== "open") return [];
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    const assets = [
      { symbol: view.base.symbol, address: view.base.address },
      ...view.collateral.filter((c) => c.amount > 0).map((c) => ({ symbol: c.symbol, address: c.address })),
    ];
    for (const a of assets) {
      if (!a.address) continue;
      const addr = a.address.toLowerCase();
      if (seen.has(addr)) continue;
      seen.add(addr);
      const p = view.priceByAddress?.[addr];
      if (typeof p === "number" && p > 0)
        out.push({
          symbol: a.symbol,
          address: a.address,
          price: p,
          info: cometPriceProv(a.symbol, { comet: view.comet, marketLabel: view.marketLabel }),
        });
    }
    return out;
  }, [view]);

  return (
    <FlowFocusContext.Provider value={flows.focus}>
      <CompoundFlowReplayContext.Provider value={flows.replay}>
        <div className="py-8 space-y-6">
          <DetailTopRow
            closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
            session="compound"
            wallet={wallet}
            owner={{ wallet, trail: compoundV3Trail(wallet) }}
            assets={stripAssets}
            pricesSubject={COMPOUND_V3_TERMS.position.one}
            closed={view != null && view.status !== "open"}
            // The card's ⋮ carries the menu; an event page draws no Tools.
            tools={false}
            card={!onEventPage && (loading || view != null || positionsLeg !== "ready")}
          />

          {loading ? (
            <DetailBodySkeleton />
          ) : view || positionsLeg !== "ready" ? (
            // The timeline stands beside the card, or beside the card slot
            // while the positions leg is read or failed; the "has no position"
            // line below is for a positions read that answered with no row.
            <>
              {!onEventPage && !view && (
                <PositionsLegSlot status={positionsLeg} onRetry={() => setTailTry((n) => n + 1)} />
              )}
              {!onEventPage && view && (
                <Position
                  view={view}
                  events={compoundEvents}
                  chain={chain}
                  live={live}
                  opening={opening}
                  folders={servedFolders}
                  pagePath={`/ethereum/compound-v3/${market}/${wallet}`}
                  exports={exports}
                  flows={
                    // Lifetime flows: the bars and the line over the position's
                    // replay (lib/compound/flows.ts), in place of the tower
                    // (TO-DO-ui-jobs 206).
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
                            <CompoundFlowsNote
                              facts={flows.facts}
                              baseSymbol={cometMarket.baseSymbol}
                              ethQuoted={cometMarket.quoteUnit === "ETH"}
                            />
                          </div>
                        }
                        learnMore={compoundFlowsContent()}
                        skeleton={{ sides: compoundFlowsSides(view) }}
                      />
                    </FlowsChartsShownContext.Provider>
                  }
                />
              )}
              <ChainTruthTimeline
                notice={
                  lineFilter.clear && boxFilter ? (
                    <RailRouteFilterNotice
                      shown={lineFilter.shown}
                      total={lineFilter.total}
                      route={boxFilter.route}
                      onWords={boxFilter.onWords}
                      mapName={boxFilter.mapName}
                      anatomy="L13·compound-v3"
                      onClear={lineFilter.clear}
                    />
                  ) : undefined
                }
                liveWindow={{ off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" }}
                loadOlder={{
                  off: "No read of the events past the cut is offered here yet.",
                  standard: "S109",
                }}
                emptyLabel={
                  tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined
                }
                // The queued export (rails-ops decision 0029) has no row cap: the
                // card offers the CSV whenever the total is known.
                csvExportCeiling={null}
                // Matches `CompoundEventCard`'s own `persistKey={`compound:${event.id}`}` —
                // lets pinned mode (the per-event share route) force a landed
                // card's detail panel open on its first mount.
                persistKeyPrefix="compound"
                eventPage={(slot) => compoundExplorer.eventPage({ ...slot, wallet, deployment: "ethereum" })}
                closed={view != null && view.status !== "open"}
                tl={tl}
                runs={COMPOUND_LIQUIDATION_RUNS}
                folderRegister={COMPOUND_FOLDER_REGISTER}
                readFolderMembers={readFolderMembers}
                segments={segments}
                // Tenure-first header (the V4 spoke treatment): when the wallet's
                // activity in this market started, how long it has run, how fresh.
                toolbarLeading={
                  <TimelineActivityHeader
                    events={compoundEvents}
                    folders={servedFolders}
                    closed={view != null && view.status !== "open"}
                    // When the position actually opened, not when the window does —
                    // otherwise a wallet with ten thousand events reads as days old
                    // because its oldest loaded card is.
                    firstAt={opening?.firstTimestamp ?? oldestFolderAt}
                    tenurePending={!lifetimeFiguresKnown(historyWindow)}
                  />
                }
                renderCard={(event, meta) =>
                  isCompoundEvent(event) ? (
                    <CompoundEventCard
                      event={event}
                      eventNumber={meta.eventNumber}
                      isLast={meta.isLast}
                      siblings={siblingsByTx.get(event.txHash) ?? [event]}
                      previous={previousPastFolders(event, previousById.get(event.id), servedFolders)}
                      previousTx={previousPastFolders(event, previousByTx.get(event.txHash), servedFolders)}
                    />
                  ) : null
                }
              />
              {/* Ambient oracle-price pill, fixed bottom-right (the V4 treatment). */}
              <ProvInspectorLayer />
            </>
          ) : tailFailed ? (
            <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={() => setTailTry((n) => n + 1)} />
          ) : (
            // The URL points at a market this wallet has no position in (typo, stale
            // link, or a market it never entered) — bail with a path back to the
            // wallet's other positions rather than dead-ending.
            <div className="text-center py-12">
              <p className="text-foreground text-lg mb-3">
                <span className="font-mono">{shortAddr(wallet)}</span> has no {marketLabel} position
              </p>
              <p className="text-sm text-rb-500">
                <Link href={walletFilterHref} className={FOOT_LINK}>
                  See this wallet&rsquo;s other positions
                </Link>
              </p>
            </div>
          )}
        </div>
      </CompoundFlowReplayContext.Provider>
    </FlowFocusContext.Provider>
  );
}

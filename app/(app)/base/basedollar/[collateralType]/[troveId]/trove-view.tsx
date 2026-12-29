"use client";

// Basedollar Trove detail — reference depth, chain-state-first, the 3-section
// anatomy (card → economics → timeline). Position state + timeline replay the
// captured TroveUpdated events; the risk surfaces (liquidation runway,
// collateral ratio, redemption queue, the narration) read live from the
// branch's own contracts via /api/chain/basedollar/position — getLatestTroveData
// (entire debt/coll with pending redistribution + accrued interest, which
// redemptions shrink without the index necessarily seeing it), the simulated
// fetchPrice, and the TroveManager's OWN getCurrentICR (proven BigInt-exact by
// scripts/verify-liquity-forks-chain.mjs). The chain read rides its own
// effect + state so first paint never waits on RPC; a chainStale response
// simply leaves the risk surfaces unrendered.
// Identity is (branch, troveId): a V2 troveId is keccak(owner, index) with no
// branch, so it is unique only WITHIN a branch — the URL carries both segments.
//
// The trove page's client half. Everything interactive lives here — the
// timeline filters, the stored UI state, the export menu, the live branch
// read — while the page above it is a server component that has already
// fetched the tail. Being a client component does not mean rendering on the
// client: React renders this whole subtree to HTML on the server too. What
// made this page blank to a non-JS reader was not the "use client" line, it
// was fetching the data in an effect.
//
// Seeded or not, the mount path still works: when the server read came back
// empty (a backend blip) `initialTrove` is null and this component fetches
// the tail itself, exactly as it did before the route had a server half.

import { forkLastHolderProv } from "@/lib/liquity-fork/holder-provenance";
import { Prov } from "@/components/shared/provenance";
import { LastHolderPrefix } from "@/lib/liquity/trove-page-words";
import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { liquityForkExplorer } from "@/lib/liquity-fork/explorer";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { forkRedistArrival } from "@/lib/shared/liquity-fork-ops";
import { isCollSurplusClaimEvent, isBasedollarEvent } from "@/lib/shared/types/event-shape";
import { BASE_CHAIN_ID } from "@/lib/shared/chains";
import { collSurplusClaimEvent } from "@/lib/shared/liquity-coll-surplus-claim";
import { CollSurplusClaimCard } from "@/components/protocol/liquity-family/coll-surplus-claim-card";
import { CollSurplusCtx } from "@/components/protocol/liquity-family/coll-surplus-context";
import { BASEDOLLAR_FORK } from "@/components/protocol/basedollar/basedollar-event-card";
import type { BasedollarTroveSummary } from "@/lib/sources/api/basedollar-troves";
import { fetchBasedollarTroves } from "@/lib/api/fetch-basedollar-troves";
import {
  fetchBasedollarTimeline,
  fetchBasedollarGroupedTimeline,
  type BasedollarGroupedTimelineResult,
} from "@/lib/api/fetch-basedollar-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { fetchLiquityForkPosition, type LiquityForkTroveChainResponse } from "@/lib/api/fetch-liquity-fork-position";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { withDelegateRateGlyph } from "@/components/protocol/liquity-family/delegate-rate-glyph";
import { useRateCooldownWindow } from "@/components/protocol/liquity-family/rate-cooldown-row";
import { LIQUITY_FORK_FOLDER_REGISTER, liquityForkTimelineRuns } from "@/lib/shared/liquity-fork-timeline-runs";
import { TimelineActivityHeader, CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";
import { interleaveRowPlan, servedFoldersEnabled } from "@/lib/shared/timeline-folder";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { BasedollarEventCard } from "@/components/protocol/basedollar/basedollar-event-card";
import {
  BasedollarPositionCard,
  viewFromSummary,
  type BasedollarTroveView,
} from "@/components/protocol/basedollar/basedollar-position-card";
import { liquityForkPanelColumns } from "@/components/protocol/liquity-fork/liquity-fork-risk-slot";
import {
  LiquityForkPositionExplanation,
  LiquityForkClosedExplanation,
} from "@/components/protocol/liquity-fork/liquity-fork-position-explanation";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { useLiquityForkFlows } from "@/hooks/useLiquityForkFlows";
import { forkPaceSource } from "@/lib/liquity-v2/redemption-pace";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { unpricedEvents } from "@/lib/shared/liquity-flows";
import { LiquityFlowsNote, troveLives } from "@/lib/shared/liquity-flows-explanation";
import { useLiquityCollSurplus } from "@/hooks/useLiquityCollSurplus";
import { computeBasedollarEconomics, basedollarLifetimeWithOpening } from "@/lib/basedollar/economics";
import {
  liquityForkEconomicsContent,
  liquityForkRedemptionOutcome,
} from "@/lib/shared/liquity-fork-economics-explanation";
import { DEBT_SYMBOL } from "@/lib/basedollar/asset-catalog";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { closingPricesAt } from "@/lib/shared/closing-prices";
import { liquityForkExports } from "@/components/protocol/liquity-fork/liquity-fork-export-menu";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { forkLiveVocab, forkReadBy } from "@/lib/shared/liquity-fork-live-provenance";
import { atBlockPriceProv } from "@/lib/basedollar/event-provenance";
import { resolveBranch as resolveForkBranch } from "@/lib/basedollar/asset-catalog";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { useBranchShutdown } from "@/hooks/useBranchShutdown";
import { ShutdownBullet } from "@/components/protocol/liquity-family/shutdown-bullet";
import { ProseExplainer } from "@/lib/shared/explainer-prose";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes (DetailTopRow, BasedollarPositionCard, LifetimeFlowsPanel and the timeline's cards), which hold the receipts scopes";

// Redemption touches collapse into one expandable run row — the V2 trove
// treatment via ChainTruthTimeline's runs seam; the spec is shared across the
// three fork explorers. Module-scope so the timeline's row memo keeps a stable id.
const FORK_RUNS = liquityForkTimelineRuns({ is: isBasedollarEvent, debtSymbol: DEBT_SYMBOL });

interface BasedollarTroveDetailProps {
  collateralType: string;
  troveId: string;
  /** The server read's tail. Null on an SSR miss — this component then fetches. */
  initialTrove: BasedollarTroveSummary | null;
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when the load read its history as ROWS (the
   *  default; `?folders=0` reads the flat window). Its row plan puts the
   *  folders back between the ungrouped events, and its folders carry the
   *  arithmetic the whole-history reductions read. */
  initialGrouped: BasedollarGroupedTimelineResult | null;
}

export default function BasedollarTroveDetail({
  collateralType,
  troveId,
  initialTrove,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
}: BasedollarTroveDetailProps) {
  // One flag, and the loader guarantees it is truthful: the tail arrives
  // whole (summary AND timeline) or not at all, so a seeded view never
  // states an empty history for a trove whose timeline read simply failed.
  const seeded = initialTrove != null;
  // The event route draws the sub-nav and the event's card in page mode with
  // the shared column; no position card, no flows panel.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const [view, setView] = useState<BasedollarTroveView | null>(() =>
    initialTrove ? viewFromSummary(initialTrove) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // The same history as ROWS (decision 0019's evening amendment): the index
  // groups this family, because every row carries the Trove's collateral and
  // debt either side of it, so a folder standing for a hundred rows leaves
  // nothing here to reconstruct. The grouped answer REPLACES the flat window:
  // `events` holds its ungrouped events and this its row plan and folders.
  const [groupedTail, setGroupedTail] = useState<BasedollarGroupedTimelineResult | null>(initialGrouped);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on a Trove that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On a Trove that does not — nearly every
  // one on this roster — `cutoffBlock` comes back null, no second request is
  // made and the page is byte-for-byte what it was.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(initialCutoffBlock);
  const [opening, setOpening] = useState<TimelineOpeningBalance | null>(initialOpening);
  const [openingFailed, setOpeningFailed] = useState(false);
  const [loading, setLoading] = useState(!seeded);
  // The client read of the tail failed too (the server's had already): the
  // history slot says the index did not answer, until a retry lands
  // (ui-jobs 461). Bumping `tailTry` re-runs the read.
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  const [chain, setChain] = useState<LiquityForkTroveChainResponse | null>(null);
  /** The live read has ended, whatever came. */
  const [chainSettled, setChainSettled] = useState(false);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));
  // Standing display framing (risk view) — a global preference, so the reader's
  // choice on one trove carries to the next.

  // Mount. A seeded view already holds the tail and leaves the fetch alone;
  // an unseeded one reads it exactly as this page always did. The ref keeps
  // React's development double-invoke from issuing the read twice.
  const startedTail = useRef(false);
  useEffect(() => {
    if (seeded || (startedTail.current && tailTry === 0)) return;
    startedTail.current = true;
    if (!collateralType || !troveId) return;
    (async () => {
      setLoading(true);
      setTailFailed(false);
      try {
        // The same choice the server half made (`trove-page-data.ts`): ONE
        // timeline read, in the shape the URL asked for.
        const asked = servedFoldersEnabled();
        const [pData, flat, grouped] = await Promise.all([
          fetchBasedollarTroves({ troveId, collateralTypes: [collateralType], limit: 1, former: true }),
          asked ? null : fetchBasedollarTimeline(collateralType, troveId, { recent: TIMELINE_WINDOW_ROWS }),
          asked ? fetchBasedollarGroupedTimeline(collateralType, troveId) : null,
        ]);
        const tData = grouped ?? flat;
        const summary = pData.data[0] ?? null;
        setView(summary ? viewFromSummary(summary) : null);
        setEvents(tData?.events ?? []);
        setCutoffBlock(tData?.cutoffBlock ?? null);
        setGroupedTail(grouped);
      } catch (err) {
        console.error("base position: the tail read failed", err);
        setTailFailed(true);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tailTry]);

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
      path: `/api/basedollar/${encodeURIComponent(collateralType)}/${encodeURIComponent(troveId)}/timeline/summary`,
      params: {},
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collateralType, troveId, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The live branch read (trove struct / price / ICR / queue) — off the
  // critical path; a failure returns chainStale and the risk surfaces stay off.
  useEffect(() => {
    if (!collateralType || !troveId) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchLiquityForkPosition({ protocol: "basedollar", branch: collateralType, troveId });
        if (!cancelled && !data.chainStale) setChain(data);
      } catch {
        // Index-derived surfaces already render; the risk layer just stays off.
      } finally {
        if (!cancelled) setChainSettled(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [collateralType, troveId]);

  const basedollarEvents = useMemo(() => events.filter(isBasedollarEvent), [events]);
  // The served list as ROWS, from the same answer as `basedollarEvents`.
  const servedRows = useMemo(
    () => (groupedTail ? interleaveRowPlan(groupedTail.rowPlan, basedollarEvents) : undefined),
    [groupedTail, basedollarEvents],
  );
  /** The folders the index served, whole and unfiltered: the third
   *  contributor to the page's partition, which every whole-history reduction
   *  below adds to `opening + events`. */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  /** The rows' times with every folder's first and last member beside them,
   *  so the tenure and the "ago" pill read the Trove's whole span when its
   *  newest or oldest row is a folder. */
  const activityStamps = useMemo(
    () =>
      servedFolders?.length
        ? [...basedollarEvents, ...servedFolders.flatMap((f) => [{ timestamp: f.firstAt }, { timestamp: f.lastAt }])]
        : basedollarEvents,
    [basedollarEvents, servedFolders],
  );

  const lastLiq = basedollarEvents.find((e) => e.context.data.eventType === "liquidate");
  // Redistributions this life received, stated on the card only when the
  // whole history is loaded, so the count is the life's.
  const redistTally = useMemo(() => {
    if (historyWindow.state !== "whole" || (servedFolders?.length ?? 0) > 0) return null;
    let count = 0;
    let debt = 0;
    let coll = 0;
    for (const e of basedollarEvents) {
      const r = forkRedistArrival(e.context.data);
      if (!r) continue;
      count += 1;
      debt += r.debt;
      coll += r.coll;
    }
    return { count, debt, coll };
  }, [basedollarEvents, historyWindow.state, servedFolders]);
  // The liquidation's surplus at the head: claimable or claimed (the index
  // records the credit, never the claim).
  const surplus = useLiquityCollSurplus({
    protocol: "basedollar",
    branch: collateralType,
    owner: view?.status === "liquidated" ? (view.lastOwner ?? view.owner) : null,
    liquidationTx: lastLiq?.txHash,
  });

  // The claim that paid the surplus out, as its own row (the index has none):
  // added to the served rows, so it is numbered, filtered and exported.
  const claimRow = useMemo(
    () =>
      collSurplusClaimEvent({
        source: surplus,
        family: "basedollar",
        protocolName: "Basedollar",
        chainId: BASE_CHAIN_ID,
        symbol: view?.collateralType ?? collateralType,
        owner: view?.lastOwner ?? view?.owner,
        creditTx: lastLiq?.txHash,
        creditKind: "liquidation",
        creditAt: lastLiq?.timestamp ?? null,
      }),
    [surplus, view?.collateralType, collateralType, view?.lastOwner, view?.owner, lastLiq],
  );
  const timelineEvents = useMemo(
    () => (claimRow ? [...basedollarEvents, claimRow] : basedollarEvents),
    [basedollarEvents, claimRow],
  );
  const timelineRows = useMemo(
    () => (servedRows && claimRow ? [...servedRows, { kind: "event" as const, event: claimRow }] : servedRows),
    [servedRows, claimRow],
  );
  const timelineTail = useMemo(
    () => (groupedTail && claimRow ? { ...groupedTail, eventsServed: groupedTail.eventsServed + 1 } : groupedTail),
    [groupedTail, claimRow],
  );

  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: a month the loaded
  // rows do not hold is read from the index as its segment
  // (hooks/useTimelineSegment.ts). The preload stays the page's whole-history
  // record; the timeline alone swaps.
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: timelineEvents,
    groupedTail: timelineTail,
    servedRows: timelineRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isBasedollarEvent,
    readGrouped: (span, signal) => fetchBasedollarGroupedTimeline(collateralType, troveId, { span, signal }),
    readFlat: (span) => fetchBasedollarTimeline(collateralType, troveId, { span }),
    folderPath: `/api/basedollar/${encodeURIComponent(collateralType)}/${encodeURIComponent(troveId)}/timeline/folder`,
    folderParams: {},
    storageKey: `basedollar-${collateralType}-${troveId}`,
    protocolKey: "basedollar",
  });

  // ⚠️ On a windowed page every lifetime surface must read the MERGED history,
  // not the window's. `lifetimeEvents` is undefined until the opening balance
  // is known, and the tower treats an absent event list as "no lifetime layer"
  // rather than as an empty one — so it states nothing while it cannot state
  // the whole, which is the only correct answer between the two requests.
  const lifetimeKnown = lifetimeFiguresKnown(historyWindow);
  const lifetimeEvents = lifetimeKnown ? basedollarEvents : undefined;
  const precomputedLifetime = useMemo(
    () => basedollarLifetimeWithOpening(basedollarEvents, opening, servedFolders),
    [basedollarEvents, opening, servedFolders],
  );

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the window
  // under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchBasedollarTimeline(collateralType, troveId);
    const served = (res.events ?? []).filter(isBasedollarEvent);
    // The index's own row ceiling, passed through rather than absorbed: a
    // download that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
    };
  }, [collateralType, troveId]);

  const liveRisk = chain != null && view?.status === "open";
  // The branch's shutdown (ui-jobs 612): the catalog's record at once, the live read confirming it.
  const shutdown = useBranchShutdown("basedollar", collateralType, view?.status === "open");
  // The 7-day rate-change cooldown while it runs (ui-jobs 831): none on a
  // closed or zombie Trove or a shut-down branch, where a rate change reverts.
  const cooldownWindow = useRateCooldownWindow({
    events: basedollarEvents,
    folders: servedFolders,
    active: view?.status === "open" && chain != null && chain.status !== "zombie" && shutdown == null,
    positionPath: `/base/basedollar/${collateralType}/${troveId}`,
    fork: BASEDOLLAR_FORK,
  });

  // Lifetime flows: the Trove's whole history replayed (lib/shared/liquity-flows.ts).
  // A windowed or folder-served page reads the flat history once for it.
  // The price view's level against the branch's minimum in force each day
  // (ui-jobs 328 step 6).
  const flowFork = useMemo(() => {
    const branch = resolveForkBranch(collateralType);
    return branch
      ? {
          name: "Basedollar",
          mcr: branch.mcr,
          stepsRead: false,
          pricedRows: "redemption and liquidation rows",
        }
      : null;
  }, [collateralType]);
  // The branch's redemptions per day, the protocol activity chart under the
  // events (lib/liquity-v2/redemption-pace.ts).
  const flowPace = useMemo(() => {
    const branch = resolveForkBranch(collateralType);
    return branch ? forkPaceSource("basedollar", branch.symbol, DEBT_SYMBOL) : null;
  }, [collateralType]);
  const flows = useLiquityForkFlows({
    wholeEvents: historyWindow.state === "whole" && !servedFolders?.length ? basedollarEvents : null,
    fetchAll: fetchAllHistory,
    is: isBasedollarEvent,
    collSymbol: view?.collateralType ?? null,
    debtSymbol: DEBT_SYMBOL,
    open: view?.status === "open",
    chain,
    price: view?.priceUsd ?? null,
    surplusClaimed: surplus?.claimed != null,
    fork: flowFork,
    pace: flowPace,
    shutdownAt: shutdown?.at ?? null,
  });

  // The top row's price dropdown: the branch's own oracle
  // price for the collateral — the live chain read when it landed, else the
  // listing route's PriceFeed resolution carried on the view — plus the
  // fork's stable at its $1 redemption face (no separate price source, as
  // with BOLD). An unpriced branch leaves the strip on its tool slot alone.
  // The price carries the branch PriceFeed's receipt: the live position
  // read's, else the troves route's the summary came with.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view) return [];
    const live = chain?.priceUsd != null && chain.priceUsd > 0 ? chain : null;
    const collateralPrice = live?.priceUsd ?? view.priceUsd ?? null;
    return [
      ...(collateralPrice != null && collateralPrice > 0
        ? [
            {
              symbol: view.collateralType,
              price: collateralPrice,
              info: live
                ? forkLiveVocab(live.protocol, forkReadBy(live)).forkPriceProv(live.symbol, live.priceStale)
                : forkLiveVocab("basedollar").trovesPriceProv(
                    resolveForkBranch(view.collateralType)?.symbol ?? view.collateralType,
                    view.priceStale === true,
                  ),
            },
          ]
        : []),
      { symbol: DEBT_SYMBOL, price: 1 },
    ];
  }, [view, chain]);

  // A closed Trove's prices: the branch's lastGoodPrice its closing row
  // carries. A row the filler has not priced leaves the dropdown out.
  const closing = useMemo(() => {
    if (!view || view.status === "open") return undefined;
    return closingPricesAt(basedollarEvents, (row) => {
      const usd = row.context.data.priceAtBlock?.usd;
      const coords = { txHash: row.txHash, blockNumber: row.blockNumber, collateralType: view.collateralType };
      return usd != null && usd > 0
        ? [
            { symbol: view.collateralType, price: usd, info: atBlockPriceProv(coords, usd) },
            { symbol: DEBT_SYMBOL, price: 1 },
          ]
        : undefined;
    });
  }, [view, basedollarEvents]);

  // Terminal narration: the ending mechanism is exact on this fork (closed =
  // the owner's closeTrove; liquidated = the liquidation), and the seizure legs
  // come from the life's own liquidate event once the timeline lands.
  const terminalPane =
    view && view.status !== "open" ? (
      <LiquityForkClosedExplanation
        protocol="basedollar"
        status={view.status}
        collateralSymbol={view.collateralType}
        debtSymbol={DEBT_SYMBOL}
        peakCollateral={view.peakCollateral}
        peakDebt={view.peakDebt}
        redist={redistTally}
        surplus={surplus}
        seizure={
          lastLiq
            ? {
                coll: Number(lastLiq.context.data.collBefore) || 0,
                surplus: Number(lastLiq.context.data.liquidation?.collSurplus ?? 0) || 0,
                debt: Number(lastLiq.context.data.debtBefore) || 0,
              }
            : null
        }
      />
    ) : null;

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exports = view
    ? liquityForkExports({
        protocolLabel: "Basedollar",
        debtSymbol: DEBT_SYMBOL,
        view,
        chain,
        shutdown,
        events: basedollarEvents,
        csvFilename: `basedollar-${collateralType}-${troveId.slice(0, 10)}-activity.csv`,
        // A grouped page's `events` hold only the ungrouped rows, so its
        // CSV reads the whole history too.
        fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        claimRow,
        history: markdownHistoryScope(historyWindow, basedollarEvents, servedFolders),
        scopeNote: exportScopeNote(historyWindow, basedollarEvents, "this Trove's whole history", servedFolders),
      })
    : null;

  return (
    <FlowFocusContext.Provider value={flows.focus}>
      <div className="py-8 space-y-6">
        <DetailTopRow
          session="basedollar"
          wallet={view?.owner ?? view?.lastOwner ?? null}
          owner={{
            wallet: view?.owner ?? view?.lastOwner ?? null,
            pending: loading,
            chain: BASE_CHAIN_ID,
            position: { market: view?.collateralType ?? collateralType, id: troveId },
            // "last holder" on a closed Trove whose NFT changed hands: the
            // one-Trove read says so (ui-jobs 715).
            // Its receipt lists the TroveNFT's transfers (ui-jobs 717, interim).
            prefix:
              !view?.owner && view?.lastOwner && view.changedHands ? (
                view.nftTransfers?.length ? (
                  <Prov
                    info={forkLastHolderProv("basedollar", BASE_CHAIN_ID, view.nftTransfers)}
                    value={view.lastOwner}
                  >
                    <LastHolderPrefix />
                  </Prov>
                ) : (
                  <LastHolderPrefix />
                )
              ) : undefined,
          }}
          assets={stripAssets}
          closed={view != null && view.status !== "open"}
          closing={closing}
          // The card's ⋮ carries the menu; an event page draws no Tools.
          tools={false}
        />

        {loading ? (
          <DetailBodySkeleton />
        ) : (
          <>
            {!onEventPage && view && (
              <BasedollarPositionCard
                v={view}
                receipts
                surplus={surplus}
                live={liveRisk ? chain : undefined}
                shutdown={shutdown}
                // The live read's rows in the panel, inside the card's receipts scope.
                panel={liveRisk ? liquityForkPanelColumns(chain) : undefined}
                exports={exports}
                // A terminal life gets the past-tense closed narration — never no pane.
                explanation={
                  terminalPane ??
                  (liveRisk ? (
                    <LiquityForkPositionExplanation
                      chain={chain}
                      isBatched={view?.isBatched ?? false}
                      redist={redistTally}
                      shutdown={shutdown}
                    />
                  ) : shutdown ? (
                    // Before the live read lands, the record's bullet over the Trove's indexed figures.
                    <ProseExplainer
                      items={[
                        <ShutdownBullet
                          key="shutdown"
                          protocol="basedollar"
                          state={shutdown}
                          symbol={view.collateralType}
                          debtSymbol={DEBT_SYMBOL}
                          coll={view.collateral}
                          debt={view.debt}
                        />,
                      ]}
                    />
                  ) : undefined)
                }
              />
            )}
            {!onEventPage &&
              view &&
              (() => {
                const towerData = computeBasedollarEconomics(view, lifetimeEvents, precomputedLifetime);
                const forkOpts = {
                  name: "Base Dollar",
                  debtSymbol: DEBT_SYMBOL,
                  docsLinks: [{ label: "Basedollar", url: "https://basedollar.money" }],

                  shutdown,
                };
                return (
                  <LifetimeFlowsPanel
                    againstHolding={{
                      off: "No against-holding line is stated for this position yet.",
                      standard: "S86",
                    }}
                    scrubber={flows.timeline ? <LifetimeFlowsScrubber timeline={flows.timeline} /> : null}
                    read={flows.read}
                    explanation={
                      <div className="text-sm text-ink-body">
                        <LiquityFlowsNote
                          timeline={flows.timeline}
                          now={view.status !== "open" || chain?.priceUsd ? "known" : chainSettled ? "unread" : "out"}
                          debtSymbol={DEBT_SYMBOL}
                          surplusClaimed={surplus?.claimed != null}
                          unpriced={unpricedEvents(flows.events)}
                          lives={troveLives(flows.events)}
                          shutDown={shutdown != null}
                        />
                      </div>
                    }
                    learnMore={liquityForkEconomicsContent(forkOpts)}
                    outcome={liquityForkRedemptionOutcome(towerData, forkOpts)}
                  />
                );
              })()}
            {/* The liquidation card's head reads whether its surplus was claimed. */}
            <CollSurplusCtx.Provider
              value={surplus && lastLiq ? { creditTx: lastLiq.txHash, claimed: surplus.claimed } : null}
            >
              <ChainTruthTimeline
                loadOlder={{
                  off: "No read of the events past the cut is offered here yet.",
                  standard: "S109",
                }}
                retryHistory={tailFailed ? () => setTailTry((n) => n + 1) : undefined}
                displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
                csvExportCeiling={INDEX_ROW_CEILING}
                closed={view ? view.status !== "open" : undefined}
                liveWindow={cooldownWindow}
                // Matches `BasedollarEventCard`'s own
                // `persistKey={`basedollar:${event.id}`}` — lets pinned mode (the
                // per-event share route) force a landed card's detail panel open
                // on its first mount.
                persistKeyPrefix="basedollar"
                eventPage={(slot) =>
                  liquityForkExplorer.eventPage({
                    ...slot,
                    deployment: "basedollar",
                    collateralType,
                    troveId,
                    owner: view?.owner ?? null,
                    lastOwner: view?.lastOwner ?? null,
                    ownerEns: view?.ownerEns ?? null,
                    changedHands: view?.changedHands,
                  })
                }
                tl={withDelegateRateGlyph(tl)}
                runs={FORK_RUNS}
                folderRegister={LIQUITY_FORK_FOLDER_REGISTER}
                readFolderMembers={readFolderMembers}
                segments={segments}
                // Tenure eyebrow (the V2 trove's "Opened … · tenure · ago"), read off
                // the captured event stream — a closed or liquidated life measures
                // its tenure to the last event instead of now.
                toolbarLeading={
                  view ? (
                    <TimelineActivityHeader
                      events={activityStamps}
                      closed={view.status !== "open"}
                      // When the Trove actually opened, not when the window does —
                      // otherwise a long life reads as days old because its oldest
                      // loaded card is.
                      firstAt={opening?.firstTimestamp}
                      tenurePending={!lifetimeFiguresKnown(historyWindow)}
                    />
                  ) : undefined
                }
                renderCard={(event, meta) =>
                  isCollSurplusClaimEvent(event) ? (
                    <CollSurplusClaimCard
                      event={event}
                      isLast={meta.isLast}
                      eventNumber={meta.eventNumber}
                      persistPrefix="basedollar"
                      fork={BASEDOLLAR_FORK}
                    />
                  ) : isBasedollarEvent(event) ? (
                    <BasedollarEventCard event={event} eventNumber={meta.eventNumber} isLast={meta.isLast} />
                  ) : null
                }
              />
            </CollSurplusCtx.Provider>
            <ProvInspectorLayer />
          </>
        )}
      </div>
    </FlowFocusContext.Provider>
  );
}

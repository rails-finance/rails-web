"use client";

// The trove page's client half. Every interactive part of the view lives here —
// the timeline filters, the stored UI state, the export menu, the head reads —
// while the page above it is a server component that has already fetched the
// tail. Being a client component does not mean rendering on the client: React
// renders this whole subtree to HTML on the server too. What used to make the
// page blank to a non-JS reader was not the "use client" line, it was fetching
// the data in an effect. The data arrives as props now, so the first byte of the
// document already carries the position.
//
// Seeded or not, the mount path still works: when the server read came back
// empty (a backend blip) `initialTrove` is null and this component fetches the
// tail itself, exactly as it did before the route had a server half.

import { useCallback, useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import { boldPriceChip } from "@/lib/liquity-v2/bold-event-price";
import { boldPriceReason, boldStripAsset, closedAtBlock, useBoldPrice } from "@/lib/liquity-v2/use-bold-price";
import {
  collateralPriceInfo as collateralPriceReceipt,
  closingPriceInfo,
  LastHolderPrefix,
} from "@/lib/liquity/trove-page-words";
import { troveWords } from "@/lib/liquity/event-templates";
import { troveChangedHands } from "@/lib/liquity/event-page";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { TroveSummary, TrovesResponse } from "@/types/api/trove";
import { useTroveFlows } from "@/components/trove/use-trove-flows";
import { LiquityV2PositionPage } from "@/components/protocol/liquity/position-page";
import { LiquityPaneMap } from "@/components/protocol/liquity/liquity-pane-map";
import { TroveFirstView } from "@/components/trove/TroveFirstView";
import { useTroveAgainstHolding } from "@/components/trove/use-trove-against-holding";
import { fixtureTroveState } from "@/lib/liquity-v2/fixture-trove-state";
import type { TroveLineEvent } from "@/components/protocol/liquity/liquity-trove-one-map";
import {
  liquityEventLines,
  liquityLineHas,
  liquityLineName,
  liquityLineOnWords,
} from "@/lib/liquity-v2/trove-event-lines";
import { liquitySpine, type LiquitySpineEvent } from "@/components/protocol/liquity/liquity-spine";
import { liquityHeadSpec } from "@/components/protocol/liquity/liquity-head";
import { settleRunMoves } from "@/lib/liquity/run-moves";
import { liquityT1Caption, liquityT1Words } from "@/lib/liquity/event-prose";
import { DetailMenu } from "@/components/shared/position-card";
import { TroveHeadingMenuRows } from "@/components/protocol/liquity-family/trove-menu-rows";
import { getTroveNftExplorerUrl } from "@/lib/utils/nft-utils";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { RailRouteFilterNotice, useRailRouteFilter } from "@/components/shared/rail-map/route-filter";
import { RAIL_BOX_PARAM, RAIL_BY_PARAM } from "@/lib/liquity-v2/rail-map";
import { IndexNotice } from "@/components/shared/index-notice";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { liquityV2FlowEvents } from "@/lib/shared/liquity-flows";
import { liquityDailyBranch, useLiquityDailyPrices } from "@/hooks/useLiquityDailyPrices";
import { TroveStateData, TroveStateResponse } from "@/types/api/troveState";
import { useReportPositionRead } from "@/components/shared/position-read";
import type { PositionRead } from "@/lib/shared/position-read";
import { OraclePricesData, OraclePricesResponse } from "@/types/api/oracle";
import { useDebtInFront } from "@/hooks/useDebtInFront";
import { PositionNoticeBox } from "@/components/protocol/liquity-family/position-notice-box";
import { redistributionWaiting } from "@/components/protocol/liquity-family/redistribution-waiting";
import { ShutdownBullet } from "@/components/protocol/liquity-family/shutdown-bullet";
import { dormantStatement } from "@/components/protocol/liquity-family/dormant-notice";
import { LIQUIDATION_RESERVE_ETH } from "@/lib/liquity/economics-explanation";
import { surplusWaiting } from "@/components/protocol/liquity-family/surplus-bullet";
import { useLiquityCollSurplus } from "@/hooks/useLiquityCollSurplus";
import { useBranchShutdown } from "@/hooks/useBranchShutdown";
import { useLiquityV2BranchCcr } from "@/hooks/useLiquityV2BranchCcr";
import { contractPriceInput } from "@/lib/liquity-v2/branch-ccr-provenance";
import { BranchCcrNotice } from "@/components/protocol/liquity/branch-ccr-notice";
import { normalizeCcrBranch } from "@/lib/liquity-v2/branch-ccr";
import { liquityV2Redistribution } from "@/lib/liquity-v2/redistribution";
import { useWalletContext } from "@/components/nav/wallet-context";

import { fetchTroveTimeline } from "@/lib/api/fetch-timeline";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isLiquityEvent } from "@/lib/shared/types/event-shape";
import { collSurplusClaimEvent } from "@/lib/shared/liquity-coll-surplus-claim";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { liquityV2TroveSizeDims } from "@/lib/liquity-v2/timeline-size";
import type { TimelineLoadOlder } from "@/lib/shared/timeline-size";
import { boundaryFromLimit } from "@/lib/shared/timeline-boundary";
import { TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";
import { boundaryStateFromOldestRow } from "@/lib/shared/timeline-boundary-state";
import type { WholeHistoryFetch } from "@/components/shared/export-menu";
import { troveExports } from "@/components/trove/TroveExportMenu";
import { troveExportEvents, troveExportUnread } from "@/lib/liquity/trove-export-events";
import { overviewMarkdown, overviewNotes } from "@/lib/shared/overview-markdown";
import { underOverview } from "@/lib/shared/page-text";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { closingPricesAt } from "@/lib/shared/closing-prices";
import { LIQUITY_V2_MAP_TITLE, liquityV2Trail } from "@/components/protocol/liquity/liquity-v2-trail";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { Provenance } from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import type { LiquityTroveOne } from "@/lib/liquity-v2/trove-map-strip";
import { LiquityTroveOneMap } from "@/components/protocol/liquity/liquity-trove-one-map";
import { liquityFirstViewRuns } from "@/lib/liquity/timeline-runs";
import { chainTruthPill } from "@/components/shared/chain-truth-event";
import { compareEventsInOrder } from "@/lib/shared/event-order";
import { useRedemptionPaceRead } from "@/hooks/useRedemptionPace";
import { useRedemptionReach } from "@/hooks/useRedemptionReach";
import { usePageFixture } from "@/components/shared/page-fixture";
import { branchRedemptionPace, paceBranch, v2PaceSource } from "@/lib/liquity-v2/redemption-pace";
import { REACH_WORDS, redemptionReach } from "@/lib/liquity-v2/redemption-reach";
import { RedemptionReachHead } from "@/components/protocol/liquity/redemption-reach-head";
import { FIRST_VIEW } from "@/lib/shared/ui-grammar";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes through LiquityV2PositionPage, which hold the receipts scopes";

export interface TroveViewProps {
  collateralType: string;
  troveId: string;
  /** The server read's tail. Null on an SSR miss — this component then fetches. */
  initialTrove: TroveSummary | null;
  initialEvents: BaseActivityEvent[] | null;
  /** The trove's whole event count when the served page stopped short of it
   *  (`pagination.hasMore`); null when the rows are the whole history. */
  initialTotalEvents: number | null;
  initialPrices: OraclePricesData | null;
  /** The server's clock (unix seconds) at render: the Explanation's debt owed
   *  today accrues to it until the flows clock below is set, so the server's
   *  render and the first client render state the same figure. */
  renderedAt: number;
  /** The Liquity V2 map route's transactions the timeline is filtered to
   *  (`?box=route:<id>&by=<address>`, ui-jobs 947), resolved on the server;
   *  null with no filter. */
  routeTxs?: string[] | null;
  /** The filtering route's display name ("Borrow"). */
  routeName?: string | null;
  /** The filter's words where it is not a route's (another address's
   *  redemptions of this Trove, ui-jobs 986). */
  routeOnWords?: string | null;
  /** The first view's map: the Trove's own, its branch alone. */
  mapOne?: Promise<LiquityTroveOne | null>;
  /** The full page (`?view=detail`) in place of the first view. */
  detail?: boolean;
  /** `?line=`: the full timeline filtered to one line of the Trove's map;
   *  null for none. */
  line?: string | null;
  /** The block the page is read at, for the first view's heading. */
  readBlock?: number | null;
  /** The full map's address, for the first view's full-screen button. */
  mapHref?: string | null;
  /** Whether the pane's Map tab stands. */
  paneMaps?: boolean;
  /** The map fixture a fixture page's Map tab reads. */
  mapFixture?: string | null;
  /** The full page's address, for the first view's "every event" button. */
  detailHref?: string;
}

/** The whole-history read's page cap: 11 pages of 1,000 rows, above the
 *  longest Trove's 2,204 events (19 Nov 2026). */
const FLOW_HISTORY_PAGES = 11;

export default function TroveView({
  collateralType,
  troveId,
  initialTrove,
  initialEvents,
  initialTotalEvents,
  initialPrices,
  renderedAt,
  routeTxs = null,
  routeName = null,
  routeOnWords = null,
  mapOne,
  detail = false,
  line = null,
  readBlock = null,
  mapHref = null,
  paneMaps = false,
  mapFixture = null,
  detailHref = "",
}: TroveViewProps) {
  const troveKey = `${collateralType}:${troveId}`;
  // The page keys this component on the trove, so a client-side navigation to a
  // different trove remounts it with the new server-read tail as initial state.
  const seeded = initialTrove != null;
  const pageFixture = usePageFixture();
  const fixture = pageFixture != null;

  const [troveData, setTroveData] = useState<TroveSummary | null>(initialTrove);
  const [readEvents, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  const events = useMemo(() => settleRunMoves(readEvents), [readEvents]);
  // The whole count when the fetch's `limit` cut the list — the boundary card
  // and the numbering offset (rails-ops decision 0019). Null = whole history.
  const [totalEvents, setTotalEvents] = useState<number | null>(initialTotalEvents);
  const [loading, setLoading] = useState(!seeded);
  const [error, setError] = useState<string | null>(null);
  // The client read of the timeline failed too (the server's had already): the
  // history slot says the index did not answer, with a Retry (ui-jobs 461).
  const [tailFailed, setTailFailed] = useState(false);
  // The trove read itself did not answer: the page says so in one line with a
  // Retry, in place of the status text (ui-jobs 461).
  const [readFailed, setReadFailed] = useState(false);

  // Live blockchain data and prices
  const [liveState, setLiveState] = useState<TroveStateData | undefined>(undefined);
  // The live state's answer names no block: the card states the chain head and when it arrived (ui-jobs 512).
  const [liveRead, setLiveRead] = useState<PositionRead | null>(null);
  // That read ended without the Trove's state.
  const [liveFailed, setLiveFailed] = useState(false);
  useReportPositionRead(liveRead);
  const [prices, setPrices] = useState<OraclePricesData | undefined>(initialPrices ?? undefined);

  // Closed / liquidated troves have ownership transferred to the zero address,
  // so `owner` reads as the burn address. Real wallet lives in `lastOwner`.
  // Plain `owner ?? lastOwner` doesn't help because `0x0000...` is truthy —
  // we need to actively reject the burn address before falling through.
  const effectiveOwner = (() => {
    const o = troveData?.owner?.toLowerCase();
    if (o && o !== "0x0000000000000000000000000000000000000000") return troveData?.owner;
    return troveData?.lastOwner;
  })();

  // Surface the trove owner in the header wallet pill — the WalletContext
  // hydrator only reads /address/* paths, so trove pages need to push the
  // owner explicitly, producing the "Liquity V2 + <owner>" header.
  const { setWallets } = useWalletContext();
  useEffect(() => {
    if (!effectiveOwner) return;
    const lower = effectiveOwner.toLowerCase();
    const ens = troveData?.ownerEns ?? null;
    setWallets([lower], { [lower]: ens });
  }, [effectiveOwner, troveData?.ownerEns, setWallets]);

  // Mount. A seeded view goes to the chain enhancements; an unseeded
  // one fetches the tail first. The ref keeps React's
  // development double-invoke from issuing the reads twice.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (seeded) void loadEnhancements();
    else void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      setTailFailed(false);
      setReadFailed(false);
      // Reset second-wave chain state when switching source so a stale
      // rails-server reading never lingers under chain-sourced summary data.
      setLiveState(undefined);
      setLiveFailed(false);

      // The rails-server index is the sole serving path. Oracle price is shared
      // (already chain-rooted) and best-effort.
      const trovesQs = `troveId=${troveId}&collateralType=${collateralType}`;
      const trovesUrl = `/api/troves?${trovesQs}`;

      const [troveResponse, timelineResult, pricesResult] = await Promise.all([
        fetch(trovesUrl),
        fetchTroveTimeline({ collateralType, troveId, limit: TIMELINE_WINDOW_ROWS }).catch((err) => {
          console.error("Failed to fetch trove timeline:", err);
          return null;
        }),
        fetch(`/api/oracle/liquity-v2`)
          .then((r) => (r.ok ? (r.json() as Promise<OraclePricesResponse>) : null))
          .catch((err) => {
            console.error("Failed to fetch oracle prices:", err);
            return null;
          }),
      ]);

      if (!troveResponse.ok) {
        console.error("trove read failed:", troveResponse.status, troveResponse.statusText);
        setReadFailed(true);
        setLoading(false);
        return;
      }

      const troveDataResp: TrovesResponse = await troveResponse.json();

      if (!troveDataResp.data || troveDataResp.data.length === 0) {
        setError(troveWords("trove_not_found"));
        setLoading(false);
        return;
      }

      setTroveData(troveDataResp.data[0]);
      setEvents(timelineResult?.events ?? []);
      setTailFailed(timelineResult == null);
      setTotalEvents(timelineResult?.pagination?.hasMore ? timelineResult.totalEvents : null);
      if (pricesResult?.success && pricesResult.data) {
        setPrices(pricesResult.data);
      }

      setLoading(false);
      loadEnhancements();
    } catch (err) {
      console.error("Error loading trove data:", err);
      setReadFailed(true);
      setLoading(false);
    }
  };

  const loadEnhancements = async () => {
    // A fixture page reads nothing live (components/shared/page-fixture.tsx):
    // the replayed state stands.
    if (fixture) return;
    // Second-wave live state, one lane — the api/chain source toggle this
    // comment used to describe is retired (rails-ops decision 0006). The
    // summary's replayed numbers lag to the last event, so this overlay
    // refreshes debt/coll/interest to the latest block and fills the USD/CR
    // the replay leaves at 0.
    try {
      // Live accrued state is inherently an RPC read. This frontend route is a
      // pure proxy to RAILS_API_URL, but what it proxies is a real chain read:
      // rails-server's /trove/state/ calls fetchTroveState →
      // publicClient.readContract(getLatestTroveData), behind an in-memory
      // cache (30s fresh, 60s stale-while-revalidate) — not a DB table, and
      // not the indexed backend. Liquity V2's chain lane lives server-side
      // rather than under app/api/chain/, which is easy to misread as absent.
      // It stays a client read rather than joining the server tail so that no
      // document waits on an RPC round trip.
      const stateUrl = `/api/trove/state/${collateralType}/${troveId}`;
      const res = await fetch(stateUrl);
      if (res.ok) {
        const stateResponse: TroveStateResponse = await res.json();
        if (stateResponse.success && stateResponse.data) {
          setLiveState(stateResponse.data);
          setLiveRead({ kind: "latest", block: null, at: Math.floor(Date.now() / 1000) });
        } else setLiveFailed(true);
      } else {
        setLiveFailed(true);
        console.error("Failed to fetch blockchain state");
      }
    } catch (err) {
      console.error("Error parsing blockchain state:", err);
      setLiveFailed(true);
    }
  };

  // Liquity-narrowed, in the order the events happened
  // (lib/shared/event-order.ts: the block's position, then the log inside one
  // transaction).
  const liquityEvents = useMemo(() => events.filter(isLiquityEvent).sort(compareEventsInOrder), [events]);
  // BOLD's price from the Curve BOLD/USDC pool (ui-jobs 746): at head while
  // the Trove is open or while a card draws a BOLD chip to flip (ui-jobs
  // 761), and at its closing row's block once closed.
  const boldChip = useMemo(
    () => liquityEvents.some((e) => boldPriceChip(e.context.data.boldPrice, e.blockNumber) != null),
    [liquityEvents],
  );
  const boldPrice = useBoldPrice(troveData?.status === "open" || boldChip ? undefined : null);
  const boldAtClosing = useBoldPrice(closedAtBlock(troveData?.status, liquityEvents));
  // "last holder" only on a closed Trove that changed hands (ui-jobs 702).
  const changedHands = useMemo(() => troveChangedHands(events), [events]);

  // A liquidated trove's surplus: claimable or claimed, read at the head
  // (the index records the credit, never the claim). A fixture page reads
  // nothing live, so it asks for no surplus.
  const lastLiquidation = useMemo(
    () => [...liquityEvents].reverse().find((e) => e.context.data.operation === "liquidate"),
    [liquityEvents],
  );
  const surplus = useLiquityCollSurplus({
    protocol: "liquity-v2",
    branch: collateralType,
    owner: !fixture && troveData?.status === "liquidated" ? effectiveOwner : null,
    liquidationTx: lastLiquidation?.txHash,
  });
  // The branch's shutdown (ui-jobs 612), read live: no V2 branch records one.
  // The branch's state names an urgent redemption on any Trove, open or not
  // (ui-jobs 619); the card and the accrual clock take it on an open Trove
  // only, as a closed Trove keeps its recorded state and accrues nothing.
  const branchShutdown = useBranchShutdown("liquity-v2", collateralType, troveData != null);
  const shutdown = troveData?.status === "open" ? branchShutdown : null;
  // The Trove's place in the redemption queue, for the overview and the ⋯'s
  // exports: one read, once the page knows the Trove is open. A shut-down branch
  // has no queue.
  const inQueue = troveData?.status === "open" && shutdown == null;
  const queue = useDebtInFront(inQueue ? collateralType : undefined, inQueue ? troveId : undefined);
  // The branch below its CCR (ui-jobs 747), on an open Trove of a branch not shut down.
  const branchCcr = useLiquityV2BranchCcr(troveData?.status === "open");
  const ccrBranch = normalizeCcrBranch(collateralType);
  const noticeSymbol = troveData?.collateralType ?? collateralType;
  const noticePrice = prices?.[noticeSymbol.toLowerCase() as keyof OraclePricesData];
  // A shut-down branch's contracts can take another price than the market's (the
  // last good one, where the oracle failed), so the overview and the chart weigh
  // the Trove at the one the branch read gives; unread, they state no figure
  // that needs it. `lib/liquity-fork/shutdown.ts`, `liquidatesAfterShutdown`.
  const contractPrice = shutdown && ccrBranch ? (branchCcr[ccrBranch] ?? null) : null;
  const heldPrices = useMemo((): OraclePricesData | undefined => {
    if (!shutdown || !ccrBranch) return prices;
    const { [ccrBranch.toLowerCase() as keyof OraclePricesData]: _market, ...rest } = prices ?? {};
    return {
      ...rest,
      ...(contractPrice ? { [ccrBranch.toLowerCase()]: contractPrice.price } : {}),
    } as OraclePricesData;
  }, [shutdown, ccrBranch, prices, contractPrice]);
  const branchNotice = (
    <>
      {troveData?.status === "open" && shutdown == null && ccrBranch && (
        <BranchCcrNotice
          state={branchCcr[ccrBranch]}
          anatomy="C23·liquity"
          trove={{
            id: troveId,
            delegated: troveData.batch.isMember,
            // The page's "open" takes in dormant (zombie) Troves; the notice gives them their own line.
            isZombie: troveData.isZombie,
            // getLatestTroveData's entire collateral and debt, what closeTrove takes out.
            figures: liveState ? { collRaw: liveState.collateral.entireRaw, debtRaw: liveState.debt.entireRaw } : null,
          }}
        />
      )}
      <PositionNoticeBox
        said={
          troveData?.status === "open"
            ? [
                ...(shutdown
                  ? [
                      <ShutdownBullet
                        key="shutdown"
                        protocol="liquity-v2"
                        state={shutdown}
                        symbol={noticeSymbol}
                        debtSymbol={troveData.assetType || "BOLD"}
                        coll={liveState?.collateral.entire ?? troveData.collateral.amount}
                        debt={liveState?.debt.entire ?? troveData.debt.current}
                      />,
                    ]
                  : []),
                ...(troveData.isZombie && shutdown == null
                  ? [
                      dormantStatement({
                        protocol: "liquity-v2",
                        coll: liveState?.collateral.entire ?? troveData.collateral.amount,
                        symbol: noticeSymbol,
                        owes: (liveState?.debt.entire ?? troveData.debt.current) > 0,
                        redeemedFirst:
                          queue.lastZombieTroveId == null
                            ? null
                            : queue.lastZombieTroveId === BigInt(troveData.id).toString(),
                        reserve: `${LIQUIDATION_RESERVE_ETH} ETH`,
                      }),
                    ]
                  : []),
                ...(liveState ? redistributionWaiting(...liquityV2Redistribution(liveState, noticeSymbol)) : []),
              ]
            : surplusWaiting(surplus, noticeSymbol, noticePrice != null ? { usd: noticePrice } : null)
        }
      />
    </>
  );

  // The claim that paid the surplus out, as its own row (the index has none).
  const claimEvent = useMemo(
    () =>
      collSurplusClaimEvent({
        source: surplus,
        family: "liquity-v2",
        protocolName: troveWords("protocol_name"),
        chainId: MAINNET_CHAIN_ID,
        symbol: troveData?.collateralType ?? collateralType,
        owner: effectiveOwner,
        creditTx: lastLiquidation?.txHash,
        creditKind: "liquidation",
        creditAt: lastLiquidation?.timestamp ?? null,
      }),
    [surplus, troveData?.collateralType, collateralType, effectiveOwner, lastLiquidation],
  );
  const timelineEvents = useMemo(
    () => (claimEvent ? [...liquityEvents, claimEvent] : liquityEvents),
    [liquityEvents, claimEvent],
  );
  const surplusState = useMemo(
    () => (lastLiquidation && surplus ? { creditTx: lastLiquidation.txHash, claimed: surplus.claimed } : null),
    [lastLiquidation, surplus],
  );

  // The Lifetime flows panel replays the Trove's whole history. The page
  // holds it unless the timeline read stopped short (`totalEvents` set); then
  // the panel reads the rest, a page of 1,000 rows at a time, as far as the
  // route serves. Past FLOW_HISTORY_PAGES the read stops: the panel reads it
  // as failed, and the pages it holds are kept for the timeline (`capped`).
  const [flowHistory, setFlowHistory] = useState<{
    events: BaseActivityEvent[] | null;
    read: FlowsRead;
    capped: BaseActivityEvent[] | null;
  }>({
    events: null,
    read: "reading",
    capped: null,
  });
  // A retry of that read, from the timeline's cut-page notice.
  const [flowRetry, setFlowRetry] = useState(0);
  /** That read, for the CSV: its rows, or null where it failed. */
  const flowRead = useRef<Promise<WholeHistoryFetch | null> | null>(null);
  useEffect(() => {
    if (totalEvents == null) return;
    let cancelled = false;
    setFlowHistory({ events: null, read: "reading", capped: null });
    flowRead.current = (async () => {
      const seen = new Map<string, BaseActivityEvent>();
      try {
        for (let offset = 0; offset < FLOW_HISTORY_PAGES * 1_000; offset += 1_000) {
          const page = await fetchTroveTimeline({ collateralType, troveId, limit: 1_000, offset });
          for (const e of page.events ?? []) seen.set(e.id, e);
          if (!page.pagination?.hasMore) {
            if (!cancelled) setFlowHistory({ events: [...seen.values()], read: "done", capped: null });
            return { events: [...seen.values()], missing: 0 };
          }
        }
        if (!cancelled) setFlowHistory({ events: null, read: "failed", capped: [...seen.values()] });
        return { events: [...seen.values()], missing: Math.max(1, totalEvents - seen.size) };
      } catch (err) {
        console.warn("Lifetime flows history not read:", err);
        if (!cancelled) setFlowHistory({ events: null, read: "failed", capped: null });
        return null;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [totalEvents, collateralType, troveId, flowRetry]);
  // The timeline's older events come off the same read (ui-jobs 752): on the
  // reader's press, once it is done, the page holds the whole history and the
  // filters search all of it. A read that stopped at its page cap hands over
  // the pages it holds: the notice then states the larger count searched and
  // offers nothing more.
  const [olderAsked, setOlderAsked] = useState(false);
  const [olderTaken, setOlderTaken] = useState(false);
  useEffect(() => {
    if (!olderAsked) return;
    if (flowHistory.read === "done" && flowHistory.events) {
      setEvents(flowHistory.events);
      setTotalEvents(null);
      setOlderAsked(false);
    } else if (flowHistory.capped) {
      setEvents(flowHistory.capped);
      setOlderTaken(true);
      setOlderAsked(false);
    }
  }, [olderAsked, flowHistory]);
  const loadOlder = useMemo<TimelineLoadOlder | undefined>(() => {
    if (totalEvents == null || olderTaken) return undefined;
    if (!olderAsked) return { state: "idle", load: () => setOlderAsked(true) };
    if (flowHistory.read === "failed")
      return {
        state: "failed",
        load: () => setFlowRetry((n) => n + 1),
      };
    return { state: "loading", load: () => {} };
  }, [totalEvents, olderTaken, olderAsked, flowHistory.read]);
  // The CSV waits for that read, and holds the rows the timeline draws of it: the
  // Trove's events and the claim. One that failed is read again for the next press.
  const wholeHistory = async (): Promise<WholeHistoryFetch> => {
    const got = await flowRead.current;
    if (got) {
      const rows: BaseActivityEvent[] = got.events.filter(isLiquityEvent);
      if (claimEvent) rows.push(claimEvent);
      return { ...got, events: rows.sort(compareEventsInOrder) };
    }
    setFlowRetry((n) => n + 1);
    throw new Error("The Trove's whole history was not read");
  };
  // The "Against holding" line's inputs (components/trove/use-trove-against-holding.ts):
  // ownership over the whole history, and BOLD's head price where the page
  // reads one; a fixture page reads none, so BOLD stands at its face. Kept
  // stable, so the Trove's replay runs only when they change.
  const holdingBold = !fixture && (troveData?.status === "open" || boldChip) ? boldPrice : null;
  const holdingOwnerChanged = useMemo(
    () => changedHands || troveChangedHands(totalEvents == null ? events : (flowHistory.events ?? [])),
    [changedHands, totalEvents, events, flowHistory.events],
  );
  const holding = useMemo(
    () => ({ ownerChanged: holdingOwnerChanged, bold: holdingBold }),
    [holdingOwnerChanged, holdingBold],
  );
  const flowEvents = useMemo(
    () => liquityV2FlowEvents(totalEvents == null ? liquityEvents : (flowHistory.events ?? [])),
    [totalEvents, liquityEvents, flowHistory.events],
  );
  const flowsRead: FlowsRead = totalEvents == null ? "done" : flowHistory.read;
  // Until the clock is set the panel says it is reading.
  // The clock the replay reads (the interest since the last event): set on
  // mount, so the server's render and the first client render agree (the
  // panel reads as loading until then).
  const [flowsNow, setFlowsNow] = useState<number | null>(null);
  useEffect(() => setFlowsNow(Date.now() / 1000), []);
  const flowCollSymbol = troveData?.collateralType ?? collateralType;
  const flowDebtSymbol = liquityEvents[0]?.context.data.assetType || "BOLD";
  const flowPrice = heldPrices?.[flowCollSymbol.toLowerCase() as keyof OraclePricesData];
  const flowOpen = troveData?.status === "open";
  const flowSurplusClaimed = surplus?.claimed != null;
  // The branch's daily price for the collateral between the Trove's events;
  // where the read fails, each event's price carries.
  const flowDaily = useLiquityDailyPrices(liquityDailyBranch(flowCollSymbol));
  const { flowTimeline: flowReplayed, flowFocus } = useTroveFlows({
    flowEvents,
    collSymbol: flowCollSymbol,
    debtSymbol: flowDebtSymbol,
    surplusClaimed: flowSurplusClaimed,
    now: flowsNow,
    daily: flowDaily,
    history: flowsRead,
    open: flowOpen,
    price: flowPrice,
    liveState,
    shutdownAt: shutdown?.at ?? null,
  });
  // The branch's redemptions per day over the life, the protocol activity
  // chart under the events (lib/liquity-v2/redemption-pace.ts): to today, or
  // to the close. Read once its tab opens.
  const paceDays = flowReplayed?.days;
  const flowPaceBranch = paceBranch(flowCollSymbol);
  const paceSource = flowPaceBranch ? v2PaceSource(flowPaceBranch) : null;
  const [paceAsked, setPaceAsked] = useState(false);
  const askPace = useCallback(() => setPaceAsked(true), []);
  const flowPace = useRedemptionPaceRead(
    paceAsked ? paceSource : null,
    paceDays?.length ? paceDays[0].day : null,
    paceDays?.length && flowsNow != null
      ? flowOpen
        ? Math.floor(flowsNow / 86_400)
        : paceDays[paceDays.length - 1].day
      : null,
  );
  // How high the redemptions reached (lib/liquity-v2/redemption-reach.ts), over
  // the pace. A server with no rates route leaves the pace alone.
  const savedRedemptions = pageFixture?.redemptions;
  const reachRead = useRedemptionReach(
    paceAsked && !pageFixture ? flowPaceBranch : null,
    paceDays?.length ? paceDays[0].day : null,
    paceDays?.length && flowsNow != null
      ? flowOpen
        ? Math.floor(flowsNow / 86_400)
        : paceDays[paceDays.length - 1].day
      : null,
  );
  const { rates, price: boldDaily } = savedRedemptions
    ? {
        rates: { read: "done", answer: savedRedemptions.rates } as const,
        price: { read: "done", obs: savedRedemptions.price } as const,
      }
    : reachRead;
  const savedPace = useMemo(
    () =>
      savedRedemptions && flowPaceBranch
        ? branchRedemptionPace(v2PaceSource(flowPaceBranch), savedRedemptions.pace)
        : null,
    [savedRedemptions, flowPaceBranch],
  );
  const paceOnly = savedPace ?? flowPace.pace;
  const ratesAnswer = rates.read === "done" ? rates.answer : null;
  const reaches = rates.read === "done" || rates.read === "failed";
  const ratesRetry = rates.read === "failed" ? rates.retry : undefined;
  const boldObs = boldDaily.read === "done" ? boldDaily.obs : null;
  const pace = useMemo(() => {
    // Held until the rates' read ends, so the tab draws one chart and keeps it.
    if (!paceOnly || rates.read === "reading") return null;
    if (!reaches) return paceOnly;
    const reach = redemptionReach(
      paceOnly,
      paceOnly.days,
      ratesAnswer,
      liquityEvents.map((e) => ({
        id: e.id,
        timestamp: e.timestamp,
        operation: e.context.data.operation,
        rateAfter: e.context.data.stateAfter?.annualInterestRate,
        redeemed: -Number(e.context.data.troveOperation?.debtChangeFromOperation ?? 0),
      })),
      boldObs,
    );
    return { ...paceOnly, help: REACH_WORDS.help(paceOnly.unit), reach: { ...reach, retry: ratesRetry } };
  }, [paceOnly, rates.read, reaches, ratesAnswer, ratesRetry, boldObs, liquityEvents]);
  const flowTimeline = useMemo(
    () => (flowReplayed && pace ? { ...flowReplayed, activity: pace } : flowReplayed),
    [flowReplayed, pace],
  );

  // "Against holding", for the overview and the Flows tab. A fixture page has
  // no live state read: the fixture's state after its last event stands in.
  const fixtureState = useMemo(
    () => (fixture && troveData?.status === "open" ? fixtureTroveState(liquityEvents) : null),
    [fixture, troveData?.status, liquityEvents],
  );
  const againstHolding = useTroveAgainstHolding({
    holding,
    flowsDone: flowsRead === "done",
    prices,
    collSymbol: troveData?.collateralType ?? collateralType,
    debtSymbol: troveData?.assetType || "BOLD",
    flowEvents,
    closed: troveData != null && troveData.status !== "open",
    liveState: liveState ?? fixtureState ?? undefined,
    surplusClaimed: surplusState?.claimed != null,
    batched: troveData?.batch?.isMember === true,
    shutDown: shutdown != null,
  });

  const olderCount = totalEvents != null ? Math.max(0, totalEvents - liquityEvents.length) : 0;
  const sizeDims = useMemo(() => liquityV2TroveSizeDims(collateralType), [collateralType]);
  // A Liquity V2 map route's filter (ui-jobs 947): the other rows hide
  // after numbering, as Polaris's `?box=` does.
  // `?line=` filters the full timeline to a line of the Trove's map, as the
  // first view's list was, where no map route does.
  const lineName = line ? liquityLineName(line) : null;
  const lineTxs = useMemo(
    () =>
      line && lineName
        ? liquityEvents.filter((e) => liquityLineHas(troveEventLines(e), line)).map((e) => e.txHash)
        : null,
    [liquityEvents, line, lineName],
  );
  const route = useRailRouteFilter(timelineEvents, routeTxs?.length ? routeTxs : lineTxs, [
    RAIL_BOX_PARAM,
    RAIL_BY_PARAM,
    "line",
  ]);
  const tl = useTimelineEvents(timelineEvents, {
    storageKey: `liquity-v2-${troveKey}`,
    protocolKey: "liquity-v2-troves",
    olderCount,
    size: sizeDims,
    hideIds: route.hideIds,
    onClearHideIds: route.clear,
  });
  // The boundary card for a `limit`-cut list: the count the route reported,
  // the oldest served row's block and its own before-state.
  // The first view's side panel: the history newest first,
  // each event on its lines of the Trove's map, labelled and drawn on the
  // spine as the timeline's rows are.
  const lineEvents = useMemo<TroveLineEvent[]>(
    () =>
      liquityEvents
        .slice()
        .reverse()
        .map((e) => {
          const coords = { txHash: e.txHash, blockNumber: e.blockNumber };
          const head = liquityHeadSpec(e.context.data, coords, null, "row");
          return {
            id: e.id,
            lines: troveEventLines(e),
            // A head with no kind word (a delegate's join: "Rate to
            // Summerstone") takes its clauses as the label.
            label: head.label || liquityT1Caption(liquityT1Words(e.context.data)),
            // The word's tone, as the timeline's row states it.
            pill: chainTruthPill(head) ?? undefined,
            spine: liquitySpine(e, false),
            timestamp: e.timestamp,
            tx: e.txHash,
          };
        }),
    [liquityEvents],
  );
  // The panel groups the runs the timeline groups.
  const lineRuns = useMemo(() => liquityFirstViewRuns(new Map(liquityEvents.map((e) => [e.id, e]))), [liquityEvents]);
  const boundary = useMemo(() => {
    const oldest = tl.sortedEvents[0];
    if (olderCount === 0 || totalEvents == null || !oldest) return null;
    return boundaryFromLimit({
      total: totalEvents,
      listed: liquityEvents.length,
      cutBlock: oldest.blockNumber,
      cutAt: oldest.timestamp,
      state: boundaryStateFromOldestRow(oldest),
    });
  }, [olderCount, totalEvents, liquityEvents.length, tl.sortedEvents]);

  // What an event's Copy for LLM header names about the trove.
  const troveMeta = useMemo(
    () => ({
      owner: effectiveOwner ?? null,
      total: totalEvents ?? liquityEvents.length,
      shutdownAt: branchShutdown?.at ?? null,
    }),
    [effectiveOwner, totalEvents, liquityEvents.length, branchShutdown?.at],
  );

  if (loading) {
    // Only an SSR miss reaches this now — a seeded view never renders the
    // placeholder.
    return (
      <div className="py-8 space-y-6">
        <PositionLoading />
      </div>
    );
  }

  if (readFailed) {
    return (
      <div className="py-8 space-y-6">
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={() => void loadData()} />
      </div>
    );
  }

  if (error || !troveData) {
    return (
      <>
        <div className="py-8 space-y-6">
          <div className="bg-red-500/10 border border-red-500/40 rounded-lg p-4">
            <p className="text-red-600 dark:text-red-400">{error || troveWords("trove_not_found")}</p>
            <button
              onClick={loadData}
              className="mt-2 px-4 py-2 bg-red-600 hover:bg-red-500 rounded text-white text-sm"
            >
              {troveWords("retry")}
            </button>
          </div>
        </div>
      </>
    );
  }

  // Assets relevant to the position in view, for the top row's price dropdown:
  // the trove's collateral (priced from the Liquity oracle) plus BOLD, the
  // debt asset, at the Curve BOLD/USDC pool's last trade.
  const collateralPrice = prices?.[troveData.collateralType.toLowerCase() as keyof OraclePricesData];
  const collateralPriceInfo: Provenance | undefined = collateralPrice
    ? collateralPriceReceipt(troveData.collateralType)
    : undefined;
  const stripAssets: LatestPriceAsset[] = [
    ...(collateralPrice
      ? [{ symbol: troveData.collateralType, price: collateralPrice, info: collateralPriceInfo }]
      : []),
    boldStripAsset(boldPrice),
  ];
  // A closed trove's prices: the collateral price its closing row carries.
  const closing =
    troveData.status !== "open"
      ? closingPricesAt(liquityEvents, (row) => {
          const price = row.context.data.collateralPrice;
          return price > 0
            ? [
                {
                  symbol: troveData.collateralType,
                  price,
                  info: closingPriceInfo(troveData.collateralType),
                },
                boldStripAsset(boldAtClosing),
              ]
            : undefined;
        })
      : undefined;

  const topRow = (
    <DetailTopRow
      session="liquity-v2"
      wallet={effectiveOwner}
      owner={{
        wallet: effectiveOwner,
        pending: loading,
        ensName: troveData?.ownerEns ?? null,
        trail: liquityV2Trail(effectiveOwner),
        prefix:
          effectiveOwner && effectiveOwner !== troveData?.owner && changedHands ? <LastHolderPrefix /> : undefined,
      }}
      assets={stripAssets}
      priceReason={boldPriceReason(troveData.status !== "open" ? boldAtClosing : boldPrice)}
      closed={troveData.status !== "open"}
      closing={closing}
      tools={false}
      showPrices={false}
      showStamp={false}
    />
  );

  const trovePath = `/ethereum/liquity-v2/trove/${collateralType}/${troveId}`;
  const identityText = () =>
    positionTitle(troveWords("protocol_name"), {
      market: troveData.collateralType,
      noun: POSITION_NOUN["liquity-v2"],
      id: troveId,
    });
  const troveName = positionName({
    market: troveData.collateralType,
    noun: POSITION_NOUN["liquity-v2"],
    id: troveId,
  }).text;
  // The ⋯ after the Trove's ID (Miles, 15 Dec 2026).
  const menu = (
    <DetailMenu
      pill={{ noun: POSITION_NOUN["liquity-v2"] }}
      menu={{
        leading: () => (
          <>
            <TroveHeadingMenuRows
              wallet={effectiveOwner ?? null}
              troveId={troveId}
              status={troveData.status}
              nftUrl={getTroveNftExplorerUrl(troveData.collateralType, troveData.id)}
              pagePath={trovePath}
              identityText={identityText}
              name={troveName}
            />
          </>
        ),
        exports: troveExports({
          trove: troveData,
          liveState,
          prices: heldPrices,
          // A dormant Trove is outside the queue the read counts.
          debtInFront: troveData.isZombie ? null : queue.debtInFront,
          trovesAhead: queue.trovesAhead,
          events: tl.sortedEvents,
          fetchAllEvents: totalEvents == null ? undefined : wholeHistory,
          csvFilename: `liquity-v2-${collateralType}-trove-${troveId.slice(0, 12)}-activity.csv`,
          reading: queue.loading,
          page: () => {
            const drawn = document.querySelector("[data-first-view-stack]");
            const { origin, pathname } = window.location;
            return {
              url: `${origin}${pathname}`,
              overview: overviewMarkdown(drawn) ?? [],
              more: underOverview(drawn),
              notes: overviewNotes(drawn),
              totalEvents: tl.sortedEvents.length + tl.olderCount,
              numberOf: tl.eventNumberOf,
              told: troveExportEvents(
                tl.sortedEvents,
                tl.eventNumberOf,
                {
                  model: flowFocus.model,
                  events: flowFocus.events,
                  currentPrice: collateralPrice,
                  shutdownAt: troveMeta.shutdownAt,
                },
                surplusState,
              ),
              unread: troveExportUnread(tl.sortedEvents, surplusState, flowFocus.read === "done"),
            };
          },
        }),
      }}
      identityText={identityText}
      name={troveName}
    />
  );
  const overview = (map: ReactNode) => (
    <TroveFirstView
      trove={troveData}
      liveState={liveState}
      prices={heldPrices}
      priceRow={contractPrice ? contractPriceInput(contractPrice) : undefined}
      // A closed Trove's strip: its closing row's prices, muted.
      againstHolding={againstHolding}
      queue={shutdown ? null : queue}
      shutDown={shutdown != null}
      priceAssets={troveData.status !== "open" ? (closing?.assets ?? []) : stripAssets}
      {...(closing ? { pricesAt: { block: closing.block, timestamp: closing.timestamp } } : {})}
      priceReason={boldPriceReason(troveData.status !== "open" ? boldAtClosing : boldPrice)}
      menu={menu}
      flowTimeline={flowTimeline}
      readBlock={readBlock}
      events={tl.sortedEvents}
      whole={totalEvents == null}
      map={map}
      mapHref={mapHref}
    />
  );

  if (!detail) {
    return (
      <>
        <div className={FIRST_VIEW.page}>
          {topRow}
          {overview(
            mapOne ? (
              <LiquityTroveOneMap data={mapOne} events={lineEvents} runs={lineRuns} detailHref={detailHref} />
            ) : null,
          )}
        </div>
        <ProvInspectorLayer />
      </>
    );
  }

  // A fixture's state after its last event stands in for the live read.
  const nowRead =
    !flowOpen || ((liveState ?? fixtureState) && flowPrice)
      ? "known"
      : liveState || fixture || liveFailed
        ? "unread"
        : "out";

  return (
    <LiquityV2PositionPage
      trove={troveData}
      currentPrice={collateralPrice}
      heldPrice={flowPrice}
      nowRead={nowRead}
      shutdown={shutdown}
      surplusClaimed={flowSurplusClaimed}
      surplusState={surplusState}
      troveMeta={troveMeta}
      heading={topRow}
      overview={overview(<></>)}
      branchNotice={branchNotice}
      map={
        paneMaps && effectiveOwner ? (
          <LiquityPaneMap
            owner={effectiveOwner}
            branch={collateralType.toLowerCase()}
            troveId={troveId}
            fixture={mapFixture}
            events={lineEvents}
          />
        ) : undefined
      }
      redemptions={
        flowReplayed && (savedPace || (paceSource && !fixture))
          ? {
              label: troveWords("tab_redemptions"),
              read: pace ? "done" : !savedPace && flowPace.read === "failed" ? "failed" : "reading",
              onOpen: askPace,
              head: pace?.reach && (
                <RedemptionReachHead
                  activity={pace}
                  open={flowOpen}
                  queue={inQueue ? queue : null}
                  collSymbol={flowCollSymbol}
                  ownRate={troveData.metrics.interestRate || null}
                />
              ),
            }
          : undefined
      }
      liquityEvents={liquityEvents}
      tl={tl}
      retryHistory={tailFailed ? () => void loadData() : undefined}
      timelineNotice={
        route.clear ? (
          <RailRouteFilterNotice
            shown={route.shown}
            total={route.total}
            route={routeName}
            onWords={routeOnWords ?? (!routeTxs?.length && line ? (liquityLineOnWords(line) ?? undefined) : undefined)}
            mapName={LIQUITY_V2_MAP_TITLE}
            anatomy="L13·liquity-v2"
            onLoadOlder={loadOlder?.state === "idle" ? loadOlder.load : undefined}
            onClear={route.clear}
          />
        ) : undefined
      }
      boundary={boundary}
      loadOlder={loadOlder}
      flowEvents={flowEvents}
      flowTimeline={flowTimeline}
      flowFocus={flowFocus}
      flowsRead={flowsNow == null || !flowDaily.settled ? "reading" : flowsRead}
      againstHolding={againstHolding}
      // One clock for the strip and the Explanation once mounted; the
      // server's until then.
      now={flowsNow ?? renderedAt}
      dailyFailed={flowDaily.failed}
    />
  );
}

/** The lines of the Trove's map an event moved on: the owner's moves on
 *  the sides they moved (the head's amounts, the gas escrow left out). */
function troveEventLines(e: LiquitySpineEvent): string[] {
  const ctx = e.context.data;
  const sides = liquityHeadSpec(ctx, { txHash: e.txHash, blockNumber: e.blockNumber })
    .deltas.filter((d) => !d.address)
    .map((d) => (d.symbol === ctx.collateralType ? "collateral" : "debt"));
  return liquityEventLines(ctx.operation, ctx.collateralType, {
    collateral: sides.includes("collateral"),
    debt: sides.includes("debt"),
  });
}

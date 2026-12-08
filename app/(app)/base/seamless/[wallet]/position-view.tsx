"use client";

// One wallet's Seamless position on Base — state, lifetime flows and whole history.
//
// Structurally the Aave V3 Base page, because Seamless is an Aave V3 fork and
// the same readers, cards and flow replay serve both. What differs is this market's
// own Pool, its own oracle and its own receipts — and one fact about the market
// itself that changes what the surfaces mean rather than how they are built.
//
// SEAMLESS IS CLOSED. All eighteen reserves were frozen in one transaction in
// April 2025 (lib/seamless/asset-catalog.ts), so no wallet can open a position
// here and no position can grow. Every history this page draws is therefore
// finished business in the part that matters — the supplies and borrows are all
// behind it — even though the timeline is not frozen: repayments, withdrawals
// and liquidations remain possible on a frozen reserve, so events keep arriving
// and the sweep runs to the head like any other. The card's "?" says so once
// (content/aave-v3/event-prose.yaml, the position modals' Seamless wording),
// rather than the card face differing from every other Aave-shaped card.
//
// Three reads, in the order they can answer: the Pool (fast, feeds the card),
// the history (feeds the timeline, the Lifetime flows panel and the card's
// own history), then the oracle for every reserve the position ever touched.
//
// The first two are done on the SERVER and handed down as `initialPosition` and
// `initialTimeline` — the history only when it came from the index, because a
// sweep of the Pool's own logs runs 3-30s and cannot be awaited in a render.
// The effects below are the branch for whatever the server did not seed. The
// history's completeness is a property of the request rather than of the
// explorer, so it is stated under the last event.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useExportConfigLog } from "@/hooks/useAaveFamilyHealth";
import { aaveV3CardNotCollateral } from "@/lib/aave-v3/collateral-split";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";

import { AaveV3PositionCard } from "@/components/protocol/aave-v3/aave-v3-position-card";
import {
  AaveV3ClosedPositionExplanation,
  AaveV3PositionExplanation,
} from "@/components/protocol/aave-v3/aave-v3-position-explanation";
import { aaveV3Exports } from "@/components/protocol/aave-v3/aave-v3-export-menu";
import { AaveV3CtEventCard } from "@/components/protocol/aave-v3/aave-v3-ct-event-card";
import { AaveFamilyEmodeSwitchCard } from "@/components/protocol/aave-v3/aave-family-emode-switch-card";
import { blocksSharedByTransactions, hfLabelV3 } from "@/lib/aave-v3/position-state";
import {
  emodeSwitchEvents,
  fetchAccountSwitches,
  switchesInWindow,
  withEmodeRows,
  withEmodeServedRows,
  type AaveFamilyAccountSwitches,
} from "@/lib/aave-v3/account-switches";
import { aaveV3Neighbours, type AaveV3TimelineEvent } from "@/lib/aave-v3/event-neighbours";
import { aaveV3Explorer } from "@/lib/aave-v3/explorer";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { LifetimeFlowsPanel } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { AaveV3BaseFlowsNote, aaveV3BaseFlowsContent } from "@/components/protocol/aave-v3/aave-v3-base-flows-note";
import { useAaveV3BaseFlows, useFlowsNeedFrom } from "@/hooks/useAaveV3BaseFlows";
import { BASE_CHAIN_ID } from "@/lib/shared/chains";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { aaveMarketVocab } from "@/lib/shared/aave-market-provenance";
import { TimelineFillWell } from "@/components/shared/timeline-fill-well";
import { TimelineCoverageFooter } from "@/components/shared/timeline-coverage-footer";
import { boundaryFromChainCoverage } from "@/lib/shared/timeline-boundary";
import { TimelineActivityHeader, CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";
import { CaptureSourceProvider } from "@/lib/shared/capture-source";
import { summariseExternalActors } from "@/lib/shared/external-actor";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { eventsBelowLife, replaySegmentReads, type ReplayGroupedFields } from "@/lib/api/fetch-replay-segment";
import { fetchTimelineFolderMembers } from "@/lib/api/fetch-timeline-folder";
import { WHOLE_HISTORY } from "@/lib/shared/timeline-opening-balance";
import { interleaveRowPlan, servedFoldersEnabled, type GroupedTimelineFields } from "@/lib/shared/timeline-folder";
import { withFolderActors } from "@/lib/shared/timeline-folder-reductions";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import type { WholeHistoryFetch } from "@/components/shared/export-menu";
import { AAVE_V3_FOLDER_REGISTER, AAVE_V3_TIMELINE_RUNS } from "@/lib/aave-v3/timeline-runs";
import { computeAaveV3CardCaptions, unpricedAaveV3FlowAddresses } from "@/lib/aave-v3/chain-truth-tower";
import { v3ViewFromChain, type V3SweptHistory } from "@/lib/aave-v3/chain-position-view";
import { V3PoolProvider, type V3PoolIdentity } from "@/lib/aave-v3/pool-context";
import { SEAMLESS_LIVE_CARD_DEPLOYMENT } from "@/lib/seamless/position-provenance";
import { SEAMLESS_CHAIN_ID, SEAMLESS_POOL } from "@/lib/seamless/asset-catalog";
import { fetchAaveV3Position, type AaveV3PositionChainResponse } from "@/lib/api/fetch-aave-v3-position";
import {
  ChainTimelineUnavailable,
  fetchChainTimeline,
  type ChainTimelineResponse,
} from "@/lib/api/fetch-chain-timeline";
import { rehydrateChainTimelineWire } from "@/lib/shared/timeline-wire";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAaveV3Event } from "@/lib/shared/types/event-shape";
import { SweepInFlight } from "@/components/shared/sweep-in-flight";
import { getProtocolContract } from "@/lib/shared/known-infrastructure";
import { aaveV3LastBorrowRate } from "@/lib/aave-v3/last-borrow-rate";
import { SEAMLESS_RULES } from "@/lib/aave-v3/liquidation-terms";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes (DetailTopRow, AaveV3PositionCard, LifetimeFlowsPanel and the timeline's cards), which hold the receipts scopes";

const POSITION_ROUTE = "/api/chain/seamless/position";
const TIMELINE_ROUTE = "/api/chain/seamless/timeline";
/** The price chart's health view: the Seamless position-state route, and
 *  the Pool and oracle it names. */
const SEAMLESS_HEALTH = {
  market: "seamless",
  source: { oracle: "the Seamless oracle", pool: "the Seamless Pool", chain: BASE_CHAIN_ID },
};
const FOLDER_ROUTE = "/api/chain/seamless/timeline/folder";

/** The history as the route answers it: flat, or — asked `?group=1`, the
 *  page default — as ROWS, where `events` holds only the ungrouped events and
 *  `rowPlan` puts the folders back between them
 *  (lib/aave-v3-base/timeline-folders.ts). A history the index cannot vouch
 *  for is answered flat either way, and reads as flat here. */
type BaseTimeline = ChainTimelineResponse & ReplayGroupedFields;
const PRICES_ROUTE = "/api/chain/seamless/oracle-prices";

/** The Pool, named for the coverage footer's "swept X from its first block". */
const SOURCE_LABEL = "the Seamless Pool";

/** What every receipt on this page names as the contract behind its value —
 *  Seamless's own Pool, not the Aave Pool whose interface it answers — and
 *  the route the live read came through. */
const POOL_IDENTITY: V3PoolIdentity = {
  name: "Seamless Pool",
  protocol: "Seamless",
  address: SEAMLESS_POOL,
  positionRoute: POSITION_ROUTE,
};

/** What the card's transaction count counts, where the rows are not all in hand. */
const COUNT_RULE = "Withdrawals as ETH through the WETH gateway and other aToken transfers count";

const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The card's transaction count split the way the listing's differs from it:
 *  the listing counts the wallet's Pool calls, the page adds its aToken
 *  transfers (a withdrawal as ETH is an aToken transfer to the WETH gateway).
 *  Null unless the page's own rows add up to the count. */
function seamlessCountSplit(events: BaseActivityEvent[], txCount: number): string | null {
  const own = events.filter((e) => isAaveV3Event(e) && e.context.data.eventType !== "liquidation");
  if (own.length === 0 || own.length !== txCount) return null;
  let gateway = 0;
  let transfers = 0;
  for (const e of own) {
    if (!isAaveV3Event(e)) continue;
    const d = e.context.data;
    if (d.eventType !== "transfer_in" && d.eventType !== "transfer_out") continue;
    transfers += 1;
    if (d.eventType === "transfer_out" && getProtocolContract(d.counterparty, SEAMLESS_CHAIN_ID)?.kind === "gateway")
      gateway += 1;
  }
  if (transfers === 0) return "All of them are Pool calls, which is what the listing counts";
  const parts = [plural(own.length - transfers, "Pool call")];
  if (gateway > 0) parts.push(`${plural(gateway, "withdrawal")} as ETH through the WETH gateway`);
  if (transfers - gateway > 0) parts.push(plural(transfers - gateway, "other aToken transfer"));
  const joined = parts.length === 3 ? `${parts[0]}, ${parts[1]} and ${parts[2]}` : parts.join(" and ");
  return `The ${txCount.toLocaleString("en-US")} are ${joined}; the listing counts Pool calls only`;
}

/** The oracle's prices at `block` (the card's), and the block the route read
 *  them at; empty when the read fails, so the card draws no dollars. */
async function fetchSeamlessPrices(
  assets: string[],
  block: number,
): Promise<{ prices: Record<string, number>; block: number | null }> {
  if (assets.length === 0) return { prices: {}, block: null };
  const res = await fetch(`${PRICES_ROUTE}?assets=${assets.join(",")}&block=${block}`, { cache: "no-store" });
  if (!res.ok) return { prices: {}, block: null };
  const data = (await res.json()) as { prices?: Record<string, number>; block?: number | null };
  return { prices: data.prices ?? {}, block: data.block ?? null };
}

interface SeamlessPositionViewProps {
  /** Already lower-cased and address-shaped — the server route rejected
   *  anything else with a 404 before this component existed. */
  wallet: string;
  /** The Pool's own read of this account, done on the server. `null` means the
   *  server could not answer (or answered with a stale stub), and the effect
   *  below reads it from the browser exactly as this page always did. */
  initialPosition: AaveV3PositionChainResponse | null;
  /** The history in the route's own wire shape, present when the index
   *  vouched for the whole life — or, for one of the handful of addresses too
   *  heavy to send whole, for the horizon it states instead, which the
   *  coverage carries and `sweptClean` below reads. `null` means the client
   *  sweeps, exactly as it always did. */
  initialTimeline: unknown | null;
}

export default function SeamlessPositionView({ wallet, initialPosition, initialTimeline }: SeamlessPositionViewProps) {
  // The Pool read is the whole of this page's server half — the sweep is not,
  // and its own effect runs on every visit regardless.
  const seeded = initialPosition != null;

  const [data, setData] = useState<AaveV3PositionChainResponse | null>(initialPosition);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(data), [data]));
  const [loading, setLoading] = useState(!seeded);
  const [error, setError] = useState<string | null>(null);

  // Rehydrated through the same function the fetch client runs on a response
  // body, so a seeded timeline and a fetched one are the same object.
  const timelineSeeded = initialTimeline != null;
  const [timeline, setTimeline] = useState<BaseTimeline | null>(() =>
    initialTimeline != null ? (rehydrateChainTimelineWire(initialTimeline) as BaseTimeline) : null,
  );
  // The event route renders this same view, flat: pinned mode finds its card
  // among the served events, and a folder's members arrive only when opened.
  const routeParams = useParams<{ eventId?: string | string[] }>();
  const pinnedRoute = routeParams?.eventId != null;
  const [timelineState, setTimelineState] = useState<"loading" | "ready" | "unavailable" | "failed">(
    timelineSeeded ? "ready" : "loading",
  );
  const [prices, setPrices] = useState<Record<string, number>>({});
  // The block the prices were read at: the card's, where the read answered.
  const [priceBlock, setPriceBlock] = useState<number | null>(null);

  // Only when the server could not answer. A seeded view has the card's
  // figures in its first paint and never asks again.
  useEffect(() => {
    if (seeded || !wallet) return;
    let cancelled = false;
    setLoading(true);
    fetchAaveV3Position({ wallet, route: POSITION_ROUTE })
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setError(d.chainStale ? "The read failed: reload to retry." : null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load the position");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [wallet, seeded]);

  // The sweep, off the critical path. "Could not sweep" and "swept, found
  // nothing" are kept apart — one is our failure, the other is the history.
  useEffect(() => {
    if (timelineSeeded || !wallet) return;
    let cancelled = false;
    setTimelineState("loading");
    fetchChainTimeline<BaseTimeline>({
      wallet,
      route: TIMELINE_ROUTE,
      mark: "seamless-timeline",
      // `?folders=0` is the way back to the flat list, the test every grouped
      // page shares.
      params: servedFoldersEnabled() && !pinnedRoute ? { group: "1" } : undefined,
    })
      .then((d) => {
        if (cancelled) return;
        setTimeline(d);
        setTimelineState("ready");
      })
      .catch((e) => {
        if (cancelled) return;
        setTimelineState(e instanceof ChainTimelineUnavailable ? "unavailable" : "failed");
      });
    return () => {
      cancelled = true;
    };
  }, [wallet, timelineSeeded, pinnedRoute]);

  const events = useMemo<BaseActivityEvent[]>(() => timeline?.events ?? [], [timeline]);
  const aaveEvents = useMemo(() => events.filter(isAaveV3Event), [events]);
  // The account's e-mode changes, from the Pool's logs: each is a timeline row
  // of its own, placed among the swept rows and counted by nothing else.
  const [switches, setSwitches] = useState<AaveFamilyAccountSwitches | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    setSwitches(null);
    fetchAccountSwitches("/api/chain/seamless/account-switches", wallet, ac.signal)
      .then(setSwitches)
      .catch(() => {
        // The timeline reads as it did without them.
      });
    return () => ac.abort();
  }, [wallet]);
  const emodeRows = useMemo(() => {
    if (!switches) return [];
    // A trimmed history takes the changes from its oldest loaded row on.
    let floor: number | null = null;
    if ((timeline?.coverage.omitted?.count ?? 0) > 0) {
      const blocks = [
        ...aaveEvents.map((e) => e.blockNumber),
        ...(timeline?.rowPlan ?? []).flatMap((r) => (r.kind === "folder" ? [r.folder.firstBlock] : [])),
      ];
      if (blocks.length > 0) floor = Math.min(...blocks);
    }
    return emodeSwitchEvents(wallet, switchesInWindow(switches.emode, floor), "aave-v3", SEAMLESS_CHAIN_ID).filter(
      isAaveV3Event,
    );
  }, [switches, timeline, aaveEvents, wallet]);
  // Every change of the life, for a month read to draw those in its span.
  const allEmodeRows = useMemo(
    () =>
      switches ? emodeSwitchEvents(wallet, switches.emode, "aave-v3", SEAMLESS_CHAIN_ID).filter(isAaveV3Event) : [],
    [switches, wallet],
  );
  const timelineEvents = useMemo(() => withEmodeRows(aaveEvents, emodeRows), [aaveEvents, emodeRows]);
  // Each card's same-transaction rows and the transaction before it: the open
  // card reads the account at blocks N−1 and N (/api/chain/seamless/
  // position-state), as on Aave V3 Base.
  const neighbours = useMemo(() => aaveV3Neighbours(timelineEvents as AaveV3TimelineEvent[]), [timelineEvents]);
  // A block holding two of the owner's transactions has no N−1 read that is
  // "immediately before" the second: those cards keep the row's own figures.
  const sharedBlocks = useMemo(() => blocksSharedByTransactions(timelineEvents), [timelineEvents]);

  // The served list as ROWS, when the route grouped it; the plan and the
  // events it interleaves come from one answer.
  const servedRows = useMemo(
    () =>
      timeline?.grouped && timeline.rowPlan
        ? withEmodeServedRows(interleaveRowPlan(timeline.rowPlan, aaveEvents), emodeRows)
        : undefined,
    [timeline, aaveEvents, emodeRows],
  );
  /** The folders, whole and unfiltered. Every whole-history claim below that
   *  is reduced over `aaveEvents` adds them, or states nothing it cannot. The
   *  card's counts and the peaks need nothing: the route replayed
   *  every row before it grouped, and those figures ride the replay. */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  const groupedTail = useMemo<GroupedTimelineFields | null>(
    () =>
      timeline?.grouped && timeline.rowPlan && timeline.eventsServed != null
        ? {
            grouped: true,
            rowPlan: timeline.rowPlan,
            eventsServed: timeline.eventsServed,
            boundBy: timeline.boundBy ?? null,
          }
        : null,
    [timeline],
  );
  /** The stamps the activity header measures tenure and freshness from: the
   *  events on the page and each folder's first and last member. */
  const headerStamps = useMemo(
    () =>
      servedFolders && servedFolders.length > 0
        ? [...aaveEvents, ...servedFolders.flatMap((f) => [{ timestamp: f.firstAt }, { timestamp: f.lastAt }])]
        : aaveEvents,
    [aaveEvents, servedFolders],
  );

  // The card's captions read THESE, not the events above. The list is capped
  // for a long history; these sums are not, so "all time" and "incl. interest"
  // stay true.
  const lifetime = timeline?.lifetime;

  // "The sweep read every block of this Pool's life." Both conditions are
  // needed: no holes inside the span, AND the span reaching the Pool's own
  // first block. A horizon leaves the events contiguous but the history
  // starting later than the protocol, which is enough to disqualify a lifetime
  // total from the words "all time" — and a maximum from the word "peak".
  // Which store the events reached the page through — the coverage says.
  // The route serves the index when it can vouch for the whole life and
  // sweeps the chain otherwise, and the receipts' custody line and the
  // footer must name the one that actually answered.
  const captureSource = timeline?.coverage.source === "index" ? "index" : "sweep";
  const sweptClean =
    timelineState === "ready" &&
    (timeline?.coverage.gaps.length ?? 0) === 0 &&
    timeline?.coverage.fromDeployment === true;

  // The sweep as the card view consumes it: only a WHOLE sweep fills the peaks
  // and the activity meta (lib/aave-v3/chain-position-view).
  const history = useMemo<V3SweptHistory | null>(
    () => (timeline ? { timeline, whole: sweptClean } : null),
    [timeline, sweptClean],
  );

  // Every reserve the position holds now, plus every reserve its history ever
  // moved. One shot per wallet: an asset the oracle will not price stays
  // unpriced rather than driving a retry loop.
  const pricedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!data || data.chainStale) return;
    if (pricedRef.current === wallet) return;
    const view = v3ViewFromChain(data, "seamless", undefined, events);
    const wanted = new Set<string>(view.supplies.concat(view.borrows).map((r) => r.address.toLowerCase()));
    for (const a of unpricedAaveV3FlowAddresses(view, events, timeline?.lifetime)) wanted.add(a);
    if (wanted.size === 0) return;
    pricedRef.current = wallet;
    let cancelled = false;
    // Priced at the card's block, so each dollar's price and balance share it.
    fetchSeamlessPrices([...wanted], data.blockNumber)
      .then(({ prices: p, block }) => {
        if (!cancelled && Object.keys(p).length > 0) {
          setPrices(p);
          setPriceBlock(block);
        }
      })
      .catch(() => {
        // A reserve without a price today keeps its last recorded one.
      });
    return () => {
      cancelled = true;
    };
  }, [data, events, timeline, wallet]);

  // Every row in hand (no folder, nothing trimmed): the flows read the rows,
  // as on Aave V3 Base.
  const wholeRows = sweptClean && (servedFolders?.length ?? 0) === 0 && (timeline?.coverage.omitted?.count ?? 0) === 0;

  const view = useMemo(() => {
    if (!data || data.chainStale) return null;
    const base = v3ViewFromChain(data, "seamless", prices, events, history);
    const liqs = base.liquidationCount;
    const v: typeof base = {
      ...base,
      priceBlock,
      eventTotal: timeline?.totalEvents ?? null,
      countRule: (wholeRows ? seamlessCountSplit(aaveEvents, base.txCount) : null) ?? COUNT_RULE,
      ...(liqs > 0
        ? {
            countNote:
              liqs === 1
                ? "the liquidation is a row of its own, sent by the liquidator"
                : "each liquidation is a row of its own, sent by the liquidator",
          }
        : {}),
    };
    return v;
  }, [data, prices, priceBlock, events, history, timeline, wholeRows, aaveEvents]);

  // The month read (hooks/useTimelineSegment.ts): a month the preload does
  // not hold is sliced from the route's replay (`&from=&to=`), whose running
  // figures are the whole replay's. Months below a seed's cut have no day
  // counts, so the grid draws them and refuses the click; the boundary card
  // states them.
  const segmentReads = useMemo(() => replaySegmentReads(TIMELINE_ROUTE, wallet), [wallet]);
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    size: { off: "No Size ranges are offered on this timeline yet (standard 3.3).", standard: "S95" },
    events: timelineEvents,
    extraRows: allEmodeRows,
    groupedTail,
    servedRows,
    servedFolders,
    opening: null,
    lifeBelow: timeline?.belowByDay,
    eventsBelowLife: eventsBelowLife(timeline?.coverage.omitted?.count, timeline?.belowByDay),
    // The rows before the trim, so numbering runs over the whole history and
    // the count line states the real total (rails-ops decision 0019).
    olderCount: timeline?.coverage.omitted?.count ?? 0,
    historyWindow: WHOLE_HISTORY,
    isEvent: isAaveV3Event,
    readGrouped: segmentReads.readGrouped,
    readFlat: segmentReads.readFlat,
    folderPath: FOLDER_ROUTE,
    folderParams: { wallet },
    storageKey: `seamless-${wallet}`,
    protocolKey: "aave-v3",
  });

  // The CSV on a grouped page: the rows in the order the route served them,
  // each folder opened for its members. `missing` is what no answer lists —
  // a seeded wallet's rows before its seed, or rows below the row cap — and a
  // download short by any of them does not happen.
  const fetchAllHistory = useCallback(async (): Promise<WholeHistoryFetch> => {
    const all: BaseActivityEvent[] = [];
    for (const row of servedRows ?? []) {
      if (row.kind === "event") {
        all.push(row.event);
        continue;
      }
      const opened = await fetchTimelineFolderMembers({
        path: FOLDER_ROUTE,
        params: { wallet },
        folder: row.folder.responseId,
      });
      all.push(...opened.events);
    }
    return { events: all, missing: timeline?.coverage.omitted?.count ?? 0 };
  }, [servedRows, wallet, timeline]);

  // Who executed this position's events — the SAME externalActor() verdict each
  // event card renders on its spine, reduced over the whole history so the
  // Explanation can state it once.
  const externalActivity = useMemo(
    () =>
      withFolderActors(
        summariseExternalActors(
          aaveEvents.map((e) => ({
            txFrom: e.context.data.txFrom,
            poolCaller: e.context.data.poolCaller,
            wallet: e.wallet,
          })),
        ),
        servedFolders,
      ),
    [aaveEvents, servedFolders],
  );

  // The rate at the newest borrow of the one reserve owed now, for the
  // explanation's rate-move bullet; only with every row in hand, so "the last
  // borrow" is the last one.
  const lastBorrowRate = useMemo(() => {
    const owed = data?.reserves.filter((r) => r.debtBalanceRaw !== "0") ?? [];
    return wholeRows && owed.length === 1 ? aaveV3LastBorrowRate(aaveEvents, owed[0].address) : null;
  }, [data, wholeRows, aaveEvents]);

  // Stat captions (accrued interest, borrow rate). The rate rides the Pool
  // read; the interest split attributes against the sweep's WHOLE-life sums —
  // and only when the sweep read every block, because an attribution against
  // a partial history would call missed principal "interest".
  const captions = useMemo(
    () =>
      view && data
        ? computeAaveV3CardCaptions(view, undefined, data, sweptClean ? lifetime : undefined, aaveEvents, servedFolders)
        : null,
    [view, data, sweptClean, lifetime, aaveEvents, servedFolders],
  );

  // The supplies that back no borrowing, which the card states apart
  // (lib/aave-v3/collateral-split.ts).
  const notCollateral = useMemo(() => aaveV3CardNotCollateral(view, data, switches), [view, data, switches]);

  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view) return [];
    // The oracle receipt for each price, read at the card's block.
    const vocab = aaveMarketVocab("seamless", { blockNumber: priceBlock ?? undefined });
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    for (const r of [...view.supplies, ...view.borrows]) {
      const a = r.address.toLowerCase();
      if (seen.has(a)) continue;
      seen.add(a);
      const p = prices[a];
      if (typeof p === "number" && p > 0)
        out.push({ symbol: r.symbol, address: r.address, price: p, info: vocab.reservePriceProv(r.symbol) });
    }
    return out;
  }, [view, prices, priceBlock]);

  // Silence is only evidence of absence when someone actually listened: a sweep
  // that could not read the chain also comes back with no events.
  const untouched =
    data != null &&
    !data.chainStale &&
    data.totalCollateralUsd === 0 &&
    data.totalDebtUsd === 0 &&
    data.reserves.length === 0 &&
    sweptClean &&
    // On a grouped answer the list covers `eventsServed`, folder members
    // included; `events` holds only the ungrouped ones.
    (timeline?.grouped ? (timeline.eventsServed ?? 0) : events.length) === 0 &&
    // A seeded heavy wallet can draw no rows at all — its whole life sits
    // before the seed's cut and travelled as state. That is not "never
    // touched": the boundary card states the count (rails-ops decision 0019).
    (timeline?.coverage.omitted?.count ?? 0) === 0;

  // The Pool says this account holds nothing. That alone does not say which of
  // two accounts it is — one that closed, or one that was never opened — and
  // only the history separates them. Until it answers, the card must not pick:
  // given no balances and no events it reads the account as CLOSED and narrates
  // a life it cannot see, dating "its record closed on" from the Unix epoch.
  // That was a flash while the sweep ran and the client held the page; rendered
  // on the server it would be the account's permanent machine-readable record.
  const nothingOnChain = view != null && view.status !== "open";
  const historyPending = nothingOnChain && timelineState === "loading";
  const historyUnread = nothingOnChain && (timelineState === "failed" || timelineState === "unavailable");

  // The Lifetime flows panel replays the account's whole history
  // (lib/aave-v3-base/flows.ts): the page's rows where they are all of it,
  // else the flat history read once. Where the page's history is elided (a
  // heavy wallet's seed and tail, rows past the draw cut) or the flat read
  // comes back short, the server's replay of every row answers; where that
  // fails too, the read failed.
  // The write-off rule is the Aave Pool's (lib/aave-v3-base/write-off-gap.ts);
  // it is not applied here.
  const fetchFlatHistory = useCallback(async () => {
    const flat = await fetchChainTimeline<BaseTimeline>({ wallet, route: TIMELINE_ROUTE, mark: "seamless-flows" });
    const whole = flat.coverage.fromDeployment === true && flat.coverage.gaps.length === 0;
    return {
      events: flat.events.filter(isAaveV3Event),
      missing: whole ? (flat.coverage.omitted?.count ?? 0) : Math.max(1, flat.coverage.omitted?.count ?? 0),
    };
  }, [wallet]);
  // The oldest event the timeline holds or opens, for the cards' flows past
  // the route's newest events.
  const flowsNeed = useFlowsNeedFrom(tl.sortedEvents, readFolderMembers);
  const flows = useAaveV3BaseFlows({
    family: "seamless",
    wallet,
    elided: (timeline?.coverage.omitted?.count ?? 0) > 0,
    brand: "Seamless",
    writeOffFrom: null,
    pending: timelineState === "loading",
    wholeEvents: wholeRows ? aaveEvents : null,
    fetchAll: timelineState === "ready" ? fetchFlatHistory : null,
    chain: data,
    prices,
    health: SEAMLESS_HEALTH,
    pageEvents: aaveEvents,
    liveHf: view?.status === "open" ? (view.healthFactor ?? null) : null,
    emode: switches?.emode ?? null,
    needFrom: flowsNeed.needFrom,
  });

  // The export shapes: the card's ⋮, or the wallet row's Tools on the event route.
  // The configurator log the markdown export's "Protocol changes" section reads.
  const configLog = useExportConfigLog("seamless");
  const exports = view
    ? aaveV3Exports({
        configLog,
        wallet,
        protocolName: "Seamless",
        marketName: "Base",
        source: captureSource,
        view,
        chain: data,
        captions,
        events: aaveEvents,
        history: markdownHistoryScope(undefined, aaveEvents, servedFolders),
        scopeNote: exportScopeNote(undefined, aaveEvents, "this wallet's whole history", servedFolders),
        fetchAllEvents: servedFolders && servedFolders.length > 0 ? fetchAllHistory : undefined,
        csvFilename: `seamless-${wallet.slice(0, 10)}-activity.csv`,
      })
    : null;

  return (
    <CaptureSourceProvider value={captureSource}>
      <V3PoolProvider pool={POOL_IDENTITY}>
        <FlowFocusContext.Provider value={flows.focus}>
          <div className="py-8 space-y-6">
            <DetailTopRow
              closing={{ off: "No prices are read at the closing row's block yet (standard 3.8).", standard: "S68" }}
              session="seamless"
              wallet={wallet}
              owner={{ wallet, chain: BASE_CHAIN_ID }}
              assets={stripAssets}
              closed={view != null && view.status !== "open"}
              // The card's ⋮ carries the menu; an event page draws no Tools.
              tools={false}
            />

            {loading ? (
              <DetailBodySkeleton />
            ) : error ? (
              <div className="py-12 text-center text-rb-500">
                <p className="mb-1">Couldn&apos;t read this position.</p>
                <p className="text-sm">{error}</p>
              </div>
            ) : historyPending ? (
              <SweepInFlight>
                Reading this wallet&rsquo;s whole history from the Pool&rsquo;s logs. The sweep runs from the
                Pool&rsquo;s first block, so it takes a moment.
              </SweepInFlight>
            ) : historyUnread ? (
              <div className="py-12 text-center text-rb-500">
                <p className="mb-1">Nothing is supplied or borrowed on this Pool.</p>
                <p className="text-sm">
                  Whether this wallet ever held a position is a question only its history answers, and that read failed.
                  Reload to try again.
                </p>
              </div>
            ) : untouched ? (
              <div className="py-12 text-center text-rb-500">
                <p className="mb-1">This wallet has never touched Seamless.</p>
                <p className="text-sm">
                  No supplied assets, no debt, and no events on the Pool between its first block and now, and because
                  the market has been closed to new positions since April 2025, nothing can start here.
                </p>
              </div>
            ) : (
              <>
                {!pinnedRoute && view && data && (
                  <AaveV3PositionCard
                    v={view}
                    receipts
                    deployment={SEAMLESS_LIVE_CARD_DEPLOYMENT}
                    captions={captions ?? undefined}
                    // The Pool read's room to borrow and eMode go in the panel,
                    // inside the card's receipts scope.
                    chain={data}
                    exports={exports}
                    notCollateral={notCollateral}
                    // A closed card's peak value per side reads the panel's timeline.
                    flows={{
                      read: timelineState === "failed" || timelineState === "unavailable" ? "failed" : flows.read,
                      timeline: flows.timeline,
                    }}
                    // The Explanation: the L1 prose about the face figures, then
                    // what is particular to THIS Pool — eMode, a supply that
                    // backs nothing (pre-3.2 accounting here), and the freeze.
                    explanation={
                      view.status !== "open" ? (
                        <AaveV3ClosedPositionExplanation v={view} events={aaveEvents} folders={servedFolders} />
                      ) : (
                        <AaveV3PositionExplanation
                          chain={data}
                          captions={captions}
                          view={view}
                          externalActivity={externalActivity}
                          lastBorrowRate={lastBorrowRate}
                          liquidationRules={SEAMLESS_RULES}
                        />
                      )
                    }
                  />
                )}

                {/* Lifetime flows: the bars and the line over the account's
              replay (lib/aave-v3-base/flows.ts), in place of the tower
              (TO-DO-ui-jobs 206). */}
                {!pinnedRoute && view && (
                  <LifetimeFlowsPanel
                    againstHolding={{
                      off: "No against-holding line is stated for this position yet (standard 3.7).",
                      standard: "S86",
                    }}
                    scrubber={flows.timeline ? <LifetimeFlowsScrubber timeline={flows.timeline} /> : null}
                    read={timelineState === "failed" || timelineState === "unavailable" ? "failed" : flows.read}
                    building={flows.building}
                    explanation={
                      <div className="space-y-2 text-sm text-rb-500">
                        <AaveV3BaseFlowsNote facts={flows.facts} brand="Seamless" pool="the Seamless Pool" />
                      </div>
                    }
                    learnMore={aaveV3BaseFlowsContent("Seamless")}
                  />
                )}

                {timelineState === "ready" && timeline ? (
                  <>
                    {!pinnedRoute && <TimelineFillWell fill={timeline.coverage.fill} />}
                    <ChainTruthTimeline
                      liveWindow={{ off: "No owner-side live window.", standard: "S106" }}
                      loadOlder={{
                        off: "No read of the events past the cut is offered here yet (standard 3.5).",
                        standard: "S109",
                      }}
                      spineKey={{
                        off: "No phone spine key words are written for this timeline yet (standard 3.4).",
                        standard: "S114",
                      }}
                      // Matches `AaveV3CtEventCard`'s own
                      // `persistKey={`aave-v3:${event.id}`}` — lets pinned mode
                      // (the per-event share route) force a landed card's detail
                      // panel open on its first mount.
                      persistKeyPrefix="aave-v3"
                      eventPage={(slot) =>
                        aaveV3Explorer.eventPage({
                          ...slot,
                          market: "Seamless",
                          wallet,
                          deployment: "seamless",
                          siblings: neighbours.get(slot.event.id)?.siblings,
                        })
                      }
                      closed={view?.status !== "open"}
                      tl={tl}
                      // Both grouping paths: the specs group a flat answer in the
                      // browser, the register draws the folders the route served.
                      runs={AAVE_V3_TIMELINE_RUNS}
                      folderRegister={AAVE_V3_FOLDER_REGISTER}
                      readFolderMembers={flowsNeed.readFolderMembers}
                      segments={segments}
                      displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
                      toolbarLeading={
                        <TimelineActivityHeader
                          events={headerStamps}
                          closed={view?.status !== "open"}
                          firstAt={timeline.coverage.firstEventAt}
                        />
                      }
                      emptyLabel={
                        sweptClean
                          ? "This wallet has no Seamless activity."
                          : "No events to show: the sweep could not read this wallet's history."
                      }
                      footer={<TimelineCoverageFooter coverage={timeline.coverage} sourceLabel={SOURCE_LABEL} />}
                      // On a grouped answer the list covers `eventsServed`; a month
                      // read holds no card, the grid holding the other months.
                      boundary={
                        tl.historyWindow.state === "span"
                          ? null
                          : boundaryFromChainCoverage(
                              timeline.coverage,
                              servedRows ? (timeline.eventsServed ?? timeline.events.length) : timeline.events.length,
                            )
                      }
                      renderCard={(event, meta) =>
                        isAaveV3Event(event) && event.context.data.emodeSwitch ? (
                          <AaveFamilyEmodeSwitchCard
                            event={event}
                            sw={event.context.data.emodeSwitch}
                            pool={POOL_IDENTITY}
                            persistPrefix="aave-v3"
                            hfFormat={hfLabelV3}
                            eventNumber={meta.eventNumber}
                            isLast={meta.isLast}
                            market={sharedBlocks.has(event.blockNumber) ? undefined : "seamless"}
                          />
                        ) : isAaveV3Event(event) ? (
                          <AaveV3CtEventCard
                            event={event}
                            eventNumber={meta.eventNumber}
                            isLast={meta.isLast}
                            market={sharedBlocks.has(event.blockNumber) ? undefined : "seamless"}
                            siblings={neighbours.get(event.id)?.siblings}
                            previous={neighbours.get(event.id)?.previous}
                          />
                        ) : null
                      }
                    />
                  </>
                ) : timelineState === "loading" ? (
                  <SweepInFlight>
                    Reading this wallet&rsquo;s whole history from the Pool&rsquo;s logs. The sweep runs from the
                    Pool&rsquo;s first block, so it takes a moment.
                  </SweepInFlight>
                ) : (
                  <p className="py-6 text-center text-sm text-rb-500">
                    {timelineState === "unavailable"
                      ? "The history endpoint isn't answering, so the timeline and the lifetime economics are unavailable. The position above is read live from the Pool and is unaffected."
                      : "The history sweep failed. Reload to try again. The position above is read live from the Pool and is unaffected."}
                  </p>
                )}
              </>
            )}

            <ProvInspectorLayer />
          </div>
        </FlowFocusContext.Provider>
      </V3PoolProvider>
    </CaptureSourceProvider>
  );
}

"use client";

// SparkLend position detail — reference depth, chain-state-first. Every value
// below is chain-direct or chain-derived: position state +
// timeline replayed from the captured SparkLend events, and the risk surfaces
// (health factor, runway, LTV, reserve rates, the position narration) read live
// from the Pool via /api/chain/spark/position (getUserAccountData /
// getReserveData — the protocol's own oracle-priced account math).
//
// The chain read rides its own effect + state so the first paint (overview,
// strip and timeline from the index) never waits on RPC round-trips; the risk surfaces
// stream in when the read lands, and a chainStale response simply leaves them
// unrendered (the index-derived surfaces are already on screen).
//
// This is the page's CLIENT HALF. Everything interactive lives here — the
// timeline filters, the stored UI state, the export menu, the live Pool read —
// while the page above it is a server component that has already fetched the
// tail. Being a client component does not mean rendering on the client: React
// renders this whole subtree to HTML on the server too. What made this page
// blank to a non-JS reader was not the "use client" line, it was fetching the
// data in an effect. Seeded or not, the mount path still works: on an SSR miss
// `initialPosition` is null and this component fetches the tail itself.

import { RailRouteFilterNotice, useRailRouteFilter } from "@/components/shared/rail-map/route-filter";
import type { AaveBoxFilter } from "@/lib/aave-v3/rail-map-page";
import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import type { AaveLaneInterest } from "@/lib/aave-v3/lane-interest";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { useParams } from "next/navigation";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isSparkEvent } from "@/lib/shared/types/event-shape";
import type { SparkPositionSummary } from "@/lib/sources/api/spark-positions";
import { fetchSparkPositions } from "@/lib/api/fetch-spark-positions";
import { fetchSparkTimeline } from "@/lib/api/fetch-spark-timeline";
import { useLivePosition } from "@/hooks/useLivePosition";
import { useLevelsAsked, usePriceLevels } from "@/hooks/usePriceLevels";
import { levelsRead } from "@/lib/shared/health-read-gate";
import { useOpeningBalance } from "@/hooks/useOpeningBalance";
import { usePositionTail } from "@/hooks/usePositionTail";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  type TimelineOpeningBalance,
} from "@/lib/shared/timeline-opening-balance";
import {
  fetchSparkPosition,
  fetchSparkOraclePrices,
  type SparkPositionChainResponse,
} from "@/lib/api/fetch-spark-position";
import { IndexNotice } from "@/components/shared/index-notice";
import { fetchSparkGroupedTimeline, type SparkGroupedTimelineResult } from "@/lib/api/fetch-spark-timeline";
import { interleaveRowPlan } from "@/lib/shared/timeline-folder";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { useAskedRead } from "@/hooks/useAskedRead";
import { groupedOf, usePlacedTimeline } from "@/hooks/usePlacedTimeline";
import { placeAnswerOf, type TimelinePlaceResult } from "@/lib/api/fetch-timeline-place";
import { inChainOrder } from "@/lib/shared/event-order";
import { heldEvents, wholeDayEvents } from "@/lib/shared/timeline-place";
import type { SinceZeroLane } from "@/lib/shared/interest-since-zero";
import { EmodeReadLine } from "@/components/protocol/aave-v3/emode-read-line";
import { TryAgain } from "@/components/shared/try-again";
import { neverCollateral, notCollateralReserves } from "@/lib/aave-v3/collateral-split";
import {
  emodeSwitchEvents,
  isEmodeEventId,
  fetchAccountSwitches,
  switchesInWindow,
  withEmodeRows,
  withEmodeServedRows,
  type AaveFamilyAccountSwitches,
} from "@/lib/aave-v3/account-switches";
import { sparkLives } from "@/lib/spark/lives";
import { sparkEndedByTransfer } from "@/lib/spark/ending";
import { accountOpenedAt } from "@/lib/aave-family/account-lives";
import {
  aaveFamilyLastLife,
  lastLifeLiquidated,
  lastLifeView,
  liquidationDates,
  statesChainBalances,
} from "@/lib/aave-family/last-life";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { readChainHead } from "@/hooks/useChainHead";
import { aaveV3Neighbours, placedNeighbours } from "@/lib/aave-v3/event-neighbours";
import { blocksSharedByTransactions } from "@/lib/aave-v3/position-state";
import type { SparkTimelineEvent } from "@/lib/spark/liquidation-fee";
import { viewFromSummary, type SparkPositionView } from "@/components/protocol/spark/spark-position-card";
import { SparkPositionPage } from "@/components/protocol/spark/position-page";
import { SparkFirstView } from "@/components/protocol/spark/spark-first-view";
import { SparkAccountNotice } from "@/components/protocol/spark/spark-account-notice";
import { AaveFamilyHeadingMenuRows } from "@/components/protocol/aave-family/aave-family-first-view";
import { DetailMenu } from "@/components/shared/position-card";
import { usePageFixture } from "@/components/shared/page-fixture";
import type { FolderMembersReader } from "@/lib/shared/folder-members";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { sparkExports } from "@/components/protocol/spark/spark-export-menu";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { sparkFlowSeriesTimeline, sparkFocusEvents } from "@/lib/spark/flows-timeline";
import { useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { useAaveFamilyHealth, useExportConfigLog } from "@/hooks/useAaveFamilyHealth";
import type { AaveHealthSource } from "@/lib/aave-v3/flows-health";
import { lifetimeFromSeries } from "@/lib/aave-v3/flows-timeline";
import { fetchFlowSeries, type FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import {
  computeSparkEconomics,
  computeSparkCardCaptions,
  unpricedSparkFlowAddresses,
  sparkLifetimeWithOpening,
} from "@/lib/spark/economics";
import { sparkViewWithLiveRead } from "@/lib/spark/chain-position-view";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { sparkTrail } from "@/components/protocol/spark/spark-trail";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { aaveMarketVocab } from "@/lib/shared/aave-market-provenance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import {
  aaveFamilyHoldings,
  aaveFamilyRateRequests,
  aaveFamilyRateStepNotesFor,
  liveAaveFamilyRateStepNotes,
  stableRateReserves,
  aaveFamilyNoteRows,
  type AaveFamilyEarlier,
  type AaveFamilyNoteRows,
  type AaveFamilyNoteOptions,
} from "@/lib/aave-v3/market-notes";
import { loadAaveFamilyReserveRates, type ReserveRateLookup } from "@/lib/api/fetch-aave-family-reserve-rates";
import { SPARK_ADDRESSES } from "@/lib/spark/asset-catalog";
import type { MarketNote } from "@/lib/shared/market-note";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes through SparkPositionPage and SparkFirstView, which hold the receipts scopes";

interface SparkPositionDetailProps {
  wallet: string;
  /** The server read's tail. `initialPosition` null on an SSR miss — this
   *  component then fetches. A wallet the index has never seen is NOT a miss:
   *  it seeds with a null position and an empty history, which is the answer. */
  initialPosition: SparkPositionSummary | null;
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when `?folders=1` asked for one — its row plan
   *  is what puts the folders back between the ungrouped events, and its
   *  folders carry the arithmetic the page's whole-history reductions read.
   *  Null on an ordinary load, where `initialEvents` IS the history. */
  initialGrouped: SparkGroupedTimelineResult | null;
  /** The newest rows, where the backend reads the history by place: the list
   *  then grows from them (hooks/usePlacedTimeline.ts). On an event's page, the
   *  rows round an event the newest rows do not hold. */
  initialPlace?: TimelinePlaceResult | null;
  /** Those rows are the whole history; null where the backend did not say. */
  whole?: boolean | null;
  /** What the account held before them, and what each balance has moved since
   *  it last started from zero; null where the backend did not say. */
  earlier?: AaveFamilyEarlier | null;
  sinceZero?: SinceZeroLane[] | null;
  /** The history is too long for the backend to read by place. */
  tooLong?: boolean;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** Per lane: the net its events moved beside the chain balance (decision
   *  0033), from the server read; null on an SSR miss or an older api. */
  initialLaneInterest?: AaveLaneInterest[] | null;
  /** A one map line's filter (`?box=<selection>&by=<address>`, ui-jobs
   *  998), resolved on the server; null where the query names none. */
  boxFilter?: AaveBoxFilter | null;
  /** The query names a line's filter, whether or not it resolved: the
   *  server's test for reading the flat history. */
  boxAsked?: boolean;
  /** A page fixture's live Pool read (`?fixture=`), in place of the client's;
   *  absent, the page reads the Pool. */
  fixtureChain?: SparkPositionChainResponse | null;
  /** The same fixture's day rows. */
  fixtureFlows?: FlowSeries;
}

/** How long the card waits on the live Pool read before saying it was not read. */
const HF_READ_WAIT_MS = 30_000;

/** The reserve rates at some rows' touches, with the rows they were read for:
 *  the notes stand while those of other rows are read. */
function useNoteRates(rows: AaveFamilyNoteRows | null, fixture: boolean) {
  const [rated, setRated] = useState<{ of: AaveFamilyNoteRows; rates: ReserveRateLookup } | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const requests = rows
      ? aaveFamilyRateRequests(
          aaveFamilyHoldings(rows.events, rows.earlier),
          stableRateReserves(rows.events, rows.earlier),
        )
      : [];
    if (fixture || !rows || requests.length === 0) {
      setPending(false);
      return;
    }
    setPending(true);
    const ac = new AbortController();
    // Fail-open: a null answer leaves the timeline exactly as it was before
    // notes existed — the rates are an addition to the page, never a gate.
    void loadAaveFamilyReserveRates({ route: "/api/spark/reserve-rates", requests, signal: ac.signal }).then(
      (rates) => {
        if (ac.signal.aborted) return;
        if (rates) setRated({ of: rows, rates });
        setPending(false);
      },
    );
    return () => ac.abort();
  }, [rows, fixture]);
  return { rated, pending };
}

/** The health view names SparkLend's oracle and Pool. */
const SPARK_HEALTH_SOURCE: AaveHealthSource = {
  oracle: "the SparkLend oracle",
  pool: "the SparkLend Pool",
  chain: MAINNET_CHAIN_ID,
};

export default function SparkPositionDetail({
  wallet,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  initialPlace = null,
  whole = null,
  earlier = null,
  sinceZero = null,
  tooLong = false,
  initialPositionsFailed = false,
  initialLaneInterest,
  boxFilter = null,
  boxAsked = false,
  fixtureChain,
  fixtureFlows,
}: SparkPositionDetailProps) {
  // The event route draws the sub-nav and the event's card in page mode with
  // the shared column; the overview and the strip stay off it.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const [view, setView] = useState<SparkPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  // A fixture page reads nothing live (components/shared/page-fixture.tsx).
  const fixture = usePageFixture() != null;
  // The live Pool read (HF / LTV / rates) — off the critical path; a failure
  // returns chainStale and the risk surfaces stay unrendered.
  const { chain, settled: chainSettled } = useLivePosition<SparkPositionChainResponse>({
    position: wallet || null,
    fixture: fixtureChain,
    read: () => fetchSparkPosition({ wallet }),
  });
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  // What the page states of the whole history reads the rows it opened on; the
  // list alone grows.
  const [opened] = useState(() => (initialPlace && !onEventPage ? groupedOf(initialPlace) : null));
  /** The events the opening rows came with, those below the opening balance's
   *  cut among them; the block they begin at; and whether older ones were left
   *  out. */
  const [{ seedEvents, seedStart, openedShort }] = useState(() => {
    const seed = initialPlace && placeAnswerOf(initialPlace);
    const first = seed?.rows[0];
    return {
      seedEvents: (initialPlace?.events ?? []).filter(isSparkEvent),
      seedStart: first ? (first.kind === "event" ? first.event.blockNumber : first.folder.firstBlock) : 0,
      openedShort: !!seed && heldEvents(seed) < seed.totalEvents,
    };
  });
  const seedIds = useMemo(() => new Set(seedEvents.map((e) => e.id)), [seedEvents]);
  // The account's e-mode changes and the reserves it ever turned on as
  // collateral, from the Pool's logs (the index serves neither). Each e-mode
  // change is a timeline row; nothing else on the page counts it.
  const [switches, setSwitches] = useState<AaveFamilyAccountSwitches | null>(null);
  const [switchesRead, setSwitchesRead] = useState<"reading" | "failed" | "done">("reading");
  const [switchesTry, setSwitchesTry] = useState(0);
  // The wallet whose read failed: it has a line over the list from then on.
  const [switchesMissed, setSwitchesMissed] = useState<string | null>(null);
  const beforeRows = useRef<(() => void) | null>(null);
  const retrySwitches = useCallback(() => {
    setSwitchesRead("reading");
    setSwitchesTry((n) => n + 1);
  }, []);
  useEffect(() => {
    const ac = new AbortController();
    setSwitches(null);
    setSwitchesRead(fixture ? "done" : "reading");
    if (fixture) return;
    fetchAccountSwitches("/api/chain/spark/account-switches", wallet, ac.signal)
      .then((got) => {
        if (ac.signal.aborted) return;
        // The rows go in round the one being read.
        if (got.emode.length > 0) beforeRows.current?.();
        setSwitches(got);
        setSwitchesRead("done");
      })
      // The rows and the card read as they did without it; the line over the
      // list says so, and so does a link to an e-mode change.
      .catch(() => {
        if (ac.signal.aborted) return;
        setSwitchesRead("failed");
        setSwitchesMissed(wallet);
      });
    return () => ac.abort();
  }, [wallet, fixture, switchesTry]);
  // Every change of the life, for a month read or a list read by place to
  // draw among its rows.
  const allEmodeRows = useMemo(
    () => (switches ? emodeSwitchEvents(wallet, switches.emode, "spark", MAINNET_CHAIN_ID) : []),
    [switches, wallet],
  );
  const extra = useMemo(
    () => ({
      events: allEmodeRows,
      among: withEmodeServedRows<BaseActivityEvent>,
      word: "e-mode change",
      owns: isEmodeEventId,
      read: switchesRead,
      retry: retrySwitches,
    }),
    [allEmodeRows, switchesRead, retrySwitches],
  );
  const list = usePlacedTimeline({
    seed: initialPlace,
    path: "/api/spark/timeline/place",
    params: { wallet },
    extra,
  });
  useEffect(() => {
    beforeRows.current = () => list?.placed.beforeRows.current?.();
  });
  const { events, cutoffBlock, laneInterest, groupedTail, loading, positionsLeg, tailFailed, retryTail } =
    usePositionTail({
      name: "spark",
      position: wallet || null,
      seeded: {
        events: opened?.events ?? initialEvents,
        cutoffBlock: initialCutoffBlock,
        grouped: opened && initialPlace ? { ...initialPlace, ...opened, wallet } : initialGrouped,
        laneInterest: initialLaneInterest,
        positionsFailed: initialPositionsFailed,
      },
      positions: () => fetchSparkPositions({ wallet, limit: 1 }),
      onPositions: (got) => setView(got.data[0] ? viewFromSummary(got.data[0]) : null),
      flat: () => fetchSparkTimeline(wallet, { recent: TIMELINE_WINDOW_ROWS }),
      // One map line's filter reads the events, as the server's half does.
      grouped: boxAsked ? null : () => fetchSparkGroupedTimeline(wallet),
    });

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: initialOpening,
    path: "/api/spark/timeline/summary",
    params: { wallet },
  });

  // Memoized: this feeds effect dependency arrays (the oracle-price merge
  // below) — a fresh array identity every render would cancel the in-flight
  // fetch whenever anything else (e.g. the chain read) re-rendered the page.
  const sparkEvents = useMemo(() => events.filter(isSparkEvent), [events]);
  // The e-mode rows the timeline draws among the served ones: those inside the
  // loaded window (on a grouped answer, from its oldest row on).
  const emodeRows = useMemo(() => {
    if (!switches) return [];
    let floor = cutoffBlock;
    if (groupedTail && floor != null) {
      const blocks = [
        ...sparkEvents.map((e) => e.blockNumber),
        ...groupedTail.rowPlan.flatMap((r) => (r.kind === "folder" ? [r.folder.firstBlock] : [])),
      ];
      if (blocks.length > 0) floor = Math.min(...blocks);
    }
    return emodeSwitchEvents(wallet, switchesInWindow(switches.emode, floor), "spark", MAINNET_CHAIN_ID);
  }, [switches, groupedTail, sparkEvents, wallet, cutoffBlock]);
  const timelineEvents = useMemo(() => withEmodeRows(sparkEvents, emodeRows), [sparkEvents, emodeRows]);
  // Each row's same-transaction rows (a liquidation and its fee transfer) and
  // the previous transaction, for the account read at blocks N−1 and N; a
  // block holding two of the owner's transactions gets no read (it would mix
  // them), as on Aave V3 Base.
  const known = list?.known;
  const drawn = useMemo(
    () => (known ? withEmodeRows(known.filter(isSparkEvent), allEmodeRows) : timelineEvents),
    [known, allEmodeRows, timelineEvents],
  );
  // Folder members the page has read, by folder, with their numbers where the
  // list is read by place.
  const [memberEvents, setMemberEvents] = useState<
    Record<string, { events: BaseActivityEvent[]; ordinals?: number[] }>
  >({});
  const numbers = list?.placed.numbers;
  const extras = list?.placed.extras;
  const neighbours = useMemo(() => {
    const seen = new Set(drawn.map((e) => e.id));
    const pages = Object.values(memberEvents);
    const members = pages.flatMap((p) => p.events).filter((e) => !seen.has(e.id));
    const all = [...drawn, ...members].filter(isSparkEvent) as SparkTimelineEvent[];
    if (!numbers) return aaveV3Neighbours(all);
    const inGroups = pages.flatMap((p) => (p.ordinals ?? []).map((n, i) => [p.events[i]?.id, n] as const));
    // An added row carries the older row's number.
    const counted = [...numbers].filter(([id]) => !extras?.has(id));
    return placedNeighbours(all, new Map([...inGroups, ...counted]));
  }, [drawn, memberEvents, numbers, extras]);
  const readBefore = (number: number) => {
    const missing = list?.unread.some((g) => g.lo <= number - 1 && number - 1 <= g.hi);
    if (!missing) return "group";
    return list!.placed.tooLong ? "tooLong" : () => list!.placed.readBefore(number);
  };
  const sharedBlocks = useMemo(() => blocksSharedByTransactions(drawn), [drawn]);

  // The served list as ROWS. `sparkEvents` holds the grouped answer's own
  // events when one is in hand — the read above put them there — so the plan
  // and the events it interleaves always come from the same answer, and two
  // partitions can never meet on one page.
  const servedRows = useMemo(
    () =>
      groupedTail ? withEmodeServedRows(interleaveRowPlan(groupedTail.rowPlan, sparkEvents), emodeRows) : undefined,
    [groupedTail, sparkEvents, emodeRows],
  );
  /** The folders the index served, whole and UNFILTERED — the third contributor
   *  to the page's partition, and what every whole-history reduction below adds
   *  to `opening + events`. The page's type/asset filters narrow what is DRAWN,
   *  not what the position did, so they have no business here. (The activity
   *  map is the one reduction that follows the filters, and it gets its own
   *  `tl.folderDays` for exactly that reason.) */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  // The figures that need each event read the newest 2,500, as the grouped
  // answer holds them. A page opened on fewer reads that answer when one of
  // them is asked for, and states none of them from its opening rows.
  const partial = opened != null && list != null && !(whole ?? !openedShort);
  const history = useAskedRead(() => fetchSparkGroupedTimeline(wallet));
  const { got: later, ask: askHistory } = history;
  const told = useMemo(() => {
    if (!partial) return { events: sparkEvents, folders: servedFolders, cutoffBlock };
    if (!later) return null;
    return {
      events: later.events.filter(isSparkEvent),
      folders: later.rowPlan.flatMap((r) => (r.kind === "folder" ? [r.folder] : [])),
      cutoffBlock: later.cutoffBlock,
    };
  }, [partial, later, sparkEvents, servedFolders, cutoffBlock]);
  // A card's running totals are the day row before its day and that day's own
  // events (lib/shared/flow-focus.ts `eventCum`), so a day the list holds whole
  // states them without the history.
  const counted = useMemo(() => {
    if (!partial || !list) return told?.events ?? sparkEvents;
    const days = wholeDayEvents(list.known.filter(isSparkEvent), list.unread);
    const have = new Set(told?.events.map((e) => e.id));
    return inChainOrder([...(told?.events ?? []), ...days.filter((e) => !have.has(e.id))]);
  }, [partial, list, told, sparkEvents]);
  const countedIds = useMemo(() => new Set(counted.map((e) => e.id)), [counted]);
  // Each liquidation's date, loaded or inside a served folder, else the newest
  // by the index: the last is a liquidated card's Outcome date. Read from the
  // opening rows, so the words never change when more are read.
  const lastLiquidationAt = view?.lastLiquidationAt;
  const liquidations = useMemo(() => {
    const dates = liquidationDates(sparkEvents, servedFolders);
    return dates.length === 0 && lastLiquidationAt ? [{ at: lastLiquidationAt }] : dates;
  }, [sparkEvents, servedFolders, lastLiquidationAt]);
  // Asked for by the page where the answer did not say what stood before the
  // opening rows: their notes wait for it. More rows alone ask for nothing; an
  // opened card does (position-page.tsx `AfterHistory`).
  const wanted = partial && (!earlier || !sinceZero);
  useEffect(() => {
    if (wanted) askHistory();
  }, [wanted, askHistory]);
  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the window
  // under a whole-history filename. The same narrowing the page applies to its
  // own events applies here, so the spreadsheet and the timeline agree.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchSparkTimeline(wallet);
    const served = res.events ?? [];
    // The index's own row ceiling, passed through rather than absorbed: a
    // download that is short must not happen at all.
    return {
      events: served.filter(isSparkEvent),
      missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
    };
  }, [wallet]);

  // Price the exited reserves. The listing row's priceByAddress covers only the
  // reserves the account still holds, so lifetime-flow lines on exited reserves
  // arrive unpriced and the tower's strict per-total guard degrades the whole
  // ECONOMICS panel to the gated token list. Once the events land, read the
  // missing IAaveOracle prices (one batched multicall) and merge. One shot per
  // position — an asset the oracle can't price stays unpriced (the guard holds)
  // without retry loops; a failed fetch just leaves the panel gated.
  //
  // ⚠️ On a windowed page every lifetime surface must read the MERGED history,
  // not the window's. `lifetimeEvents` is undefined until the opening balance is
  // known, and every reducer below treats an absent event list as "no lifetime
  // layer" rather than as an empty one — so the surfaces state nothing while
  // they cannot state the whole, which is the only correct answer between the
  // two requests.
  const lifetimeKnown = lifetimeFiguresKnown(historyWindow);
  const lifetimeEvents = lifetimeKnown ? sparkEvents : undefined;
  // Lifetime flows over time (rails-ops reference/lifetime-flows-scrubber.md):
  // the date scrubber. Its day rows and daily prices come from the index for
  // the whole history, so a windowed or folder-served page draws it too. A
  // failed read says so in the panel.
  const [flowSeriesFailed, setFlowSeriesFailed] = useState(false);
  const [flowSeries, setFlowSeries] = useState<FlowSeries | null>(fixtureFlows ?? null);
  useEffect(() => {
    if (fixture) return;
    const ctl = new AbortController();
    setFlowSeries(null);
    setFlowSeriesFailed(false);
    fetchFlowSeries("/api/spark/flows", { wallet }, ctl.signal)
      .then(setFlowSeries)
      .catch((err) => {
        if (ctl.signal.aborted) return;
        console.warn("Lifetime flows series not read:", err);
        setFlowSeriesFailed(true);
      });
    return () => ctl.abort();
  }, [wallet, fixture]);
  // The ledger's flows: the route's whole-history sums once they land, which
  // count folder members and rows before a window's cut as the bars do; until
  // then the page's rows with the opening balance and the folders' sums.
  const pageLifetime = useMemo(
    () => sparkLifetimeWithOpening(sparkEvents, opening, servedFolders),
    [sparkEvents, opening, servedFolders],
  );
  const precomputedLifetime = useMemo(
    () => (flowSeries ? lifetimeFromSeries(flowSeries) : undefined) ?? pageLifetime,
    [flowSeries, pageLifetime],
  );

  const pricedFlowsRef = useRef<string | null>(null);
  useEffect(() => {
    if (fixture || !view || view.status !== "open" || sparkEvents.length === 0) return;
    // Seeded from the merged lifetime, so a reserve the position only ever
    // touched below the cut still gets its oracle price — otherwise the tower's
    // strict per-total guard would gate the whole ECONOMICS panel on a wallet
    // whose oldest reserves are all in the opening balance.
    const missing = unpricedSparkFlowAddresses(view, sparkEvents, precomputedLifetime);
    if (missing.length === 0) return;
    // One read per set of reserves: the route's lifetime can name reserves the
    // page's rows did not.
    const key = `${wallet}:${missing.join(",")}`;
    if (pricedFlowsRef.current === key) return;
    pricedFlowsRef.current = key;
    // Not cancelled when the lifetime changes under it (the route's answer
    // landing): the prices still belong to this wallet's view.
    fetchSparkOraclePrices(missing)
      .then((prices) => {
        if (Object.keys(prices).length === 0) return;
        setView((v) =>
          v && v.wallet.toLowerCase() === wallet.toLowerCase()
            ? {
                ...v,
                priceByAddress: { ...prices, ...(v.priceByAddress ?? {}) },
                // Each merged price keeps its read's block (ui-jobs 743).
                priceBlockByAddress: {
                  ...Object.fromEntries(
                    Object.keys(prices)
                      .filter((a) => v.priceByAddress?.[a] == null)
                      .map((a) => [a.toLowerCase(), null]),
                  ),
                  ...(v.priceBlockByAddress ?? {}),
                },
              }
            : v,
        );
      })
      .catch(() => {
        // The tower simply stays on the gated token list.
      });
  }, [view, sparkEvents, wallet, precomputedLifetime, fixture]);

  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  //
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: a month the loaded
  // rows do not hold is read from the index as its segment
  // (hooks/useTimelineSegment.ts, shared with the Aave V3 page). The preload
  // stays the page's whole-history record; the timeline alone swaps.
  // The Lifetime flows panel filters this timeline, and each card states the
  // lifetime sum as of its event (components/shared/flow-focus-context.tsx).
  const focusEvents = useMemo(() => sparkFocusEvents(counted, view?.priceByAddress), [counted, view?.priceByAddress]);
  const focusRoot = useFlowFocusRoot(focusEvents);
  // A one map line's filter (ui-jobs 998): the other rows hide after
  // numbering, as on Liquity V2's Trove page.
  const lineFilter = useRailRouteFilter(timelineEvents, boxFilter?.txs, ["box", "by", "fixture"]);
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    hideIds: lineFilter.hideIds,
    onClearHideIds: lineFilter.clear,
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: timelineEvents,
    extraRows: allEmodeRows,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isSparkEvent,
    list,
    readGrouped: (span, signal) => fetchSparkGroupedTimeline(wallet, { span, signal }),
    readFlat: (span) => fetchSparkTimeline(wallet, { span }),
    folderPath: "/api/spark/timeline/folder",
    folderParams: list ? { wallet, life: "1" } : { wallet },
    storageKey: `spark-${wallet}`,
    protocolKey: "spark",
  });
  const readMembers = useCallback<FolderMembersReader>(
    async (ask) => {
      const res = await readFolderMembers(ask);
      const { folder } = res;
      if (folder)
        setMemberEvents((m) => ({
          ...m,
          [folder.responseId]: { events: res.events, ordinals: res.pages?.ordinals },
        }));
      return res;
    },
    [readFolderMembers],
  );

  // ── Market notes: the reserve's own rate across this position's own
  //    stretches ───────────────────────────────────────────────────────────
  // The Aave V3 twin of this block, sharing its selector
  // (lib/aave-v3/market-notes.ts): SparkLend is an Aave V3 fork indexed into
  // the same reserve-rate table, so one note per (reserve, side) is read the
  // same way here. Only the route, the Pool the receipts name and the market's
  // own name differ — SparkLend has a single Pool and no market axis. The
  // notes are computed over the rows this page serves and what the account held
  // before them; without that, the history is read first. The history adds the
  // notes of the rows older than the opening ones.
  const split = useMemo(
    () => (partial ? aaveFamilyNoteRows(seedEvents, seedStart, earlier, later && told ? told.events : null) : null),
    [partial, earlier, seedEvents, seedStart, later, told],
  );
  // The opening rows' part is one object for as long as its rows are the same:
  // a new one would read their rates again when the history lands.
  const newestEvents = split ? split.newest?.events : sparkEvents;
  const newest = useMemo(() => (newestEvents ? { events: newestEvents, earlier } : null), [newestEvents, earlier]);
  const older = split?.older ?? null;
  const { rated, pending: ratesPending } = useNoteRates(newest, fixture);
  const { rated: ratedOlder } = useNoteRates(older, fixture);
  const [head, setHead] = useState<{ blockNumber: number; blockTimestamp: number } | null>(null);

  // The head's own timestamp, so a live note can state how long the stretch
  // has run rather than leaving its elapsed cell blank. The overlay states the
  // block it read at but not that block's time.
  useEffect(() => {
    if (fixture) return;
    let cancelled = false;
    // Shared with the recency stamp's read (hooks/useChainHead.ts); a failed
    // read leaves the elapsed cell out.
    readChainHead(MAINNET_CHAIN_ID).then((d) => {
      if (!cancelled && d?.blockTimestamp) setHead(d);
    });
    return () => {
      cancelled = true;
    };
  }, [fixture]);

  const noteOptions = useMemo<AaveFamilyNoteOptions>(
    () => ({
      protocol: "spark",
      market: "spark",
      marketName: "Spark",
      pool: SPARK_ADDRESSES.POOL,
      symbols: Object.fromEntries((chain?.reserves ?? []).map((r) => [r.address.toLowerCase(), r.symbol])),
    }),
    [chain],
  );

  // The reserve rate steps, once the rates land.
  const notes = useMemo<MarketNote[]>(
    () =>
      [ratedOlder, rated]
        .flatMap((r) => (r ? aaveFamilyRateStepNotesFor(r.of.events, r.rates, noteOptions, r.of.earlier) : []))
        .sort((a, b) => a.to.block - b.to.block),
    [ratedOlder, rated, noteOptions],
  );

  const liveNotes = useMemo<MarketNote[]>(
    () =>
      rated && chain && !chain.chainStale
        ? liveAaveFamilyRateStepNotes(
            rated.of.events,
            rated.rates,
            { blockNumber: chain.blockNumber, timestamp: head?.blockTimestamp, reserves: chain.reserves },
            noteOptions,
            rated.of.earlier,
          )
        : [],
    [rated, chain, head, noteOptions],
  );

  // Pending only while something still in flight could yield a live note: the
  // overlay, which alone says what the account holds NOW, or the rates behind
  // the earlier end. An overlay that has answered with nothing is an answer.
  const liveNotesPending =
    view?.status === "open" &&
    (!chainSettled ||
      (chain != null && chain.reserves.length > 0 && (ratesPending || (!newest && history.read !== "failed"))));

  // The page has read every event of the history.
  const wholeHistory =
    told != null &&
    (partial ? told.cutoffBlock == null : historyWindow.state === "whole") &&
    (told.folders?.length ?? 0) === 0;
  const lived = told?.events ?? sparkEvents;
  // How a closed account's last life went, where the page opened on its every
  // event, else its first event's date where the page knows it.
  const lives = useMemo(
    () => (wholeHistory && !partial && statesChainBalances(sparkEvents) ? sparkLives(sparkEvents) : null),
    [wholeHistory, partial, sparkEvents],
  );
  const life = useMemo(() => aaveFamilyLastLife(lives, sparkEvents), [lives, sparkEvents]);
  const openedAt = useMemo(
    () => accountOpenedAt(historyWindow, sparkEvents, servedFolders),
    [historyWindow, sparkEvents, servedFolders],
  );

  const ended = useMemo(
    () => sparkEndedByTransfer(sparkEvents, servedFolders, historyWindow.state === "whole"),
    [sparkEvents, servedFolders, historyWindow.state],
  );

  // Once the live Pool read lands, the card renders ITS health factor — the
  // HF headline, the liquidation footnote (both pure functions of HF), the
  // risk slot, and the explanation then all read the same figure. Without
  // this the card face showed the listing's snapshot-sweep HF next to the
  // risk slot's live one — two "drop to liquidation" percentages from two
  // blocks on one card. The listing keeps the snapshot; this page re-reads
  // live (which the snapshot receipt itself states).
  // Until the read lands the card says the health factor is reading; a read
  // that failed, or has not answered in HF_READ_WAIT_MS, says it was not read.
  const [chainSlow, setChainSlow] = useState(false);
  useEffect(() => {
    setChainSlow(false);
    const t = setTimeout(() => setChainSlow(true), HF_READ_WAIT_MS);
    return () => clearTimeout(t);
  }, [wallet]);
  // When the read finds the account empty while the index still has it open
  // (the index trails the chain by its refresh), the account renders closed —
  // the Aave V3 page's rule (v3ViewWithLiveRead), so debt is never shown
  // beside a "No debt" health factor or an empty Explanation.
  const liveView = useMemo<SparkPositionView | null>(
    () =>
      view && chain
        ? sparkViewWithLiveRead(view, chain)
        : view && view.status === "open"
          ? { ...view, hfRead: chainSettled || chainSlow ? "unread" : "reading" }
          : view,
    [view, chain, chainSettled, chainSlow],
  );

  // Stat captions (accrued interest, borrow rate) — the event stream feeds the
  // interest split; the live Pool read feeds the rate and streams in when it
  // lands. Computed once: the card and the LLM export share the object so they
  // agree number-for-number.
  const captions = liveView
    ? computeSparkCardCaptions(
        liveView,
        lifetimeEvents,
        chain,
        precomputedLifetime,
        told?.events ?? [],
        told?.folders,
        sinceZero,
      )
    : null;

  // The tower's data feeds both the bars and their Explanation prose, so it's
  // computed once and shared rather than re-derived for each.
  const towerData = useMemo(
    () => (liveView ? computeSparkEconomics(liveView, lifetimeEvents, precomputedLifetime, laneInterest) : null),
    [liveView, lifetimeEvents, precomputedLifetime, laneInterest],
  );

  const flowSeriesSource = useMemo(() => ({ path: "/api/spark/flows/series", params: { wallet } }), [wallet]);
  const flowSeriesTimeline = useMemo(
    () => (flowSeries ? sparkFlowSeriesTimeline(flowSeries, towerData, view?.priceByAddress) : null),
    [flowSeries, towerData, view],
  );
  // The price chart's health view (ui-jobs 328, ruling 15); its reads wait
  // until the reader asks for the liquidation prices
  // (lib/shared/health-read-gate.ts).
  const levelsAsked = useLevelsAsked();
  const { retry: readHistory, read: historyRead } = history;
  const asking = useMemo(
    () => ({
      // A press after the history's read failed makes it again.
      asked: levelsAsked.asked && !(partial && historyRead === "failed"),
      ask: () => {
        levelsAsked.ask();
        if (partial) readHistory();
      },
    }),
    [levelsAsked, partial, historyRead, readHistory],
  );
  const flowTimeline = useAaveFamilyHealth(flowSeriesTimeline, {
    wallet,
    market: "spark",
    source: SPARK_HEALTH_SOURCE,
    events: told?.events ?? null,
    liveHf: liveView?.status === "open" ? (liveView.healthFactor ?? null) : null,
    emode: switches?.emode ?? null,
    chartsShown: asking.asked,
  });
  const levels = usePriceLevels(asking, fixture || levelsRead({ timeline: flowTimeline }));
  const flowFocus = useFlowFocusValue(focusRoot, flowTimeline);
  // A closed card's peak value per side reads the same day rows, through the
  // flow-focus value's model, so the page builds it once for both.
  const peakFlows = useMemo(
    () => ({
      read: (flowSeries || fixture ? "done" : flowSeriesFailed ? "failed" : "reading") as FlowsRead,
      timeline: flowTimeline,
      model: flowFocus.model,
    }),
    [flowSeries, flowSeriesFailed, flowTimeline, flowFocus.model, fixture],
  );
  // The supplies that back no borrowing, which the card lists apart: open, the
  // live read's collateral switch and threshold (the e-mode category's where
  // the reserve is in it); closed, the reserves the account never turned on
  // as collateral (the Pool's logs).
  const notCollateral = useMemo<Set<string> | null>(() => {
    if (!view) return null;
    if (view.status === "open") {
      if (!chain) return null;
      return notCollateralReserves(
        chain.reserves.filter((r) => r.supplyBalanceRaw !== "0"),
        chain.emode?.lt,
      );
    }
    if (!switches) return null;
    return neverCollateral(
      view.peakSupplies.map((r) => r.address),
      switches.collateralEnabled,
    );
  }, [view, chain, switches]);

  // The account as its last life has it, for the overview, the menu's status
  // and the exports. The card's count counts transactions; its tip gives the events too.
  const cardView = useMemo(
    () =>
      liveView &&
      lastLifeView(
        flowSeries ? { ...liveView, eventTotal: flowSeries.totalEvents } : liveView,
        life,
        lastLifeLiquidated(lives, sparkEvents),
      ),
    [liveView, flowSeries, life, lives, sparkEvents],
  );

  // The top row's price dropdown: the on-chain oracle
  // price of each reserve the account currently holds.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view || view.status !== "open") return [];
    // The oracle receipt for each price, at the overlay head block.
    const vocab = aaveMarketVocab("spark", { blockNumber: chain?.blockNumber });
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    for (const r of [...view.supplies, ...view.borrows]) {
      const a = r.address.toLowerCase();
      if (seen.has(a)) continue;
      seen.add(a);
      const p = view.priceByAddress?.[a];
      if (typeof p === "number" && p > 0)
        out.push({ symbol: r.symbol, address: r.address, price: p, info: vocab.reservePriceProv(r.symbol) });
    }
    return out;
  }, [view, chain]);

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  // The configurator log the markdown export's "Protocol changes" section reads.
  const configLog = useExportConfigLog("spark");
  const exports = view
    ? sparkExports({
        configLog,
        wallet,
        view: cardView ?? view,
        chain,
        captions,
        events: sparkEvents,
        notes,
        liveNotes,
        csvFilename: `spark-${wallet.slice(0, 10)}-activity.csv`,
        // A folder's members are not in the page's events, so a grouped page
        // reads the whole history for the CSV as a windowed one does.
        fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        queued: {
          protocol: "spark",
          params: { wallet },
          totalEvents: lifetimeFiguresKnown(historyWindow) ? tl.totalCount : null,
        },
        history: markdownHistoryScope(historyWindow, sparkEvents, servedFolders),
        scopeNote: exportScopeNote(historyWindow, sparkEvents, "this wallet's whole history", servedFolders),
      })
    : null;

  const noun = POSITION_NOUN.spark;
  const identityText = () => positionTitle("SparkLend", { noun, id: wallet });
  const name = positionName({ noun, id: wallet }).text;
  const closed = liveView ? liveView.status !== "open" : undefined;
  const topRow = (
    <DetailTopRow
      closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
      session="spark"
      wallet={wallet}
      owner={{ wallet, trail: sparkTrail(wallet) }}
      assets={stripAssets}
      closed={closed ?? false}
      tools={false}
      {...(onEventPage ? {} : { showPrices: false, showStamp: false })}
    />
  );

  if (loading)
    return (
      <div className="py-8 space-y-6">
        {topRow}
        <PositionLoading />
      </div>
    );
  return (
    <SparkPositionPage
      wallet={wallet}
      heading={topRow}
      overview={
        cardView ? (
          <SparkFirstView
            v={cardView}
            captions={captions ?? undefined}
            chain={chain}
            notCollateral={notCollateral}
            outcomeAt={liquidations.at(-1)?.at}
            flows={{ ...peakFlows, from: cardView.peaksFrom }}
            life={life}
            liquidations={liquidations}
            openedAt={openedAt}
            ended={ended}
            priceAssets={stripAssets}
            menu={
              <DetailMenu
                pill={{ noun }}
                menu={{
                  leading: () => (
                    <AaveFamilyHeadingMenuRows
                      noun={noun}
                      wallet={wallet}
                      status={cardView.status}
                      pagePath={`/ethereum/spark/${wallet}`}
                      identityText={identityText}
                      name={name}
                    />
                  ),
                  exports: exports ?? undefined,
                }}
                identityText={identityText}
                name={name}
              />
            }
          />
        ) : (
          <PositionsLegSlot status={positionsLeg} onRetry={retryTail} />
        )
      }
      positionNotice={liveView && <SparkAccountNotice view={liveView} chain={chain} />}
      onEventPage={onEventPage}
      events={lived}
      listed={known ?? sparkEvents}
      history={partial ? history : null}
      counted={countedIds}
      noted={seedIds}
      readBefore={readBefore}
      wholeHistory={wholeHistory}
      neighbours={neighbours}
      sharedBlocks={sharedBlocks}
      tower={towerData}
      heldDebts={(view?.borrows ?? []).filter((r) => r.amount > 0).map((r) => r.symbol)}
      flowTimeline={flowTimeline}
      flowSeries={flowSeriesSource}
      flowFocus={flowFocus}
      flowsRead={peakFlows.read}
      levels={levels}
      tl={tl}
      closed={closed}
      notes={notes}
      liveNotes={liveNotes}
      liveNotesPending={liveNotesPending}
      segments={segments}
      placed={list?.placed}
      tooLong={tooLong}
      readFolderMembers={readMembers}
      emptyLabel={tailFailed ? <IndexNotice className="" onRetry={retryTail} /> : undefined}
      notice={
        lineFilter.clear && boxFilter ? (
          <RailRouteFilterNotice
            shown={lineFilter.shown}
            total={lineFilter.total}
            route={boxFilter.route}
            onWords={boxFilter.onWords}
            mapName={boxFilter.mapName}
            anatomy="L13·aave-family"
            onClear={lineFilter.clear}
          />
        ) : partial && historyRead === "failed" ? (
          <p className="text-sm text-rb-500" data-history-unread="">
            <TryAgain ask={readHistory}>
              The older events were not read, so some rate notes and figures are left out.
            </TryAgain>
          </p>
        ) : undefined
      }
      countNote={
        switchesMissed === wallet && (
          <EmodeReadLine read={switchesRead} rows={allEmodeRows.length} ask={retrySwitches} />
        )
      }
    />
  );
}

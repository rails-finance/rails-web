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
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import { useParams } from "next/navigation";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isSparkEvent } from "@/lib/shared/types/event-shape";
import type { SparkPositionSummary } from "@/lib/sources/api/spark-positions";
import { fetchSparkPositions } from "@/lib/api/fetch-spark-positions";
import { fetchSparkTimeline } from "@/lib/api/fetch-spark-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import {
  fetchSparkPosition,
  fetchSparkOraclePrices,
  type SparkPositionChainResponse,
} from "@/lib/api/fetch-spark-position";
import { IndexNotice } from "@/components/shared/index-notice";
import { fetchSparkGroupedTimeline, type SparkGroupedTimelineResult } from "@/lib/api/fetch-spark-timeline";
import { interleaveRowPlan, servedFoldersEnabled } from "@/lib/shared/timeline-folder";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { neverCollateral, notCollateralReserves } from "@/lib/aave-v3/collateral-split";
import {
  emodeSwitchEvents,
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
import { aaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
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
  type AaveFamilyNoteOptions,
} from "@/lib/aave-v3/market-notes";
import { loadAaveFamilyReserveRates, type ReserveRateLookup } from "@/lib/api/fetch-aave-family-reserve-rates";
import { SPARK_ADDRESSES } from "@/lib/spark/asset-catalog";
import type { MarketNote } from "@/lib/shared/market-note";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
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
  initialPositionsFailed = false,
  initialLaneInterest,
  boxFilter = null,
  boxAsked = false,
  fixtureChain,
  fixtureFlows,
}: SparkPositionDetailProps) {
  // Seeded by leg. The timeline is keyed on its events; the summary on the
  // timeline too, since a wallet with no SparkLend position is a real answer
  // the server can seed (`initialPosition` null), unless the server's
  // positions read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  const [view, setView] = useState<SparkPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // ── The same history as ROWS, asked for on `?folders=1` ────────────────
  //
  // Decision 0019's evening amendment: repetitive stretches arrive as FOLDERS
  // carrying their members' aggregate, ungrouped events arrive as themselves,
  // and the cut counts rows. SparkLend is one of the two families the index can
  // group, because `spark_events_served` carries each event's own
  // `supply_before/after` and `debt_before/after` — so a folder standing in for
  // a hundred rows leaves nothing here to reconstruct.
  //
  // ONE READ, NOT TWO. The grouped answer REPLACES the flat window rather than
  // arriving beside it: `events` above holds its ungrouped events, this holds
  // the row plan and the folders, and the two always move together — which is
  // what keeps two different partitions off one page. The Aave V3 twin carries
  // the argument in full.
  const [groupedTail, setGroupedTail] = useState<SparkGroupedTimelineResult | null>(initialGrouped);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on a position that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On a position that does not — the
  // overwhelming majority of the index's SparkLend wallets — `cutoffBlock`
  // comes back null, no second request is made and the page is byte-for-byte
  // what it was.
  const [cutoffBlock, setCutoffBlock] = useState<number | null>(initialCutoffBlock);
  const [laneInterest, setLaneInterest] = useState<AaveLaneInterest[] | null>(initialLaneInterest ?? null);
  const [opening, setOpening] = useState<TimelineOpeningBalance | null>(initialOpening);
  const [openingFailed, setOpeningFailed] = useState(false);
  // The body waits for the timeline; a summary read alone lands in place.
  const [loading, setLoading] = useState(initialEvents == null);
  // The client read of the tail failed too (the server's had already): the
  // history slot says the index did not answer, until a retry lands
  // (ui-jobs 461). Bumping `tailTry` re-runs the read.
  const [tailFailed, setTailFailed] = useState(false);
  const [tailTry, setTailTry] = useState(0);
  // A page fixture's Pool read stands in for the live one, answered.
  const fixtured = fixtureChain !== undefined;
  // A fixture page reads nothing live (components/shared/page-fixture.tsx).
  const fixture = usePageFixture() != null;
  const [chain, setChain] = useState<SparkPositionChainResponse | null>(fixtureChain ?? null);
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));
  // Whether the live Pool read has ANSWERED, separate from whether it gave us
  // anything: a stale read leaves `chain` null, and the market notes have to
  // tell "still waiting" from "asked, and there is nothing".
  const [chainSettled, setChainSettled] = useState(fixtured);

  // Mount. Each leg the server did not seed is read on its own, so one
  // failing does not drop the other; a seeded view leaves this alone. A retry
  // (`tailTry`) reads the legs that failed. The ref keeps React's development
  // double-invoke from issuing the read twice.
  const startedTail = useRef(false);
  useEffect(() => {
    if (!need.current.positions && !need.current.timeline) return;
    if (startedTail.current && tailTry === 0) return;
    startedTail.current = true;
    if (!wallet) return;
    (async () => {
      if (need.current.timeline) setLoading(true);
      setTailFailed(false);
      setPositionsLeg(positionsLegBefore(need.current));
      // The SAME choice the server half made (`position-page-data.ts`), for
      // the SSR miss that lands here: ONE timeline read, in the shape the URL
      // asked for. Exactly one of the two below is ever made, and a grouped
      // answer seeds the row plan in the same breath as the events it
      // interleaves.
      // A one map line's filter reads the flat history, on the server
      // half's test (page.tsx).
      const asked = servedFoldersEnabled() && !boxAsked;
      const got = await readTailLegs(need.current, {
        positions: () => fetchSparkPositions({ wallet, limit: 1 }),
        timeline: async () => {
          const [flat, grouped] = await Promise.all([
            asked ? null : fetchSparkTimeline(wallet, { recent: TIMELINE_WINDOW_ROWS }),
            asked ? fetchSparkGroupedTimeline(wallet) : null,
          ]);
          return { flat, grouped };
        },
      });
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) {
        const summary = got.positions.data[0] ?? null;
        setView(summary ? viewFromSummary(summary) : null);
      }
      if (got.timeline) {
        const { grouped } = got.timeline;
        const tData = grouped ?? got.timeline.flat;
        setEvents(tData?.events ?? []);
        setCutoffBlock(tData?.cutoffBlock ?? null);
        setLaneInterest(tData?.laneInterest ?? null);
        setGroupedTail(grouped);
      }
      if (got.errors.length) {
        console.error("spark position: the tail read failed", ...got.errors);
        // The history slot's notice is the timeline's; the card slot has its own.
        setTailFailed(got.failed.timeline);
      }
      setLoading(false);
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
    // unchanged. The server read it for the same reason the client does, and
    // only a server-side failure leaves it null with a cutoff block set, which
    // is exactly the case this still covers.
    if (opening != null) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({
      path: "/api/spark/timeline/summary",
      params: { wallet },
      cutoffBlock,
      signal: ac.signal,
    })
      .then((data) => setOpening(data))
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") setOpeningFailed(true);
      });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet, cutoffBlock]);

  const historyWindow = useMemo<TimelineWindow>(() => {
    if (cutoffBlock == null) return WHOLE_HISTORY;
    if (opening) return { state: "ready", cutoffBlock, opening };
    return { state: openingFailed ? "failed" : "pending", cutoffBlock, opening: null };
  }, [cutoffBlock, opening, openingFailed]);

  // The live Pool read (HF / LTV / rates) — off the critical path; a failure
  // returns chainStale and the risk surfaces stay unrendered.
  useEffect(() => {
    if (!wallet || fixtured) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchSparkPosition({ wallet });
        if (!cancelled) {
          if (!data.chainStale) setChain(data);
          setChainSettled(true);
        }
      } catch {
        // Index-derived surfaces already render; the risk layer just stays off.
        if (!cancelled) setChainSettled(true);
      }
    })();
    return () => {
      cancelled = true;
      setChainSettled(false);
    };
  }, [wallet, fixtured]);

  // Memoized: this feeds effect dependency arrays (the oracle-price merge
  // below) — a fresh array identity every render would cancel the in-flight
  // fetch whenever anything else (e.g. the chain read) re-rendered the page.
  const sparkEvents = useMemo(() => events.filter(isSparkEvent), [events]);
  // The account's e-mode changes and the reserves it ever turned on as
  // collateral, from the Pool's logs (the index serves neither). Each e-mode
  // change is a timeline row; nothing else on the page counts it.
  const [switches, setSwitches] = useState<AaveFamilyAccountSwitches | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    setSwitches(null);
    if (fixture) return;
    fetchAccountSwitches("/api/chain/spark/account-switches", wallet, ac.signal)
      .then(setSwitches)
      .catch(() => {
        // The rows and the card read as they did without it.
      });
    return () => ac.abort();
  }, [wallet, fixture]);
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
  // Every change of the life, for a month read to draw those in its span.
  const allEmodeRows = useMemo(
    () => (switches ? emodeSwitchEvents(wallet, switches.emode, "spark", MAINNET_CHAIN_ID) : []),
    [switches, wallet],
  );
  const timelineEvents = useMemo(() => withEmodeRows(sparkEvents, emodeRows), [sparkEvents, emodeRows]);
  // Each row's same-transaction rows (a liquidation and its fee transfer) and
  // the previous transaction, for the account read at blocks N−1 and N; a
  // block holding two of the owner's transactions gets no read (it would mix
  // them), as on Aave V3 Base.
  // Folder members the page has read, by folder.
  const [memberEvents, setMemberEvents] = useState<Record<string, BaseActivityEvent[]>>({});
  const neighbours = useMemo(() => {
    const seen = new Set(timelineEvents.map((e) => e.id));
    const members = Object.values(memberEvents)
      .flat()
      .filter((e) => !seen.has(e.id));
    return aaveV3Neighbours([...timelineEvents, ...members].filter(isSparkEvent) as SparkTimelineEvent[]);
  }, [timelineEvents, memberEvents]);
  // The event route draws the sub-nav and the event's card in page mode with
  // the shared column; the overview and the strip stay off it.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const sharedBlocks = useMemo(() => blocksSharedByTransactions(timelineEvents), [timelineEvents]);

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
  // Each liquidation's date, loaded or inside a served folder: the last is a
  // liquidated card's Outcome date.
  const liquidations = useMemo(() => liquidationDates(sparkEvents, servedFolders), [sparkEvents, servedFolders]);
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
  const focusEvents = useMemo(
    () => sparkFocusEvents(sparkEvents, view?.priceByAddress),
    [sparkEvents, view?.priceByAddress],
  );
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
    readGrouped: (span, signal) => fetchSparkGroupedTimeline(wallet, { span, signal }),
    readFlat: (span) => fetchSparkTimeline(wallet, { span }),
    folderPath: "/api/spark/timeline/folder",
    folderParams: { wallet },
    storageKey: `spark-${wallet}`,
    protocolKey: "spark",
  });
  const readMembers = useCallback<FolderMembersReader>(
    async (ask) => {
      const res = await readFolderMembers(ask);
      setMemberEvents((m) => ({ ...m, [res.folder.responseId]: res.events }));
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
  // notes are computed over the rows THIS PAGE SERVES, so a stretch that
  // brackets the window's own cut is simply not stated.
  const rateRequests = useMemo(
    () => aaveFamilyRateRequests(aaveFamilyHoldings(sparkEvents), stableRateReserves(sparkEvents)),
    [sparkEvents],
  );
  const [reserveRates, setReserveRates] = useState<ReserveRateLookup | null>(null);
  const [ratesPending, setRatesPending] = useState(false);
  const [head, setHead] = useState<{ blockNumber: number; blockTimestamp: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setReserveRates(null);
    if (fixture || rateRequests.length === 0) {
      setRatesPending(false);
      return;
    }
    setRatesPending(true);
    const ac = new AbortController();
    // Fail-open: a null answer leaves the timeline exactly as it was before
    // notes existed — the rates are an addition to the page, never a gate.
    loadAaveFamilyReserveRates({ route: "/api/spark/reserve-rates", requests: rateRequests, signal: ac.signal }).then(
      (r) => {
        if (cancelled) return;
        setReserveRates(r);
        setRatesPending(false);
      },
    );
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [rateRequests, fixture]);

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
      reserveRates
        ? aaveFamilyRateStepNotesFor(sparkEvents, reserveRates, noteOptions).sort((a, b) => a.to.block - b.to.block)
        : [],
    [sparkEvents, reserveRates, noteOptions],
  );

  const liveNotes = useMemo<MarketNote[]>(
    () =>
      reserveRates && chain && !chain.chainStale
        ? liveAaveFamilyRateStepNotes(
            sparkEvents,
            reserveRates,
            { blockNumber: chain.blockNumber, timestamp: head?.blockTimestamp, reserves: chain.reserves },
            noteOptions,
          )
        : [],
    [sparkEvents, reserveRates, chain, head, noteOptions],
  );

  // Pending only while something still in flight could yield a live note: the
  // overlay, which alone says what the account holds NOW, or the rates behind
  // the earlier end. An overlay that has answered with nothing is an answer.
  const liveNotesPending =
    view?.status === "open" && (!chainSettled || (chain != null && chain.reserves.length > 0 && ratesPending));

  // The page holds every row of the history.
  const wholeHistory = historyWindow.state === "whole" && (servedFolders?.length ?? 0) === 0;
  // How a closed account's last life went, where the page holds its every
  // event, else its first event's date where the page knows it.
  const lives = useMemo(
    () => (wholeHistory && statesChainBalances(sparkEvents) ? sparkLives(sparkEvents) : null),
    [wholeHistory, sparkEvents],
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
    ? computeSparkCardCaptions(liveView, lifetimeEvents, chain, precomputedLifetime, sparkEvents, servedFolders)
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
  const [levelsAsked, setLevelsAsked] = useState(false);
  const flowTimeline = useAaveFamilyHealth(flowSeriesTimeline, {
    wallet,
    market: "spark",
    source: SPARK_HEALTH_SOURCE,
    events: sparkEvents,
    liveHf: liveView?.status === "open" ? (liveView.healthFactor ?? null) : null,
    emode: switches?.emode ?? null,
    chartsShown: levelsAsked,
  });
  // The reads are in once the replay carries their view, or says they gave
  // none. A fixture page makes none.
  const levelsSettled = levelsAsked && (fixture || flowTimeline?.health != null || flowTimeline?.noLevels === true);
  const levels = useMemo(
    () => ({ asked: levelsAsked, ask: () => setLevelsAsked(true), settled: levelsSettled }),
    [levelsAsked, levelsSettled],
  );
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
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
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
        <DetailBodySkeleton />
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
          <PositionsLegSlot status={positionsLeg} onRetry={() => setTailTry((n) => n + 1)} />
        )
      }
      positionNotice={liveView && <SparkAccountNotice view={liveView} chain={chain} />}
      onEventPage={onEventPage}
      events={sparkEvents}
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
      readFolderMembers={readMembers}
      emptyLabel={tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined}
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
        ) : undefined
      }
    />
  );
}

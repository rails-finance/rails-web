"use client";

// Aave V3 position detail — reference depth, chain-state-first. Every value
// below is chain-direct or chain-derived: position state +
// timeline replayed from the captured Aave V3 Pool events, and the risk
// surfaces (health factor, runway, LTV, reserve rates, the position narration)
// read live from the market's Pool via /api/chain/aave-v3/position
// (getUserAccountData / getReserveData — the protocol's own oracle-priced
// account math). V3 is one cross-collateralised account per (wallet, market);
// the market arrives on ?market= from the listing link (each market is a
// separate Pool).
//
// This is the page's CLIENT HALF. Everything interactive lives here — the
// timeline filters, the stored UI state, the export menu, the live Pool read —
// while the page above it is a server component that has already fetched the
// tail. Being a client component does not mean rendering on the client: React
// renders this whole subtree to HTML on the server too. What made this page
// blank to a non-JS reader was not the "use client" line, it was fetching the
// data in an effect. Seeded or not, the mount path still works: on an SSR miss
// `initialPosition` is null and this component fetches the tail itself.
//
// The chain read rides its own effect + state so the first paint (card + tower +
// timeline from the index) never waits on RPC round-trips; the risk surfaces
// stream in when the read lands, and a chainStale response simply leaves them
// unrendered (the index-derived surfaces are already on screen).

import { RailRouteFilterNotice, useRailRouteFilter } from "@/components/shared/rail-map/route-filter";
import type { AaveBoxFilter } from "@/lib/aave-v3/rail-map-page";
import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { aaveV3CardNotCollateral } from "@/lib/aave-v3/collateral-split";
import type { AaveLaneInterest } from "@/lib/aave-v3/lane-interest";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { FolderMembersReader } from "@/lib/shared/folder-members";
import { isAaveV3Event } from "@/lib/shared/types/event-shape";
import type { AaveV3Context } from "@/lib/shared/types/protocols/aave-v3";
import { fetchAaveV3Positions, type AaveV3PositionRow } from "@/lib/api/fetch-aave-v3-positions";
import { fetchAaveV3Timeline } from "@/lib/api/fetch-aave-v3-timeline";
import { fetchTimelineOpeningBalance } from "@/lib/api/fetch-timeline-opening-balance";
import {
  lifetimeFiguresKnown,
  TIMELINE_WINDOW_ROWS,
  WHOLE_HISTORY,
  type TimelineOpeningBalance,
  type TimelineWindow,
} from "@/lib/shared/timeline-opening-balance";
import {
  fetchAaveV3Position,
  fetchAaveV3OraclePrices,
  type AaveV3PositionChainResponse,
} from "@/lib/api/fetch-aave-v3-position";
import { MARKET_NAME, POOL_BY_MARKET, type AaveV3MarketKey } from "@/lib/aave-v3/asset-catalog";
import { V3PoolProvider } from "@/lib/aave-v3/pool-context";
import { useParams } from "next/navigation";
import { aaveV3Explorer } from "@/lib/aave-v3/explorer";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { IndexNotice } from "@/components/shared/index-notice";
import { AAVE_V3_FOLDER_REGISTER, AAVE_V3_TIMELINE_RUNS } from "@/lib/aave-v3/timeline-runs";
import { fetchAaveV3GroupedTimeline, type AaveV3GroupedTimelineResponse } from "@/lib/api/fetch-aave-v3-timeline";
import { interleaveRowPlan, servedFoldersEnabled } from "@/lib/shared/timeline-folder";
import { LifetimeFlowsPanel, type FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { LifetimeFlowsScrubber } from "@/components/shared/lifetime-flows-scrubber";
import { aaveV3FlowSeriesTimeline, aaveV3FocusEvents, lifetimeFromSeries } from "@/lib/aave-v3/flows-timeline";
import { AAVE_V3_HEALTH_SOURCE } from "@/lib/aave-v3/flows-health";
import { useAaveFamilyHealth, useExportConfigLog } from "@/hooks/useAaveFamilyHealth";
import { FlowFocusContext, useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { fetchAaveV3FlowSeries, type AaveV3FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { usePageFixture } from "@/components/shared/page-fixture";
import { AaveV3CtEventCard } from "@/components/protocol/aave-v3/aave-v3-ct-event-card";
import { AaveFamilyEmodeSwitchCard } from "@/components/protocol/aave-v3/aave-family-emode-switch-card";
import {
  emodeSwitchEvents,
  fetchAccountSwitches,
  switchesInWindow,
  withEmodeRows,
  withEmodeServedRows,
  type AaveFamilyAccountSwitches,
} from "@/lib/aave-v3/account-switches";
import { blocksSharedByTransactions, hfLabelV3 } from "@/lib/aave-v3/position-state";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { readChainHead } from "@/hooks/useChainHead";
import { FlowsChartsShownContext } from "@/components/shared/flows-charts-shown";
import { aaveV3CountNote, aaveV3CountSplit, aaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
import {
  AaveV3PositionCard,
  viewFromSummary,
  type AaveV3PositionView,
} from "@/components/protocol/aave-v3/aave-v3-position-card";
import {
  AaveV3PositionExplanation,
  AaveV3ClosedPositionExplanation,
} from "@/components/protocol/aave-v3/aave-v3-position-explanation";
import { aaveV3Exports } from "@/components/protocol/aave-v3/aave-v3-export-menu";
import {
  computeAaveV3Economics,
  isWethGateway,
  computeAaveV3CardCaptions,
  unpricedAaveV3FlowAddresses,
  aaveV3LifetimeWithOpening,
} from "@/lib/aave-v3/chain-truth-tower";
import { aaveV3EconomicsExplanation, aaveV3EconomicsContent } from "@/lib/aave-v3/economics-explanation";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { aaveV3Trail } from "@/components/protocol/aave-v3/aave-v3-trail";
import { TimelineActivityHeader, CHAIN_TRUTH_DISPLAY_ITEMS } from "@/components/shared/timeline-toolbar";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { aaveMarketVocab } from "@/lib/shared/aave-market-provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { AaveAccountMapStrip } from "@/components/protocol/aave-v3/aave-account-map-strip";
import { PositionMapStripSlotAt } from "@/components/shared/rail-map/position-map-strip";
import type { AaveAccountStrip } from "@/lib/aave-v3/account-map-strip-load";
import { summariseExternalActors, withOpeningActors } from "@/lib/shared/external-actor";
import { withFolderActors } from "@/lib/shared/timeline-folder-reductions";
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
import type { MarketNote } from "@/lib/shared/market-note";
import { v3IndexLag, v3PageView } from "@/lib/aave-v3/chain-position-view";
import { AAVE_V3_ETHEREUM_RULES } from "@/lib/aave-v3/liquidation-terms";
import { AaveV3FirstView, AaveV3HeadingMenuRows } from "@/components/protocol/aave-v3/aave-v3-first-view";
import { AaveV3FirstViewMap } from "@/components/protocol/aave-v3/aave-v3-first-view-map";
import { DetailMenu } from "@/components/shared/position-card";
import { WalletToolsInShare } from "@/components/shared/wallet-menu";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { FIRST_VIEW } from "@/lib/shared/ui-grammar";
import { positionsLegAfter, positionsLegBefore, readTailLegs, unseededLegs } from "@/lib/shared/position-tail-legs";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes (DetailTopRow, AaveV3PositionCard, LifetimeFlowsPanel and the timeline's cards), which hold the receipts scopes";

type AaveV3Event = BaseActivityEvent & { context: { protocol: "aave-v3"; data: AaveV3Context } };

interface AaveV3PositionDetailProps {
  wallet: string;
  /** Which Pool. Decoded from `?market=` on the server so the SSR'd document is
   *  the one the link asked for, not Core plus a post-hydration correction. */
  market: AaveV3MarketKey;
  /** The server read's tail. `initialPosition` null on an SSR miss — this
   *  component then fetches. A wallet the index has never seen is NOT a miss:
   *  it seeds with a null position and an empty history, which is the answer. */
  initialPosition: AaveV3PositionRow | null;
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when `?folders=1` asked for one — its row plan
   *  is what puts the folders back between the ungrouped events, and its
   *  folders carry the arithmetic the page's whole-history reductions read.
   *  Null on an ordinary load, where `initialEvents` IS the history. */
  initialGrouped: AaveV3GroupedTimelineResponse | null;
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
  /** The map strip's read (ui-jobs 987), streamed from the server. */
  mapStrip?: Promise<AaveAccountStrip | null>;
  /** A page fixture's live Pool read (`?fixture=`), in place
   *  of the client's; absent, the page reads the Pool. */
  fixtureChain?: AaveV3PositionChainResponse | null;
  /** The first view in place of the full page (`?view=first`): its map's
   *  read, streamed, and the full page's address. */
  first?: { map?: Promise<AaveAccountStrip | null>; fullHref: string };
}

export default function AaveV3PositionDetail({
  wallet,
  market,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  initialPositionsFailed = false,
  initialLaneInterest,
  boxFilter = null,
  boxAsked = false,
  mapStrip,
  fixtureChain,
  first,
}: AaveV3PositionDetailProps) {
  // Seeded by leg. The timeline is keyed on its events; the summary on the
  // timeline too, since a wallet with no position in this market is a real
  // answer the server can seed (`initialPosition` null), unless the server's
  // positions read failed beside it.
  // The legs still to read: the unseeded ones, then the ones a read failed.
  const need = useRef(unseededLegs(initialEvents, initialPositionsFailed));
  // The card slot while the positions leg alone is read or failed.
  const [positionsLeg, setPositionsLeg] = useState(() => positionsLegBefore(need.current));
  // The event route draws the sub-nav and the event's card in page mode with
  // the shared column; no position card, no flows panel.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const [view, setView] = useState<AaveV3PositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  const [events, setEvents] = useState<BaseActivityEvent[]>(initialEvents ?? []);
  // ── The same history as ROWS, asked for on `?folders=1` ────────────────
  //
  // Decision 0019's evening amendment: repetitive stretches arrive as FOLDERS
  // carrying their members' aggregate, ungrouped events arrive as themselves,
  // and the cut counts rows. Aave V3's mainnet arm is one of the two families
  // the index can group, because the MV carries each event's own
  // `supply_before/after` and `debt_before/after` — so a folder standing in for
  // a hundred rows leaves nothing here to reconstruct. The BASE explorers share
  // this page's run specs but not this read: they are replay-served and group
  // client-side.
  //
  // ONE READ, NOT TWO. The grouped answer REPLACES the flat window rather than
  // arriving beside it: `events` below holds its ungrouped events, this holds
  // the row plan and the folders, and the two always move together — which is
  // what keeps two different partitions off one page. The page's whole-history
  // reductions then read all three contributors (summary, events, folders)
  // through `lib/shared/timeline-folder-reductions.ts`.
  const [groupedTail, setGroupedTail] = useState<AaveV3GroupedTimelineResponse | null>(initialGrouped);
  // The checkpoint model. The timeline fetch asks for a WINDOW of the most
  // recent events; on a position that needs one, the response names the block
  // the window opened at and everything below it arrives as a declared opening
  // balance from the /summary twin. On a position that does not — 837,290 of
  // the index's 838k — `cutoffBlock` comes back null, no second request is made
  // and the page is byte-for-byte what it was.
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
  // A fixture page reads nothing live (components/shared/page-fixture.tsx):
  // the switches, the flows series, the reserve rates and the head below.
  const fixture = usePageFixture() != null;
  const [chain, setChain] = useState<AaveV3PositionChainResponse | null>(fixtureChain ?? null);
  // Whether the live Pool read has ANSWERED, separate from whether it gave us
  // anything: a stale read leaves `chain` null, and the market notes have to
  // tell "still waiting" from "asked, and there is nothing".
  const [chainSettled, setChainSettled] = useState(fixtured);
  // Standing display framing (risk view + ratio) — a global preference, so the
  // reader's choice on one position carries to the next.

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
        positions: () => fetchAaveV3Positions({ wallet, market, limit: 1 }),
        timeline: async () => {
          const [flat, grouped] = await Promise.all([
            asked ? null : fetchAaveV3Timeline({ wallet, market, recent: TIMELINE_WINDOW_ROWS }),
            asked ? fetchAaveV3GroupedTimeline({ wallet, market }) : null,
          ]);
          return { flat, grouped };
        },
      });
      need.current = got.failed;
      setPositionsLeg(positionsLegAfter(got.failed));
      if (got.positions) {
        const summary = got.positions.rows[0] ?? null;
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
        console.error("aave-v3 position: the tail read failed", ...got.errors);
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
    // unchanged. Only a server-side failure leaves it null with a cutoff block
    // set, which is exactly the case this still covers.
    if (opening != null) return;
    setOpeningFailed(false);
    if (cutoffBlock == null) return;
    const ac = new AbortController();
    fetchTimelineOpeningBalance({
      path: "/api/aave-v3/timeline/summary",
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

  // The live Pool read (HF / LTV / rates) — off the critical path; a failure
  // returns chainStale and the risk surfaces stay unrendered.
  useEffect(() => {
    if (!wallet || fixtured) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchAaveV3Position({ wallet, market });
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
  }, [wallet, market]);

  // Memoized: this feeds effect dependency arrays (the oracle-price merge
  // below) — a fresh array identity every render would cancel the in-flight
  // fetch whenever anything else (e.g. the chain read) re-rendered the page.
  const aaveEvents = useMemo(() => events.filter(isAaveV3Event), [events]);
  // The account's e-mode changes in this market, from its Pool's logs: each
  // is a timeline row of its own; nothing else on the page counts it.
  const [switches, setSwitches] = useState<AaveFamilyAccountSwitches | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    setSwitches(null);
    if (fixture) return;
    fetchAccountSwitches(`/api/chain/aave-v3/account-switches?market=${market}`, wallet, ac.signal)
      .then(setSwitches)
      .catch(() => {
        // The rows and the card read as they did without them.
      });
    return () => ac.abort();
  }, [wallet, market, fixture]);
  // The e-mode rows the timeline draws among the served ones: those inside the
  // loaded window (on a grouped answer, from its oldest row on).
  const emodeRows = useMemo(() => {
    if (!switches) return [];
    let floor = cutoffBlock;
    if (groupedTail && floor != null) {
      const blocks = [
        ...aaveEvents.map((e) => e.blockNumber),
        ...groupedTail.rowPlan.flatMap((r) => (r.kind === "folder" ? [r.folder.firstBlock] : [])),
      ];
      if (blocks.length > 0) floor = Math.min(...blocks);
    }
    return emodeSwitchEvents(wallet, switchesInWindow(switches.emode, floor), "aave-v3", MAINNET_CHAIN_ID).filter(
      isAaveV3Event,
    );
  }, [switches, groupedTail, aaveEvents, wallet, cutoffBlock]);
  // Every change of the life, for a month read to draw those in its span.
  const allEmodeRows = useMemo(
    () =>
      switches ? emodeSwitchEvents(wallet, switches.emode, "aave-v3", MAINNET_CHAIN_ID).filter(isAaveV3Event) : [],
    [switches, wallet],
  );
  const timelineEvents = useMemo(() => withEmodeRows(aaveEvents, emodeRows), [aaveEvents, emodeRows]);
  // Folder members the page has read, by folder (the reader opens a folder, or
  // a shared link lands inside one).
  const [memberEvents, setMemberEvents] = useState<Record<string, BaseActivityEvent[]>>({});
  // Each card's same-transaction rows and the transaction before it (the
  // liquidation fee's pairing, the health factor's move between events, the
  // sheet's carry layer), over the listed rows and the folder members read.
  const neighbours = useMemo(() => {
    const seen = new Set(timelineEvents.map((e) => e.id));
    const members = Object.values(memberEvents)
      .flat()
      .filter((e) => isAaveV3Event(e) && !seen.has(e.id));
    return aaveV3Neighbours([...timelineEvents, ...members] as AaveV3Event[]);
  }, [timelineEvents, memberEvents]);
  // A card in a block holding another of the owner's transactions shows
  // balances only, with no health factor; an e-mode row there is not read.
  const sharedBlocks = useMemo(() => blocksSharedByTransactions(timelineEvents), [timelineEvents]);

  // The served list as ROWS. `aaveEvents` holds the grouped answer's own events
  // when one is in hand — the read above put them there — so the plan and the
  // events it interleaves always come from the same answer, and two partitions
  // can never meet on one page.
  const servedRows = useMemo(
    () =>
      groupedTail ? withEmodeServedRows(interleaveRowPlan(groupedTail.rowPlan, aaveEvents), emodeRows) : undefined,
    [groupedTail, aaveEvents, emodeRows],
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
  /** The oldest member any folder stands for. The tenure eyebrow takes the
   *  EARLIER of its `firstAt` and its own oldest row, so a page whose oldest
   *  row is a FOLDER still dates the position from inside it rather than from
   *  the oldest event that happened to arrive ungrouped. Below a cut the
   *  opening balance is older still and answers first. */
  const oldestFolderAt = useMemo(
    () =>
      servedFolders?.reduce<number | undefined>(
        (min, f) => (min == null || f.firstAt < min ? f.firstAt : min),
        undefined,
      ),
    [servedFolders],
  );

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the window
  // under a whole-history filename. The same narrowing the page applies to its
  // own events applies here, so the spreadsheet and the timeline agree.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchAaveV3Timeline({ wallet, market });
    const served = res.events ?? [];
    // The index's own row ceiling, passed through rather than absorbed: a
    // download that is short must not happen at all.
    return {
      events: served.filter(isAaveV3Event),
      missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
    };
  }, [wallet, market]);

  // Price the exited reserves. The listing row's priceByAddress covers only the
  // reserves the account still holds, so lifetime-flow lines on exited reserves
  // arrive unpriced and the tower's strict per-total guard degrades the whole
  // ECONOMICS panel to the gated token list. Once the events land, read the
  // missing IAaveOracle prices (one batched multicall) and merge. One shot per
  // position — an asset the oracle can't price stays unpriced (the guard holds)
  // without retry loops; a failed fetch just leaves the panel gated.
  //
  // ⚠️ On a windowed page this must be the MERGED lifetime, not the window's.
  // `lifetimeEvents` is undefined until the opening balance is known, and every
  // reducer below treats an absent event list as "no lifetime layer" rather
  // than as an empty one — so the surfaces state nothing while they cannot
  // state the whole, which is the only correct answer between the two requests.
  // Why the timeline's event count and the card's transaction count differ;
  // stated only where the page holds the whole history.
  const countNote = useMemo(
    () =>
      view && historyWindow.state === "whole" && (servedFolders?.length ?? 0) === 0
        ? aaveV3CountNote(aaveV3CountSplit(aaveEvents as AaveV3Event[], isWethGateway), view.txCount)
        : null,
    [view, historyWindow.state, servedFolders, aaveEvents],
  );
  const lifetimeKnown = lifetimeFiguresKnown(historyWindow);
  const lifetimeEvents = lifetimeKnown ? aaveEvents : undefined;
  // Lifetime flows over time (rails-ops reference/lifetime-flows-scrubber.md):
  // the date scrubber. Its day rows and daily prices come from the index for
  // the whole history, so a windowed or folder-served page draws it too. A
  // failed read says so in the panel.
  const [flowSeriesFailed, setFlowSeriesFailed] = useState(false);
  const [flowSeries, setFlowSeries] = useState<AaveV3FlowSeries | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    setFlowSeries(null);
    setFlowSeriesFailed(false);
    if (fixture) return;
    fetchAaveV3FlowSeries({ wallet, market, signal: ctl.signal })
      .then(setFlowSeries)
      .catch((err) => {
        if (ctl.signal.aborted) return;
        console.warn("Lifetime flows series not read:", err);
        setFlowSeriesFailed(true);
      });
    return () => ctl.abort();
  }, [wallet, market, fixture]);
  // The ledger's flows: the route's whole-history sums once they land, which
  // count folder members and rows before a window's cut as the bars do; until
  // then the page's rows with the opening balance and the folders' sums.
  const pageLifetime = useMemo(
    () => aaveV3LifetimeWithOpening(aaveEvents, opening, servedFolders),
    [aaveEvents, opening, servedFolders],
  );
  const precomputedLifetime = useMemo(
    () => (flowSeries ? lifetimeFromSeries(flowSeries) : undefined) ?? pageLifetime,
    [flowSeries, pageLifetime],
  );

  const pricedFlowsRef = useRef<string | null>(null);
  useEffect(() => {
    if (!view || view.status !== "open" || aaveEvents.length === 0) return;
    // Seeded from the merged lifetime, so a reserve the position only ever
    // touched below the cut still gets its oracle price — otherwise the tower's
    // strict per-total guard would gate the whole ECONOMICS panel on a wallet
    // whose oldest reserves are all in the opening balance.
    const missing = unpricedAaveV3FlowAddresses(view, aaveEvents, precomputedLifetime);
    if (missing.length === 0) return;
    // One read per set of reserves: the route's lifetime can name reserves the
    // page's rows did not.
    const key = `${wallet}:${market}:${missing.join(",")}`;
    if (pricedFlowsRef.current === key) return;
    pricedFlowsRef.current = key;
    // Not cancelled when the lifetime changes under it (the route's answer
    // landing): the prices still belong to this wallet's view.
    fetchAaveV3OraclePrices(missing, market)
      .then(({ prices, block }) => {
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
                      .map((a) => [a.toLowerCase(), block]),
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
  }, [view, aaveEvents, wallet, market, precomputedLifetime]);

  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  //
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: the month read the
  // served pages share (hooks/useTimelineSegment.ts). The preload stays the
  // page's whole-history record; the timeline alone swaps to a segment.
  // The Lifetime flows panel filters this timeline, and each card states the
  // lifetime sum as of its event (components/shared/flow-focus-context.tsx).
  const focusEvents = useMemo(
    () => aaveV3FocusEvents(aaveEvents, view?.priceByAddress),
    [aaveEvents, view?.priceByAddress],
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
    isEvent: isAaveV3Event,
    readGrouped: (span, signal) => fetchAaveV3GroupedTimeline({ wallet, market, span, signal }),
    readFlat: (span) => fetchAaveV3Timeline({ wallet, market, span }),
    folderPath: "/api/aave-v3/timeline/folder",
    folderParams: { wallet, market },
    storageKey: `aave-v3-${market}-${wallet}`,
    protocolKey: "aave-v3",
  });
  const readMembers = useCallback<FolderMembersReader>(
    async (ask) => {
      const res = await readFolderMembers(ask);
      setMemberEvents((m) => ({ ...m, [res.folder.responseId]: res.events }));
      return res;
    },
    [readFolderMembers],
  );
  /** The preload's own total, for the export: `tl.totalCount` counts the
   *  segment once one is loaded. */
  const preloadTotal = lifetimeFiguresKnown(historyWindow)
    ? (opening?.totalEvents ?? 0) + (groupedTail?.eventsServed ?? aaveEvents.length)
    : null;

  // ── Market notes: the reserve's own rate across this position's own
  //    stretches ───────────────────────────────────────────────────────────
  // One note per (reserve, side): a V3-family account is one
  // cross-collateralised account holding several reserves at once, and each
  // reserve carries a supply rate it earns and a variable borrow rate it pays
  // (lib/aave-v3/market-notes.ts). Unlike the other rate-step homes the rate
  // is on neither of the position's rows, so the coordinates the page needs
  // are asked of the index in one POST — and the notes are computed over the
  // rows THIS PAGE SERVES, so a stretch that brackets the window's own cut is
  // simply not stated rather than drawn across a gap.
  const rateRequests = useMemo(
    () => aaveFamilyRateRequests(aaveFamilyHoldings(aaveEvents), stableRateReserves(aaveEvents)),
    [aaveEvents],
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
    loadAaveFamilyReserveRates({
      route: "/api/aave-v3/reserve-rates",
      market,
      requests: rateRequests,
      signal: ac.signal,
    }).then((r) => {
      if (cancelled) return;
      setReserveRates(r);
      setRatesPending(false);
    });
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [market, rateRequests, fixture]);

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
      protocol: "aave-v3",
      market,
      marketName: `Aave V3 ${MARKET_NAME[market] ?? "Core"}`,
      pool: POOL_BY_MARKET[market] ?? POOL_BY_MARKET.core,
      // The overlay names the reserves the account holds now; the index's own
      // symbol and the row's flow symbol are the fallbacks behind it.
      symbols: Object.fromEntries((chain?.reserves ?? []).map((r) => [r.address.toLowerCase(), r.symbol])),
    }),
    [market, chain],
  );

  // The reserve rate steps, once the rates land.
  const notes = useMemo<MarketNote[]>(
    () =>
      reserveRates
        ? aaveFamilyRateStepNotesFor(aaveEvents, reserveRates, noteOptions).sort((a, b) => a.to.block - b.to.block)
        : [],
    [aaveEvents, reserveRates, noteOptions],
  );

  const liveNotes = useMemo<MarketNote[]>(
    () =>
      reserveRates && chain && !chain.chainStale
        ? liveAaveFamilyRateStepNotes(
            aaveEvents,
            reserveRates,
            { blockNumber: chain.blockNumber, timestamp: head?.blockTimestamp, reserves: chain.reserves },
            noteOptions,
          )
        : [],
    [aaveEvents, reserveRates, chain, head, noteOptions],
  );

  // Pending only while something still in flight could yield a live note: the
  // overlay, which alone says what the account holds NOW, or the rates behind
  // the earlier end. An overlay that has answered with nothing is an answer.
  const liveNotesPending =
    view?.status === "open" && (!chainSettled || (chain != null && chain.reserves.length > 0 && ratesPending));

  // Who executed this position's events — the SAME externalActor() verdict each
  // event card renders on its spine, reduced over the whole history so the
  // Explanation can state it once. Derived from the events already on the page;
  // no new field on the position response.
  //
  // On a windowed page the opening balance's own split is added: rails-server
  // reconstructs `pool_caller` from the base tables exactly as /timeline does,
  // so both halves judge on the same fact. The two never count one event twice
  // — they are the two sides of an exclusive cut.
  //
  // On a GROUPED page the folders are the third contributor to that same cut,
  // and each carries the same verdict over its own members (the index's
  // `actorOf` restates `externalActor` arm for arm). Adding them is what keeps
  // "who executed this position" a statement about the position rather than
  // about the rows that happened to arrive ungrouped.
  const externalActivity = useMemo(
    () =>
      withFolderActors(
        withOpeningActors(
          summariseExternalActors(
            aaveEvents.map((e) => ({
              txFrom: e.context.data.txFrom,
              poolCaller: e.context.data.poolCaller,
              wallet: e.wallet,
            })),
          ),
          opening?.actors,
          opening?.totalEvents ?? 0,
        ),
        servedFolders,
      ),
    [aaveEvents, opening, servedFolders],
  );

  // Once the live Pool read lands, the card renders ITS health factor — the
  // HF headline, the liquidation footnote (both pure functions of HF), the
  // risk slot, and the explanation then all read the same figure. Without
  // this the card face showed the listing's snapshot-sweep HF next to the
  // risk slot's live one — two "drop to liquidation" percentages from two
  // blocks on one card. The listing keeps the snapshot; this page re-reads
  // live (which the snapshot receipt itself states). When the read finds the
  // account empty while the index still has it open (the index trails the
  // chain by its refresh), the page shows it closed: see v3ViewWithLiveRead.
  // Everything below that states what the account holds now reads `liveView`.
  //
  // The index's balances stand at the row's newest event, refreshed about
  // hourly; the event tail is at the head. When the tail has an event after
  // the row's block, the indexed balances are out of date (ui-jobs 806): the
  // page holds them back until the read answers, takes the read's balances
  // when it does, and names both blocks when it does not (v3PageView).
  const lag = useMemo(() => v3IndexLag(view, aaveEvents, servedFolders), [view, aaveEvents, servedFolders]);
  const liveView = useMemo<AaveV3PositionView | null>(
    () => v3PageView(view, chain, chainSettled, lag),
    [view, chain, chainSettled, lag],
  );

  // The card's prices: the market's oracle at the card's block (the Pool
  // read's), so the dollars, the health factor and the liquidation price
  // stand on one block. Without a Pool read, the latest, named. A failed read
  // leaves the card without dollars; it never borrows the listing's.
  const [cardPrices, setCardPrices] = useState<{
    key: string;
    prices: Record<string, number>;
    block: number | null;
  } | null>(null);
  const heldKey = useMemo(() => {
    // The merged view's reserves: a read that replaced the index's balances
    // may hold a reserve the index did not.
    if (!liveView || liveView.status !== "open" || !chainSettled) return null;
    const held = [...new Set([...liveView.supplies, ...liveView.borrows].map((r) => r.address.toLowerCase()))].sort();
    return held.length > 0 ? `${wallet}:${market}:${chain?.blockNumber ?? "head"}:${held.join(",")}` : null;
  }, [liveView, chain, chainSettled, wallet, market]);
  useEffect(() => {
    if (!heldKey) return;
    // A page fixture's prices are its positions row's, at its Pool read.
    if (fixtured) {
      setCardPrices({ key: heldKey, prices: view?.priceByAddress ?? {}, block: chain?.blockNumber ?? null });
      return;
    }
    let cancelled = false;
    const [, , at, held] = heldKey.split(":");
    fetchAaveV3OraclePrices(held.split(","), market, at === "head" ? undefined : Number(at))
      .then((r) => {
        if (!cancelled) setCardPrices({ key: heldKey, ...r });
      })
      .catch(() => {
        if (!cancelled) setCardPrices({ key: heldKey, prices: {}, block: null });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heldKey, market]);
  const cardPriced = cardPrices != null && cardPrices.key === heldKey;
  const pricedView = useMemo<AaveV3PositionView | null>(
    () =>
      liveView && liveView.status === "open"
        ? {
            ...liveView,
            priceByAddress: cardPriced ? cardPrices.prices : {},
            priceBlock: cardPriced ? cardPrices.block : null,
          }
        : liveView,
    [liveView, cardPriced, cardPrices],
  );
  // What the export and the Explanation state: the card's figures, so they
  // go without dollars while the card does and never take the listing's prices.
  const statedView = pricedView;
  // The card's stamp follows the Pool read once the figures stand on it (ui-jobs 512).
  const liveRead = useMemo(() => (view && chain ? readOfHeadAnswer(chain) : null), [view, chain]);
  useReportPositionRead(liveRead);

  // Stat captions (accrued interest, borrow rate) — the event stream feeds the
  // interest split; the live Pool read feeds the rate and streams in when it
  // lands. Computed once: the card and the LLM export share the object so they
  // agree number-for-number.
  const captions = statedView
    ? computeAaveV3CardCaptions(statedView, lifetimeEvents, chain, precomputedLifetime, aaveEvents, servedFolders)
    : null;

  // The supplies that back no borrowing, which the card states apart
  // (lib/aave-v3/collateral-split.ts).
  const notCollateral = useMemo(() => aaveV3CardNotCollateral(liveView, chain, switches), [liveView, chain, switches]);

  // The tower's data feeds both the bars and their Explanation prose, so it's
  // computed once and shared rather than re-derived for each.
  const towerData = useMemo(
    () =>
      liveView ? computeAaveV3Economics(liveView, lifetimeEvents, undefined, precomputedLifetime, laneInterest) : null,
    [liveView, lifetimeEvents, precomputedLifetime, laneInterest],
  );

  const flowSeriesSource = useMemo(
    () => ({ path: "/api/aave-v3/flows/series", params: { wallet, market } }),
    [wallet, market],
  );
  const flowSeriesTimeline = useMemo(
    () => (flowSeries ? aaveV3FlowSeriesTimeline(flowSeries, towerData, view?.priceByAddress) : null),
    [flowSeries, towerData, view],
  );
  // The price chart's health view (ui-jobs 328, ruling 15); its reads wait
  // until the chart can be seen (lib/shared/health-read-gate.ts).
  const [flowChartsShown, setFlowChartsShown] = useState(false);
  const flowTimeline = useAaveFamilyHealth(flowSeriesTimeline, {
    wallet,
    market,
    source: AAVE_V3_HEALTH_SOURCE,
    events: aaveEvents,
    liveHf: liveView?.status === "open" ? (liveView.healthFactor ?? null) : null,
    emode: switches?.emode ?? null,
    chartsShown: flowChartsShown,
  });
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
  // The card's count counts transactions; its tip gives the events too.
  const cardView = useMemo(
    () => (pricedView && flowSeries ? { ...pricedView, eventTotal: flowSeries.totalEvents } : pricedView),
    [pricedView, flowSeries],
  );

  // The top row's price dropdown: the on-chain oracle
  // price of each reserve the account currently holds.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!pricedView || pricedView.status !== "open") return [];
    // Each price is the card's: the oracle's read at the block it names; the
    // trigger's leading figure carries that receipt.
    const vocab = aaveMarketVocab("aave-v3", { blockNumber: pricedView.priceBlock ?? undefined });
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    for (const r of [...pricedView.supplies, ...pricedView.borrows]) {
      const a = r.address.toLowerCase();
      if (seen.has(a)) continue;
      seen.add(a);
      const p = pricedView.priceByAddress?.[a];
      if (typeof p === "number" && p > 0)
        out.push({ symbol: r.symbol, address: r.address, price: p, info: vocab.reservePriceProv(r.symbol) });
    }
    return out;
  }, [pricedView]);

  // Which Pool the receipts name. Core, Prime and EtherFi are three separate
  // contracts and the market is a query parameter, so before this the cards on
  // a Prime position named Core's address.
  const poolIdentity = useMemo(
    () => ({
      name: `Aave V3 ${MARKET_NAME[market] ?? "Core"} Pool`,
      address: POOL_BY_MARKET[market] ?? POOL_BY_MARKET.core,
    }),
    [market],
  );

  // The export shapes: the card's ⋮, or the wallet row's Tools on the event route.
  // The configurator log the markdown export's "Protocol changes" section reads.
  const configLog = useExportConfigLog(market);
  const exports = view
    ? aaveV3Exports({
        configLog,
        wallet,
        marketName: MARKET_NAME[market] ?? "Core",
        view: statedView ?? view,
        chain,
        captions,
        events: aaveEvents,
        notes,
        liveNotes,
        csvFilename: `aave-v3-${market}-${wallet.slice(0, 10)}-activity.csv`,
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
        queued: {
          protocol: "aave-v3",
          params: { wallet, market },
          totalEvents: preloadTotal,
        },
        history: markdownHistoryScope(historyWindow, aaveEvents, servedFolders),
        scopeNote: exportScopeNote(historyWindow, aaveEvents, "this wallet's whole history", servedFolders),
      })
    : null;

  // The map strip (ui-jobs 987): the market's map cropped to the reserves
  // the account holds now, once the position reads.
  const held = useMemo(
    () => (view ? [...view.supplies, ...view.borrows].map((r) => r.address.toLowerCase()) : null),
    [view],
  );
  const strip =
    mapStrip && !onEventPage ? (
      <AaveAccountMapStrip data={mapStrip} wallet={wallet} market={market} held={held} />
    ) : null;

  // The first view (`?view=first`): the shared shell over the
  // card's slots, the account's market on the map and its events beside it.
  if (first && !onEventPage && cardView && !loading) {
    const marketName = MARKET_NAME[market] ?? "Core";
    const noun = POSITION_NOUN["aave-v3"];
    const pagePath = `/ethereum/aave-v3/${wallet}?market=${market}`;
    const identityText = () => positionTitle("Aave V3", { market: marketName, noun, id: wallet });
    const name = positionName({ market: marketName, noun, id: wallet }).text;
    const menu = (
      <DetailMenu
        pill={{ noun }}
        menu={{
          leading: () => (
            <AaveV3HeadingMenuRows
              wallet={wallet}
              status={cardView.status}
              pagePath={pagePath}
              identityText={identityText}
              name={name}
            />
          ),
          exports: exports ?? undefined,
        }}
        identityText={identityText}
        name={name}
      />
    );
    return (
      <V3PoolProvider pool={poolIdentity}>
        <FlowFocusContext.Provider value={flowFocus}>
          {/* On a touch screen the ⋯ carries the address's copy and save. */}
          <WalletToolsInShare.Provider value={true}>
            <div className={FIRST_VIEW.page}>
              <DetailTopRow
                closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
                session="aave-v3"
                wallet={wallet}
                owner={{ wallet, trail: aaveV3Trail(wallet) }}
                assets={stripAssets}
                closed={liveView != null && liveView.status !== "open"}
                tools={false}
                showPrices={false}
                showStamp={false}
              />
              <AaveV3FirstView
                card={{
                  v: cardView,
                  receipts: true,
                  captions: captions ?? undefined,
                  chain,
                  hfPending: !chainSettled,
                  pricesPending: heldKey == null ? !chainSettled : !cardPriced,
                  notCollateral,
                  exports,
                  flows: peakFlows,
                }}
                market={market}
                chain={chain}
                priceAssets={stripAssets}
                menu={menu}
                map={
                  first.map ? (
                    <AaveV3FirstViewMap
                      data={first.map}
                      events={aaveEvents as AaveV3Event[]}
                      wallet={wallet}
                      market={market}
                      held={held}
                      detailHref={first.fullHref}
                    />
                  ) : null
                }
                mapHref={null}
              />
            </div>
            <ProvInspectorLayer />
          </WalletToolsInShare.Provider>
        </FlowFocusContext.Provider>
      </V3PoolProvider>
    );
  }

  return (
    <V3PoolProvider pool={poolIdentity}>
      <FlowFocusContext.Provider value={flowFocus}>
        <div className="py-8 space-y-6">
          <DetailTopRow
            closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
            session="aave-v3"
            wallet={wallet}
            owner={{ wallet, trail: aaveV3Trail(wallet) }}
            assets={stripAssets}
            closed={liveView != null && liveView.status !== "open"}
            // The card's ⋮ carries the menu; an event page draws no Tools.
            tools={false}
          />
          <PositionMapStripSlotAt at="above-card" strip={strip} />

          {loading ? (
            <DetailBodySkeleton />
          ) : (
            <>
              {!onEventPage && !cardView && (
                <PositionsLegSlot status={positionsLeg} onRetry={() => setTailTry((n) => n + 1)} />
              )}
              {!onEventPage && cardView && (
                <AaveV3PositionCard
                  v={cardView}
                  receipts
                  captions={captions ?? undefined}
                  // The Pool read's room to borrow and eMode go in the panel,
                  // inside the card's receipts scope; the health factor pulses
                  // until the read answers.
                  chain={chain}
                  hfPending={!chainSettled}
                  pricesPending={heldKey == null ? !chainSettled : !cardPriced}
                  notCollateral={notCollateral}
                  exports={exports}
                  flows={peakFlows}
                  // The Explanation is now pure layman prose about those same face
                  // figures — no secondary figure-strips. The LTV strip is absorbed
                  // into the risk slot above; the reserve rates live on the market
                  // view (where pool-wide rate context belongs).
                  explanation={
                    cardView.status !== "open" ? (
                      <AaveV3ClosedPositionExplanation v={cardView} events={aaveEvents} folders={servedFolders} />
                    ) : (
                      // Passed before the Pool read lands (the Fluid treatment):
                      // the pane, and the copy-view link at its foot, mount with
                      // the card rather than with the read.
                      <AaveV3PositionExplanation
                        chain={chain}
                        captions={captions}
                        view={statedView}
                        externalActivity={externalActivity}
                        liquidationRules={AAVE_V3_ETHEREUM_RULES}
                      />
                    )
                  }
                />
              )}
              <PositionMapStripSlotAt at="above-flows" strip={strip} />
              {!onEventPage && towerData && (
                <FlowsChartsShownContext.Provider value={setFlowChartsShown}>
                  <LifetimeFlowsPanel
                    againstHolding={{
                      off: "No against-holding line is stated for this position yet.",
                      standard: "S86",
                    }}
                    read={flowSeries || fixture ? "done" : flowSeriesFailed ? "failed" : "reading"}
                    explanation={aaveV3EconomicsExplanation(towerData)}
                    learnMore={aaveV3EconomicsContent({}, towerData)}
                    scrubber={
                      flowTimeline ? <LifetimeFlowsScrubber timeline={flowTimeline} series={flowSeriesSource} /> : null
                    }
                  />
                </FlowsChartsShownContext.Provider>
              )}
              <PositionMapStripSlotAt at="above-timeline" strip={strip} />
              <ChainTruthTimeline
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
                liveWindow={{ off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" }}
                loadOlder={{
                  off: "No read of the events past the cut is offered here yet.",
                  standard: "S109",
                }}
                // The queued export (rails-ops decision 0029) has no row cap: the
                // card offers the CSV whenever the total is known.
                csvExportCeiling={null}
                // Matches `AaveV3CtEventCard`'s own `persistKey={`aave-v3:${event.id}`}` —
                // lets pinned mode (the per-event share route) force a landed
                // card's detail panel open on its first mount.
                persistKeyPrefix="aave-v3"
                eventPage={(slot) =>
                  aaveV3Explorer.eventPage({
                    ...slot,
                    market: MARKET_NAME[market] ?? "Core",
                    wallet,
                    deployment: "ethereum",
                    siblings: neighbours.get(slot.event.id)?.siblings,
                  })
                }
                closed={liveView ? liveView.status !== "open" : undefined}
                notes={notes}
                liveNotes={liveNotes}
                liveNotesPending={liveNotesPending}
                tl={tl}
                emptyLabel={
                  tailFailed ? <IndexNotice className="" onRetry={() => setTailTry((n) => n + 1)} /> : undefined
                }
                // Both grouping paths, side by side: the specs group the flat
                // answer client-side, the register draws the folders the index
                // served. Only one is ever in force on a given load — see the
                // `?folders=1` block above.
                runs={AAVE_V3_TIMELINE_RUNS}
                folderRegister={AAVE_V3_FOLDER_REGISTER}
                readFolderMembers={readMembers}
                // The month picker above the rows, on a served page.
                segments={segments}
                // The USD-values toggle joins the chain-state items: the detail
                // grid renders after-balance USD chips off the captured
                // oracle-at-block prices (mig 092).
                displayItems={CHAIN_TRUTH_DISPLAY_ITEMS}
                // Tenure-first header (the V4 spoke treatment): when the account
                // started, how long it has run, how fresh the latest activity is.
                toolbarLeading={
                  liveView ? (
                    <TimelineActivityHeader
                      events={aaveEvents}
                      folders={servedFolders}
                      closed={liveView.status !== "open"}
                      // When the position actually opened, not when the window
                      // does — otherwise a wallet with 104,000 events reads as
                      // days old because its oldest loaded card is. Same reason
                      // the folders answer when there is no cut: their members
                      // are events this page holds without listing.
                      firstAt={opening?.firstTimestamp ?? oldestFolderAt}
                      tenurePending={!lifetimeFiguresKnown(historyWindow)}
                    />
                  ) : undefined
                }
                renderCard={(event, meta) =>
                  isAaveV3Event(event) && event.context.data.emodeSwitch ? (
                    <AaveFamilyEmodeSwitchCard
                      event={event}
                      sw={event.context.data.emodeSwitch}
                      pool={poolIdentity}
                      persistPrefix="aave-v3"
                      hfFormat={hfLabelV3}
                      eventNumber={meta.eventNumber}
                      isLast={meta.isLast}
                      market={sharedBlocks.has(event.blockNumber) ? undefined : `chain:${market}`}
                    />
                  ) : isAaveV3Event(event) ? (
                    <AaveV3CtEventCard
                      event={event as AaveV3Event}
                      eventNumber={meta.eventNumber}
                      isLast={meta.isLast}
                      market={market}
                      siblings={neighbours.get(event.id)?.siblings}
                      previous={neighbours.get(event.id)?.previous}
                      sharedBlock={sharedBlocks.has(event.blockNumber)}
                    />
                  ) : null
                }
              />
              {/* The inspector's layer: armed from the profile menu's switch, every
              traced value on the page becomes a click target and its receipt
              pins into a popover at the value (prototype: this page). */}
              <ProvInspectorLayer />
            </>
          )}
        </div>
      </FlowFocusContext.Provider>
    </V3PoolProvider>
  );
}

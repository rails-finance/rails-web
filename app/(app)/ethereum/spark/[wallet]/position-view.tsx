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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { isSparkEvent } from "@/lib/shared/types/event-shape";
import type { SparkPositionSummary } from "@/lib/sources/api/spark-positions";
import { fetchSparkPositions } from "@/lib/api/fetch-spark-positions";
import { fetchSparkTimeline } from "@/lib/api/fetch-spark-timeline";
import { useLivePosition } from "@/hooks/useLivePosition";
import { useLevelsAsked, usePriceLevels } from "@/hooks/usePriceLevels";
import { levelsRead } from "@/lib/shared/health-read-gate";
import { useAaveFamilyHistory } from "@/hooks/useAaveFamilyHistory";
import type { AaveFamilySeed } from "@/lib/aave-v3/family-place";
import { useAaveFamilyNotes } from "@/hooks/useAaveFamilyNotes";
import { lifetimeFiguresKnown, TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";
import {
  fetchSparkPosition,
  fetchSparkOraclePrices,
  type SparkPositionChainResponse,
} from "@/lib/api/fetch-spark-position";
import { fetchSparkGroupedTimeline } from "@/lib/api/fetch-spark-timeline";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { useAskedRead } from "@/hooks/useAskedRead";
import { usePlacedTimeline } from "@/hooks/usePlacedTimeline";
import { EmodeReadLine } from "@/components/protocol/aave-v3/emode-read-line";
import { TryAgain } from "@/components/shared/try-again";
import { neverCollateral, notCollateralReserves } from "@/lib/aave-v3/collateral-split";
import { sparkLives } from "@/lib/spark/lives";
import { sparkEndedByTransfer } from "@/lib/spark/ending";
import { sparkPastText } from "@/lib/spark/past-line";
import { accountOpenedAt } from "@/lib/aave-family/account-lives";
import {
  aaveFamilyLastLife,
  lastLifeLiquidated,
  lastLifeView,
  liquidationDates,
  statesChainBalances,
} from "@/lib/aave-family/last-life";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { viewFromSummary, type SparkPositionView } from "@/components/protocol/spark/spark-position-card";
import { SparkPositionPage } from "@/components/protocol/spark/position-page";
import { UnseenDebtProvider, unseenDebtOf } from "@/components/shared/unlisted-debt-context";
import { aaveFamilyUnlistedDebts } from "@/lib/aave-family/unlisted-debt";
import { SparkFirstView } from "@/components/protocol/spark/spark-first-view";
import { SparkAccountNotice } from "@/components/protocol/spark/spark-account-notice";
import { AaveFamilyHeadingMenuRows } from "@/components/protocol/aave-family/aave-family-first-view";
import { DetailMenu } from "@/components/shared/position-card";
import { usePageFixture } from "@/components/shared/page-fixture";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { sparkExports } from "@/components/protocol/spark/spark-export-menu";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { sparkFlowSeriesTimeline, sparkFocusEvents } from "@/lib/spark/flows-timeline";
import { AAVE_V3_FLOW_BUCKETS } from "@/lib/aave-v3/flows-timeline";
import { useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { useAaveFamilyHealth, useExportConfigLog } from "@/hooks/useAaveFamilyHealth";
import type { AaveHealthSource } from "@/lib/aave-v3/flows-health";
import { interestFromSeries } from "@/lib/aave-v3/interest-at-events";
import { lifetimeFromSeries } from "@/lib/aave-v3/flows-timeline";
import { fetchFlowSeries, type FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import {
  computeSparkEconomics,
  computeSparkCardCaptions,
  unpricedSparkFlowAddresses,
  sparkLifetimeWithOpening,
} from "@/lib/spark/economics";
import { sparkPageView } from "@/lib/spark/chain-position-view";
import { indexLag } from "@/lib/aave-family/index-lag";
import { sparkClosingPrices } from "@/lib/spark/closing-prices";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { sparkTrail } from "@/components/protocol/spark/spark-trail";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { aaveMarketVocab } from "@/lib/shared/aave-market-provenance";
import { emodeChangesMissing } from "@/lib/aave-v3/markdown-sections";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { readExportPage } from "@/lib/shared/export-page";
import { numbersOfRows } from "@/lib/shared/timeline-folder";
import { tellSparkEvent } from "@/lib/spark/export-events";
import { type AaveFamilyNoteOptions } from "@/lib/aave-v3/market-notes";
import { SPARK_ADDRESSES } from "@/lib/spark/asset-catalog";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes through SparkPositionPage and SparkFirstView, which hold the receipts scopes";

interface SparkPositionDetailProps {
  wallet: string;
  /** The server read's row. Null on an SSR miss: this component then fetches.
   *  A wallet the index has never seen is NOT a miss: it comes with a null
   *  position and an empty history, which is the answer. */
  initialPosition: SparkPositionSummary | null;
  /** The same read's history. */
  seed: AaveFamilySeed;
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
  seed,
  boxFilter = null,
  boxAsked = false,
  fixtureChain,
  fixtureFlows,
}: SparkPositionDetailProps) {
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

  const lifeKey = useMemo(() => ({ wallet }), [wallet]);
  const read = useAaveFamilyHistory({
    family: "spark",
    chainId: MAINNET_CHAIN_ID,
    wallet,
    lifeKey,
    switchesRoute: "/api/chain/spark/account-switches",
    isEvent: isSparkEvent,
    seed,
    fixture,
    boxAsked,
    positions: () => fetchSparkPositions({ wallet, limit: 1 }),
    onPositions: (got) => setView(got.data[0] ? viewFromSummary(got.data[0]) : null),
    readNewest: () => fetchSparkTimeline(wallet, { recent: TIMELINE_WINDOW_ROWS }),
    readHistory: () => fetchSparkGroupedTimeline(wallet),
  });
  const { events: sparkEvents, timelineEvents, servedRows, servedFolders, opening, historyWindow } = read;
  const { switches, allEmodeRows, list, partial, history, told, counted, unheldFrom, wholeHistory, laneInterest } =
    read;
  // Each liquidation's date, loaded or inside a served folder, else the newest
  // by the index: the last is a liquidated card's Outcome date. Read from the
  // opening rows, so the words never change when more are read.
  const lastLiquidationAt = view?.lastLiquidationAt;
  const liquidations = useMemo(() => {
    const dates = liquidationDates(sparkEvents, servedFolders);
    return dates.length === 0 && lastLiquidationAt ? [{ at: lastLiquidationAt }] : dates;
  }, [sparkEvents, servedFolders, lastLiquidationAt]);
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
  const [flowTries, setFlowTries] = useState(0);
  const readFlowsAgain = useCallback(() => setFlowTries((n) => n + 1), []);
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
  }, [wallet, fixture, flowTries]);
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

  // The interest up to each balance's last event, at the prices it built up at.
  const pastInterest = useMemo(
    () => ({
      days: flowSeries ? interestFromSeries(flowSeries) : undefined,
      assets: flowSeries?.assets,
      rowsWhole: pageLifetime == null,
    }),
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
    groupedTail: read.groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isSparkEvent,
    list,
    readGrouped: (span, signal) => fetchSparkGroupedTimeline(wallet, { span, signal }),
    readFlat: (span) => fetchSparkTimeline(wallet, { span }),
    folderPath: "/api/spark/timeline/folder",
    folderParams: list ? { ...lifeKey, life: "1" } : lifeKey,
    storageKey: `spark-${wallet}`,
    protocolKey: "spark",
  });
  const { keepMembers } = read;
  const readMembers = useMemo(() => keepMembers(readFolderMembers), [keepMembers, readFolderMembers]);

  // ── Rate notes ──────────────────────────────────────────────────────────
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
  const { notes, notesFrom, liveNotes, liveNotesPending } = useAaveFamilyNotes({
    read,
    earlier: seed.earlier,
    chainId: MAINNET_CHAIN_ID,
    route: "/api/spark/reserve-rates",
    noteOptions,
    chain,
    chainSettled,
    open: view?.status === "open",
    fixture,
  });

  // How a closed account's last life went, where the page opened on its every
  // event, else its first event's date where the page knows it.
  const lives = useMemo(
    () => (wholeHistory && !partial && statesChainBalances(sparkEvents) ? sparkLives(sparkEvents) : null),
    [wholeHistory, partial, sparkEvents],
  );
  const life = useMemo(
    () => (lives ? aaveFamilyLastLife(lives, sparkEvents) : seed.lastLife),
    [lives, sparkEvents, seed.lastLife],
  );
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
  // beside a "No debt" health factor or an empty Explanation. Where the
  // account has an event after the row's block, the row's balances leave it
  // out: lib/aave-family/index-lag.ts.
  const lag = useMemo(
    () => indexLag(view?.indexBlock, sparkEvents, servedFolders),
    [view?.indexBlock, sparkEvents, servedFolders],
  );
  const liveView = useMemo<SparkPositionView | null>(() => {
    const shown = sparkPageView(view, chain, chainSettled, lag);
    return shown && !chain && shown.status === "open"
      ? { ...shown, hfRead: chainSettled || chainSlow ? "unread" : "reading" }
      : shown;
  }, [view, chain, chainSettled, chainSlow, lag]);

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
        seed.sinceZero,
      )
    : null;

  // The tower's data feeds both the bars and their Explanation prose, so it's
  // computed once and shared rather than re-derived for each.
  const towerData = useMemo(
    () =>
      liveView
        ? computeSparkEconomics(liveView, lifetimeEvents, precomputedLifetime, laneInterest, pastInterest)
        : null,
    [liveView, lifetimeEvents, precomputedLifetime, laneInterest, pastInterest],
  );

  const flowSeriesSource = useMemo(() => ({ path: "/api/spark/flows/series", params: { wallet } }), [wallet]);
  // A closed account holds what its last event left, with no read of today.
  const balancesRead = !chainSettled || view?.status !== "open" || (chain != null && !chain.chainStale);
  const flowSeriesTimeline = useMemo(
    () =>
      flowSeries && !liveView?.figuresHeld
        ? sparkFlowSeriesTimeline(flowSeries, towerData, view?.priceByAddress, balancesRead)
        : null,
    [flowSeries, towerData, view, liveView?.figuresHeld, balancesRead],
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
  const flowValue = useFlowFocusValue(focusRoot, flowTimeline);
  const groups = told?.folders;
  const flowFocus = useMemo(
    () => ({ ...flowValue, kinds: AAVE_V3_FLOW_BUCKETS, unheldFrom, groups }),
    [flowValue, unheldFrom, groups],
  );
  // A closed card's peak value per side reads the same day rows, through the
  // flow-focus value's model, so the page builds it once for both.
  const peakFlows = useMemo(
    () => ({
      read: (flowSeriesFailed
        ? "failed"
        : (flowSeries || fixture) && !liveView?.figuresHeld
          ? "done"
          : "reading") as FlowsRead,
      timeline: flowTimeline,
      model: flowFocus.model,
    }),
    [flowSeries, flowSeriesFailed, liveView?.figuresHeld, flowTimeline, flowFocus.model, fixture],
  );
  // The supplies that back no borrowing, which the card lists apart: open, the
  // live read's collateral switch and threshold (the e-mode category's where
  // the reserve is in it); closed, the reserves the account never turned on
  // as collateral (the Pool's logs).
  const notCollateral = useMemo<Set<string> | null>(() => {
    if (!liveView) return null;
    if (liveView.status === "open") {
      if (!chain) return null;
      return notCollateralReserves(
        chain.reserves.filter((r) => r.supplyBalanceRaw !== "0"),
        chain.emode?.lt,
      );
    }
    if (!switches) return null;
    return neverCollateral(
      liveView.peakSupplies.map((r) => r.address),
      switches.collateralEnabled,
    );
  }, [liveView, chain, switches]);

  // The account as its last life has it, for the overview, the menu's status
  // and the exports. The card's count counts transactions; its tip gives the events too.
  const cardView = useMemo(
    () =>
      liveView &&
      lastLifeView(
        flowSeries ? { ...liveView, eventTotal: flowSeries.totalEvents } : liveView,
        life,
        lastLifeLiquidated(lives, sparkEvents, life),
      ),
    [liveView, flowSeries, life, lives, sparkEvents],
  );

  // The top row's price dropdown: the on-chain oracle
  // price of each reserve the account currently holds.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!liveView || liveView.status !== "open") return [];
    // The oracle receipt for each price, at the overlay head block.
    const vocab = aaveMarketVocab("spark", { blockNumber: chain?.blockNumber });
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    for (const r of [...liveView.supplies, ...liveView.borrows]) {
      const a = r.address.toLowerCase();
      if (seen.has(a)) continue;
      seen.add(a);
      const p = liveView.priceByAddress?.[a];
      if (typeof p === "number" && p > 0)
        out.push({ symbol: r.symbol, address: r.address, price: p, info: vocab.reservePriceProv(r.symbol) });
    }
    return out;
  }, [liveView, chain]);

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  // The configurator log the markdown export's "Protocol changes" section reads.
  const configLog = useExportConfigLog("spark");
  // The overview's rule for a debt the pool reads and the history does not show.
  const unlisted =
    cardView == null
      ? []
      : aaveFamilyUnlistedDebts(
          chain && !chain.chainStale ? chain : null,
          cardView.borrows,
          { events: sparkEvents, folders: servedFolders },
          cardView.priceByAddress,
        );
  // The timeline's numbers, whichever stretch of it is drawn.
  const numbers =
    list?.placed.numbers ??
    numbersOfRows(
      servedRows ?? timelineEvents.map((event) => ({ kind: "event" as const, event })),
      (opening?.totalEvents ?? 0) + 1,
    );
  const tell = tellSparkEvent({
    neighbours: read.neighbours,
    sharedBlocks: read.sharedBlocks,
    readBefore: read.readBefore,
    unlisted: unseenDebtOf(unlisted),
  });
  const exportPage = () =>
    readExportPage(
      {
        sortedEvents: sparkEvents,
        eventNumberOf: (e) => numbers.get(e.id) ?? 0,
        drawn: { rows: timelineEvents, unnumbered: list?.placed.extras },
        missing: emodeChangesMissing(read.switchesRead),
      },
      tell,
    );
  const exports = view
    ? sparkExports({
        page: exportPage,
        configLog,
        wallet,
        view: cardView ?? view,
        chain,
        captions,
        events: sparkEvents,
        notes,
        liveNotes,
        notesFrom,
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
  const closing = closed ? sparkClosingPrices(sparkEvents, servedFolders) : undefined;
  const topRow = (
    <DetailTopRow
      closing={closing}
      session="spark"
      wallet={wallet}
      owner={{ wallet, trail: sparkTrail(wallet), position: {} }}
      assets={stripAssets}
      closed={closed ?? false}
      tools={false}
      showPrices={false}
      showStamp={false}
    />
  );

  if (read.loading)
    return (
      <div className="py-8 space-y-6">
        {topRow}
        <PositionLoading />
      </div>
    );
  return (
    <UnseenDebtProvider debts={unlisted}>
      <SparkPositionPage
        copies={{ tell, position: identityText }}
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
              history={{ events: sparkEvents, folders: servedFolders }}
              liquidations={liquidations}
              openedAt={openedAt}
              ended={ended}
              priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
              pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
              pricesPending={!closed && !chainSettled}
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
            <PositionsLegSlot status={read.positionsLeg} onRetry={read.retryTail} />
          )
        }
        positionNotice={liveView && <SparkAccountNotice view={liveView} chain={chain} />}
        pastLine={sparkPastText(chain)}
        events={read.lived}
        listed={read.known ?? sparkEvents}
        history={partial ? history : null}
        counted={read.countedIds}
        noted={read.seedIds}
        readBefore={read.readBefore}
        wholeHistory={wholeHistory}
        neighbours={read.neighbours}
        sharedBlocks={read.sharedBlocks}
        tower={towerData}
        heldDebts={(liveView?.borrows ?? []).filter((r) => r.amount > 0).map((r) => r.symbol)}
        flowTimeline={flowTimeline}
        flowSeries={flowSeriesSource}
        flowFocus={flowFocus}
        flowsRead={peakFlows.read}
        readFlowsAgain={readFlowsAgain}
        levels={levels}
        liveOut={!chainSettled}
        tl={tl}
        closed={closed}
        notes={notes}
        liveNotes={liveNotes}
        liveNotesPending={liveNotesPending}
        segments={segments}
        placed={list?.placed}
        tooLong={seed.tooLong}
        readFolderMembers={readMembers}
        retryHistory={read.tailFailed ? read.retryTail : undefined}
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
          read.switchesFailed && (
            <EmodeReadLine read={read.switchesRead} rows={allEmodeRows.length} ask={read.retrySwitches} />
          )
        }
      />
    </UnseenDebtProvider>
  );
}

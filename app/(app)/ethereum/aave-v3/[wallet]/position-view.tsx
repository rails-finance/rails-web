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
// The chain read rides its own effect + state so the first paint (overview,
// strip and timeline from the index) never waits on RPC round-trips; the risk surfaces
// stream in when the read lands, and a chainStale response simply leaves them
// unrendered (the index-derived surfaces are already on screen).
import { UnseenDebtProvider, unseenDebtOf } from "@/components/shared/unlisted-debt-context";
import { aaveFamilyUnlistedDebts } from "@/lib/aave-family/unlisted-debt";
import { RailRouteFilterNotice, useRailRouteFilter } from "@/components/shared/rail-map/route-filter";
import type { AaveBoxFilter } from "@/lib/aave-v3/rail-map-page";
import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { aaveV3CardNotCollateral } from "@/lib/aave-v3/collateral-split";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAaveV3Event } from "@/lib/shared/types/event-shape";
import type { AaveV3Context } from "@/lib/shared/types/protocols/aave-v3";
import { fetchAaveV3Positions, type AaveV3PositionRow } from "@/lib/api/fetch-aave-v3-positions";
import { fetchAaveV3Timeline } from "@/lib/api/fetch-aave-v3-timeline";
import { useLivePosition } from "@/hooks/useLivePosition";
import { useAaveFamilyHistory } from "@/hooks/useAaveFamilyHistory";
import { useAaveFamilyNotes } from "@/hooks/useAaveFamilyNotes";
import type { AaveFamilySeed } from "@/lib/aave-v3/family-place";
import { EmodeReadLine } from "@/components/protocol/aave-v3/emode-read-line";
import { TryAgain } from "@/components/shared/try-again";
import { useLevelsAsked, usePriceLevels } from "@/hooks/usePriceLevels";
import { levelsRead } from "@/lib/shared/health-read-gate";
import { lifetimeFiguresKnown, TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";
import {
  fetchAaveV3Position,
  fetchAaveV3OraclePrices,
  type AaveV3PositionChainResponse,
} from "@/lib/api/fetch-aave-v3-position";
import { MARKET_NAME, POOL_BY_MARKET, type AaveV3MarketKey } from "@/lib/aave-v3/asset-catalog";
import { V3PoolProvider } from "@/lib/aave-v3/pool-context";

import { fetchAaveV3GroupedTimeline } from "@/lib/api/fetch-aave-v3-timeline";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import {
  AAVE_V3_FLOW_BUCKETS,
  aaveV3Lives,
  aaveV3FlowSeriesTimeline,
  aaveV3FocusEvents,
  lifetimeFromSeries,
} from "@/lib/aave-v3/flows-timeline";
import { accountOpenedAt } from "@/lib/aave-family/account-lives";
import {
  aaveFamilyLastLife,
  lastLifeLiquidated,
  lastLifeView,
  liquidationDates,
  statesChainBalances,
} from "@/lib/aave-family/last-life";
import { AAVE_V3_HEALTH_SOURCE } from "@/lib/aave-v3/flows-health";
import { useAaveFamilyHealth, useExportConfigLog } from "@/hooks/useAaveFamilyHealth";
import { FlowFocusContext, useFlowFocusRoot, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { fetchAaveV3FlowSeries, type AaveV3FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { fixtureMembers, type AaveFixtureReads } from "@/lib/aave-v3/fixture-reads";
import { usePageFixture } from "@/components/shared/page-fixture";

import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { viewFromSummary, type AaveV3PositionView } from "@/components/protocol/aave-v3/aave-v3-position-card";
import { aaveV3Exports } from "@/components/protocol/aave-v3/aave-v3-export-menu";
import {
  computeAaveV3Economics,
  computeAaveV3CardCaptions,
  unpricedAaveV3FlowAddresses,
  aaveV3LifetimeWithOpening,
} from "@/lib/aave-v3/chain-truth-tower";
import { interestFromSeries } from "@/lib/aave-v3/interest-at-events";
import { aaveV3ClosingPrices } from "@/lib/aave-v3/closing-prices";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { aaveV3Trail } from "@/components/protocol/aave-v3/aave-v3-trail";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { aaveMarketVocab } from "@/lib/shared/aave-market-provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import type { AaveAccountStrip } from "@/lib/aave-v3/account-map-strip-load";
import { aaveV3SendersText } from "@/lib/aave-v3/other-senders";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { readExportPage } from "@/lib/shared/export-page";
import { numbersOfRows } from "@/lib/shared/timeline-folder";
import { tellAaveV3Event } from "@/lib/aave-v3/export-events";
import { emodeChangesMissing } from "@/lib/aave-v3/markdown-sections";
import type { AaveFamilyNoteOptions } from "@/lib/aave-v3/market-notes";
import { v3IndexLag, v3PageView } from "@/lib/aave-v3/chain-position-view";
import { AaveV3PositionPage } from "@/components/protocol/aave-v3/position-page";
import { AaveV3AccountNotice } from "@/components/protocol/aave-v3/aave-v3-account-notice";
import { aaveV3EndedByTransfer } from "@/lib/aave-v3/ending";
import { aaveV3PastText } from "@/lib/aave-v3/past-line";
import { AaveV3FirstView } from "@/components/protocol/aave-v3/aave-v3-first-view";
import { AaveFamilyHeadingMenuRows } from "@/components/protocol/aave-family/aave-family-first-view";
import { AaveV3FirstViewMap } from "@/components/protocol/aave-v3/aave-v3-first-view-map";
import { DetailMenu } from "@/components/shared/position-card";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { FIRST_VIEW } from "@/lib/shared/ui-grammar";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes through AaveV3PositionPage and AaveV3FirstView, which hold the receipts scopes";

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
  /** The same read's history. */
  seed: AaveFamilySeed;
  /** A one map line's filter (`?box=<selection>&by=<address>`, ui-jobs
   *  998), resolved on the server; null where the query names none. */
  boxFilter?: AaveBoxFilter | null;
  /** The query names a line's filter, whether or not it resolved: the
   *  server's test for reading the flat history. */
  boxAsked?: boolean;
  /** A page fixture's live Pool read (`?fixture=`), in place
   *  of the client's; absent, the page reads the Pool. */
  fixtureChain?: AaveV3PositionChainResponse | null;
  /** The same fixture's day rows. */
  fixtureFlows?: AaveV3FlowSeries;
  /** What it answers for the groups and the notes' rates. */
  fixtureReads?: AaveFixtureReads;
  /** The first view in place of the full page (`?view=first`): its map's
   *  read, streamed, and the full page's address. */
  first?: { map?: Promise<AaveAccountStrip | null>; fullHref: string };
}

export default function AaveV3PositionDetail({
  wallet,
  market,
  initialPosition,
  seed,
  boxFilter = null,
  boxAsked = false,
  fixtureChain,
  fixtureFlows,
  fixtureReads,
  first,
}: AaveV3PositionDetailProps) {
  const [view, setView] = useState<AaveV3PositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  // A page fixture's Pool read stands in for the live one, answered.
  const fixtured = fixtureChain !== undefined;
  // A fixture page reads nothing live (components/shared/page-fixture.tsx):
  // the switches, the flows series, the reserve rates and the head below.
  const fixture = usePageFixture() != null;
  // The live Pool read (HF / LTV / rates) — off the critical path; a failure
  // returns chainStale and the risk surfaces stay unrendered.
  const { chain, settled: chainSettled } = useLivePosition<AaveV3PositionChainResponse>({
    position: wallet ? `${market}:${wallet}` : null,
    fixture: fixtureChain,
    read: () => fetchAaveV3Position({ wallet, market }),
  });
  const lifeKey = useMemo(() => ({ wallet, market }), [wallet, market]);
  const read = useAaveFamilyHistory({
    family: "aave-v3",
    chainId: MAINNET_CHAIN_ID,
    wallet,
    lifeKey,
    switchesRoute: `/api/chain/aave-v3/account-switches?market=${market}`,
    isEvent: isAaveV3Event,
    seed,
    fixture,
    boxAsked,
    positions: () => fetchAaveV3Positions({ wallet, market, limit: 1 }),
    onPositions: (got) => setView(got.rows[0] ? viewFromSummary(got.rows[0]) : null),
    readNewest: () => fetchAaveV3Timeline({ wallet, market, recent: TIMELINE_WINDOW_ROWS }),
    readHistory: () => fetchAaveV3GroupedTimeline({ wallet, market }),
  });
  const { events: aaveEvents, timelineEvents, servedRows, servedFolders, opening, historyWindow } = read;
  const { switches, allEmodeRows, list, partial, history, told, counted, unheldFrom, wholeHistory, laneInterest } =
    read;
  // Each liquidation's date, loaded or inside a served folder, else the newest
  // by the index: the last is a liquidated card's Outcome date. Read from the
  // opening rows, so the words never change when more are read.
  const lastLiquidationAt = view?.lastLiquidationAt;
  const liquidations = useMemo(() => {
    const dates = liquidationDates(aaveEvents, servedFolders);
    return dates.length === 0 && lastLiquidationAt ? [{ at: lastLiquidationAt }] : dates;
  }, [aaveEvents, servedFolders, lastLiquidationAt]);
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
  const lifetimeKnown = lifetimeFiguresKnown(historyWindow);
  const lifetimeEvents = lifetimeKnown ? aaveEvents : undefined;
  // Lifetime flows over time (rails-ops reference/lifetime-flows-scrubber.md):
  // the date scrubber. Its day rows and daily prices come from the index for
  // the whole history, so a windowed or folder-served page draws it too. A
  // failed read says so in the panel.
  const [flowSeriesFailed, setFlowSeriesFailed] = useState(false);
  const [flowTries, setFlowTries] = useState(0);
  const readFlowsAgain = useCallback(() => setFlowTries((n) => n + 1), []);
  const [flowSeries, setFlowSeries] = useState<AaveV3FlowSeries | null>(fixtureFlows ?? null);
  useEffect(() => {
    const ctl = new AbortController();
    if (fixture) return;
    setFlowSeries(null);
    setFlowSeriesFailed(false);
    fetchAaveV3FlowSeries({ wallet, market, signal: ctl.signal })
      .then(setFlowSeries)
      .catch((err) => {
        if (ctl.signal.aborted) return;
        console.warn("Lifetime flows series not read:", err);
        setFlowSeriesFailed(true);
      });
    return () => ctl.abort();
  }, [wallet, market, fixture, flowTries]);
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
    if (!view || view.status !== "open" || aaveEvents.length === 0) return;
    // Seeded from the merged lifetime, so a reserve the position only ever
    // touched below the cut still gets its oracle price — otherwise the tower's
    // strict per-total guard would gate the whole ECONOMICS panel on a wallet
    // whose oldest reserves are all in the opening balance.
    const missing = unpricedAaveV3FlowAddresses(view, aaveEvents, precomputedLifetime).sort();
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
  const focusEvents = useMemo(() => aaveV3FocusEvents(counted, view?.priceByAddress), [counted, view?.priceByAddress]);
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
    isEvent: isAaveV3Event,
    list,
    readGrouped: (span, signal) => fetchAaveV3GroupedTimeline({ wallet, market, span, signal }),
    readFlat: (span) => fetchAaveV3Timeline({ wallet, market, span }),
    folderPath: "/api/aave-v3/timeline/folder",
    folderParams: list ? { ...lifeKey, life: "1" } : lifeKey,
    storageKey: `aave-v3-${market}-${wallet}`,
    protocolKey: "aave-v3",
  });
  const { keepMembers } = read;
  const readMembers = useMemo(
    () => keepMembers(fixture ? (ask) => fixtureMembers(fixtureReads, ask, servedFolders) : readFolderMembers),
    [keepMembers, readFolderMembers, fixture, fixtureReads, servedFolders],
  );
  /** The preload's own total, for the export: `tl.totalCount` counts the
   *  segment once one is loaded. */
  const preloadTotal = lifetimeFiguresKnown(historyWindow)
    ? (opening?.totalEvents ?? 0) + (read.groupedTail?.eventsServed ?? aaveEvents.length)
    : null;

  // ── Rate notes ──────────────────────────────────────────────────────────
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

  const { notes, notesFrom, liveNotes, liveNotesPending } = useAaveFamilyNotes({
    read,
    earlier: seed.earlier,
    chainId: MAINNET_CHAIN_ID,
    route: "/api/aave-v3/reserve-rates",
    market,
    noteOptions,
    chain,
    chainSettled,
    open: view?.status === "open",
    fixture,
    fixtureReads,
  });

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
    ? computeAaveV3CardCaptions(
        statedView,
        lifetimeEvents,
        chain,
        precomputedLifetime,
        told?.events ?? [],
        told?.folders,
        seed.sinceZero,
      )
    : null;

  // The supplies that back no borrowing, which the card states apart
  // (lib/aave-v3/collateral-split.ts).
  const notCollateral = useMemo(() => aaveV3CardNotCollateral(liveView, chain, switches), [liveView, chain, switches]);

  // The tower's data feeds both the bars and their Explanation prose, so it's
  // computed once and shared rather than re-derived for each.
  const towerData = useMemo(
    () =>
      liveView
        ? computeAaveV3Economics(liveView, lifetimeEvents, undefined, precomputedLifetime, laneInterest, pastInterest)
        : null,
    [liveView, lifetimeEvents, precomputedLifetime, laneInterest, pastInterest],
  );

  const flowSeriesSource = useMemo(
    () => ({ path: "/api/aave-v3/flows/series", params: { wallet, market } }),
    [wallet, market],
  );
  // A closed account holds what its last event left, with no read of today.
  const balancesRead = !chainSettled || view?.status !== "open" || (chain != null && !chain.chainStale);
  const flowSeriesTimeline = useMemo(
    () =>
      flowSeries && !liveView?.figuresHeld
        ? aaveV3FlowSeriesTimeline(flowSeries, towerData, view?.priceByAddress, balancesRead)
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
    market,
    source: AAVE_V3_HEALTH_SOURCE,
    events: told?.events ?? null,
    liveHf: liveView?.status === "open" ? (liveView.healthFactor ?? null) : null,
    emode: switches?.emode ?? null,
    chartsShown: asking.asked,
  });
  const levels = usePriceLevels(asking, Boolean(fixture) || levelsRead({ timeline: flowTimeline }));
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
  // How a closed account's last life went, where the page holds its every
  // event, else its first event's date where the page knows it.
  const lives = useMemo(
    () => (wholeHistory && !partial && statesChainBalances(aaveEvents) ? aaveV3Lives(aaveEvents) : null),
    [wholeHistory, partial, aaveEvents],
  );
  const life = useMemo(
    () => (lives ? aaveFamilyLastLife(lives, aaveEvents) : seed.lastLife),
    [lives, aaveEvents, seed.lastLife],
  );
  const openedAt = useMemo(
    () => accountOpenedAt(historyWindow, aaveEvents, servedFolders),
    [historyWindow, aaveEvents, servedFolders],
  );
  // The account as its last life has it, for the overview, the menu's status
  // and the exports. The card's count counts transactions; its tip gives the events too.
  const cardView = useMemo(
    () =>
      pricedView &&
      lastLifeView(
        flowSeries ? { ...pricedView, eventTotal: flowSeries.totalEvents } : pricedView,
        life,
        lastLifeLiquidated(lives, aaveEvents, life),
      ),
    [pricedView, flowSeries, life, lives, aaveEvents],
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

  const loadedHistory = { events: aaveEvents, folders: servedFolders };
  const unlisted =
    cardView == null
      ? []
      : aaveFamilyUnlistedDebts(
          chain && !chain.chainStale ? chain : null,
          cardView.borrows,
          loadedHistory,
          cardView.priceByAddress,
        );
  // The timeline's numbers, whichever stretch of it is drawn.
  const numbers =
    list?.placed.numbers ??
    numbersOfRows(
      servedRows ?? timelineEvents.map((event) => ({ kind: "event" as const, event })),
      (opening?.totalEvents ?? 0) + 1,
    );
  // The export shapes: the card's ⋮.
  // The configurator log the markdown export's "Protocol changes" section reads.
  const configLog = useExportConfigLog(market);
  const exportScope = markdownHistoryScope(historyWindow, aaveEvents, servedFolders);
  const senders = aaveV3SendersText(aaveEvents, exportScope, servedFolders, opening);
  const tell = tellAaveV3Event({
    market,
    neighbours: read.neighbours,
    sharedBlocks: read.sharedBlocks,
    readBefore: read.readBefore,
    unlisted: unseenDebtOf(unlisted),
  });
  const exportPage = () =>
    readExportPage(
      {
        sortedEvents: aaveEvents,
        eventNumberOf: (e) => numbers.get(e.id) ?? 0,
        drawn: { rows: timelineEvents, unnumbered: list?.placed.extras },
        missing: emodeChangesMissing(read.switchesRead),
      },
      tell,
    );
  const exports = view
    ? aaveV3Exports({
        page: exportPage,
        configLog,
        wallet,
        marketName: MARKET_NAME[market] ?? "Core",
        view: cardView ?? view,
        chain,
        captions,
        pastLine: aaveV3PastText(chain, cardView?.priceByAddress),
        senders,
        events: aaveEvents,
        notes,
        liveNotes,
        notesFrom,
        csvFilename: `aave-v3-${market}-${wallet.slice(0, 10)}-activity.csv`,
        // A folder's members are not in the page's events, so a grouped page
        // reads the whole history for the CSV as a windowed one does.
        fetchAllEvents: historyWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        queued: {
          protocol: "aave-v3",
          params: { wallet, market },
          totalEvents: preloadTotal,
        },
        history: exportScope,
        scopeNote: exportScopeNote(historyWindow, aaveEvents, "this wallet's whole history", servedFolders),
      })
    : null;

  // The reserves the account holds now, once the position reads: the map's lit lines.
  const held = useMemo(
    () => (view ? [...view.supplies, ...view.borrows].map((r) => r.address.toLowerCase()) : null),
    [view],
  );

  const marketName = MARKET_NAME[market] ?? "Core";
  const noun = POSITION_NOUN["aave-v3"];
  const identityText = () => positionTitle("Aave V3", { market: marketName, noun, id: wallet });
  const name = positionName({ market: marketName, noun, id: wallet }).text;
  const closed = liveView ? liveView.status !== "open" : undefined;
  const ended = aaveV3EndedByTransfer(aaveEvents, servedFolders, historyWindow.state === "whole");
  const closing = closed ? aaveV3ClosingPrices(aaveEvents, servedFolders, poolIdentity) : undefined;
  const topRow = (
    <DetailTopRow
      closing={closing}
      session="aave-v3"
      wallet={wallet}
      owner={{ wallet, trail: aaveV3Trail(wallet), position: { market: marketName } }}
      assets={stripAssets}
      closed={closed ?? false}
      tools={false}
      showPrices={false}
      showStamp={false}
    />
  );
  const overview = cardView && (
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
        flows: { ...peakFlows, from: cardView.peaksFrom },
      }}
      market={market}
      chain={chain}
      history={loadedHistory}
      life={life}
      liquidations={liquidations}
      openedAt={openedAt}
      ended={ended}
      priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
      pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
      menu={
        <DetailMenu
          pill={{ noun }}
          menu={{
            leading: () => (
              <AaveFamilyHeadingMenuRows
                noun={noun}
                wallet={wallet}
                status={cardView.status}
                pagePath={`/ethereum/aave-v3/${wallet}?market=${market}`}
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
      map={
        first?.map && (
          <AaveV3FirstViewMap
            data={first.map}
            events={aaveEvents as AaveV3Event[]}
            wallet={wallet}
            market={market}
            held={held}
            detailHref={first.fullHref}
          />
        )
      }
    />
  );

  if (read.loading)
    return (
      <div className="py-8 space-y-6">
        {topRow}
        <PositionLoading />
      </div>
    );
  // `?view=first`: the overview alone, over the account's map.
  if (first && overview)
    return (
      <V3PoolProvider pool={poolIdentity}>
        <FlowFocusContext.Provider value={flowFocus}>
          <div className={FIRST_VIEW.page}>
            {topRow}
            {overview}
          </div>
          <ProvInspectorLayer />
        </FlowFocusContext.Provider>
      </V3PoolProvider>
    );
  return (
    <V3PoolProvider pool={poolIdentity}>
      <UnseenDebtProvider debts={unlisted}>
        <AaveV3PositionPage
          liveOut={!chainSettled}
          copies={{ tell, position: identityText }}
          positionNotice={cardView && <AaveV3AccountNotice view={cardView} chain={chain} settled={chainSettled} />}
          pastLine={aaveV3PastText(chain, cardView?.priceByAddress)}
          senders={senders}
          wallet={wallet}
          market={market}
          heading={topRow}
          overview={overview ?? <PositionsLegSlot status={read.positionsLeg} onRetry={read.retryTail} />}
          listed={read.known ?? aaveEvents}
          history={partial ? history : null}
          counted={read.countedIds}
          noted={read.seedIds}
          readBefore={read.readBefore}
          neighbours={read.neighbours}
          sharedBlocks={read.sharedBlocks}
          pool={poolIdentity}
          tower={towerData}
          flowTimeline={flowTimeline}
          flowSeries={flowSeriesSource}
          flowFocus={flowFocus}
          flowsRead={peakFlows.read}
          readFlowsAgain={readFlowsAgain}
          levels={levels}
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
    </V3PoolProvider>
  );
}

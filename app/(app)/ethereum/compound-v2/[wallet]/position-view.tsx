"use client";

// Compound V2 position detail: one account across the Comptroller's markets.
// Every value is chain-direct or chain-derived: position state and timeline
// replayed from the captured cToken events, and the risk figures (the share of
// the liquidation line, the account liquidity, the rates, the notice) read live
// from the protocol's own contracts via /api/chain/compound-v2/position:
// per-market balances and borrowBalanceStored, the Comptroller's oracle prices
// and collateral factors, and its getAccountLiquidity verdict. The tuple
// (liquidity, shortfall) is the chain fact; the ratio beside it is a labelled
// replica. One read covers the account's twenty markets, off the critical path:
// the overview and the timeline draw from the index first, and the debts
// upgrade from the last event's emitted accountBorrows to the live
// borrowBalanceStored where it lands (each row's `live` flag carries the basis
// into the receipts). The page's parts are drawn by
// components/protocol/compound-v2/position-page.tsx.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isCompoundV2Event } from "@/lib/shared/types/event-shape";
import { fetchCompoundV2Positions } from "@/lib/api/fetch-compound-v2-positions";
import type { CompoundV2PositionSummary } from "@/lib/sources/api/compound-v2-positions";
import {
  fetchCompoundV2Timeline,
  fetchCompoundV2GroupedTimeline,
  type CompoundV2GroupedTimelineResult,
} from "@/lib/api/fetch-compound-v2-timeline";
import { useLivePosition } from "@/hooks/useLivePosition";
import { useLevelsAsked, usePriceLevels } from "@/hooks/usePriceLevels";
import { levelsRead } from "@/lib/shared/health-read-gate";
import { useOpeningBalance } from "@/hooks/useOpeningBalance";
import { usePositionTail } from "@/hooks/usePositionTail";
import {
  lifetimeFiguresKnown,
  type TimelineWindow,
  TIMELINE_WINDOW_ROWS,
  type TimelineOpeningBalance,
  WHOLE_HISTORY,
} from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { fetchCompoundV2ChainPosition, type CompoundV2ChainResponse } from "@/lib/api/fetch-compound-v2-position";
import Link from "next/link";
import { useParams } from "next/navigation";
import { IndexNotice } from "@/components/shared/index-notice";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { interleaveRowPlan } from "@/lib/shared/timeline-folder";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { madeUpPlace } from "@/lib/shared/place-of-events";
import { groupedOf, usePlacedTimeline } from "@/hooks/usePlacedTimeline";
import type { TimelinePlaceResult } from "@/lib/api/fetch-timeline-place";
import {
  viewFromSummary,
  type CompoundV2PositionView,
} from "@/components/protocol/compound-v2/compound-v2-position-card";
import { CompoundV2AccountNotice } from "@/components/protocol/compound-v2/compound-v2-account-notice";
import {
  CompoundV2FirstView,
  unlistedOf,
  CompoundV2HeadingMenuRows,
} from "@/components/protocol/compound-v2/compound-v2-first-view";
import { CompoundV2PositionPage } from "@/components/protocol/compound-v2/position-page";
import { DetailMenu } from "@/components/shared/position-card";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { shortAddr } from "@/lib/shared/format-event";
import type { CompoundV2LiveRead } from "@/components/protocol/compound-v2/compound-v2-risk-slot";
import { compoundV2WithLiveDebts } from "@/lib/compound-v2/live-view";
import { compoundV2Exports } from "@/components/protocol/compound-v2/compound-v2-export-menu";
import { compoundV2LifetimeWithOpening, computeCompoundV2CardCaptions } from "@/lib/compound-v2/economics";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import { useCompoundV2Stretches, useNumberedEvents } from "@/hooks/useCompoundV2Stretches";
import { UnseenDebtProvider } from "@/components/shared/unlisted-debt-context";
import type { CompoundV2Days, CompoundV2Life } from "@/lib/compound-v2/flow-days";
import { compoundV2PeakLines, compoundV2TotalsStories } from "@/lib/compound-v2/flow-totals";
import { useCompoundV2Flows, type CompoundV2FixturePrices } from "@/hooks/useCompoundV2Flows";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { compoundV2PriceProv } from "@/lib/compound-v2/event-provenance";
import { externalActor } from "@/lib/shared/external-actor";
import { liquidationStories } from "@/lib/shared/ctoken-liquidation-story";
import { balancePeaks, withBalancePeaks } from "@/lib/shared/ctoken-peaks";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the pane and the timeline's cards, which hold the receipts scopes";

interface CompoundV2PositionViewProps {
  /** Already lower-cased and address-shaped — the server route rejected
   *  anything else with a 404 before this component existed. */
  wallet: string;
  initialPosition: CompoundV2PositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — an account with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The grouped answer WHOLE, when the load read its history as ROWS (the
   *  default; `?folders=0` reads the flat window). Its row plan puts the
   *  folders back between the ungrouped events, and its folders carry the
   *  arithmetic the whole-history reductions read. */
  initialGrouped: CompoundV2GroupedTimelineResult | null;
  /** The newest rows, where the backend reads the history by place: the list
   *  then grows from them (hooks/usePlacedTimeline.ts). On an event's page, the
   *  rows round an event the newest rows do not hold. */
  initialPlace?: TimelinePlaceResult | null;
  /** The account's days with events, where the rows are not its whole history:
   *  the scrubber is drawn from them, and the history is read after the page
   *  shows. */
  initialDays?: CompoundV2Days | null;
  /** An event page's: what its figures need of the life, where its rows are read
   *  round the event. */
  initialLife?: CompoundV2Life | null;
  /** The rows round the event were asked for and not read. */
  eventFailed?: boolean;
  /** The history is too long for the backend to read by place. */
  tooLong?: boolean;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A page fixture's live account read (`?fixture=`), in place of the
   *  client's; null where the fixture has none. */
  fixtureChain?: CompoundV2ChainResponse | null;
  /** The same fixture's oracle prices. */
  fixturePrices?: CompoundV2FixturePrices;
  /** Every event of a fixture the page opens by place, ascending. */
  fixtureLife?: BaseActivityEvent[];
}

export default function CompoundV2PositionView({
  wallet,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialGrouped,
  initialPlace = null,
  initialDays = null,
  initialLife = null,
  eventFailed = false,
  tooLong = false,
  initialPositionsFailed = false,
  fixtureChain,
  fixturePrices,
  fixtureLife,
}: CompoundV2PositionViewProps) {
  // The event route draws the heading and the event's card in page mode with
  // the shared column.
  const eventId = useParams<{ eventId?: string }>()?.eventId;
  const onEventPage = eventId != null;
  const [view, setView] = useState<CompoundV2PositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  // The live per-account read (Comptroller verdict / balances / rates), off
  // the critical path (lib/shared/live-read.ts): its wait ends on an answer,
  // on a stale one and on a throw, and the figures it feeds then draw a dash
  // while the index-derived layer still renders.
  const { chain, settled: chainSettled } = useLivePosition<CompoundV2ChainResponse>({
    position: wallet || null,
    fixture: fixtureChain,
    read: () => fetchCompoundV2ChainPosition({ wallet }),
  });
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  // What the page states of the whole history reads the rows it opened on; the
  // list alone grows.
  const [opened] = useState(() => (initialPlace ? groupedOf(initialPlace, onEventPage) : null));
  const [madeUp] = useState(() => fixtureLife && madeUpPlace(fixtureLife, initialEvents?.length ?? 0));
  const list = usePlacedTimeline({
    seed: initialPlace ?? madeUp?.seed ?? null,
    path: "/api/compound-v2/timeline/place",
    params: { wallet },
    reader: madeUp?.reader,
  });
  const { events, cutoffBlock, groupedTail, loading, positionsLeg, tailFailed, retryTail } = usePositionTail({
    name: "compound-v2",
    position: wallet || null,
    seeded: {
      events: opened?.events ?? initialEvents,
      cutoffBlock: initialCutoffBlock,
      grouped: opened && initialPlace ? { ...initialPlace, ...opened, wallet } : initialGrouped,
      positionsFailed: initialPositionsFailed,
    },
    positions: () => fetchCompoundV2Positions({ wallet, limit: 1 }),
    onPositions: (got) => setView(got.data[0] ? viewFromSummary(got.data[0]) : null),
    flat: () => fetchCompoundV2Timeline(wallet, { recent: TIMELINE_WINDOW_ROWS }),
    grouped: () => fetchCompoundV2GroupedTimeline(wallet),
  });

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: initialOpening,
    path: "/api/compound-v2/timeline/summary",
    params: { wallet },
  });

  const live: CompoundV2LiveRead = chain ?? (chainSettled ? "failed" : null);

  // Upgrade the debt rows to the live borrowBalanceStored when the chain read
  // landed — the `live` flag routes each row (and the interest split) onto the
  // live-lane provenance. Supplies keep the listing row's chain read (same
  // exchangeRateStored basis).
  const liveView = useMemo<CompoundV2PositionView | null>(() => {
    if (!view || !chain || view.status !== "open") return view;
    return compoundV2WithLiveDebts(view, chain);
  }, [view, chain]);

  const v2Events = useMemo(() => events.filter(isCompoundV2Event), [events]);
  // The tx-sibling seam: each card reaches its same-tx peers so a seize leg can
  // name the debt market of the liquidation it belongs to.
  const siblingsByTx = useMemo(
    () => groupEventsByTx(list ? list.known.filter(isCompoundV2Event) : v2Events),
    [list, v2Events],
  );

  // The served list as ROWS, from the same answer as `v2Events`.
  const servedRows = useMemo(
    () => (groupedTail ? interleaveRowPlan(groupedTail.rowPlan, v2Events) : undefined),
    [groupedTail, v2Events],
  );
  /** The folders the index served, whole and unfiltered: the third
   *  contributor to the page's partition, which every whole-history reduction
   *  below adds to `opening + events`. */
  const servedFolders = useMemo(
    () => (servedRows ? servedRows.flatMap((row) => (row.kind === "folder" ? [row.folder] : [])) : null),
    [servedRows],
  );
  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: a month the loaded
  // rows do not hold is read from the index as its segment
  // (hooks/useTimelineSegment.ts). The preload stays the page's whole-history
  // record; the timeline alone swaps.
  const { tl, segments, readFolderMembers } = useTimelineSegment({
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    events: v2Events,
    groupedTail,
    servedRows,
    servedFolders,
    opening,
    historyWindow,
    isEvent: isCompoundV2Event,
    list,
    readGrouped: (span, signal) => fetchCompoundV2GroupedTimeline(wallet, { span, signal }),
    readFlat: (span) => fetchCompoundV2Timeline(wallet, { span }),
    folderPath: "/api/compound-v2/timeline/folder",
    folderParams: list ? { wallet, life: "1" } : { wallet },
    storageKey: `compound-v2-${wallet}`,
    protocolKey: "compound-v2",
  });

  // The event page's rows round its event are a stretch of the history.
  const roundEvent = (onEventPage || madeUp != null) && list?.placed.gapped === true;
  const heldWindow: TimelineWindow = roundEvent
    ? { state: "pending", cutoffBlock: v2Events[0]?.blockNumber ?? 0, opening: null }
    : historyWindow;

  // ⚠️ On a windowed page every lifetime surface must read the MERGED history,
  // not the window's. `lifetimeEvents` is undefined until the opening balance
  // is known, and the reducers treat an absent event list as "no lifetime
  // layer" rather than as an empty one — so the surfaces state nothing while
  // they cannot state the whole, which is the only correct answer between the
  // two requests.
  const lifetimeKnown = lifetimeFiguresKnown(heldWindow);
  const lifetimeEvents = lifetimeKnown ? v2Events : undefined;
  const precomputedLifetime = useMemo(
    () => compoundV2LifetimeWithOpening(v2Events, opening, servedFolders),
    [v2Events, opening, servedFolders],
  );

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    if (fixtureLife) return { events: fixtureLife.filter(isCompoundV2Event), missing: 0 };
    const res = await fetchCompoundV2Timeline(wallet);
    const served = (res.events ?? []).filter(isCompoundV2Event);
    // The proxy's page cap, passed through rather than absorbed: a download
    // that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.totalEvents ?? served.length) - served.length, 0),
    };
  }, [wallet]);

  // Stat captions (accrued interest, borrow rate) — the event stream feeds the
  // interest splits; the rates ride the listing row's per-market chain read.
  // A card's liquidation stories and a closed card's peaks need every row on
  // the page.
  const wholeRows = heldWindow.state === "whole" && (servedFolders?.length ?? 0) === 0 && v2Events.length > 0;

  // The Lifetime flows panel replays the account's whole history
  // (lib/shared/ctoken-flows.ts): the page's rows where they are all of it,
  // else the flat history read once (the CSV's read); a read the row ceiling
  // cut short is a failed read.
  // The health view's reads wait until the reader asks for the liquidation
  // prices (lib/shared/health-read-gate.ts).
  const asking = useLevelsAsked();
  // A list read by place never holds every row; the flows' read does.
  const [everyEvent, setEveryEvent] = useState<BaseActivityEvent[] | null>(null);
  const byPlace = list != null;
  const fetchForFlows = useCallback(async () => {
    const got = await fetchAllHistory();
    if (byPlace && got.missing === 0) setEveryEvent(got.events);
    return got;
  }, [fetchAllHistory, byPlace]);
  const whole = useMemo(
    () => (wholeRows ? v2Events : (everyEvent?.filter(isCompoundV2Event) ?? null)),
    [wholeRows, v2Events, everyEvent],
  );
  const exported =
    everyEvent && whole
      ? { events: whole, window: WHOLE_HISTORY, folders: undefined }
      : { events: v2Events, window: heldWindow, folders: servedFolders };
  const flows = useCompoundV2Flows({
    wholeEvents: wholeRows ? v2Events : null,
    fetchAll: fetchForFlows,
    days: initialDays,
    life: wholeRows ? null : initialLife,
    open: view ? view.status === "open" : null,
    tells: view != null && (view.status !== "open" || view.everLiquidated),
    chain,
    chainFailed: live === "failed" || chain?.chainStale === true,
    todayPrices: view?.priceByMarket,
    fixedPrices: view?.priceFixedByMarket,
    wallet,
    viewed: eventId && decodeURIComponent(eventId),
    chartsShown: asking.asked,
    fixturePrices,
  });
  const { served } = flows.told;
  const numbered = useNumberedEvents(list);
  const stretches = useCompoundV2Stretches({
    wallet,
    on: !wholeRows && (initialDays != null || initialLife != null),
    readsPrices: onEventPage,
    held: numbered.held,
    flows,
  });
  const { keep } = numbered;
  const readMembers = useCallback<typeof readFolderMembers>(
    async (ask) => {
      const got = await readFolderMembers(ask);
      keep(got);
      return got;
    },
    [readFolderMembers, keep],
  );
  const levels = usePriceLevels(asking, levelsRead(flows));

  // What each liquidation did, and a closed card's peaks as each row's balance
  // before and after it (interest included), where the page holds every row.
  const cardView = useMemo<CompoundV2PositionView | null>(() => {
    if (!liveView) return liveView;
    // Each market's last borrow, repay or liquidation row: the block its
    // emitted debt stands at, named where the live read has not reached it.
    // Only from the server's days or every row: a folder or a window can hide the
    // row the debt comes from, and then no block is named.
    const debtBlockByMarket: Record<string, number> = {};
    for (const m of initialDays?.markets ?? [])
      if (m.lastDebtBlock != null) debtBlockByMarket[m.market] = m.lastDebtBlock;
    for (const e of whole ?? []) {
      const d = e.context.data;
      if (d.side !== "debt" || d.debtAfter == null) continue;
      debtBlockByMarket[d.market] = Math.max(debtBlockByMarket[d.market] ?? 0, e.blockNumber);
    }
    const counted = { ...liveView, eventTotal: lifetimeKnown ? tl.totalCount : undefined, debtBlockByMarket };
    if (served)
      return {
        ...counted,
        liquidations: compoundV2TotalsStories(served),
        ...(liveView.status === "open"
          ? {}
          : {
              peakSupplies: compoundV2PeakLines(served, liveView.peakSupplies, "supply"),
              peakBorrows: compoundV2PeakLines(served, liveView.peakBorrows, "debt"),
            }),
      };
    if (!whole) return counted;
    const liquidations = liquidationStories(
      whole.map((e) => {
        const d = e.context.data;
        return {
          timestamp: e.timestamp,
          txHash: e.txHash,
          kind:
            d.eventType === "liquidation" || d.eventType === "repay" || d.eventType === "borrow"
              ? d.eventType
              : "other",
          market: d.market,
          symbol: d.marketSymbol,
          amount: d.assetsDelta != null ? Math.abs(Number(d.assetsDelta)) : undefined,
          debtBefore: d.debtBefore != null ? Number(d.debtBefore) : undefined,
          debtAfter: d.debtAfter != null ? Number(d.debtAfter) : undefined,
          byOwner: externalActor({ txFrom: d.txFrom, poolCaller: d.caller }, e.wallet) == null,
        };
      }),
    );
    if (liveView.status === "open") return { ...counted, liquidations };
    const peaks = balancePeaks(
      whole.map((e) => {
        const d = e.context.data;
        return {
          market: d.market,
          decimals: COMPOUND_V2_MARKET_BY_KEY[d.market]?.decimals ?? 18,
          side: d.side,
          supplyBefore: d.supplyBefore,
          supplyAfter: d.supplyAfter,
          debtBefore: d.debtBefore,
          debtAfter: d.debtAfter,
        };
      }),
    );
    return {
      ...counted,
      liquidations,
      peakSupplies: withBalancePeaks(liveView.peakSupplies, peaks, "supply"),
      peakBorrows: withBalancePeaks(liveView.peakBorrows, peaks, "debt"),
    };
  }, [liveView, whole, served, initialDays, lifetimeKnown, tl.totalCount]);

  const captions = liveView ? computeCompoundV2CardCaptions(liveView, lifetimeEvents, precomputedLifetime) : null;

  // The top row's price dropdown: the on-chain oracle price of each
  // market the account currently touches. Deduped by the underlying token
  // (the two WBTC markets share one asset; cETH keys on its own market).
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view || view.status !== "open") return [];
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    for (const r of [...view.supplies, ...view.borrows]) {
      const cat = COMPOUND_V2_MARKET_BY_KEY[r.market];
      const address = (cat?.underlying ?? cat?.ctoken ?? r.market).toLowerCase();
      if (seen.has(address)) continue;
      seen.add(address);
      const p = view.priceByMarket?.[r.market];
      if (typeof p === "number" && p > 0)
        out.push({
          symbol: r.symbol,
          address,
          price: p,
          info: compoundV2PriceProv(r.symbol, view.priceFixedByMarket?.[r.market] === true, {
            cSymbol: r.cSymbol,
            price: p,
            read: view.marketRead,
          }),
        });
    }
    return out;
  }, [view]);

  const exports = liveView
    ? compoundV2Exports({
        wallet,
        view: liveView,
        chain,
        events: exported.events,
        csvFilename: `compound-v2-${wallet.slice(0, 10)}-activity.csv`,
        // A folder's members are not in the page's events, so a grouped page
        // reads the whole history for the CSV as a windowed one does.
        fetchAllEvents: heldWindow.state === "whole" && !servedFolders?.length ? undefined : fetchAllHistory,
        queued: {
          protocol: "compound-v2",
          params: { wallet },
          totalEvents: lifetimeFiguresKnown(heldWindow) ? tl.totalCount : null,
        },
        history: markdownHistoryScope(exported.window, exported.events, exported.folders),
        scopeNote: exportScopeNote(
          exported.window,
          exported.events,
          "this wallet's whole history",
          exported.folders,
          exported.window === heldWindow && roundEvent,
        ),
      })
    : null;

  const noun = POSITION_NOUN["compound-v2"];
  const named = { noun, id: wallet };
  const identityText = () => positionTitle("Compound V2", named);
  const name = positionName(named).text;
  const closed = liveView ? liveView.status !== "open" : undefined;
  const topRow = (
    <DetailTopRow
      closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
      session="compound-v2"
      wallet={wallet}
      owner={{ wallet, position: {} }}
      assets={stripAssets}
      closed={closed ?? false}
      tools={false}
      {...(onEventPage ? {} : { showPrices: false, showStamp: false })}
    />
  );
  // A page with no position to draw: its heading over what the reads said.
  const bare = (body: ReactNode) => (
    <div className="space-y-6 py-8">
      {topRow}
      {body}
    </div>
  );

  if (loading) return bare(<PositionLoading />);
  // The timeline stands under the overview, or under the position's slot while
  // the positions leg is read or failed; the "has no position" line is for a
  // positions read that answered with no row beside an empty timeline.
  if (!liveView && positionsLeg === "ready" && events.length === 0)
    return bare(
      tailFailed ? (
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={retryTail} />
      ) : (
        <div className="py-12 text-center">
          <p className="mb-3 text-lg text-foreground">
            <span className="font-mono">{shortAddr(wallet)}</span> has no Compound V2 position
          </p>
          <p className="text-sm text-rb-500">
            <Link href="/ethereum/compound-v2" className={FOOT_LINK}>
              Browse Compound V2 positions
            </Link>
          </p>
        </div>
      ),
    );
  const history = { events: v2Events, folders: servedFolders };
  return (
    <UnseenDebtProvider debts={cardView == null ? [] : unlistedOf(cardView, live, history)}>
      <CompoundV2PositionPage
        wallet={wallet}
        heading={topRow}
        overview={
          cardView ? (
            <CompoundV2FirstView
              v={cardView}
              live={live}
              captions={captions ?? undefined}
              flows={flows}
              history={history}
              priceAssets={stripAssets}
              menu={
                <DetailMenu
                  pill={{ noun }}
                  menu={{
                    leading: () => (
                      <CompoundV2HeadingMenuRows
                        v={cardView}
                        flows={flows}
                        noun={noun}
                        wallet={wallet}
                        pagePath={`/ethereum/compound-v2/${wallet}`}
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
        positionNotice={cardView && <CompoundV2AccountNotice view={cardView} live={live} />}
        onEventPage={onEventPage}
        pinnedRead={eventFailed ? "failed" : undefined}
        siblings={siblingsByTx}
        read={liveView != null}
        flows={flows}
        byDays={initialDays != null}
        stretches={stretches}
        levels={levels}
        tl={tl}
        closed={closed}
        segments={segments}
        placed={list?.placed}
        tooLong={tooLong}
        readFolderMembers={readMembers}
        emptyLabel={tailFailed ? <IndexNotice className="" onRetry={retryTail} /> : undefined}
      />
    </UnseenDebtProvider>
  );
}

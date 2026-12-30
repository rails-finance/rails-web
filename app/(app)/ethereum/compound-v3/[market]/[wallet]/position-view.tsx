"use client";

// Compound V3 (Comet) position detail — the addressable per-(market, wallet)
// deep view. Comet is siloed per base asset (cUSDCv3 / cWETHv3 / cUSDTv3 are
// separate contracts, each with its own shared health), and a wallet holds AT
// MOST ONE position per market — so (market, wallet) is the clean unit for
// "this position," the same shape Aave V4 uses for its spokes. The wallet's
// other markets live on the listing-filtered view at /compound?q=<wallet> —
// that page is the market chooser.
//
// Every value below is chain-direct or chain-derived: position state + timeline
// replayed from the captured Comet events, and the risk surfaces (health factor,
// runway, borrow capacity, market rates, the position narration) read live from
// the market's Comet contract via /api/chain/compound/position (balanceOf /
// collateralBalanceOf / getAssetInfo / getPrice — plus the contract's OWN
// isBorrowCollateralized / isLiquidatable verdicts, verified against the derived
// arithmetic by scripts/verify-compound-v3-chain.mjs). The Lifetime flows panel
// replays the position's whole history (lib/compound/flows.ts), each flow at
// Comet's own oracle price at its block. The page's parts are drawn by
// components/protocol/compound/position-page.tsx.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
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
import { useParams } from "next/navigation";
import { IndexNotice } from "@/components/shared/index-notice";
import { interleaveRowPlan } from "@/lib/shared/timeline-folder";
import { useTimelineSegment } from "@/hooks/useTimelineSegment";
import { RailRouteFilterNotice, useRailRouteFilter } from "@/components/shared/rail-map/route-filter";
import type { CompoundBoxFilter } from "@/lib/compound-v3/rail-one-map";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { previousEventById, previousEventByTx } from "@/lib/compound/row-facts";
import { compoundClosingPrices } from "@/lib/compound/closing-prices";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { cometPriceProv } from "@/lib/compound/event-provenance";
import { useWalletContext } from "@/components/nav/wallet-context";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { shortAddr } from "@/lib/shared/format-event";
import { marketOf } from "@/lib/compound/asset-catalog";
import { viewFromSummary, type CompoundPositionView } from "@/components/protocol/compound/compound-position-card";
import { CompoundAccountNotice } from "@/components/protocol/compound/compound-account-notice";
import { UnseenDebtProvider } from "@/components/shared/unlisted-debt-context";
import { compoundLifeOf } from "@/lib/compound/life";
import {
  CompoundFirstView,
  CompoundHeadingMenuRows,
  unlistedOf,
} from "@/components/protocol/compound/compound-first-view";
import { CompoundV3PositionPage } from "@/components/protocol/compound/position-page";
import { DetailMenu } from "@/components/shared/position-card";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { decodeEventId } from "@/lib/shared/page-metadata";
import type { CompoundLiveRead } from "@/components/protocol/compound/compound-risk-slot";
import { useCompoundFlows, type CompoundFixturePrices } from "@/hooks/useCompoundFlows";
import type { CompoundLive } from "@/lib/compound/flows";
import { compoundSendersText } from "@/lib/compound/other-senders";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { heldTimeline, readExportPage } from "@/lib/shared/export-page";
import { tellCompoundEvent } from "@/lib/compound/export-events";
import { compoundExports } from "@/components/protocol/compound/compound-export-menu";
import { COMPOUND_V3_TERMS } from "@/lib/compound/product";
import { compoundV3Trail } from "@/components/protocol/compound/compound-v3-trail";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the pane and the timeline's cards, which hold the receipts scopes";

/** The account with its balance from the live Comet read, where that has
 *  landed: every figure of the overview is then of one block (interest ticks
 *  between two reads). */
function withLiveBalance(
  indexView: CompoundPositionView,
  chain: CompoundMarketChainResponse | null,
): CompoundPositionView {
  if (!chain || chain.chainStale || indexView.status !== "open") return indexView;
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
  /** A page fixture's live Comet read (`?fixture=`), in place of the client's;
   *  null where the fixture has none. */
  fixtureChain?: CompoundMarketChainResponse | null;
  /** The same fixture's oracle prices. */
  fixturePrices?: CompoundFixturePrices;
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
  fixtureChain,
  fixturePrices,
}: CompoundPositionViewProps) {
  const marketLabel = marketOf(market).label;
  const eventId = useParams<{ eventId?: string }>()?.eventId;
  // The wallet's other positions = the listing filtered to this wallet. The
  // listing's free-text search decodes from the `q` param (BaseListFilters.q →
  // decodeListFilters), so `?q=<wallet>` is what actually pre-fills the search
  // and filters the rows — and it trips the listing's onFilters wallet-pill
  // dispatch. (The listing has no `wallet`/`ownerAddress` param.)
  const walletFilterHref = `/ethereum/compound-v3?q=${wallet}`;

  const [view, setView] = useState<CompoundPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  // The live Comet read (health / capacity / rates) for this market, off the
  // critical path (lib/shared/live-read.ts): its wait ends on an answer, on a
  // stale one and on a throw, and the figures it feeds then draw a dash while
  // the index-derived layer still renders.
  const { chain, settled: chainSettled } = useLivePosition<CompoundMarketChainResponse>({
    position: wallet && market ? `${market}:${wallet}` : null,
    fixture: fixtureChain,
    read: () => fetchCompoundPosition({ wallet, market }),
  });
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  // Surface the wallet in the header pill (the Aave V4 treatment), so the nav
  // chrome reads the same on the detail page as on the wallet-filtered chooser.
  const { setWallets } = useWalletContext();
  useEffect(() => {
    if (!/^0x[a-f0-9]{40}$/.test(wallet ?? "")) return;
    setWallets([wallet], { [wallet]: null });
  }, [wallet, setWallets]);

  const { events, cutoffBlock, groupedTail, loading, positionsLeg, tailFailed, retryTail } = usePositionTail({
    name: "compound-v3",
    position: wallet && market ? `${market}:${wallet}:${boxAsked}` : null,
    seeded: {
      events: initialEvents,
      cutoffBlock: initialCutoffBlock,
      grouped: initialGrouped,
      positionsFailed: initialPositionsFailed,
    },
    positions: () => fetchCompoundPositions({ wallet, market, limit: 1 }),
    onPositions: (got) => setView(got.data[0] ? viewFromSummary(got.data[0]) : null),
    flat: () => fetchCompoundTimeline(wallet, { market, recent: TIMELINE_WINDOW_ROWS }),
    // One map line's filter reads the events, as the server's half does.
    grouped: boxAsked ? null : () => fetchCompoundGroupedTimeline(wallet, market),
  });

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: initialOpening,
    path: "/api/compound/timeline/summary",
    // Both, since the wallet's opening balance over every market is not this one's.
    params: { wallet, market },
  });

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
  // ── ONE SEGMENT OF TIME, navigated by month ─────────────────────────────
  // Decision 0019, amendments 2026-09-24 and 2026-09-25: a month the loaded
  // rows do not hold is read from the index as its segment
  // (hooks/useTimelineSegment.ts). The preload stays the page's whole-history
  // record; the timeline alone swaps.
  // A one map line's filter (ui-jobs 998): the other rows hide after
  // numbering, as on the Aave V3 wallet page.
  const lineFilter = useRailRouteFilter(compoundEvents, boxFilter?.txs, ["box", "by", "fixture"]);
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
  const cardView = useMemo(() => (view ? withLiveBalance(view, chain) : null), [view, chain]);
  const exportScope = markdownHistoryScope(historyWindow, compoundEvents, servedFolders);
  const senders = compoundSendersText(compoundEvents, exportScope, servedFolders, opening);
  const exports = cardView
    ? compoundExports({
        wallet,
        views: [cardView],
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
        history: exportScope,
        senders,
        page: () => readExportPage(heldTimeline(compoundEvents, exportScope), tell),
        scopeNote: exportScopeNote(
          historyWindow,
          compoundEvents,
          "this wallet's whole history in this market",
          servedFolders,
        ),
      })
    : null;
  // The health view's reads wait until the reader asks for the liquidation
  // prices (lib/shared/health-read-gate.ts).
  const asking = useLevelsAsked();
  const flows = useCompoundFlows({
    wholeEvents: flowWhole ? compoundEvents : null,
    fetchAll: fetchAllHistory,
    deployment: "ethereum",
    market: cometMarket,
    open: view?.status === "open",
    live: flowLive,
    chainFailed: live === "failed" || chain?.chainStale === true,
    chain,
    chartsShown: asking.asked,
    viewed: eventId && decodeEventId(eventId),
    fixturePrices,
  });
  const levels = usePriceLevels(asking, levelsRead(flows));
  const neighbours = useMemo(
    () => ({ siblings: siblingsByTx, previous: previousById, previousTx: previousByTx, folders: servedFolders }),
    [siblingsByTx, previousById, previousByTx, servedFolders],
  );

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

  const noun = POSITION_NOUN.compound;
  const named = { noun, id: wallet, market: marketLabel };
  const tell = tellCompoundEvent(siblingsByTx);
  const identityText = () => positionTitle("Compound V3", named);
  const name = positionName(named).text;
  const closed = view ? view.status !== "open" : undefined;
  const closing =
    closed && view
      ? compoundClosingPrices(flows.replay, { comet: view.comet, marketLabel: view.marketLabel }, servedFolders)
      : undefined;
  const topRow = (
    <DetailTopRow
      closing={closing}
      session="compound"
      wallet={wallet}
      owner={{ wallet, trail: compoundV3Trail(wallet), position: named }}
      assets={stripAssets}
      pricesSubject={COMPOUND_V3_TERMS.position.one}
      closed={closed ?? false}
      tools={false}
      showPrices={false}
      showStamp={false}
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
  // positions read that answered with no row.
  if (!view && positionsLeg === "ready")
    return bare(
      tailFailed ? (
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={retryTail} />
      ) : (
        <div className="py-12 text-center">
          <p className="mb-3 text-lg text-foreground">
            <span className="font-mono">{shortAddr(wallet)}</span> has no {marketLabel} position
          </p>
          <p className="text-sm text-rb-500">
            <Link href={walletFilterHref} className={FOOT_LINK}>
              See this wallet&rsquo;s other positions
            </Link>
          </p>
        </div>
      ),
    );
  const history = { events: compoundEvents, folders: servedFolders };
  return (
    <UnseenDebtProvider debts={cardView == null ? [] : unlistedOf(cardView, live, history, compoundLifeOf(flows))}>
      <CompoundV3PositionPage
        copies={{ tell, position: identityText }}
        liveOut={!chainSettled}
        wallet={wallet}
        market={cometMarket}
        heading={topRow}
        overview={
          cardView ? (
            <CompoundFirstView
              v={cardView}
              live={live}
              flows={flows}
              history={history}
              priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
              pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
              menu={
                <DetailMenu
                  pill={{ noun }}
                  menu={{
                    leading: () => (
                      <CompoundHeadingMenuRows
                        v={cardView}
                        flows={flows}
                        noun={noun}
                        wallet={wallet}
                        pagePath={`/ethereum/compound-v3/${market}/${wallet}`}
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
        positionNotice={cardView && <CompoundAccountNotice view={cardView} live={live} />}
        neighbours={neighbours}
        read={view != null}
        flows={flows}
        levels={levels}
        senders={senders}
        tl={tl}
        closed={closed}
        segments={segments}
        readFolderMembers={readFolderMembers}
        retryHistory={tailFailed ? retryTail : undefined}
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
      />
    </UnseenDebtProvider>
  );
}

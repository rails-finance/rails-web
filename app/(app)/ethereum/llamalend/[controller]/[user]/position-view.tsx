"use client";

// LlamaLend position detail: one borrower in one market. The route is two
// segments because the Controller keys a position by the pair, and each
// Controller is an isolated market; /llamalend/[user] alone is a 404.
//
// The position and its timeline are the index's replay of the Controller's
// events. What no event carries is the live read's
// (/api/chain/llamalend/position): what the AMM has converted, the health and
// where the price stands against the bands. The first paint does not wait for
// it, and its answer replaces the index's balances. The page's parts are drawn
// by components/protocol/llamalend/position-page.tsx.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isLlamalendEvent } from "@/lib/shared/types/event-shape";
import { fetchLlamalendPositions } from "@/lib/api/fetch-llamalend-positions";
import type { LlamalendPositionSummary } from "@/lib/sources/api/llamalend-positions";
import { fetchLlamalendTimeline } from "@/lib/api/fetch-llamalend-timeline";
import { useLivePosition } from "@/hooks/useLivePosition";
import { useLevelsAsked, usePriceLevels } from "@/hooks/usePriceLevels";
import { useOpeningBalance } from "@/hooks/useOpeningBalance";
import { usePositionTail } from "@/hooks/usePositionTail";
import { TIMELINE_WINDOW_ROWS, type TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { fetchLlamalendChainPosition, type LlamalendChainResponse } from "@/lib/api/fetch-llamalend-position";
import { IndexNotice } from "@/components/shared/index-notice";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import {
  viewFromSummary,
  type LlamalendPositionView as LlamalendView,
} from "@/components/protocol/llamalend/llamalend-position-card";
import { LlamalendFirstView, LlamalendHeadingMenuRows } from "@/components/protocol/llamalend/llamalend-first-view";
import { LlamalendPositionNotice } from "@/components/protocol/llamalend/llamalend-position-notice";
import { LlamalendPositionPage } from "@/components/protocol/llamalend/position-page";
import { DetailMenu, type PositionCardExports } from "@/components/shared/position-card";
import { fitExportPage, readExportPage } from "@/lib/shared/export-page";
import { tellLlamalendEvent } from "@/lib/llamalend/export-events";
import { llamalendPositionToMarkdown } from "@/lib/llamalend/position-to-markdown";
import { llamalendSoftLiq } from "@/lib/llamalend/economics";
import { useLlamalendFlows, type LlamalendFixtureReads } from "@/hooks/useLlamalendFlows";
import {
  llamalendLoanMarks,
  llamalendLastLoan,
  llamalendNextRowMap,
  llamalendBlockPlaces,
  llamalendPreviousStatedMap,
} from "@/lib/llamalend/event-figures";
import { llamalendLiveView } from "@/lib/llamalend/live-view";
import { llamalendClosingPrices } from "@/lib/llamalend/closing-prices";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { llamalendOraclePriceProv } from "@/lib/llamalend/live-provenance";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { shortAddr } from "@/lib/shared/format-event";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the pane and the timeline's cards, which hold the receipts scopes";

interface LlamalendPositionViewProps {
  /** The market's own Controller, normalised by the server route — anything
   *  that is not an address answered 404 before this component existed. */
  controller: string;
  /** The borrower, same. */
  user: string;
  initialPosition: LlamalendPositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — a borrower with no captured events in this market — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A page fixture's live read (`?fixture=`), in place of the client's; null
   *  where the fixture has none. */
  fixtureChain?: LlamalendChainResponse | null;
  /** The same fixture's per-block and config-log reads. */
  fixtureReads?: LlamalendFixtureReads;
}

export default function LlamalendPositionView({
  controller,
  user,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialPositionsFailed = false,
  fixtureChain,
  fixtureReads,
}: LlamalendPositionViewProps) {
  const [view, setView] = useState<LlamalendView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  // The live read (health, bands, what the AMM converted), off the critical
  // path (lib/shared/live-read.ts): its wait ends on an answer, on a stale one
  // and on a throw.
  const { chain, settled: chainSettled } = useLivePosition<LlamalendChainResponse>({
    position: `${controller}:${user}`,
    fixture: fixtureChain,
    read: () => fetchLlamalendChainPosition({ controller, user }),
  });
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  const { events, cutoffBlock, loading, positionsLeg, tailFailed, retryTail } = usePositionTail({
    name: "llamalend",
    position: controller && user ? `${controller}:${user}` : null,
    seeded: { events: initialEvents, cutoffBlock: initialCutoffBlock, positionsFailed: initialPositionsFailed },
    positions: () => fetchLlamalendPositions({ controller, user, limit: 1 }),
    onPositions: (got) => setView(got.data[0] ? viewFromSummary(got.data[0]) : null),
    flat: () => fetchLlamalendTimeline(controller, user, { recent: TIMELINE_WINDOW_ROWS }),
  });

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: initialOpening,
    path: "/api/llamalend/timeline/summary",
    params: { controller, user },
  });

  // The card's view on the live read (lib/llamalend/live-view.ts).
  const liveView = useMemo<LlamalendView | null>(
    () =>
      llamalendLiveView(
        view,
        chain,
        events.reduce((newest, e) => Math.max(newest, e.blockNumber), 0),
      ),
    [view, chain, events],
  );

  const llamalendEvents = useMemo(() => events.filter(isLlamalendEvent), [events]);
  const previousStated = useMemo(() => llamalendPreviousStatedMap(llamalendEvents), [llamalendEvents]);
  const places = useMemo(() => llamalendBlockPlaces(llamalendEvents), [llamalendEvents]);
  const nextRows = useMemo(() => llamalendNextRowMap(llamalendEvents), [llamalendEvents]);
  // The latest loan and the ones before it; read only over the whole history.
  const lastLoan = useMemo(
    () => (cutoffBlock == null ? llamalendLastLoan(llamalendEvents, liveView?.status === "open") : null),
    [llamalendEvents, cutoffBlock, liveView?.status],
  );
  // Which row opens or closes each loan; read only over the whole history.
  const loanMarks = useMemo(
    () => (cutoffBlock == null ? llamalendLoanMarks(llamalendEvents) : null),
    [llamalendEvents, cutoffBlock],
  );

  const tl = useTimelineEvents(llamalendEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `llamalend-${controller}-${user}`,
    protocolKey: "llamalend",
    window: historyWindow,
  });

  // What the AMM's trades in the bands have cost the latest loan.
  const soft = useMemo(
    () => llamalendSoftLiq(liveView, lastLoan?.rows ?? null, { events: llamalendEvents, opening }),
    [liveView, lastLoan, llamalendEvents, opening],
  );
  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchLlamalendTimeline(controller, user);
    const served = (res.events ?? []).filter(isLlamalendEvent);
    // The proxy's page cap, passed through rather than absorbed: a download
    // that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.totalEvents ?? served.length) - served.length, 0),
    };
  }, [controller, user]);

  // The Lifetime flows panel replays the position's whole history
  // (lib/llamalend/flows.ts): the page's rows where they are all of it, else
  // the flat history read once (the CSV's read); a read short of the whole
  // history is a failed read.
  const flowLive = useMemo(
    () =>
      chain && !chain.chainStale
        ? {
            price: chain.priceOracle,
            coll: chain.hasLoan ? chain.collateral : 0,
            debt: chain.hasLoan ? chain.debt : 0,
            converted: chain.hasLoan ? chain.converted : 0,
            block: chain.blockNumber,
          }
        : null,
    [chain],
  );
  // The chart's Health view and band: the market's A, and today's band and
  // health from the live read, the card's (lib/llamalend/flows-health.ts).
  const flowBand = useMemo(
    () =>
      chain && !chain.chainStale
        ? {
            A: chain.A > 1 ? chain.A : null,
            live: chain.hasLoan ? { pUp: chain.pUp, pDown: chain.pDown, health: chain.healthFull } : null,
          }
        : null,
    [chain],
  );
  // The band and health reads wait until the reader asks for the liquidation
  // prices (lib/shared/health-read-gate.ts).
  const asking = useLevelsAsked();
  const flows = useLlamalendFlows({
    controller,
    user,
    wholeEvents: historyWindow.state === "whole" ? llamalendEvents : null,
    fetchAll: fetchAllHistory,
    collSymbol: liveView?.collateralSymbol ?? null,
    debtSymbol: liveView?.borrowedSymbol ?? null,
    open: liveView?.status === "open",
    live: flowLive,
    liveSettled: chainSettled,
    band: flowBand,
    chartsShown: asking.asked,
    fixture: fixtureReads,
  });
  const levels = usePriceLevels(asking, flows.read !== "reading" && flows.levelsRead, "Soft-liquidation bands");
  const neighbours = useMemo(
    () => ({ previousStated, places, next: nextRows, loanMarks }),
    [previousStated, places, nextRows, loanMarks],
  );

  const exports: PositionCardExports | null = liveView
    ? {
        buildMarkdown: () =>
          fitExportPage(readExportPage(tl, tell), (page) =>
            llamalendPositionToMarkdown({
              controller,
              user,
              view: liveView,
              chain,
              events: llamalendEvents,
              lastLoan,
              history: markdownHistoryScope(historyWindow, llamalendEvents),
              page,
              generatedAt: new Date(),
            }),
          ),
        events: llamalendEvents,
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
        csvFilename: `llamalend-${controller.slice(0, 10)}-${user.slice(0, 10)}-activity.csv`,
        scopeNote: exportScopeNote(historyWindow, llamalendEvents, "this position's whole history"),
      }
    : null;

  // The top row's price dropdown: the AMM's own oracle price of the
  // collateral — only where the borrowed token is crvUSD (~$1); a WETH-
  // denominated price is not a dollar and never renders as one.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!chain || chain.chainStale || !chain.borrowedIsCrvusd) return [];
    if (typeof chain.priceOracle !== "number" || chain.priceOracle <= 0) return [];
    return [
      {
        symbol: chain.collateralSymbol,
        price: chain.priceOracle,
        info: llamalendOraclePriceProv(chain.collateralSymbol, chain.borrowedSymbol, chain.borrowedIsCrvusd, chain.amm),
      },
    ];
  }, [chain]);

  const noun = POSITION_NOUN.llamalend;
  const named = { noun, id: user, market: liveView?.marketLabel };
  const tell = tellLlamalendEvent({
    places,
    loanMarks,
    next: nextRows,
    marketDiscount: chain?.marketLiquidationDiscount ?? null,
  });
  const identityText = () => positionTitle("LlamaLend", named);
  const name = positionName(named).text;
  const historyComplete = historyWindow.state === "whole";
  // Named by its address alone where neither read gave the market.
  const reading = !liveView && (loading || positionsLeg === "pending" || !chainSettled);
  const closed = liveView != null && liveView.status !== "open";
  const closing = closed ? llamalendClosingPrices(llamalendEvents, controller, chain?.amm) : undefined;
  const topRow = (
    <DetailTopRow
      closing={closing}
      session="llamalend"
      wallet={user}
      owner={{ wallet: user, position: reading ? "reading" : named }}
      assets={stripAssets}
      closed={closed}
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
  // the positions leg is read or failed. The live read alone can still give a
  // position the index has no row of, so its wait comes first.
  if (!liveView && positionsLeg === "ready") {
    if (!chainSettled) return bare(<PositionLoading />);
    return bare(
      tailFailed ? (
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={retryTail} />
      ) : (
        <div className="py-12 text-center">
          <p className="mb-3 text-lg text-foreground">
            <span className="font-mono">{shortAddr(user)}</span> has no position in this LlamaLend market
          </p>
          <p className="text-sm text-rb-500">
            <Link href={`/ethereum/llamalend?q=${user}`} className={FOOT_LINK}>
              See this wallet&rsquo;s other positions
            </Link>
          </p>
        </div>
      ),
    );
  }
  return (
    <LlamalendPositionPage
      copies={{ tell, position: identityText }}
      controller={controller}
      user={user}
      view={liveView}
      chain={chain}
      heading={topRow}
      overview={
        liveView ? (
          <LlamalendFirstView
            v={liveView}
            chain={chain}
            chainPending={!chainSettled}
            events={llamalendEvents}
            historyComplete={historyComplete}
            priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
            pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
            menu={
              <DetailMenu
                pill={{ noun }}
                menu={{
                  leading: () => (
                    <LlamalendHeadingMenuRows
                      v={liveView}
                      events={llamalendEvents}
                      historyComplete={historyComplete}
                      noun={noun}
                      wallet={user}
                      pagePath={`/ethereum/llamalend/${controller}/${user}`}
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
      positionNotice={
        liveView && <LlamalendPositionNotice view={liveView} chain={chain} settled={chainSettled} soft={soft} />
      }
      neighbours={neighbours}
      flows={flows}
      levels={levels}
      tl={tl}
      retryHistory={tailFailed ? retryTail : undefined}
    />
  );
}

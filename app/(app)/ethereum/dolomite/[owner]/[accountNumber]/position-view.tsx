"use client";

// Dolomite position detail: one account. The route is TWO segments because
// that is Account.Info = (owner, uint256 accountNumber): Dolomite is
// cross-margin WITHIN an account number and isolated ACROSS them, so one page
// per owner would assert a single collateralisation across accounts that are
// independently liquidated. /dolomite/[owner] alone 404s deliberately.
//
// Every value is chain-direct or chain-derived: position state and timeline
// replayed from the captured margin-core events (the emitted newPar absolutes,
// the slot itself), and the risk figures and the notice read live from the
// core via /api/chain/dolomite/position: getAccountBalances (par + wei at the
// accruing index), the core's raw and adjusted values, getAccountStatus, and
// the account's margin line (getAccountRiskOverrideByAccount, the LST/ETH
// carve-out, else the global ratio, cross-checked against
// getMarginRatioForAccount). The read is off the critical path: the overview
// and the timeline draw from the index first, and the balances take the live
// wei when it lands. The page's parts are drawn by
// components/protocol/dolomite/position-page.tsx.

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import Link from "next/link";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isDolomiteEvent } from "@/lib/shared/types/event-shape";
import { fetchDolomitePositions } from "@/lib/api/fetch-dolomite-positions";
import type { DolomitePositionSummary } from "@/lib/sources/api/dolomite-positions";
import { fetchDolomiteTimeline } from "@/lib/api/fetch-dolomite-timeline";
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
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { fitExportPage, readExportPage } from "@/lib/shared/export-page";
import { tellDolomiteEvent } from "@/lib/dolomite/export-events";
import { fetchDolomiteChainPosition, type DolomiteChainResponse } from "@/lib/api/fetch-dolomite-position";
import { IndexNotice } from "@/components/shared/index-notice";
import { groupEventsByTx } from "@/lib/shared/explainer-prose";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { viewFromSummary, type DolomitePositionView } from "@/components/protocol/dolomite/dolomite-position-card";
import { DolomiteAccountNotice } from "@/components/protocol/dolomite/dolomite-account-notice";
import { DolomiteFirstView, DolomiteHeadingMenuRows } from "@/components/protocol/dolomite/dolomite-first-view";
import type { DolomiteLiveRead } from "@/components/protocol/dolomite/dolomite-risk-slot";
import { DolomitePositionPage } from "@/components/protocol/dolomite/position-page";
import { accountNumberId, dolomiteNameParts } from "@/lib/dolomite/asset-catalog";
import { dolMarketPriceProv } from "@/lib/dolomite/markets-provenance";
import { actedByOther as actedByOtherOf } from "@/lib/shared/external-actor";
import { shortAddr } from "@/lib/shared/format-event";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { DetailMenu } from "@/components/shared/position-card";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { dolomiteLiquidationStories, withTokenPeaks } from "@/lib/dolomite/closed-record";
import type { PositionCardExports } from "@/components/shared/position-card";
import { dolomiteLatestLife } from "@/lib/dolomite/latest-life";
import { dolomiteLiveView, dolomiteUnlistedDebts } from "@/lib/dolomite/live-view";
import { UnseenDebtProvider } from "@/components/shared/unlisted-debt-context";
import { dolomitePositionToMarkdown } from "@/lib/dolomite/position-to-markdown";
import { computeDolomiteCardCaptions } from "@/lib/dolomite/economics";
import { useDolomiteFlows, type DolomiteFixturePrices } from "@/hooks/useDolomiteFlows";
import { dolomiteClosingPrices } from "@/lib/dolomite/closing-prices";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the pane and the timeline's cards, which hold the receipts scopes";

interface DolomitePositionViewProps {
  /** Already lower-cased and address-shaped — the server route rejected
   *  anything else with a 404 before this component existed. */
  owner: string;
  /** Canonical decimal form. The URL accepts decimal or 0x-hex and the API
   *  speaks decimal strings; the route normalises once, and NEVER through
   *  Number() — this is a uint256, often hash-derived past 2^53. */
  accountNumber: string;
  initialPosition: DolomitePositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — an account with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A page fixture's live account read (`?fixture=`), in place of the
   *  client's; null where the fixture has none. */
  fixtureChain?: DolomiteChainResponse | null;
  /** The same fixture's oracle prices. */
  fixturePrices?: DolomiteFixturePrices;
}

export default function DolomitePositionView({
  owner,
  accountNumber,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialPositionsFailed = false,
  fixtureChain,
  fixturePrices,
}: DolomitePositionViewProps) {
  const [view, setView] = useState<DolomitePositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  // The live per-account read (balances at the accruing index, the core's own
  // values, the account's margin line), off the critical path
  // (lib/shared/live-read.ts): its wait ends on an answer, on a stale one and
  // on a throw, and the figures it feeds then draw a dash.
  const { chain, settled: chainSettled } = useLivePosition<DolomiteChainResponse>({
    position: owner && accountNumber != null ? `${owner}:${accountNumber}` : null,
    fixture: fixtureChain,
    read: () => fetchDolomiteChainPosition({ owner, accountNumber }),
  });
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  const { events, cutoffBlock, loading, positionsLeg, tailFailed, retryTail } = usePositionTail({
    name: "dolomite",
    position: owner && accountNumber != null ? `${owner}:${accountNumber}` : null,
    seeded: { events: initialEvents, cutoffBlock: initialCutoffBlock, positionsFailed: initialPositionsFailed },
    positions: () => fetchDolomitePositions({ owner, accountNumber, limit: 1 }),
    onPositions: (got) => setView(got.data[0] ? viewFromSummary(got.data[0]) : null),
    flat: () => fetchDolomiteTimeline(owner, accountNumber, { recent: TIMELINE_WINDOW_ROWS }),
  });

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: initialOpening,
    path: "/api/dolomite/timeline/summary",
    params: { owner, accountNumber },
  });

  const live: DolomiteLiveRead = chain ?? (chainSettled ? "failed" : null);

  const dolomiteEvents = useMemo(() => events.filter(isDolomiteEvent), [events]);

  const unlisted = useMemo(
    () => (view ? dolomiteUnlistedDebts(view, chain, dolomiteEvents) : []),
    [view, chain, dolomiteEvents],
  );
  // The card's view on the live core read, once it lands: its balances, and
  // open where the index is behind it (lib/dolomite/live-view.ts).
  const liveView = useMemo<DolomitePositionView | null>(
    () =>
      view && chain
        ? dolomiteLiveView(
            view,
            chain,
            dolomiteEvents.reduce((newest, e) => Math.max(newest, e.blockNumber), 0),
            unlisted,
          )
        : view,
    [view, chain, dolomiteEvents, unlisted],
  );

  // The tx-sibling seam: each card reaches its same-tx legs so the liquidation
  // narrator (the debt leg) can name the collateral seized on a sibling leg.
  const siblingsByTx = useMemo(() => groupEventsByTx(dolomiteEvents), [dolomiteEvents]);

  // Whether an address other than the owner has executed an event here: the
  // verdict each event card's spine gives (lib/shared/external-actor.ts), over
  // the loaded rows and, on a windowed page, the opening balance's.
  const actedByOther = useMemo(
    () =>
      (opening?.actors?.external ?? 0) > 0 ||
      dolomiteEvents.some((e) =>
        actedByOtherOf({ txFrom: e.context.data.txFrom, poolCaller: e.context.data.caller }, e.wallet),
      ),
    [dolomiteEvents, opening],
  );

  const tl = useTimelineEvents(dolomiteEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `dolomite-${owner}-${accountNumber}`,
    protocolKey: "dolomite",
    window: historyWindow,
  });

  const lastLife = useMemo(
    () =>
      historyWindow.state === "whole" && liveView
        ? dolomiteLatestLife(dolomiteEvents, liveView.status === "open")
        : null,
    [historyWindow.state, liveView, dolomiteEvents],
  );

  // A closed card's peaks as each row's token balance before and after it,
  // and what each liquidation did, where the page holds every row. The card's
  // count gives the timeline's rows beside the owner's transactions once the
  // whole history is known.
  const eventTotal = lifetimeFiguresKnown(historyWindow) ? tl.totalCount : undefined;
  const cardView = useMemo<DolomitePositionView | null>(() => {
    if (!liveView) return liveView;
    // Each market's token address from the rows (the core's roster), so the
    // card draws the same logo as the rows.
    const tokenByMarket = new Map<number, string>();
    for (const e of dolomiteEvents) {
      const d = e.context.data;
      if (d.marketToken && !tokenByMarket.has(d.marketId)) tokenByMarket.set(d.marketId, d.marketToken);
    }
    const withToken = <T extends { marketId: number; token?: string }>(lines: T[]): T[] =>
      lines.map((l) =>
        l.token == null && tokenByMarket.has(l.marketId) ? { ...l, token: tokenByMarket.get(l.marketId) } : l,
      );
    const counted = {
      ...liveView,
      eventTotal,
      supplies: withToken(liveView.supplies),
      borrows: withToken(liveView.borrows),
      peakSupplies: withToken(liveView.peakSupplies),
      peakBorrows: withToken(liveView.peakBorrows),
    };
    if (liveView.status === "open" || cutoffBlock != null || dolomiteEvents.length === 0) return counted;
    return {
      ...counted,
      liquidations: dolomiteLiquidationStories(dolomiteEvents),
      peakSupplies: withTokenPeaks(counted.peakSupplies, dolomiteEvents, "supply"),
      peakBorrows: withTokenPeaks(counted.peakBorrows, dolomiteEvents, "debt"),
    };
  }, [liveView, eventTotal, cutoffBlock, dolomiteEvents]);

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the
  // window under a whole-history filename.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchDolomiteTimeline(owner, accountNumber);
    const served = (res.events ?? []).filter(isDolomiteEvent);
    // The proxy's page cap, passed through rather than absorbed: a download
    // that is short must not happen at all.
    return {
      events: served,
      missing: Math.max((res.totalEvents ?? served.length) - served.length, 0),
    };
  }, [owner, accountNumber]);

  // The Lifetime flows panel replays the account's whole history
  // (lib/dolomite/flows.ts): the page's rows where they are all of it, else
  // the flat history read once (the CSV's read); a read the row ceiling cut
  // short is a failed read.
  // The margin ratio view's reads wait until the reader asks for them
  // (lib/shared/health-read-gate.ts).
  const asking = useLevelsAsked();
  const flows = useDolomiteFlows({
    owner,
    accountNumber,
    pending: loading,
    wholeEvents: historyWindow.state === "whole" ? dolomiteEvents : null,
    fetchAll: fetchAllHistory,
    chain,
    chainFailed: live === "failed" || chain?.chainStale === true,
    chartsShown: asking.asked,
    fixturePrices,
  });
  const levels = usePriceLevels(asking, levelsRead(flows));

  const captions = liveView ? computeDolomiteCardCaptions(liveView) : null;

  // The card ⋮'s export shapes (ui-jobs 308 point 2).
  const exports: PositionCardExports | null = liveView
    ? {
        buildMarkdown: () =>
          fitExportPage(readExportPage(tl, tellDolomiteEvent(siblingsByTx)), (page) =>
            dolomitePositionToMarkdown({
              owner,
              accountNumber,
              view: cardView ?? liveView,
              chain,
              events: dolomiteEvents,
              lastLife,
              history: markdownHistoryScope(historyWindow, dolomiteEvents),
              page,
              generatedAt: new Date(),
            }),
          ),
        events: dolomiteEvents,
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
        csvFilename: `dolomite-${owner.slice(0, 10)}-${accountNumber.slice(0, 8)}-activity.csv`,
        scopeNote: exportScopeNote(historyWindow, dolomiteEvents, "this account's whole history"),
      }
    : null;

  // The top row's price dropdown: the core's own oracle price of each
  // market the account currently touches, deduped by token.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!chain || chain.chainStale) return [];
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    for (const b of chain.balances) {
      if (seen.has(b.token)) continue;
      seen.add(b.token);
      if (typeof b.priceUsd === "number" && b.priceUsd > 0)
        out.push({
          symbol: b.symbol,
          address: b.token,
          price: b.priceUsd,
          info: dolMarketPriceProv({ symbol: b.symbol, marketId: b.marketId, blockNumber: chain.blockNumber }),
        });
    }
    return out;
  }, [chain]);

  // The name the overview's heading and the page's title give the account.
  const parts = dolomiteNameParts(accountNumber);
  const noun = parts.noun ?? POSITION_NOUN.dolomite;
  const named = { market: parts.market, noun, id: accountNumberId(accountNumber) };
  const identityText = () => positionTitle("Dolomite", named);
  const name = positionName(named).text;
  const closed = liveView ? liveView.status !== "open" : undefined;
  const closing = closed ? dolomiteClosingPrices(dolomiteEvents) : undefined;
  const topRow = (
    <DetailTopRow
      closing={closing}
      session="dolomite"
      wallet={owner}
      owner={{ wallet: owner, position: named }}
      assets={stripAssets}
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
  // the positions leg is read or failed; the "holds nothing" line is for a
  // positions read that answered with no row beside an empty timeline.
  if (!liveView && positionsLeg === "ready" && events.length === 0)
    return bare(
      tailFailed ? (
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={retryTail} />
      ) : (
        <div className="py-12 text-center">
          <p className="mb-3 text-lg text-foreground">
            <span className="font-mono">{shortAddr(owner)}</span> has no Dolomite position under this account number
          </p>
          <p className="text-sm text-rb-500">
            <Link href="/ethereum/dolomite" className={FOOT_LINK}>
              Browse Dolomite positions
            </Link>
          </p>
        </div>
      ),
    );
  return (
    <UnseenDebtProvider debts={unlisted}>
      <DolomitePositionPage
        copies={{ off: "No Copy for LLM is built for this family's events yet.", standard: "S140" }}
        liveOut={!chainSettled}
        owner={owner}
        accountNumber={accountNumber}
        heading={topRow}
        overview={
          cardView ? (
            <DolomiteFirstView
              v={cardView}
              live={live}
              unlisted={unlisted}
              captions={captions ?? undefined}
              flows={flows}
              priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
              pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
              menu={
                <DetailMenu
                  pill={{ noun }}
                  menu={{
                    leading: () => (
                      <DolomiteHeadingMenuRows
                        v={cardView}
                        flows={flows}
                        noun={noun}
                        wallet={owner}
                        pagePath={`/ethereum/dolomite/${owner}/${accountNumber}`}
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
        positionNotice={cardView && <DolomiteAccountNotice view={cardView} live={live} actedByOther={actedByOther} />}
        siblings={siblingsByTx}
        read={liveView != null}
        flows={flows}
        levels={levels}
        tl={tl}
        closed={closed}
        retryHistory={tailFailed ? retryTail : undefined}
      />
    </UnseenDebtProvider>
  );
}

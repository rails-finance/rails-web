"use client";

// An Ethereum Moonwell account's reads, handed to its page
// (components/protocol/moonwell/position-page.tsx). Every value is chain-direct
// or chain-derived: position state and timeline replayed from the captured
// mToken events, and the risk figures (credit remaining, the credit limit,
// market rates, the notice) read live from the protocol's own contracts via /api/chain/moonwell/position — per-market balances +
// borrowBalanceStored, the Comptroller's oracle prices and collateral factors,
// and the Comptroller's OWN getAccountLiquidity verdict (the client replica is
// proven EXACT against it by scripts/verify-moonwell-chain.mjs).
//
// Moonwell cross-collateralises its four markets through one Comptroller, so
// ONE chain fetch covers the whole account. It rides its own effect + state so
// the first paint (overview + timeline from the index) never waits on RPC
// round-trips; the risk figures stream in when the read lands, a chainStale
// response draws them as dashes, and the debt rows upgrade from the
// last event's emitted accountBorrows to the live borrowBalanceStored (each
// row's `live` flag carries the basis into the provenance).

import { useReportPositionRead } from "@/components/shared/position-read";
import { readOfHeadAnswer } from "@/lib/shared/position-read";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isMoonwellEvent } from "@/lib/shared/types/event-shape";
import { fetchMoonwellPositions } from "@/lib/api/fetch-moonwell-positions";
import type { MoonwellPositionSummary } from "@/lib/sources/api/moonwell-positions";
import { fetchMoonwellTimeline } from "@/lib/api/fetch-moonwell-timeline";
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
import { fetchMoonwellChainPosition, type MoonwellChainResponse } from "@/lib/api/fetch-moonwell-position";
import { IndexNotice } from "@/components/shared/index-notice";
import { MOONWELL_MARKET_BY_KEY } from "@/lib/moonwell/asset-catalog";
import { useTimelineEvents } from "@/hooks/useTimelineEvents";
import { viewFromSummary, type MoonwellPositionView } from "@/components/protocol/moonwell/moonwell-position-card";
import { MoonwellAccountNotice } from "@/components/protocol/moonwell/moonwell-account-notice";
import {
  MoonwellFirstView,
  MoonwellHeadingMenuRows,
  unlistedOf,
} from "@/components/protocol/moonwell/moonwell-first-view";
import { UnseenDebtProvider } from "@/components/shared/unlisted-debt-context";
import { MoonwellPositionPage } from "@/components/protocol/moonwell/position-page";
import { DetailMenu } from "@/components/shared/position-card";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";
import { shortAddr } from "@/lib/shared/format-event";
import type { MoonwellLiveRead } from "@/components/protocol/moonwell/moonwell-risk-slot";
import { moonwellExports } from "@/components/protocol/moonwell/moonwell-export-menu";
import { moonwellExportPage, tellMoonwellEvent } from "@/lib/moonwell/export-events";
import { computeMoonwellCardCaptions, moonwellLifetimeWithOpening } from "@/lib/moonwell/economics";
import { useMoonwellFlows, type MoonwellFixturePrices } from "@/hooks/useMoonwellFlows";
import { moonwellClosingPrices } from "@/lib/moonwell/closing-prices";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { moonwellPriceProv } from "@/lib/moonwell/position-provenance";
import { externalActor } from "@/lib/shared/external-actor";
import { liquidationStories } from "@/lib/shared/ctoken-liquidation-story";
import { balancePeaks, withBalancePeaks } from "@/lib/shared/ctoken-peaks";
import { moonwellSendersText } from "@/lib/moonwell/other-senders";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

// check:prov reads this.
const PROV_EXEMPT =
  "a page shell: its figures render inside the overview, the pane and the timeline's cards, which hold the receipts scopes";

/** An Ethereum market key's mToken address. */
const mtokenOf = (market: string) => MOONWELL_MARKET_BY_KEY[market]?.mtoken ?? market;

interface MoonwellPositionViewProps {
  /** Already lower-cased and address-shaped — the server route rejected
   *  anything else with a 404 before this component existed. */
  wallet: string;
  initialPosition: MoonwellPositionSummary | null;
  /** `null` means the server could not read the tail; the effect below then
   *  reads it exactly as this page always did. An EMPTY array is a real answer
   *  — a wallet with no captured events — and seeds. */
  initialEvents: BaseActivityEvent[] | null;
  initialCutoffBlock: number | null;
  initialOpening: TimelineOpeningBalance | null;
  /** The server's positions read failed beside a timeline that answered
   *  (`PositionTail.positionsFailed`): the timeline is seeded and the mount
   *  reads the positions leg alone. */
  initialPositionsFailed?: boolean;
  /** A page fixture's live account read (`?fixture=`), in place of the
   *  client's; null where the fixture has none. */
  fixtureChain?: MoonwellChainResponse | null;
  /** The same fixture's oracle prices. */
  fixturePrices?: MoonwellFixturePrices;
}

export default function MoonwellPositionView({
  wallet,
  initialPosition,
  initialEvents,
  initialCutoffBlock,
  initialOpening,
  initialPositionsFailed = false,
  fixtureChain,
  fixturePrices,
}: MoonwellPositionViewProps) {
  const [view, setView] = useState<MoonwellPositionView | null>(() =>
    initialPosition ? viewFromSummary(initialPosition) : null,
  );
  // The live per-account read (Comptroller verdict / balances / rates), off
  // the critical path (lib/shared/live-read.ts): its wait ends on an answer,
  // on a stale one and on a throw, and the figures it feeds then draw a dash
  // while the index-derived layer still renders.
  const { chain, settled: chainSettled } = useLivePosition<MoonwellChainResponse>({
    position: wallet || null,
    fixture: fixtureChain,
    read: () => fetchMoonwellChainPosition({ wallet }),
  });
  // The card's stamp follows the live read once it lands (ui-jobs 512).
  useReportPositionRead(useMemo(() => readOfHeadAnswer(chain), [chain]));

  const { events, cutoffBlock, loading, positionsLeg, tailFailed, retryTail } = usePositionTail({
    name: "moonwell",
    position: wallet || null,
    seeded: { events: initialEvents, cutoffBlock: initialCutoffBlock, positionsFailed: initialPositionsFailed },
    positions: () => fetchMoonwellPositions({ wallet, limit: 1 }),
    onPositions: (got) => setView(got.data[0] ? viewFromSummary(got.data[0]) : null),
    flat: () => fetchMoonwellTimeline(wallet, { recent: TIMELINE_WINDOW_ROWS }),
  });

  const { opening, window: historyWindow } = useOpeningBalance({
    cutoffBlock,
    initial: initialOpening,
    path: "/api/moonwell/timeline/summary",
    params: { wallet },
  });

  const live: MoonwellLiveRead = chain ?? (chainSettled ? "failed" : null);

  // Upgrade the debt rows to the live borrowBalanceStored when the chain read
  // landed — the `live` flag routes each row (and the interest split) onto the
  // live-lane provenance. Supplies keep the listing row's chain read (same
  // exchangeRateStored basis).
  const liveView = useMemo<MoonwellPositionView | null>(() => {
    if (!view || !chain || view.status !== "open") return view;
    return {
      ...view,
      borrows: view.borrows.map((b) => {
        const m = chain.markets.find((x) => x.market === b.market);
        return m && m.borrowUnderlying > 0
          ? { ...b, amount: m.borrowUnderlying, amountRaw: m.borrowBalanceRaw, live: true }
          : b;
      }),
    };
  }, [view, chain]);

  const moonwellEvents = useMemo(() => events.filter(isMoonwellEvent), [events]);

  // The CSV is the export whose purpose IS the rows, so on a windowed page it
  // fetches the whole history at click time rather than handing over the window
  // under a whole-history filename. The same narrowing the page applies to its
  // own events applies here, so the spreadsheet and the timeline agree.
  const fetchAllHistory = useCallback(async () => {
    const res = await fetchMoonwellTimeline(wallet);
    const served = res.events ?? [];
    // The index's own row ceiling, passed through rather than absorbed: a
    // download that is short must not happen at all.
    return {
      events: served.filter(isMoonwellEvent),
      missing: Math.max((res.rowCeiling?.total ?? served.length) - served.length, 0),
    };
  }, [wallet]);

  const tl = useTimelineEvents(moonwellEvents, {
    size: { off: "No Size ranges are offered on this timeline yet.", standard: "S95" },
    storageKey: `moonwell-${wallet}`,
    protocolKey: "moonwell",
    window: historyWindow,
  });

  // ⚠️ On a windowed page these must read the MERGED lifetime, not the
  // window's. `lifetimeEvents` is undefined until the opening balance is
  // known, and both reducers below treat an absent event list as "no lifetime
  // layer" rather than as an empty one — so the surfaces state nothing while
  // they cannot state the whole, which is the only correct answer between the
  // two requests.
  const lifetimeKnown = lifetimeFiguresKnown(historyWindow);
  const lifetimeEvents = lifetimeKnown ? moonwellEvents : undefined;
  const precomputedLifetime = useMemo(
    () => moonwellLifetimeWithOpening(moonwellEvents, opening),
    [moonwellEvents, opening],
  );

  // The Lifetime flows panel replays the account's whole history
  // (lib/shared/ctoken-flows.ts through lib/moonwell/flows.ts): the page's
  // rows where they are all of it, else the flat history read once (the
  // CSV's read); a read the row ceiling cut short is a failed read.
  // The health view's reads wait until the reader asks for the liquidation
  // prices (lib/shared/health-read-gate.ts).
  const asking = useLevelsAsked();
  const flows = useMoonwellFlows({
    chainId: 1,
    wholeEvents: historyWindow.state === "whole" ? moonwellEvents : null,
    fetchAll: fetchAllHistory,
    chain,
    chainFailed: live === "failed" || chain?.chainStale === true,
    mtokenOf,
    wallet,
    chartsShown: asking.asked,
    fixturePrices,
  });
  const levels = usePriceLevels(asking, levelsRead(flows));

  // What each liquidation did, and a closed card's peaks as each row's balance
  // before and after it (interest included), where the page holds every row.
  const cardView = useMemo<MoonwellPositionView | null>(() => {
    if (!liveView) return liveView;
    const counted = {
      ...liveView,
      eventTotal: lifetimeFiguresKnown(historyWindow) ? tl.totalCount : undefined,
      ...(chain?.entered ? { entered: chain.entered } : {}),
    };
    if (historyWindow.state !== "whole" || moonwellEvents.length === 0) return counted;
    const liquidations = liquidationStories(
      moonwellEvents.map((e) => {
        const d = e.context.data;
        return {
          timestamp: e.timestamp,
          txHash: e.txHash,
          kind: d.eventType === "liquidation" ? "liquidation" : d.eventType === "repay" ? "repay" : "other",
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
      moonwellEvents.map((e) => {
        const d = e.context.data;
        return {
          market: d.market,
          decimals: MOONWELL_MARKET_BY_KEY[d.market]?.decimals ?? 18,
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
  }, [liveView, historyWindow, moonwellEvents, tl.totalCount, chain]);

  // Stat captions (accrued interest, borrow rate) — the event stream feeds the
  // interest splits; the rates ride the listing row's per-market chain read.
  const captions = liveView ? computeMoonwellCardCaptions(liveView, lifetimeEvents, precomputedLifetime) : null;

  // The top row's price dropdown: the on-chain oracle price of each
  // market the account currently touches.
  const stripAssets = useMemo<LatestPriceAsset[]>(() => {
    if (!view || view.status !== "open") return [];
    const seen = new Set<string>();
    const out: LatestPriceAsset[] = [];
    for (const r of [...view.supplies, ...view.borrows]) {
      const a = r.address.toLowerCase();
      if (seen.has(a)) continue;
      seen.add(a);
      const p = view.priceByAddress?.[a];
      if (typeof p === "number" && p > 0)
        out.push({ symbol: r.symbol, address: r.address, price: p, info: moonwellPriceProv(r.symbol) });
    }
    return out;
  }, [view]);

  const exportScope = markdownHistoryScope(historyWindow, moonwellEvents);
  const senders = moonwellSendersText(moonwellEvents, exportScope, opening);
  const exports = liveView
    ? moonwellExports({
        wallet,
        view: liveView,
        chain,
        events: moonwellEvents,
        csvFilename: `moonwell-${wallet.slice(0, 10)}-activity.csv`,
        fetchAllEvents: historyWindow.state === "whole" ? undefined : fetchAllHistory,
        history: exportScope,
        senders,
        scopeNote: exportScopeNote(historyWindow, moonwellEvents, "this wallet's whole history"),
        page: () => moonwellExportPage(tl),
      })
    : null;

  const noun = POSITION_NOUN.moonwell;
  const named = { noun, id: wallet };
  const identityText = () => positionTitle("Moonwell", named);
  const name = positionName(named).text;
  const closed = liveView ? liveView.status !== "open" : undefined;
  const closing = closed ? moonwellClosingPrices(moonwellEvents) : undefined;
  const topRow = (
    <DetailTopRow
      closing={closing}
      session="moonwell"
      wallet={wallet}
      owner={{ wallet, position: {} }}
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
  // the positions leg is read or failed; the "has no position" line is for a
  // positions read that answered with no row beside an empty timeline.
  if (!liveView && positionsLeg === "ready" && events.length === 0)
    return bare(
      tailFailed ? (
        <IndexNotice className="py-12 text-center text-sm text-rb-500" onRetry={retryTail} />
      ) : (
        <div className="py-12 text-center">
          <p className="mb-3 text-lg text-foreground">
            <span className="font-mono">{shortAddr(wallet)}</span> has no Moonwell position
          </p>
          <p className="text-sm text-rb-500">
            <Link href="/ethereum/moonwell" className={FOOT_LINK}>
              Browse Moonwell positions
            </Link>
          </p>
        </div>
      ),
    );
  const history = { events: moonwellEvents };
  return (
    <UnseenDebtProvider debts={cardView ? unlistedOf(cardView, live, history) : []}>
      <MoonwellPositionPage
        copies={{ tell: tellMoonwellEvent, position: identityText }}
        liveOut={!chainSettled}
        wallet={wallet}
        heading={topRow}
        overview={
          cardView ? (
            <MoonwellFirstView
              v={cardView}
              live={live}
              captions={captions ?? undefined}
              flows={flows}
              history={history}
              priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
              pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
              menu={
                <DetailMenu
                  pill={{ noun }}
                  menu={{
                    leading: () => (
                      <MoonwellHeadingMenuRows
                        v={cardView}
                        flows={flows}
                        noun={noun}
                        wallet={wallet}
                        pagePath={`/ethereum/moonwell/${wallet}`}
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
        positionNotice={cardView && <MoonwellAccountNotice view={cardView} live={live} />}
        read={liveView != null}
        flows={flows}
        levels={levels}
        senders={senders}
        tl={tl}
        closed={closed}
        retryHistory={tailFailed ? retryTail : undefined}
      />
    </UnseenDebtProvider>
  );
}

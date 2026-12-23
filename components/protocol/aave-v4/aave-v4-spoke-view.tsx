"use client";

// Aave V4 spoke detail — the addressable per-spoke deep view for a wallet, on
// either deployment: the route's layout provides lib/aave-v4/deployment.tsx
// (Ethereum by default, Base under /base/aave-v4), which names the api root,
// the oracle route, the roster session and the chain every read and link uses.
// The spoke is the unit of risk isolation (one shared health factor inside,
// fully independent between spokes), so it's the right URL-addressable unit
// for "this position." The wallet's other spokes live on the listing-filtered
// view at /aave-v4?q=… — that page is the spoke chooser.
//
// Ported almost verbatim from the now-removed /aave-v4/[wallet] page; the
// only structural change is that the spoke comes from the URL instead of
// `useAaveV4UiState`'s selectedSpoke. The SpokeCardSelector becomes a
// single-card breadcrumb and the auto-select effect is gone.
//
// Health factor, liq price, and borrowing power are computed client-side via
// lib/aave-v4/spoke-cards.ts → calculateAaveV4Position over the thresholds the
// spoke reports. Net interest carry comes from chain-state balances vs. indexed
// deposits (computeAaveV4InterestPnl). Every current-state USD figure — the
// calculation's inputs, interest carry, runway, lifetime "today" totals and prices —
// is valued at Aave's own on-chain oracle price (chainTruthPrices, oracle-first
// with a DefiLlama fallback only for assets the oracle registry omits), so the
// live position reads chain-true throughout, not just the headline totals.

import { SectionSidebar } from "@/components/shared/section-sidebar";
import { useEffect, useId, useState } from "react";
import { FlowsCompactContext } from "@/components/shared/lifetime-flows-combined";
import { useFlowsView } from "@/components/shared/lifetime-flows-panel";
import { useParams } from "next/navigation";
import { aaveV4Explorer } from "@/lib/aave-v4/explorer";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import Link from "next/link";
import { parseRiskPremiumFraction } from "@/lib/api/fetch-aave-v4-spoke-position";

import { listingHrefForWallet } from "@/lib/shared/protocols";

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAaveV4Event } from "@/lib/shared/types/event-shape";
import { AaveV4EventCard } from "@/components/protocol/aave-v4/aave-v4-event-card";
import { AaveV4SpokeCardSelector } from "@/components/protocol/aave-v4/aave-v4-spoke-card";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { aaveV4EconomicsContent } from "@/lib/shared/learn-more-content";
import { aaveV4Exports } from "@/components/protocol/aave-v4/aave-v4-export-menu";
import { type PriceEntry } from "@/lib/aave/prices";
import { fmtUsd, fmtSignedUsd } from "@/lib/aave-v4/format";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import type { ReserveStats } from "@/lib/aave-v4/spoke-cards";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { IndexNotice } from "@/components/shared/index-notice";
import { TimelineActivityHeader } from "@/components/shared/timeline-toolbar";
import { AAVE_V4_DISPLAY_ITEMS } from "@/lib/aave-v4/timeline-display-items";
import { AAVE_V4_TIMELINE_RUNS } from "@/lib/aave-v4/timeline-runs";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { ProvenanceInfoTabs } from "@/components/shared/provenance-info-tabs";
import { DetailBackButton, DetailTopRow } from "@/components/shared/detail-back-row";
import { aaveV4Trail } from "@/components/protocol/aave-v4/aave-v4-trail";
import { SECTION_HEADING, FOOT_LINK } from "@/lib/shared/ui-grammar";
import {
  FlowsKey,
  FlowsKeyContext,
  FlowsLifeContext,
  LifetimeFlowsScrubber,
  type FlowsKeyItems,
} from "@/components/shared/lifetime-flows-scrubber";
import { FlowFocusContext, useFlowFocusValue, useFlowsWaiting } from "@/components/shared/flow-focus-context";
import type { FlowTimeline } from "@/lib/shared/flows-timeline";
import { useAaveV4SpokePosition, type AaveV4SpokePositionInput } from "@/hooks/useAaveV4SpokePosition";
import { useAaveV4SpokeFlows } from "@/hooks/useAaveV4SpokeFlows";
import { LifetimeFlowsSkeleton } from "@/components/shared/lifetime-flows-skeleton";
import { aaveV4FlowsShape } from "@/lib/aave-v4/flows-panel-shape";
import { shortAddr } from "@/lib/shared/format-event";
import { type OraclePriceMap } from "@/lib/aave-v4/use-oracle-prices";
import type { PricedAt } from "@/lib/shared/against-holding";
import { AgainstHoldingLine, AgainstHoldingWords } from "@/components/shared/against-holding-line";
import { useAaveV4Deployment } from "@/lib/aave-v4/deployment";
import { AaveV4BaseReserveNotice } from "@/components/protocol/aave-v4/aave-v4-base-reserve-notice";
import type { FlowsLife } from "@/lib/shared/flows-combined";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

export default function AaveV4SpokeView(props: AaveV4SpokePositionInput) {
  const { wallet, spokeName, spokeSlug: rawSpoke } = props;
  const deployment = useAaveV4Deployment();
  // The event route (rails-ops TO-DO-ui-jobs 236): the sub-nav and the
  // event's card in page mode with the shared column; no position card, no
  // flows panel.
  const onEventPage = useParams<{ eventId?: string }>()?.eventId != null;
  const { session } = deployment;
  // The listing filtered to this wallet: the "other spokes" link.
  const walletFilterHref = listingHrefForWallet(session, wallet) ?? deployment.basePath;
  const {
    loading,
    error,
    timelineState,
    positionsLeg,
    retry,
    hasUiHydrated,
    chainPosition,
    oracleRead,
    oracleReadAt,
    oraclePrices,
    prices: chainTruthPrices,
    activeCard,
    activeGroup,
    stripAssets,
    spokeScopedEvents,
    spokeDisplayEvents,
    positionEvents,
    closedFactors,
    externalActivity,
    txGroups,
    txSiblings,
    previousRates,
    previousEvents,
    repaidAssets,
    debtLifeInterest,
    olderCount,
    fetchAllHistory,
    liveLevels,
    sharesMatch,
    focusRoot,
    tl,
  } = useAaveV4SpokePosition(props);
  const [focusTimeline, setFocusTimeline] = useState<FlowTimeline | null>(null);
  const flowFocus = useFlowFocusValue(focusRoot, focusTimeline);

  if (loading) {
    // Real back button (so the nav chrome doesn't pop in) above the shared
    // detail skeleton — position card, economics panel, and timeline spine in
    // their real shapes, so the content lands without a layout jump.
    return (
      <div className="space-y-6 py-8">
        <DetailBackButton session={session} wallet={wallet} />
        <DetailBodySkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-8">
        <div className="bg-red-500/10 border border-red-500/40 rounded-lg p-4">
          <p className="text-red-600 dark:text-red-400">{error}</p>
        </div>
      </div>
    );
  }

  const positionClosed = activeCard?.isClosed ?? false;
  const openUnknown = activeCard?.openUnknown === true;

  // A REFUSED HISTORY, stated. Everything this page draws — the card, the
  // health factor, the flows — is replayed from the wallet's events, so a
  // history it could not read leaves nothing to draw them from. What it must
  // not do is fall through to "has no activity on this spoke" below, which is
  // a claim about the chain rather than about the read, or to the raw status
  // line this used to render in place of the whole page. It says which read
  // failed, and the wallet's other spokes stay one click away. (The Base
  // position pages hold their sweep's failure apart from their position read
  // the same way.)
  if (timelineState === "failed" && !activeCard && !loading) {
    return (
      <div className="py-8 space-y-6">
        <DetailBackButton session={session} wallet={wallet} />
        <div className="text-center py-12">
          <p className="text-foreground text-lg mb-3">
            This wallet&rsquo;s history could not be read, so the {spokeName} position and its activity are unavailable.
          </p>
          <IndexNotice className="text-sm text-rb-500 mb-3" onRetry={retry} />
          <p className="text-sm text-rb-500">
            <Link href={walletFilterHref} className={FOOT_LINK}>
              See this wallet&rsquo;s other spokes
            </Link>
          </p>
        </div>
      </div>
    );
  }

  // A history that answered with nothing on this spoke beside a positions
  // read that did not answer: the history's answer is stated as the history's,
  // with the Retry for the positions.
  if (positionsLeg === "failed" && !activeCard && !loading) {
    return (
      <div className="py-8 space-y-6">
        <DetailBackButton session={session} wallet={wallet} />
        <div className="text-center py-12" data-positions-leg="failed">
          <p className="text-foreground text-lg mb-3">
            This wallet&rsquo;s history holds no activity on the {spokeName} spoke, and its positions could not be read.
          </p>
          <IndexNotice className="text-sm text-rb-500 mb-3" onRetry={retry} />
          <p className="text-sm text-rb-500">
            <Link href={walletFilterHref} className={FOOT_LINK}>
              See this wallet&rsquo;s other spokes
            </Link>
          </p>
        </div>
      </div>
    );
  }

  // If the URL points at a spoke that doesn't exist for this wallet (typo,
  // stale link), bail with a path back to the wallet's other spokes. Rows it
  // sent for other accounts are still listed, with no card.
  if (!activeCard && !loading && spokeScopedEvents.length === 0) {
    return (
      <>
        <div className="py-8 space-y-6">
          <DetailBackButton session={session} wallet={wallet} />
          <div className="text-center py-12">
            <p className="text-foreground text-lg mb-3">
              {shortAddr(wallet)} has no activity on the {spokeName} spoke
            </p>
            <p className="text-sm text-rb-500">
              <Link href={walletFilterHref} className={FOOT_LINK}>
                See this wallet&rsquo;s other spokes
              </Link>
            </p>
          </div>
        </div>
      </>
    );
  }

  // The export shapes: the card's ⋮, or the wallet row's Tools on the event route.
  const exports = activeCard
    ? aaveV4Exports({
        spokeName,
        wallet,
        card: activeCard,
        reserves: activeGroup?.result.reserves ?? [],
        prices: chainTruthPrices,
        events: positionEvents,
        csvFilename: `${session}-${rawSpoke}-${wallet.slice(0, 10)}-activity.csv`,
        fetchAllEvents: olderCount > 0 ? fetchAllHistory : undefined,
      })
    : null;

  return (
    <FlowFocusContext.Provider value={flowFocus}>
      <div className="py-8 space-y-6">
        <DetailTopRow
          closing={{ off: "No prices are read at the closing row's block yet.", standard: "S68" }}
          session={session}
          wallet={wallet}
          // The trail's protocol menu leads with the Aave V4 map of the page's chain.
          owner={{
            wallet,
            chain: deployment.chainId,
            trail: aaveV4Trail(wallet, deployment.key),
          }}
          assets={stripAssets}
          closed={positionClosed}
          // The card's ⋮ carries the menu; an event page draws no Tools.
          tools={false}
        />

        {/* The position card: the shared shell inside the spoke chooser, with
            its receipts scope. No wallet: the page's wallet row above the
            card names it (ui-jobs 228); the spoke name stays with the card. */}
        {/* The card draws from the events; a failed positions read, which
            carries the chain overlay, is stated above it. */}
        {!onEventPage && activeCard && positionsLeg === "failed" && (
          <PositionsLegSlot status={positionsLeg} onRetry={retry} />
        )}
        {!onEventPage && activeCard && (
          <AaveV4SpokeCardSelector
            spokes={[activeCard]}
            selected={spokeName}
            onSelect={() => {}}
            owner={wallet}
            externalActivity={externalActivity}
            closedFactors={closedFactors}
            riskPremium={parseRiskPremiumFraction(chainPosition?.riskPremiumRaw ?? null)}
            exports={exports}
            pagePath={`${deployment.basePath}/spoke/${rawSpoke}/${wallet}`}
            foot={
              deployment.key === "base" && chainPosition && !chainPosition.chainStale ? (
                <AaveV4BaseReserveNotice reserves={chainPosition.reserves} />
              ) : undefined
            }
          />
        )}

        {!onEventPage && !activeCard && !loading && (
          <p className="text-sm text-rb-500" data-aave-v4-no-position="">
            This wallet holds no position on the {spokeName} spoke. It sent the transactions below for other accounts.
          </p>
        )}

        {/* Lifetime flows sit directly above the timeline: the same flows the
            event list itemizes below, over time. */}
        {!onEventPage && activeGroup && hasUiHydrated ? (
          <AaveV4SpokeFlowsBlock
            wallet={wallet}
            spokeName={spokeName}
            flowSeriesEnabled={deployment.key !== "base"}
            reserves={activeGroup.result.reserves}
            prices={chainTruthPrices}
            oraclePrices={oraclePrices}
            priceRead={!oracleRead ? "pending" : oracleRead.failed ? "failed" : "answered"}
            gasEth={activeGroup.result.totalGasCostEth}
            priceBlock={oracleRead?.blockNumber ?? null}
            priceReadAt={oracleReadAt}
            sharesMatch={sharesMatch}
            historyComplete={olderCount === 0}
            onFlowTimeline={setFocusTimeline}
            events={positionEvents}
            liveHf={activeCard && !positionClosed && !openUnknown ? activeCard.healthFactor : null}
            liveLevels={liveLevels}
          />
        ) : null}

        <ChainTruthTimeline
          liveWindow={{ off: "Rate-change cooldown applies to Liquity V2 only.", standard: "S106" }}
          loadOlder={{
            off: "No read of the events past the cut is offered here yet.",
            standard: "S109",
          }}
          // Matches `AaveV4EventCard`'s own `persistKey={`aave-v4:${event.id}`}`
          // — lets pinned mode (the per-event share route) force a landed
          // card's detail panel open on its first mount.
          persistKeyPrefix="aave-v4"
          eventPage={(slot) => aaveV4Explorer.eventPage({ ...slot, spokeName, wallet, deployment: deployment.key })}
          // No live dot where nothing says the position is open.
          closed={positionClosed || openUnknown}
          tl={tl}
          runs={AAVE_V4_TIMELINE_RUNS}
          displayItems={AAVE_V4_DISPLAY_ITEMS}
          emptyLabel={
            timelineState === "failed" ? (
              <IndexNotice className="" onRetry={retry} />
            ) : (
              `No activity on the ${spokeName} spoke for this wallet.`
            )
          }
          toolbarLeading={
            spokeDisplayEvents.length > 0 && !openUnknown ? (
              <TimelineActivityHeader events={spokeDisplayEvents} closed={positionClosed} />
            ) : (
              <h2 className="text-sm font-semibold text-foreground">Activity</h2>
            )
          }
          renderCard={(event, meta) =>
            isAaveV4Event(event) ? (
              <AaveV4EventCard
                event={event}
                isLast={meta.isLast}
                txGroup={txGroups.get(event.id)}
                siblings={txSiblings.get(event.txHash ?? "")}
                previousRate={previousRates.get(event.id)}
                debtLifeInterest={olderCount === 0 ? debtLifeInterest.get(event.id) : undefined}
                previousEvent={previousEvents.get(event.id)}
                repaid={repaidAssets.get(event.id)}
                eventNumber={meta.eventNumber}
              />
            ) : null
          }
        />
      </div>
      <ProvInspectorLayer />
    </FlowFocusContext.Provider>
  );
}

// ── Lifetime flows ───────────────────────────────────────────────────────────
// The shared date scrubber in Aave V4's panel, as LifetimeFlowsPanel draws it
// for the other families (rails-ops reference/lifetime-flows-scrubber.md): no
// towers and no Full breakdown; the one-day rule hides the panel or leaves the
// price chart alone; a spoke with no flows series (Base), or a series read
// with no day rows yet, draws the Explanation alone, open
// (lib/aave-v4/flows-panel-shape.ts).
function AaveV4SpokeFlowsBlock({
  wallet,
  spokeName,
  flowSeriesEnabled,
  reserves,
  prices,
  oraclePrices,
  priceRead,
  gasEth,
  priceBlock,
  priceReadAt,
  sharesMatch,
  historyComplete,
  onFlowTimeline,
  events,
  liveHf,
  liveLevels,
}: {
  /** The card's level per collateral today, by asset key. */
  liveLevels: Record<string, number> | null;
  /** The position's events on this spoke, for the health view's reads. */
  events: BaseActivityEvent[];
  /** The card's health factor on an open position. */
  liveHf: number | null;
  /** Told the day rows the panel draws, for the page's flow filter. */
  onFlowTimeline?: (t: FlowTimeline | null) => void;
  wallet: string;
  spokeName: string;
  /** The index serves the day rows for Ethereum's spokes. */
  flowSeriesEnabled: boolean;
  reserves: ReserveStats[];
  prices: Record<string, PriceEntry | number>;
  /** The oracle map behind `prices` — passed on so each priced row's receipt
   *  can name the feed that answered for that asset. */
  oraclePrices: OraclePriceMap | null;
  /** Whether the oracle read has answered: before it does, or once it has
   *  failed, the lifetime figures are not drawn. */
  priceRead: "pending" | "failed" | "answered";
  /** Null where any event has no gas recorded. */
  gasEth: number | null;
  /** The block the oracle read stands at. */
  priceBlock: number | null;
  /** Unix seconds the oracle read was taken. */
  priceReadAt: PricedAt;
  /** The chain overlay answered and its shares equal the last events'. */
  sharesMatch: boolean;
  /** False when the page holds a window of the timeline (lib/aave-v4/lifetime-totals.ts). */
  historyComplete: boolean;
}) {
  // Every <Prov> figure in the panel reports into this registry, which the
  // page-level inspector reads.
  const registry = useReceiptRegistry();

  const { totals, figures, holding, liqNet, flowSeries, flowsFailed, flowTimeline } = useAaveV4SpokeFlows({
    wallet,
    spokeName,
    flowSeriesEnabled,
    reserves,
    prices,
    oraclePrices,
    priceRead,
    priceBlock,
    priceReadAt,
    sharesMatch,
    historyComplete,
    events,
    liveHf,
    liveLevels,
  });
  const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  useEffect(() => {
    onFlowTimeline?.(flowTimeline);
  }, [onFlowTimeline, flowTimeline]);
  // The line's key and basis, reported by the scrubber: the key in the
  // Explanation, the basis beside the (i).
  const [flowsKey, setFlowsKey] = useState<FlowsKeyItems | null>(null);
  // What the life draws under the one-day rule (`flowsLife`), as the
  // scrubber reports it: "none" hides the panel, "price" is drawn by the
  // scrubber.
  const [life, setLife] = useState<FlowsLife>("full");
  const flowsBodyId = useId();
  const flowsView = useFlowsView(flowsBodyId);
  // The series is still on its way: the panel holds its settled shape in the
  // loading skeleton.
  const flowsPending = flowSeriesEnabled && flowSeries == null && !flowsFailed;
  // The timeline holds back its Date pill while the series reads (ui-jobs 764).
  useFlowsWaiting(flowsPending);
  const none = flowTimeline != null && life === "none";
  const shape = aaveV4FlowsShape({
    enabled: flowSeriesEnabled,
    answered: flowSeries != null,
    failed: flowsFailed,
    timeline: flowTimeline != null,
  });
  const title = (
    <span className={`${SECTION_HEADING} inline-flex items-center gap-1.5 text-rb-500`}>Lifetime flows</span>
  );

  // Figures render foreground-bold; the rest of the prose stays muted (same
  // grammar as the Liquity economics footnote).
  const fig = (n: number) => <span className="font-semibold text-foreground tabular-nums">{fmtUsd(n).title}</span>;

  return (
    <ProvReceiptsScope registry={registry}>
      {/* Padding matches the position card's px-5 py-4 (the V2 trove
          compaction), so the stacked panels read as one family.
          data-skel-section feeds the skeleton memory layer. */}
      <SectionSidebar section="flows" hidden={none || undefined}>
        <div
          data-skel-section="detail-economics"
          data-flows-life={flowTimeline != null ? life : undefined}
          hidden={none || undefined}
          className="rounded-2xl bg-raised px-5 py-4"
        >
          <div className="space-y-3">
            <div className="flex min-h-[28px] items-center">{title}</div>
            {shape === "scrubber" && flowTimeline != null ? (
              <div id={flowsBodyId} className="mt-2">
                <FlowsKeyContext.Provider value={setFlowsKey}>
                  <FlowsLifeContext.Provider value={setLife}>
                    <FlowsCompactContext.Provider value={flowsView}>
                      <LifetimeFlowsScrubber
                        timeline={flowTimeline}
                        series={{ path: "/api/aave-v4/flows/series", params: { wallet, spoke: spokeName } }}
                      />
                    </FlowsCompactContext.Provider>
                  </FlowsLifeContext.Provider>
                </FlowsKeyContext.Provider>
              </div>
            ) : shape === "pending" ? (
              <div data-flows-read="pending">
                <LifetimeFlowsSkeleton compact={flowsView.compact} />
              </div>
            ) : shape === "failed" ? (
              <p
                className="mt-2 flex h-24 items-center justify-center rounded-md bg-sunken px-3 text-center text-xs text-rb-500"
                data-flows-read="failed"
              >
                The flow history was not read. Reload to try again.
              </p>
            ) : null}

            {flowTimeline != null && !(flowsView.compact && life === "full") && <AgainstHoldingLine result={holding} />}

            {/* The panel's info area: the (i) Explanation, the lifetime totals
              narrated with their figures. */}
            <ProvenanceInfoTabs
              label="Lifetime flows explanation"
              explanationDefaultOpen={shape === "explanation"}
              explanation={
                <div className="space-y-2 text-sm text-rb-500">
                  {/* A one-line lead (charter §4: a status lead over the
              enumeration), then the figures foreground-bold (the same grammar
              the Liquity economics footnote uses). Two bullets: the collateral
              story, then the debt story when this position ever held debt. */}
                  <p className="leading-relaxed">
                    These figures add up every event on this spoke. What left the position (withdrawals, repayments,
                    liquidations) is valued at its price when it left, and what is still held at the latest block&apos;s
                    price. Supplied and Borrowed are set so each side balances, so a price change while a token was held
                    shows in them.
                    {!figures.draw && <> {capital(figures.line)}.</>}
                  </p>
                  {figures.draw && (
                    <div className="flex items-start gap-2 leading-relaxed">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        {totals.depositedUsd != null && totals.supplyInterestUsd != null ? (
                          <>
                            {fig(totals.depositedUsd)} of collateral supplied over the position&apos;s life
                            {totals.supplyInterestUsd > 0.01 && (
                              <> and {fig(totals.supplyInterestUsd)} earned in interest</>
                            )}
                          </>
                        ) : (
                          <>
                            {fig(totals.suppliedGrossUsd)} supplied and earned together (the interest has no price at
                            its own block)
                          </>
                        )}
                        {totals.withdrawnUsd > 0.01 && <>, then {fig(totals.withdrawnUsd)} withdrawn</>}
                        {totals.liquidatedCollUsd > 0.01 && (
                          <>
                            {totals.withdrawnUsd > 0.01 ? " and " : ", then "}
                            {fig(totals.liquidatedCollUsd)} liquidated
                          </>
                        )}
                        , leaving {fig(totals.inProtocolUsd)} in protocol today.
                      </span>
                    </div>
                  )}
                  {figures.draw && totals.hasDebtHistory && (
                    <div className="flex items-start gap-2 leading-relaxed">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        {totals.borrowedUsd != null && totals.debtInterestUsd != null ? (
                          <>
                            {fig(totals.borrowedUsd)} borrowed over the position&apos;s life
                            {totals.debtInterestUsd > 0.01 && (
                              <> and {fig(totals.debtInterestUsd)} of interest accrued on it</>
                            )}
                          </>
                        ) : (
                          <>
                            {fig(totals.borrowedGrossUsd)} borrowed and accrued together (the interest has no price at
                            its own block)
                          </>
                        )}
                        {totals.repaidUsd > 0.01 && <>, then {fig(totals.repaidUsd)} repaid</>}
                        {totals.liquidatedDebtUsd > 0.01 && (
                          <>
                            {totals.repaidUsd > 0.01 ? " and " : ", then "}
                            {fig(totals.liquidatedDebtUsd)} cleared by liquidation
                          </>
                        )}
                        , leaving {fig(totals.outstandingUsd)} owed today.
                      </span>
                    </div>
                  )}
                  {figures.draw && liqNet && (
                    <div className="flex items-start gap-2 leading-relaxed">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        Liquidations took {liqNet.seized} of collateral to clear {liqNet.cleared} of debt:{" "}
                        {fig(totals.liquidatedCollUsd)} against {fig(totals.liquidatedDebtUsd)} at the prices of the
                        day, a net {fmtSignedUsd(liqNet.atTimeUsd).display} to the borrower, the bonus the liquidators
                        kept
                        {liqNet.todayUsd != null && (
                          <> ({fmtSignedUsd(liqNet.todayUsd).display} at the latest block&apos;s prices)</>
                        )}
                        .
                      </span>
                    </div>
                  )}
                  {flowTimeline != null && holding && (
                    <div className="flex items-start gap-2 leading-relaxed" data-against-holding-bullet="">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        <AgainstHoldingWords result={holding} />
                      </span>
                    </div>
                  )}
                  {gasEth !== 0 && (
                    <div className="flex items-start gap-2 leading-relaxed">
                      <span className="select-none text-rb-500">•</span>
                      <span>
                        {gasEth == null ? (
                          <>Not every event has its gas recorded, so no total is drawn.</>
                        ) : (
                          <>A total of {gasEth.toFixed(6)} ETH has been spent on gas fees across these transactions.</>
                        )}{" "}
                        Each event&apos;s own gas is in its footnote below.
                      </span>
                    </div>
                  )}
                  {flowTimeline != null && flowsKey?.basis && (
                    <div className="flex items-start gap-2 leading-relaxed" data-flow-basis="">
                      <span className="select-none text-rb-500">•</span>
                      <span>{flowsKey.basis}</span>
                    </div>
                  )}
                  <LearnMore
                    extra={
                      flowTimeline != null && flowsKey?.lines?.length ? (
                        <FlowsKey items={[]} outline={null} lines={flowsKey.lines} />
                      ) : undefined
                    }
                    content={aaveV4EconomicsContent({
                      supplyInterest: (totals.supplyInterestUsd ?? 0) > 0.01,
                      liquidations: totals.liquidatedCollUsd > 0.01 || totals.liquidatedDebtUsd > 0.01,
                      bars: flowTimeline != null && life === "full",
                      priceChart: flowTimeline != null && life !== "none",
                    })}
                  />
                </div>
              }
            />
          </div>
        </div>
      </SectionSidebar>
    </ProvReceiptsScope>
  );
}

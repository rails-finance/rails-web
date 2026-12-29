"use client";

// Aave V4's position page on Base: the position card with its Explanation,
// the Lifetime flows as text (the index serves Base no flow history) and the
// timeline. Ethereum's is app/(app)/ethereum/aave-v4/spoke/[spoke]/[wallet]/
// position-view.tsx, on the shared position page. The route's layout provides
// lib/aave-v4/deployment.tsx, which names the api root, the oracle route, the
// roster session and the chain every read and link uses.

import { SectionSidebar } from "@/components/shared/section-sidebar";
import { useParams } from "next/navigation";
import { aaveV4Explorer } from "@/lib/aave-v4/explorer";
import { DetailBodySkeleton } from "@/components/shared/detail-body-skeleton";
import Link from "next/link";
import { parseRiskPremiumFraction } from "@/lib/api/fetch-aave-v4-spoke-position";

import { listingHrefForWallet } from "@/lib/shared/protocols";

import { isAaveV4Event } from "@/lib/shared/types/event-shape";
import { AaveV4EventCard } from "@/components/protocol/aave-v4/aave-v4-event-card";
import { AaveV4SpokeCardSelector } from "@/components/protocol/aave-v4/aave-v4-spoke-card";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { aaveV4EconomicsContent } from "@/lib/shared/learn-more-content";
import { aaveV4Exports } from "@/components/protocol/aave-v4/aave-v4-export-menu";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { IndexNotice } from "@/components/shared/index-notice";
import { TimelineActivityHeader } from "@/components/shared/timeline-toolbar";
import { AAVE_V4_DISPLAY_ITEMS } from "@/lib/aave-v4/timeline-display-items";
import { AAVE_V4_TIMELINE_RUNS } from "@/lib/aave-v4/timeline-runs";
import { AaveV4FlowsNote } from "@/components/protocol/aave-v4/aave-v4-flows-note";
import { useAaveV4LifetimeTotals, type AaveV4LifetimeTotalsInput } from "@/hooks/useAaveV4LifetimeTotals";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { ProvenanceInfoTabs } from "@/components/shared/provenance-info-tabs";
import { DetailBackButton, DetailTopRow } from "@/components/shared/detail-back-row";
import { aaveV4Trail } from "@/components/protocol/aave-v4/aave-v4-trail";
import { SECTION_HEADING, FOOT_LINK } from "@/lib/shared/ui-grammar";
import { FlowFocusContext, useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { useAaveV4SpokePosition, type AaveV4SpokePositionInput } from "@/hooks/useAaveV4SpokePosition";
import { shortAddr } from "@/lib/shared/format-event";
import { useAaveV4Deployment } from "@/lib/aave-v4/deployment";
import { AaveV4BaseReserveNotice } from "@/components/protocol/aave-v4/aave-v4-base-reserve-notice";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";

export default function AaveV4BaseSpokeView(props: AaveV4SpokePositionInput) {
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
    prices: chainTruthPrices,
    activeCard,
    activeGroup,
    stripAssets,
    spokeScopedEvents,
    spokeDisplayEvents,
    positionEvents,
    externalActivity,
    txGroups,
    txSiblings,
    previousRates,
    previousEvents,
    repaidAssets,
    debtLifeInterest,
    historyComplete,
    countDetail,
    fetchAllHistory,
    exportPage,
    focusRoot,
    tl,
  } = useAaveV4SpokePosition(props);
  const flowFocus = useFlowFocusValue(focusRoot, null);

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
          <p className="text-sm text-ink-body">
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
          <p className="text-sm text-ink-body">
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
            <p className="text-sm text-ink-body">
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
        fetchAllEvents: !historyComplete ? fetchAllHistory : undefined,
        page: exportPage,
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
            position: { market: spokeName },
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
            riskPremium={parseRiskPremiumFraction(chainPosition?.riskPremiumRaw ?? null)}
            statusUnread={positionsLeg !== "pending"}
            exports={exports}
            pagePath={`${deployment.basePath}/spoke/${rawSpoke}/${wallet}`}
            foot={
              chainPosition && !chainPosition.chainStale ? (
                <AaveV4BaseReserveNotice reserves={chainPosition.reserves} />
              ) : undefined
            }
          />
        )}

        {!onEventPage && !activeCard && !loading && (
          <p className="text-sm text-ink-body" data-aave-v4-no-position="">
            This wallet holds no position on the {spokeName} spoke. It sent the transactions below for other accounts.
          </p>
        )}

        {/* Lifetime flows sit directly above the timeline: the same flows the
            event list itemizes below, over time. */}
        {!onEventPage && activeGroup && hasUiHydrated ? (
          <AaveV4BaseFlowsBlock
            reserves={activeGroup.result.reserves}
            prices={chainTruthPrices}
            priceRead={!oracleRead ? "pending" : oracleRead.failed ? "failed" : "answered"}
            historyComplete={historyComplete}
            gasEth={activeGroup.result.totalGasCostEth}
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
          countDetail={countDetail}
          runs={AAVE_V4_TIMELINE_RUNS}
          displayItems={AAVE_V4_DISPLAY_ITEMS}
          retryHistory={timelineState === "failed" ? retry : undefined}
          emptyLabel={`No activity on the ${spokeName} spoke for this wallet.`}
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
                debtLifeInterest={historyComplete ? debtLifeInterest.get(event.id) : undefined}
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

/** The lifetime totals as text, open: the index serves Base no flow history. */
function AaveV4BaseFlowsBlock({ gasEth, ...input }: AaveV4LifetimeTotalsInput & { gasEth: number | null }) {
  // Every <Prov> figure in the panel reports into this registry, which the
  // page-level inspector reads.
  const registry = useReceiptRegistry();
  const lifetime = useAaveV4LifetimeTotals(input);
  const { totals } = lifetime;
  return (
    <ProvReceiptsScope registry={registry}>
      <SectionSidebar section="flows">
        <div
          data-skel-section="detail-economics"
          data-anatomy="P2"
          className="space-y-3 rounded-2xl bg-raised px-5 py-4"
        >
          <div className="flex min-h-[28px] items-center">
            <span className={`${SECTION_HEADING} text-rb-500`}>Lifetime flows</span>
          </div>
          <ProvenanceInfoTabs
            label="Lifetime flows explanation"
            explanationDefaultOpen
            explanation={
              <div className="space-y-2 text-sm text-ink-body">
                <AaveV4FlowsNote {...lifetime} gasEth={gasEth} />
                <LearnMore
                  content={aaveV4EconomicsContent({
                    supplyInterest: (totals.supplyInterestUsd ?? 0) > 0.01,
                    liquidations: totals.liquidatedCollUsd > 0.01 || totals.liquidatedDebtUsd > 0.01,
                  })}
                />
              </div>
            }
          />
        </div>
      </SectionSidebar>
    </ProvReceiptsScope>
  );
}

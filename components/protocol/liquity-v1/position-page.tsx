"use client";

// A Liquity V1 Trove on the shared position page
// (components/shared/position-page/position-page.tsx): one life of a wallet's
// Trove, the latest or the one `?epoch=` names.

import { copiedCards } from "@/components/shared/event-copy-context";
import { SavePositionRow } from "@/components/shared/saved-items";
import type { ReactNode } from "react";
import { useLiquityV1Trove, type LiquityV1TroveSeed } from "@/hooks/useLiquityV1Trove";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { closingPricesAt } from "@/lib/shared/closing-prices";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { DetailMenu } from "@/components/shared/position-card";
import { PositionPage, type PositionTimeline } from "@/components/shared/position-page/position-page";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";
import { CollSurplusClaimCard } from "@/components/protocol/liquity-family/coll-surplus-claim-card";
import { CollSurplusCtx } from "@/components/protocol/liquity-family/coll-surplus-context";
import { LiquityV1EventCard } from "@/components/protocol/liquity-v1/liquity-v1-event-card";
import { LIQUITY_V1_READ_AFTER } from "@/components/protocol/liquity-v1/read-after";
import { liquityV1Exports } from "@/components/protocol/liquity-v1/liquity-v1-export-menu";
import { LiquityV1FirstView } from "@/components/protocol/liquity-v1/liquity-v1-first-view";
import { LiquityV1TroveLinkRow } from "@/components/protocol/liquity-v1/liquity-v1-position-card";
import { LiquityV1PositionNotice } from "@/components/protocol/liquity-v1/liquity-v1-position-notice";
import { COLLATERAL_ADDRESS } from "@/lib/liquity-v1/asset-catalog";
import { liquityV1RedemptionOutcome } from "@/lib/liquity-v1/economics-explanation";
import { liquityV1EventPriceExact } from "@/lib/liquity-v1/event-price";
import { eventPriceProv } from "@/lib/liquity-v1/event-provenance";
import { liquityV1Modal } from "@/lib/liquity-v1/event-templates";
import { tellLiquityV1Event } from "@/lib/liquity-v1/export-events";
import { protocolPriceProv } from "@/lib/liquity-v1/position-provenance";
import { LIQUITY_V1_REDEMPTION_RUNS } from "@/lib/liquity-v1/timeline-runs";
import { heldLiquityV1EventRead } from "@/lib/liquity-v1/use-event-read";
import { readExportPage } from "@/lib/shared/export-page";
import { LiquityV1FlowsNote } from "@/lib/shared/liquity-flows-explanation";
import { exportScopeNote, markdownHistoryScope } from "@/lib/shared/markdown-history";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { INDEX_ROW_CEILING } from "@/lib/shared/timeline-row-ceiling";
import { isCollSurplusClaimEvent, isLiquityV1Event } from "@/lib/shared/types/event-shape";
import { FIGURE_PARTS } from "@/lib/shared/figure-tabs";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the notice, the panes and the timeline's cards, which hold the receipts scopes";

const ETH = { symbol: "ETH", address: COLLATERAL_ADDRESS };

export function LiquityV1PositionPage(seed: LiquityV1TroveSeed) {
  const { wallet } = seed;
  const t = useLiquityV1Trove(seed);
  const { view, chain, live, surplus, events, historyWindow, closingTx, priceNow, flows } = t;
  const closed = view != null && view.status !== "open";

  const assets: LatestPriceAsset[] =
    chain && priceNow != null
      ? [{ ...ETH, price: priceNow, info: protocolPriceProv(serverReadOf(chain), chain.priceStale ?? false) }]
      : [];
  // A closed Trove's price is its closing row's, or the close's receipt's.
  const closing = closed
    ? closingPricesAt(events, (row) => {
        const read = t.closeRead?.txHash === row.txHash.toLowerCase() ? t.closeRead : null;
        const usd = row.context.data.priceAtBlock?.usd ?? read?.priceUsd;
        return usd != null && usd > 0
          ? [
              {
                ...ETH,
                price: usd,
                info: eventPriceProv(
                  {
                    txHash: row.txHash,
                    blockNumber: row.blockNumber,
                    priceExact: liquityV1EventPriceExact(row.context.data, read),
                  },
                  usd,
                ),
              },
            ]
          : undefined;
      })
    : undefined;

  const heading = (
    <DetailTopRow
      session="liquity-v1"
      wallet={wallet}
      owner={{ wallet, position: {} }}
      assets={assets}
      closed={closed}
      closing={closing}
      tools={false}
      showPrices={false}
      showStamp={false}
    />
  );
  if (t.loading)
    return (
      <div className="space-y-6 py-8">
        {heading}
        <PositionLoading />
      </div>
    );

  const credited = surplus && closingTx ? { ...surplus, tx: closingTx } : null;
  const credit = t.credit != null && closingTx ? { tx: closingTx, raw: t.credit } : null;
  const named = { noun: POSITION_NOUN["liquity-v1"], id: wallet };
  const tell = tellLiquityV1Event({
    readOf: heldLiquityV1EventRead,
    focus: flows.focus,
    ownerOutcome: t.ownerOutcome,
    surplus: credited,
    credit,
  });
  const identityText = () => positionTitle("Liquity V1", named);
  const timeline: PositionTimeline = {
    liveWindow: { off: "Liquity V1 has no rate-change cooldown.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    retryHistory: t.tailFailed ? t.retry : undefined,
    csvExportCeiling: INDEX_ROW_CEILING,
    // The event card's persist prefix: a landed card opens on its first mount.
    persistKeyPrefix: "liquity-v1",
    closed: view ? closed : undefined,
    tl: t.tl,
    runs: LIQUITY_V1_REDEMPTION_RUNS,
    renderCard: copiedCards({ tell, position: identityText }, (event, meta) =>
      isCollSurplusClaimEvent(event) ? (
        <CollSurplusClaimCard
          event={event}
          isLast={meta.isLast}
          eventNumber={meta.eventNumber}
          persistPrefix="liquity-v1"
        />
      ) : isLiquityV1Event(event) ? (
        <LiquityV1EventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          // A redemption's outcome at today's price, on any life.
          currentPrice={priceNow}
          priceStale={chain?.priceStale}
          ownerOutcome={t.ownerOutcome}
        />
      ) : null,
    ),
  };
  // A full redemption's head and a liquidation's read whether the ETH left
  // over was claimed.
  const around = (list: ReactNode) => (
    <CollSurplusCtx.Provider value={surplus && closingTx ? { creditTx: closingTx, claimed: surplus.claimed } : null}>
      {list}
    </CollSurplusCtx.Provider>
  );

  const lifePath = `/ethereum/liquity-v1/${wallet}${view?.epoch != null ? `?epoch=${view.epoch}` : ""}`;
  const menu = view && (
    <DetailMenu
      pill={{ noun: named.noun }}
      menu={{
        leading: () => (
          <>
            <SavePositionRow identityText={identityText} name={positionName(named).text} noun={named.noun} />
            <LiquityV1TroveLinkRow pagePath={lifePath} />
          </>
        ),
        exports: liquityV1Exports({
          wallet,
          view,
          chain,
          events,
          csvFilename: `liquity-v1-${wallet.slice(0, 10)}-activity.csv`,
          fetchAllEvents: t.whole ? undefined : t.fetchAllHistory,
          claimRow: t.claimRow,
          credit,
          page: () => ({
            ...readExportPage(t.tl, tell),
            url: `${window.location.origin}${lifePath}`,
          }),
          history: markdownHistoryScope(historyWindow, events),
          scopeNote: exportScopeNote(historyWindow, events, "this wallet's whole history"),
        }),
      }}
      identityText={identityText}
      name={positionName(named).text}
    />
  );

  return (
    <PositionPage
      heading={heading}
      figureTabs={FIGURE_PARTS}
      overview={
        view ? (
          <LiquityV1FirstView
            v={view}
            live={live != null}
            chain={chain}
            riskPending={!closed && !t.chainSettled}
            surplus={surplus}
            priceUsd={priceNow}
            endedBy={t.endedBy}
            ownerOutcome={t.ownerOutcome}
            priceAssets={closed ? (closing?.assets ?? []) : assets}
            {...(closing ? { pricesAt: { block: closing.block, timestamp: closing.timestamp } } : {})}
            readBlock={chain?.blockNumber ?? null}
            readAt={blockTimeOf(chain)}
            menu={menu}
            flow={flows.held}
          />
        ) : (
          <PositionsLegSlot status={t.positionsLeg} onRetry={t.retry} />
        )
      }
      notice={
        view && (
          <LiquityV1PositionNotice
            chain={chain}
            surplus={surplus}
            surplusUnread={t.surplusUnread}
            priceUsd={priceNow}
          />
        )
      }
      focus={flows.focus}
      map={{ off: "Liquity V1 has no map.", standard: "S280" }}
      activity={{ off: "Liquity V1's redemptions a day are not read yet.", standard: "S87" }}
      flows={
        view
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over: flows.over,
              after: LIQUITY_V1_READ_AFTER,
              explanation: (
                <LiquityV1FlowsNote
                  timeline={flows.timeline}
                  read={closed || (t.live != null && priceNow != null)}
                  surplusClaimed={surplus?.claimed != null}
                  prices={flows.mapped.prices}
                  daily={!flows.dailyFailed}
                  feesUnread={flows.mapped.feesUnread}
                  notAsked={flows.mapped.notAsked}
                  life={t.life}
                  gas={flows.hasReceipts ? flows.mapped.gas : undefined}
                  surplusOnBlockPrice={flows.mapped.surplusOnBlockPrice}
                  surplusUnread={flows.mapped.surplusUnread}
                />
              ),
              inText: "all",
              liveOut: !closed && !t.chainSettled,
              learnMore: liquityV1Modal("flows"),
              outcome: liquityV1RedemptionOutcome(t.redemptions, priceNow, chain?.priceStale),
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={around}
      timeline={timeline}
    />
  );
}

"use client";

// An Aave V4 position on Ethereum: one account on one spoke, on the shared
// position page. The spoke is the unit of risk (one health factor inside it,
// none shared with another), so it is what an address names; the wallet's
// other spokes are the listing filtered to it. The reads and what is worked
// out from them are hooks/useAaveV4SpokePosition.ts and
// hooks/useAaveV4SpokeFlows.ts; Base's page is
// components/protocol/aave-v4/aave-v4-base-spoke-view.tsx.

import { UnseenDebtProvider } from "@/components/shared/unlisted-debt-context";
import { v4InterestAtEvents } from "@/lib/aave-v4/past-interest";
import { aaveV4UnlistedDebts } from "@/lib/aave-v4/unlisted-debt";
import { type ReactNode } from "react";
import Link from "next/link";
import { AaveV4FirstView, AaveV4HeadingMenuRows } from "@/components/protocol/aave-v4/aave-v4-first-view";
import { AaveV4PositionNotice } from "@/components/protocol/aave-v4/aave-v4-position-notice";
import { AaveV4PositionPage } from "@/components/protocol/aave-v4/position-page";
import { aaveV4Exports } from "@/components/protocol/aave-v4/aave-v4-export-menu";
import { aaveV4Trail } from "@/components/protocol/aave-v4/aave-v4-trail";
import { aaveV4ClosingPrices } from "@/lib/aave-v4/closing-prices";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { DetailMenu } from "@/components/shared/position-card";
import { useFlowFocusValue } from "@/components/shared/flow-focus-context";
import { IndexNotice } from "@/components/shared/index-notice";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";
import { useAaveV4SpokeFlows } from "@/hooks/useAaveV4SpokeFlows";
import { useLevelsAsked, usePriceLevels } from "@/hooks/usePriceLevels";
import { levelsRead } from "@/lib/shared/health-read-gate";
import { useAaveV4SpokePosition, type AaveV4SpokePositionInput } from "@/hooks/useAaveV4SpokePosition";
import type { FlowSeries } from "@/lib/api/fetch-aave-v3-flow-series";
import { parseRiskPremiumFraction } from "@/lib/api/fetch-aave-v4-spoke-position";
import type { ReserveStats } from "@/lib/aave-v4/spoke-cards";
import { shortAddr } from "@/lib/shared/format-event";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN, listingHrefForWallet } from "@/lib/shared/protocols";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";

// check:prov reads this.
const PROV_EXEMPT =
  "the page's reads and its parts: its figures render inside the overview, the notice, the pane and the event cards, which hold the receipts scopes";

const SESSION = "aave-v4";
const NO_RESERVES: ReserveStats[] = [];

export default function AaveV4PositionView({
  fixtureSeries,
  ...input
}: AaveV4SpokePositionInput & {
  /** A page fixture's day rows, in place of the client's read. */
  fixtureSeries?: FlowSeries;
}) {
  const { wallet, spokeName, spokeSlug } = input;
  const p = useAaveV4SpokePosition(input);
  const { activeCard, activeGroup, chainPosition, positionsLeg, oracleRead, historyComplete, stripAssets } = p;
  const { closed, openUnknown } = { closed: activeCard?.isClosed ?? false, openUnknown: activeCard?.openUnknown };

  // The health view's reads wait until the reader asks for the liquidation
  // prices (lib/shared/health-read-gate.ts).
  const asking = useLevelsAsked();
  const flows = useAaveV4SpokeFlows({
    wallet,
    spokeName,
    read: activeGroup != null,
    reserves: activeGroup?.result.reserves ?? NO_RESERVES,
    prices: p.prices,
    oraclePrices: p.oraclePrices,
    priceRead: !oracleRead ? "pending" : oracleRead.failed ? "failed" : "answered",
    priceBlock: oracleRead?.blockNumber ?? null,
    priceReadAt: p.oracleReadAt,
    balances:
      closed || (chainPosition && !chainPosition.chainStale)
        ? "read"
        : positionsLeg === "pending"
          ? "reading"
          : "event",
    sharesMatch: p.sharesMatch,
    historyComplete,
    events: p.positionEvents,
    liveHf: activeCard && !closed && !openUnknown ? activeCard.healthFactor : null,
    liveLevels: p.liveLevels,
    levelsAsked: asking.asked,
    fixtureSeries,
  });
  const levels = usePriceLevels(asking, fixtureSeries != null || levelsRead({ timeline: flows.timeline }));
  const focus = useFlowFocusValue(p.focusRoot, flows.timeline);

  const closing = closed ? aaveV4ClosingPrices(p.positionEvents) : undefined;
  const topRow = (
    <DetailTopRow
      closing={closing}
      session={SESSION}
      wallet={wallet}
      // The trail's protocol menu leads with the Aave V4 map and links the
      // wallet's other spokes.
      owner={{ wallet, trail: aaveV4Trail(wallet, "ethereum"), position: { market: spokeName } }}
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
  // What the reads said of a wallet with nothing on this spoke, and the way
  // to its other spokes.
  const nothing = (said: ReactNode, retry: boolean) =>
    bare(
      <div className="py-12 text-center" {...(positionsLeg === "failed" ? { "data-positions-leg": "failed" } : {})}>
        <p className="mb-3 text-lg text-foreground">{said}</p>
        {retry && <IndexNotice className="mb-3 text-sm text-rb-500" onRetry={p.retry} />}
        <p className="text-sm text-rb-500">
          <Link href={listingHrefForWallet(SESSION, wallet) ?? "/ethereum/aave-v4"} className={FOOT_LINK}>
            See this wallet&rsquo;s other spokes
          </Link>
        </p>
      </div>,
    );

  if (p.loading) return bare(<PositionLoading />);
  // The page is worked out from the wallet's events: a history that was not
  // read says so, and says nothing of what the spoke holds.
  if (!activeCard && p.timelineState === "failed")
    return nothing(
      <>This wallet&rsquo;s history could not be read, so the {spokeName} position and its activity are unavailable.</>,
      true,
    );
  if (!activeCard && positionsLeg === "failed")
    return nothing(
      <>This wallet&rsquo;s history holds no activity on the {spokeName} spoke, and its positions could not be read.</>,
      true,
    );
  if (!activeCard && p.spokeScopedEvents.length === 0)
    return nothing(
      <>
        <span className="font-mono">{shortAddr(wallet)}</span> has no activity on the {spokeName} spoke
      </>,
      false,
    );

  const noun = POSITION_NOUN[SESSION];
  const named = { market: spokeName, noun, id: wallet };
  const identityText = () => positionTitle("Aave V4", named);
  const name = positionName(named).text;
  const live =
    chainPosition && !chainPosition.chainStale
      ? chainPosition
      : positionsLeg === "pending"
        ? null
        : ("failed" as const);
  // The interest at the prices it built up at, for what the page says of it:
  // the notice waits for the day rows and the prices; a copy made before them
  // has its tokens.
  const reserves = activeGroup?.result.reserves ?? NO_RESERVES;
  const pnl = activeCard?.interestPnl;
  const card =
    activeCard && pnl
      ? {
          ...activeCard,
          interestPnl: v4InterestAtEvents(pnl, reserves, p.prices, flows.past, p.sharesMatch),
        }
      : activeCard;
  const exports = card
    ? aaveV4Exports({
        spokeName,
        wallet,
        card,
        reserves: activeGroup?.result.reserves ?? [],
        prices: p.prices,
        events: p.positionEvents,
        csvFilename: `${SESSION}-${spokeSlug}-${wallet.slice(0, 10)}-activity.csv`,
        fetchAllEvents: !historyComplete ? p.fetchAllHistory : undefined,
        page: p.exportPage,
      })
    : null;
  return (
    <UnseenDebtProvider debts={aaveV4UnlistedDebts(p.positionEvents, chainPosition)} noun="position">
      <AaveV4PositionPage
        copies={{ off: "No Copy for LLM is built for this family's events yet.", standard: "S140" }}
        wallet={wallet}
        spokeName={spokeName}
        heading={topRow}
        overview={
          activeCard && (
            <>
              {/* The overview draws from the events: a positions read that
                failed takes the spoke's figures alone. */}
              {positionsLeg === "failed" && <PositionsLegSlot status={positionsLeg} onRetry={p.retry} />}
              <AaveV4FirstView
                spoke={activeCard}
                live={live}
                events={p.positionEvents}
                historyComplete={historyComplete}
                txCount={historyComplete ? undefined : (flows.timeline?.totalTxs ?? null)}
                riskPremium={parseRiskPremiumFraction(chainPosition?.riskPremiumRaw ?? null)}
                owner={wallet}
                priceAssets={closed ? (closing?.assets ?? []) : stripAssets}
                pricesAt={closing ? { block: closing.block, timestamp: closing.timestamp } : undefined}
                menu={
                  <DetailMenu
                    pill={{ noun }}
                    menu={{
                      leading: () => (
                        <AaveV4HeadingMenuRows
                          spoke={activeCard}
                          noun={noun}
                          wallet={wallet}
                          pagePath={`/ethereum/aave-v4/spoke/${spokeSlug}/${wallet}`}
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
            </>
          )
        }
        positionNotice={
          <AaveV4PositionNotice
            spokeName={spokeName}
            spoke={card && (flows.read === "reading" || !oracleRead) ? { ...card, interestPnl: null } : card}
            live={live}
            externalActivity={p.externalActivity}
          />
        }
        position={p}
        flows={flows}
        levels={levels}
        focus={focus}
        retryHistory={p.timelineState === "failed" ? p.retry : undefined}
      />
    </UnseenDebtProvider>
  );
}

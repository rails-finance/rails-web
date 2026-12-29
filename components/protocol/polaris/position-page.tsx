"use client";

// A Polaris CDP on the shared position page
// (components/shared/position-page/position-page.tsx). The route names it by
// market and number, as a number is only unique within its market.

import { copiedCards } from "@/components/shared/event-copy-context";
import { SavePositionRow } from "@/components/shared/saved-items";
import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { useMemo } from "react";
import { DetailTopRow } from "@/components/shared/detail-back-row";
import { closingPricesAt } from "@/lib/shared/closing-prices";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { DetailMenu } from "@/components/shared/position-card";
import { PositionPage, type PositionTimeline } from "@/components/shared/position-page/position-page";
import { PositionLoading } from "@/components/shared/position-page/position-wait";
import { PositionsLegSlot } from "@/components/shared/positions-leg-slot";
import { CHAIN_TRUTH_DISPLAY_ITEMS, PETH_ACCOUNT_LINKS_ITEM } from "@/components/shared/timeline-toolbar";
import { PolarisEventCard } from "@/components/protocol/polaris/polaris-event-card";
import { polarisExports } from "@/components/protocol/polaris/polaris-export-menu";
import { PolarisFirstView } from "@/components/protocol/polaris/polaris-first-view";
import { PolarisFlowsNote, polarisFlowsContent } from "@/components/protocol/polaris/polaris-flows-note";
import { polarisOwnerMenuItems } from "@/components/protocol/polaris/polaris-owner-menu";
import { CdpMenuRows, polarisOwnerWrap } from "@/components/protocol/polaris/polaris-position-card";
import { PolarisPositionNotice } from "@/components/protocol/polaris/polaris-position-notice";
import { polarisTrail } from "@/components/protocol/polaris/polaris-trail";
import { usePolarisReadAfter } from "@/components/protocol/polaris/read-after";
import { usePolarisCdp, type PolarisCdpSeed } from "@/hooks/usePolarisCdp";
import type { PolarisChainResponse } from "@/lib/api/fetch-polaris-position";
import { PETH, POLARIS_MARKET_CONFIG, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { polarisPsmOutcome } from "@/lib/polaris/economics-explanation";
import { polarisExplorer } from "@/lib/polaris/explorer";
import { tellPolarisEvent } from "@/lib/polaris/export-events";
import { curvePriceAtBlockProv, liveCurvePriceProv, liveMedianiserProv } from "@/lib/polaris/live-provenance";
import { NATIVE_ETH } from "@/lib/polaris/peth-ledger";
import { POLARIS_XAU_FALLBACK } from "@/lib/polaris/price-notes";
import { readExportPage } from "@/lib/shared/export-page";
import { FIGURE_PARTS } from "@/lib/shared/figure-tabs";
import { positionName, positionTitle } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { shownComposedPrice } from "@/lib/shared/shown-usd";
import { isPolarisEvent, type PolarisContext } from "@/lib/shared/types/event-shape";

// check:prov reads this.
const PROV_EXEMPT =
  "a page's parts: its figures render inside the overview, the notice, the panes and the timeline's cards, which hold the receipts scopes";

const ETH_USD_LABEL = "ETH/USD: the protocol's medianiser";
const curveAsset = (d: PolarisDeployment) => ({
  symbol: PETH.symbol,
  address: d.contracts.tokens.peth,
  unit: "ETH",
  label: `${PETH.symbol}, bonding curve, native`,
  // "2.84 ETH" alone reads as a gas price: the trigger names the token.
  triggerLabel: PETH.symbol,
});

/** The market's prices at the live read: pETH on the bonding curve in ETH and
 *  in dollars, ETH, and the stablecoin at its face. */
function pricesNow(
  d: PolarisDeployment,
  chain: PolarisChainResponse | null,
  market: PolarisMarket,
): LatestPriceAsset[] {
  if (!chain?.price) return [];
  const { stable } = POLARIS_MARKET_CONFIG[market];
  const { curve, ethUsd, xauUsd, ethState, xauState } = chain.price;
  const { blockNumber } = chain;
  const stableUsd = market === "usdp" ? 1 : xauUsd;
  return [
    // A price whose call failed has no row.
    ...(curve != null ? [{ ...curveAsset(d), price: curve, info: liveCurvePriceProv(d, false, blockNumber) }] : []),
    ...(curve != null && ethUsd != null
      ? [{ symbol: PETH.symbol, address: d.contracts.tokens.peth, price: shownComposedPrice(curve, ethUsd) }]
      : []),
    ...(ethUsd != null && ethUsd > 0
      ? [
          {
            ...NATIVE_ETH,
            price: ethUsd,
            label: ethState === "fallback" ? "ETH/USD: the medianiser's last accepted price" : ETH_USD_LABEL,
            info: liveMedianiserProv(d, "eth", false, blockNumber, ethState),
          },
        ]
      : []),
    ...(stableUsd != null
      ? [
          {
            symbol: stable.symbol,
            address: d.contracts.markets[market].stable,
            price: stableUsd,
            ...(market === "goldp" && xauState === "fallback"
              ? {
                  label: `${stable.symbol}/USD: ${POLARIS_XAU_FALLBACK}`,
                  info: liveMedianiserProv(d, "xau", false, blockNumber, "fallback"),
                }
              : {}),
          },
        ]
      : []),
  ];
}

/** The same prices at a closed CDP's last event, where they were read. */
function pricesThen(d: PolarisDeployment, ctx: PolarisContext, block: number): LatestPriceAsset[] | undefined {
  const p = ctx.priceAtBlock;
  if (p?.curve == null || !(p.curve > 0)) return undefined;
  const { stable } = POLARIS_MARKET_CONFIG[ctx.market];
  const stableUsd = ctx.market === "usdp" ? 1 : p.xauUsd;
  return [
    { ...curveAsset(d), price: p.curve, info: curvePriceAtBlockProv(d, block) },
    ...(p.ethUsd != null && p.ethUsd > 0
      ? [
          { symbol: PETH.symbol, address: d.contracts.tokens.peth, price: p.curve * p.ethUsd },
          { ...NATIVE_ETH, price: p.ethUsd, label: ETH_USD_LABEL },
        ]
      : []),
    ...(stableUsd != null
      ? [{ symbol: stable.symbol, address: d.contracts.markets[ctx.market].stable, price: stableUsd }]
      : []),
  ];
}

const DISPLAY_ITEMS = [...CHAIN_TRUTH_DISPLAY_ITEMS, PETH_ACCOUNT_LINKS_ITEM];

export function PolarisPositionPage(seed: PolarisCdpSeed) {
  const deployment = usePolarisDeployment();
  const { market, cdpId } = seed;
  const t = usePolarisCdp(seed);
  const { view, chain, chainSettled, events, stable, flows } = t;
  const closed = view != null && view.status !== "open";
  const after = usePolarisReadAfter(flows.timeline?.unit?.scale);

  const assets = useMemo(() => pricesNow(deployment, chain, market), [chain, market]);
  const closing = useMemo(
    () =>
      closed ? closingPricesAt(events, (row) => pricesThen(deployment, row.context.data, row.blockNumber)) : undefined,
    [closed, events],
  );
  // The history's ends: a CDP's number is minted once, so a closed one has one
  // life.
  const span = useMemo(() => {
    const own = events.filter((e) => e.context.data.eventType !== "transfer").map((e) => e.timestamp);
    return own.length > 0 ? { from: Math.min(...own), to: Math.max(...own) } : null;
  }, [events]);

  const named = { market: stable, noun: POSITION_NOUN.polaris, id: cdpId };
  const wallet = view?.owner ?? null;
  const heading = (
    <DetailTopRow
      session={deployment.session}
      wallet={wallet}
      owner={{
        wallet,
        pending: t.loading,
        wrap: view ? polarisOwnerWrap(deployment, view) : undefined,
        menuItems: polarisOwnerMenuItems(deployment, wallet),
        trail: polarisTrail(deployment, wallet),
        position: named,
      }}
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

  const identityText = () => positionTitle("Polaris", named);
  const timeline: PositionTimeline = {
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    retryHistory: t.tailFailed && t.noRecord?.retry !== false ? t.retry : undefined,
    emptyLabel: t.noRecord?.words,
    persistKeyPrefix: "polaris",
    displayItems: DISPLAY_ITEMS,
    closed: view ? closed : undefined,
    tl: t.tl,
    runs: t.runs,
    notes: t.notes,
    liveNotes: t.liveNotes,
    liveNotesPending: view?.status === "open" && !chainSettled,
    liveWindow: { none: "The latest reading states what changed since the last event.", standard: "S106" },
    eventPage: (slot) =>
      polarisExplorer.eventPage({
        deployment: deployment,
        ...slot,
        market,
        cdpId,
        holder: t.summary?.owner ?? wallet,
        lastHolder: closed && t.changedHands,
      }),
    renderCard: copiedCards({ tell: tellPolarisEvent(t.holders), position: identityText }, (event, meta) =>
      isPolarisEvent(event) ? (
        <PolarisEventCard
          event={event}
          eventNumber={meta.eventNumber}
          isLast={meta.isLast}
          previousEvent={t.previousById.get(event.id)}
          holder={t.holders.get(event.id)}
        />
      ) : null,
    ),
  };
  const focus = flows.read !== "failed" ? flows.focus : null;

  const menu = view && (
    <DetailMenu
      pill={{ noun: named.noun }}
      menu={{
        leading: (close) => (
          <>
            <SavePositionRow identityText={identityText} name={positionName(named).text} />
            <CdpMenuRows v={view} close={close} />
          </>
        ),
        exports: polarisExports(deployment, {
          view,
          chain,
          livePending: !chainSettled,
          events,
          notes: t.notes,
          liveNotes: t.liveNotes,
          readPage: () => readExportPage(t.tl, tellPolarisEvent(t.holders)),
          csvFilename: `polaris-${market}-${cdpId}-activity.csv`,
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
          <PolarisFirstView
            v={view}
            chain={chain}
            chainSettled={chainSettled}
            lifetime={t.lifetime}
            againstHolding={t.againstHolding}
            since={t.sinceTouch}
            span={span}
            priceAssets={closing?.assets ?? (closed ? [] : assets)}
            {...(closing ? { pricesAt: { block: closing.block, timestamp: closing.timestamp } } : {})}
            menu={menu}
          />
        ) : t.noRecord ? null : (
          <PositionsLegSlot status="failed" onRetry={t.retry} />
        )
      }
      notice={view && <PolarisPositionNotice v={view} chain={chain} chainSettled={chainSettled} late={t.late} />}
      focus={focus}
      map={{ off: "Polaris's map is the holder's, on a page of its own.", standard: "S280" }}
      activity={{ off: "The market's trades a day are not read yet.", standard: "S87" }}
      flows={
        view
          ? {
              read: flows.read,
              timeline: flows.timeline,
              over: () => undefined,
              after,
              explanation: <PolarisFlowsNote facts={flows.facts} stable={stable} />,
              inText: "all",
              // Its flows wait for the live read.
              liveOut: false,
              learnMore: polarisFlowsContent(stable),
              outcome: t.lifetime
                ? polarisPsmOutcome(t.lifetime, stable, chain?.price?.pethInDebt ?? undefined)
                : undefined,
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={null}
      timeline={timeline}
      unread={t.noRecord?.words}
    />
  );
}

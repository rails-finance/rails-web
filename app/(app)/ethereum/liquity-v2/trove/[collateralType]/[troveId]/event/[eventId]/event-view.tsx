"use client";

// The Liquity V2 event page's client half (rails-ops TO-DO-ui-jobs 236): the
// sub-nav the trove page has, then the event's card in its page mode with the
// shared side column in the spine's place (components/shared/event-page-aside.tsx,
// drawn from the contract lib/liquity/explorer.ts supplies). The card is
// the timeline's `LiquityEventCard`, fed the replay the trove page feeds it
// (lib/liquity/event-prose-position.ts is the same path for the exports), so
// its levels and Copy for LLM are the timeline's.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { boldPriceChip } from "@/lib/liquity-v2/bold-event-price";
import { boldStripAsset, useBoldPrice } from "@/lib/liquity-v2/use-bold-price";
import { useRouter } from "next/navigation";
import type { TroveSummary } from "@/types/api/trove";
import type { OraclePricesData } from "@/types/api/oracle";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { liquityV2FlowEvents } from "@/lib/shared/liquity-flows";
import { FlowFocusContext } from "@/components/shared/flow-focus-context";
import { useTroveFlows } from "@/components/trove/use-trove-flows";
import { liquityDailyBranch, useLiquityDailyPrices } from "@/hooks/useLiquityDailyPrices";
import { useLiquityCollSurplus } from "@/hooks/useLiquityCollSurplus";
import { useBranchShutdown } from "@/hooks/useBranchShutdown";
import { useWalletContext } from "@/components/nav/wallet-context";
import { eventPagePlace, troveChangedHands, troveHolder } from "@/lib/liquity/event-page";
import { liquityV2Explorer } from "@/lib/liquity/explorer";
import { LiquityEventCard } from "@/components/protocol/liquity/liquity-event-card";
import { LiquityEventTitle } from "@/components/protocol/liquity/liquity-head";
import { LiquityTroveMetaContext } from "@/components/protocol/liquity/event-prose-render";
import { CollSurplusCtx } from "@/components/protocol/liquity-family/coll-surplus-context";
import { collateralPriceInfo, closingPriceInfo, LastHolderPrefix } from "@/lib/liquity/trove-page-words";
import { troveWords } from "@/lib/liquity/event-templates";
import { closingPricesAt, DetailTopRow } from "@/components/shared/detail-back-row";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { Provenance } from "@/components/shared/provenance";
import { ProvInspectorLayer } from "@/components/shared/prov-inspector";
import { EventNotFoundNotice } from "@/components/shared/chain-truth-timeline";
import { EventDateContext } from "@/components/shared/event-time";
import { EventShareProvider } from "@/components/shared/event-share-context";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { UnreadTokensProvider } from "@/components/shared/unread-tokens-context";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";

// check:prov reads this (ui-jobs 874).
const PROV_EXEMPT =
  "a page shell: its figures render inside the cards and panels it composes (DetailTopRow and LiquityEventCard, whose aside holds LiquityEventTitle), which hold the receipts scopes";

export interface EventViewProps {
  collateralType: string;
  troveId: string;
  /** Decoded. */
  eventId: string;
  /** Null on a failed read. */
  trove: TroveSummary | null;
  events: BaseActivityEvent[] | null;
  /** The route's count where its first page stopped short; null when the
   *  first page was the whole history (the trove page's numbering). */
  totalEvents: number | null;
  prices: OraclePricesData | null;
  /** The event's transaction on the Liquity V2 map (ui-jobs 947), under
   *  its panel; it reads and fails on its own. */
  map?: ReactNode;
}

export default function EventView({
  collateralType,
  troveId,
  eventId,
  trove,
  events,
  totalEvents,
  prices,
  map = null,
}: EventViewProps) {
  const router = useRouter();
  const trovePath = `/ethereum/liquity-v2/trove/${collateralType}/${troveId}`;
  const eventPath = (id: string) => `${trovePath}/event/${encodeURIComponent(id)}`;

  const holder = troveHolder(trove, troveChangedHands(events ?? []));
  const owner = holder.address ?? undefined;
  const { setWallets } = useWalletContext();
  useEffect(() => {
    if (!owner) return;
    const lower = owner.toLowerCase();
    setWallets([lower], { [lower]: trove?.ownerEns ?? null });
  }, [owner, trove?.ownerEns, setWallets]);

  const place = useMemo(() => eventPagePlace(events ?? [], eventId, totalEvents), [events, eventId, totalEvents]);
  const { events: liquityEvents, event, previous, n, total } = place;

  // A liquidated Trove's surplus, read at the head as the trove page reads it:
  // the liquidation's prose and the replay's surplus line take it.
  const lastLiquidation = useMemo(
    () => [...liquityEvents].reverse().find((e) => e.context.data.operation === "liquidate"),
    [liquityEvents],
  );
  const surplus = useLiquityCollSurplus({
    protocol: "liquity-v2",
    branch: collateralType,
    owner: trove?.status === "liquidated" ? owner : null,
    liquidationTx: lastLiquidation?.txHash,
  });
  const surplusState = useMemo(
    () => (lastLiquidation && surplus ? { creditTx: lastLiquidation.txHash, claimed: surplus.claimed } : null),
    [lastLiquidation, surplus],
  );

  // The replay the card's ledgers read, through the trove page's hook
  // (useTroveFlows) with its inputs: the history, the branch's daily price,
  // the clock set on mount, and today's oracle price for an open Trove. The
  // page reads no head state, so the replay's live leg carries the price only.
  const collSymbol = trove?.collateralType ?? collateralType;
  const debtSymbol = liquityEvents[0]?.context.data.assetType || "BOLD";
  const currentPrice = prices?.[collSymbol.toLowerCase() as keyof OraclePricesData];
  const flowEvents = useMemo(() => liquityV2FlowEvents(liquityEvents), [liquityEvents]);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now() / 1000), []);
  const daily = useLiquityDailyPrices(liquityDailyBranch(collSymbol));
  const surplusClaimed = surplus?.claimed != null;
  const open = trove?.status === "open";
  // BOLD's price from the Curve BOLD/USDC pool (ui-jobs 746) while the Trove
  // is open, or where the shown event's card draws a BOLD chip to flip
  // (ui-jobs 761). The event page draws no Prices chip; DetailTopRow
  // publishes its assets to the cards' "today" side, which values BOLD at it
  // (offPar).
  const boldChip = event != null && boldPriceChip(event.context.data.boldPrice, event.blockNumber) != null;
  const boldPrice = useBoldPrice(open || boldChip ? undefined : null);
  // The branch's shutdown, as the trove page reads it (ui-jobs 612, 626): the
  // prose takes it on any Trove (an urgent redemption, ui-jobs 619), the
  // replay's accrual on an open one only.
  const branchShutdown = useBranchShutdown("liquity-v2", collateralType, trove != null);
  const shutdown = open ? branchShutdown : null;
  const { flowFocus } = useTroveFlows({
    flowEvents,
    collSymbol,
    debtSymbol,
    surplusClaimed,
    now,
    daily,
    history: "done",
    open,
    price: currentPrice,
    liveState: undefined,
    shutdownAt: shutdown?.at ?? null,
  });
  const troveMeta = useMemo(
    () => ({ owner: owner ?? null, total, shutdownAt: branchShutdown?.at ?? null }),
    [owner, total, branchShutdown?.at],
  );

  if (!trove || !events) {
    return (
      <div className="py-8">
        <div className="bg-red-500/10 border border-red-500/40 rounded-lg p-4">
          <p className="text-red-600 dark:text-red-400">{troveWords("history_unreadable")}</p>
          <button
            onClick={() => router.refresh()}
            className="mt-2 px-4 py-2 bg-red-600 hover:bg-red-500 rounded text-white text-sm"
          >
            {troveWords("retry")}
          </button>
        </div>
      </div>
    );
  }

  // The sub-nav's prices, as the trove page states them.
  const priceInfo: Provenance | undefined = currentPrice ? collateralPriceInfo(trove.collateralType) : undefined;
  const stripAssets: LatestPriceAsset[] = [
    ...(currentPrice ? [{ symbol: trove.collateralType, price: currentPrice, info: priceInfo }] : []),
    boldStripAsset(boldPrice),
  ];
  const closing = !open
    ? closingPricesAt(liquityEvents, (row) => {
        const price = row.context.data.collateralPrice;
        return price > 0
          ? [
              {
                symbol: trove.collateralType,
                price,
                info: closingPriceInfo(trove.collateralType),
              },
            ]
          : undefined;
      })
    : undefined;

  return (
    <FlowFocusContext.Provider value={flowFocus}>
      <div className="py-8 space-y-6" data-anatomy="P4">
        <DetailTopRow
          session="liquity-v2"
          wallet={owner}
          owner={{
            wallet: owner,
            ensName: trove.ownerEns ?? null,
            prefix: owner && holder.last ? <LastHolderPrefix /> : undefined,
            position: { market: collSymbol, id: troveId },
          }}
          assets={stripAssets}
          closed={!open}
          closing={closing}
          tools={false}
        />

        {event ? (
          <CollSurplusCtx.Provider value={surplusState}>
            <LiquityTroveMetaContext.Provider value={troveMeta}>
              <EventDateContext.Provider value={`${shortDate(event.timestamp)} ${shortDateYear(event.timestamp)}`}>
                <EventShareProvider href={eventPath(event.id)}>
                  <EventPageContext.Provider
                    value={{
                      timestamp: event.timestamp,
                      contract: liquityV2Explorer.eventPage({
                        collateralType,
                        troveId,
                        trove,
                        place: { ...place, event },
                        currentPrice,
                      }),
                      title: (
                        <LiquityEventTitle
                          ctx={event.context.data}
                          timestamp={event.timestamp}
                          txHash={event.txHash}
                          blockNumber={event.blockNumber}
                        />
                      ),
                    }}
                  >
                    <div
                      id={`event-${event.id}`}
                      data-event-id={event.id}
                      className="rounded-xl"
                      data-anatomy="T9·liquity"
                    >
                      <UnreadTokensProvider tokens={event.decimalsUnread}>
                        <LiquityEventCard
                          event={event}
                          isLast
                          previousEvent={previous}
                          eventNumber={n}
                          currentPrice={currentPrice}
                        />
                      </UnreadTokensProvider>
                    </div>
                  </EventPageContext.Provider>
                </EventShareProvider>
              </EventDateContext.Provider>
            </LiquityTroveMetaContext.Provider>
          </CollSurplusCtx.Provider>
        ) : (
          <EventNotFoundNotice id={eventId} chainId={MAINNET_CHAIN_ID} />
        )}
        {event && map}
      </div>
      <ProvInspectorLayer />
    </FlowFocusContext.Provider>
  );
}

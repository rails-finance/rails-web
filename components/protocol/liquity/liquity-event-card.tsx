"use client";

import { useContext } from "react";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { liquitySpine } from "./liquity-spine";
import { useLiquityHeadSpec } from "./liquity-head";
import { RedemptionToday } from "./redemption-today";
import { liquityT1Caption, liquityT1Words } from "@/lib/liquity/event-prose";
import { useSurplusClaimFor } from "@/components/protocol/liquity-family/coll-surplus-context";
import { LiquityRedeemerNote, useLiquityCells } from "./liquity-cells";
import { boldPriceChip } from "@/lib/liquity-v2/bold-event-price";
import { isGroupedExplanation, LiquityEventExplainer, LiquityExplainerTeaser } from "./liquity-event-explainer";
import { useLiquityEventMarkdown, useLiquityEventProse } from "./event-prose-render";
import { EventMarkdownContext, EventPageContext } from "@/components/shared/event-page-aside";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { claimableCollProv, eventGasProv, eventPriceProv, redemptionPlProv } from "@/lib/liquity/event-provenance";
import { eventPriceTitle } from "@/lib/liquity/trove-page-words";
import type { EventCardPrice } from "@/components/shared/event-price-row";
import { LiquityLedgerProvider } from "@/components/protocol/liquity-family/liquity-ledger";
import { liquityAccrualLabel } from "@/lib/liquity/event-ledgers";
import { useEventShareHref } from "@/components/shared/event-share-context";
import { LedgerOpenContext } from "@/components/shared/event-ledger";
import { L2_WORDS } from "@/lib/liquity/event-templates";

export interface LiquityEventCardProps {
  event: BaseActivityEvent & { context: { protocol: "liquity-v2-troves"; data: LiquityContext } };
  isLast?: boolean;
  /** When provided, replaces the internally-built avatar slot */
  avatarOverride?: React.ReactNode;
  /** Previous event in the timeline for interest calculations */
  previousEvent?: BaseActivityEvent;
  /** 1-based chronological position; threaded through to the header chip. */
  eventNumber?: number;
  /** Live oracle price for this collateral — drives the "today" leg of the
   *  redemption P/L in the header and explainer. */
  currentPrice?: number;
}

export function LiquityEventCard({
  event,
  isLast,
  avatarOverride,
  previousEvent,
  eventNumber,
  currentPrice,
}: LiquityEventCardProps) {
  // The event page's card (rails-ops TO-DO-ui-jobs 236): its ledgers open
  // with no toggles, and the column reads the Copy for LLM build.
  const page = useContext(EventPageContext) != null;
  const ctx = event.context.data;
  const wallet = event.wallet;
  const prose = useLiquityEventProse(event, previousEvent, currentPrice);
  const coords = { txHash: event.txHash, blockNumber: event.blockNumber };
  const shareHref = useEventShareHref();
  const buildMarkdown = useLiquityEventMarkdown(prose, event, eventNumber, shareHref);

  // Column 1: the avatar's place, empty; neither page that draws this card
  // shows an avatar.
  const avatarSlot = <div className="hidden sm:block" />;

  // Column 2: the spine (liquity-spine.ts), shared with the first view's
  // small timeline.
  const spine = liquitySpine(event, !!isLast);
  const isRedemption = ctx.operation === "redeemCollateral";

  // T2's price row: the gas the owner paid (the generator leaves a third
  // party's out), the redemption's outcome and the collateral's price at
  // this block, where the event carries its state.
  const l2 = ctx.stateBefore && ctx.stateAfter && prose.L2 && prose.L2.price > 0 ? prose.L2 : null;
  const priceP = l2 ? eventPriceProv(ctx, coords) : undefined;
  const redemption = l2?.redemption;
  // BOLD's chip beside the collateral's (ui-jobs 757): the Curve pool's
  // price at the block, on every row that carries one.
  const boldChip = boldPriceChip(ctx.boldPrice, event.blockNumber, eventPriceTitle("BOLD"));
  const price: EventCardPrice = {
    gas: prose.footer.gasCost
      ? {
          ...prose.footer.gasCost,
          run: prose.footer.gasRun,
          info: eventGasProv(
            {
              ...prose.footer.gasCost,
              gasUsed: event.gas?.gasUsed,
              gasPriceWei: event.gas?.gasPriceWei,
              run: prose.footer.gasRun,
            },
            coords,
          ),
        }
      : null,
    prices:
      l2 && priceP
        ? [
            {
              symbol: ctx.collateralType,
              usd: l2.price,
              info: priceP.info,
              value: priceP.value,
              title: eventPriceTitle(ctx.collateralType),
            },
            ...(boldChip ? [boldChip] : []),
          ]
        : boldChip
          ? [boldChip]
          : [],
    outcome: redemption
      ? {
          claimable:
            redemption.claimable != null
              ? {
                  amount: redemption.claimable,
                  symbol: ctx.collateralType,
                  word: L2_WORDS.claimable,
                  ...claimableCollProv(ctx, coords),
                }
              : undefined,
          pl: redemption.showPl
            ? { usd: redemption.plHistoric, word: L2_WORDS.pl, ...redemptionPlProv(ctx, redemption, coords) }
            : undefined,
          today: redemption.todayFigures && (
            <RedemptionToday
              today={redemption.todayFigures}
              coll={ctx.collateralType}
              debt={ctx.assetType ?? "BOLD"}
              coords={coords}
            />
          ),
        }
      : null,
  };
  const { cells, sheet } = useLiquityCells({
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    prose,
    previousEvent,
  });

  // The timeline's head is words (ui-jobs 367); the event page's card keeps
  // the head its title states.
  const head = useLiquityHeadSpec(ctx, coords, page ? "title" : "row", wallet);
  const claim = useSurplusClaimFor(ctx.operation === "liquidate" ? event.txHash : undefined);
  const caption = liquityT1Caption(liquityT1Words(ctx, { wallet, surplusClaimed: claim }));
  const received =
    ctx.operation === "transferTrove" && ctx.transfer?.toAddress?.toLowerCase() === event.wallet?.toLowerCase();
  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "liquity-v2",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine,
    head,
    caption,
    // A third party's act names who acted: the redeemer. The batch manager
    // moving a delegated Trove's rate goes unnamed ("Adjusted rate"), the
    // join having named it; the spine still runs dotted. A transfer states
    // its counterparty in the caption's words; one received runs dotted.
    actor: {
      by: isRedemption ? ctx.redeemer : undefined,
      byOwner: ctx.operation === "setBatchManagerAnnualInterestRate" || received ? false : undefined,
    },
    cells,
    sheet,
    ledgers: {
      provider: (children) => (
        <LiquityLedgerProvider eventId={event.id} eventTs={event.timestamp} accrualLabel={liquityAccrualLabel}>
          {children}
        </LiquityLedgerProvider>
      ),
    },
    notes:
      ctx.stateBefore && ctx.stateAfter && prose.L2 ? (
        <LiquityRedeemerNote ctx={ctx} txHash={event.txHash} blockNumber={event.blockNumber} eventId={event.id} />
      ) : undefined,
    price,
    explainer: {
      body: <LiquityEventExplainer prose={prose} ctx={ctx} coords={coords} eventId={event.id} />,
      first:
        prose.L4.length > 0 ? (
          <LiquityExplainerTeaser prose={prose} ctx={ctx} coords={coords} eventId={event.id} />
        ) : undefined,
      grouped: isGroupedExplanation(prose),
    },
    learnMore: <LearnMore inline content={prose.L5.content} />,
  };

  const card = <EventCard slots={slots} avatar={avatarOverride ?? avatarSlot} />;
  return page ? (
    <LedgerOpenContext.Provider value>
      <EventMarkdownContext.Provider value={buildMarkdown}>{card}</EventMarkdownContext.Provider>
    </LedgerOpenContext.Provider>
  ) : (
    card
  );
}

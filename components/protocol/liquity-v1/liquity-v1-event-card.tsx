"use client";

// The Liquity V1 event card on the shared shell's slots (rails-ops
// reference/shared-event-card-spec.md §3; ui-jobs 309 step 5). A Trove event
// moves two axes, so the spine can show two token flows (ETH collateral + LUSD
// debt); a liquidation / redemption shows the warning spine instead. T2 waits
// on the receipt read, which starts when the card opens (`useOpened`).

import { useCallback, useContext, useState } from "react";
import type { BaseActivityEvent, LiquityV1Context } from "@/lib/shared/types/event-shape";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { SpineColumnProps, SpineTokenRow } from "@/components/shared/spine-column";

import { useLiquityV1Sheet } from "./liquity-v1-sheet";
import { liquityV1HeadSpec, liquityV1Legs } from "./liquity-v1-event-header";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { liquityV1T1Caption, liquityV1T1Words } from "@/lib/liquity-v1/head-words";
import { useSurplusClaimRead } from "@/components/protocol/liquity-family/coll-surplus-context";
import { LIQUITY_V1_CELL_HEADS, useLiquityV1Opened } from "./liquity-v1-event-detail";
import { LiquityV1EventExplainer, liquityV1LearnMoreContent } from "./liquity-v1-event-explainer";
import { LearnMore } from "@/components/shared/learn-more-modal";
import {
  COLLATERAL_ADDRESS,
  COLLATERAL_SYMBOL,
  DEBT_SYMBOL,
  LIQUITY_V1_ADDRESSES,
} from "@/lib/liquity-v1/asset-catalog";
import { LIQUITY_V1_RESERVE, drawOf, redemptionSplit } from "@/lib/liquity-v1/event-figures";
import {
  useLiquityV1EventReadState,
  useLiquityV1LiquidationSplit,
  useLiquityV1Surplus,
} from "@/lib/liquity-v1/use-event-read";
import type { LiquityV1OwnerOutcome } from "@/lib/liquity-v1/owner-outcome";
import { LiquityLedgerProvider } from "@/components/protocol/liquity-family/liquity-ledger";

export interface LiquityV1EventCardProps {
  event: BaseActivityEvent & { context: { protocol: "liquity-v1"; data: LiquityV1Context } };
  isLast?: boolean;
  eventNumber?: number;
  /** The PriceFeed price now — a redemption's net outcome at today's price. */
  currentPrice?: number | null;
  /** That price is the last one stored: the live read failed. */
  priceStale?: boolean;
  /** On a liquidation, what the Trove's life left its owner. */
  ownerOutcome?: LiquityV1OwnerOutcome | null;
}

export function LiquityV1EventCard({
  event,
  isLast,
  eventNumber,
  currentPrice,
  priceStale,
  ownerOutcome,
}: LiquityV1EventCardProps) {
  const ctx = event.context.data;
  const isLiq = ctx.eventType === "liquidation";
  const isRedemption = ctx.eventType === "redemption";
  // Both liquidation and redemption are adverse events the owner didn't initiate —
  // they take the dotted warning spine (a passive loss), not token flows.
  // Liquidation is terminal (critical/red); a redemption changes the Trove
  // without the owner acting (caution/orange, color-grammar.md §5), matching
  // Liquity V2.
  const isWarning = isLiq || isRedemption;

  const collDelta = Number(ctx.collDelta) || 0;
  const debtDelta = Number(ctx.debtDelta) || 0;

  // A close burns the debt less the 200 LUSD reserve from the owner; the
  // GasPool burns the reserve. The spine draws what left the owner's wallet.
  const isClose = ctx.eventType === "closeTrove";
  const page = useContext(EventPageContext) != null;
  // The receipt read, and with it the sheet, starts when the card first opens;
  // the event page's title reads it at once.
  const [active, setActive] = useState(false);
  const onOpen = useCallback(() => setActive(true), []);
  const { read } = useLiquityV1EventReadState(active || page ? event.txHash : undefined, event.wallet);
  // An open or a draw states what the owner received: the read's LUSD minted
  // once it lands, the row's debt added less the fee and the reserve before.
  const draw = drawOf(ctx, read);
  const received = draw ? Number(draw.received) : null;
  const debtSpineValue = isClose
    ? Math.max(0, Math.abs(debtDelta) - LIQUITY_V1_RESERVE)
    : received != null && Number.isFinite(received)
      ? received
      : Math.abs(debtDelta);

  const coords = { txHash: event.txHash, blockNumber: event.blockNumber, priceExact: ctx.priceAtBlock?.exact };
  // A full redemption's surplus, read once the card opens or on the event page (the read the notes and the sheet
  // make): the spine's legs, the head and its caption key the ETH taken and the surplus on it with them.
  const fullRedemption = (active || page) && !!redemptionSplit(ctx)?.full;
  const surplusRaw =
    useLiquityV1Surplus(fullRedemption ? event.txHash : null, fullRedemption ? event.wallet : null)?.surplusRaw ?? null;

  // A liquidation's ETH, divided into what it took and what it set aside for the owner.
  const { split: liq } = useLiquityV1LiquidationSplit(ctx, event.txHash, event.wallet);

  // direction "right" = token moves toward the protocol (collateral deposit / debt
  // repay), "left" = toward the wallet (collateral withdraw / debt draw).
  //
  // The debt row names LUSD's contract from the catalog, so the
  // icon chip has an address to ask a CDN about rather than a symbol to look up
  // in the house table. The collateral row names native ETH's 0xEee… sentinel
  // (COLLATERAL_ADDRESS): the chip draws the plain ETH mark from the curated
  // local set for it, and the asset panel opens native ETH's page.
  const tokens = isWarning
    ? undefined
    : (
        [
          collDelta !== 0
            ? {
                symbol: COLLATERAL_SYMBOL,
                address: COLLATERAL_ADDRESS,
                direction: collDelta > 0 ? ("right" as const) : ("left" as const),
                value: Math.abs(collDelta),
                side: "collateral" as const,
              }
            : null,
          debtDelta !== 0
            ? {
                symbol: DEBT_SYMBOL,
                address: LIQUITY_V1_ADDRESSES.LUSD,
                direction: debtDelta > 0 ? ("left" as const) : ("right" as const),
                value: debtSpineValue,
                side: "debt" as const,
              }
            : null,
        ] as (SpineTokenRow | null)[]
      ).filter((t): t is SpineTokenRow => t !== null);

  // A redemption's or a liquidation's legs: the collateral below the debt
  // it cleared, and a full redemption's surplus locked after them.
  const spine: SpineColumnProps = isWarning
    ? {
        icon: "warning",
        warningTone: isLiq ? "critical" : "caution",
        warningLegs: liquityV1Legs(ctx, coords, surplusRaw, liq),
        isLast: !!isLast,
      }
    : { tokens: tokens && tokens.length > 0 ? tokens : undefined, isLast: !!isLast };

  const opened = {
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    wallet: event.wallet,
    currentPrice,
    priceStale,
    gas: event.gas,
  };
  const sheet = useLiquityV1Sheet({
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    wallet: event.wallet,
    active,
  });
  // The timeline's head is words (decision 0045); the event page's title is
  // the Explanation's first sentence, the pane opening on the second. A full
  // redemption's head states its surplus, claimable or claimed: the page's
  // CollSurplusPool read says which.
  const surplusClaimed = useSurplusClaimRead(event.txHash);
  const explainerProps = {
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    wallet: event.wallet,
    ownerOutcome: isLiq ? ownerOutcome : null,
  };
  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "liquity-v1",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine,
    head: liquityV1HeadSpec(event.actionLabel, ctx, coords, page ? "title" : "row", {
      surplusClaimed,
      surplusRaw,
      read,
      liq,
    }),
    caption: page ? event.actionLabel : liquityV1T1Caption(liquityV1T1Words(ctx, { surplusClaimed, surplusRaw })),
    // Collateral, Debt and Collateral ratio; V1 has no interest rate. The
    // figures, the price row and the notes are built once the card opens.
    cells: { pending: LIQUITY_V1_CELL_HEADS },
    sheet,
    onOpen,
    useOpened: () => useLiquityV1Opened(opened),
    // The Collateral and Debt cells open into their ledgers where the page
    // ties its timeline to the Lifetime flows panel.
    ledgers: {
      provider: (children) => (
        <LiquityLedgerProvider eventId={event.id} eventTs={event.timestamp}>
          {children}
        </LiquityLedgerProvider>
      ),
    },
    // The pane draws every bullet: whether it groups them waits on the
    // receipt read, which starts only when the card opens.
    explainer: page
      ? {
          body: <LiquityV1EventExplainer {...explainerProps} part="rest" />,
          first: <LiquityV1EventExplainer {...explainerProps} part="lead" />,
        }
      : { body: <LiquityV1EventExplainer {...explainerProps} /> },
    learnMore: <LearnMore inline content={liquityV1LearnMoreContent(ctx)} />,
  };
  return <EventCard slots={slots} avatar={null} />;
}

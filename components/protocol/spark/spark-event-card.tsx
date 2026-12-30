"use client";

// A SparkLend event's card on the shared shell's slots (rails-ops
// reference/shared-event-card-spec.md §3, §4; ui-jobs 309 step 6): the spine,
// the head (spark-event-header.tsx), the cells, notes and prices of T2
// (spark-event-detail.tsx, the Aave V3 family's cells), the explanation and
// the Learn-More "?".

import type { BaseActivityEvent, SparkContext } from "@/lib/shared/types/event-shape";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";

import type { SpineColumnProps, SpineWarningLeg } from "@/components/shared/spine-column";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { externalActor } from "@/lib/shared/external-actor";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { type SparkCoords } from "@/lib/spark/event-provenance";
import { SPARK_HEAD_WORDS } from "@/lib/spark/event-templates";
import { sparkHeadSpec, sparkT1Caption } from "./spark-event-header";
import { useSparkEventBody } from "./spark-event-detail";
import { SparkEventExplainer, sparkLearnMoreContent } from "./spark-event-explainer";
import { AaveFamilyLedgers } from "@/components/protocol/aave-v3/aave-family-cells";
import { useContext, type ReactNode } from "react";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { useCardActive } from "@/hooks/useCardActive";
import { prefetchAaveV3PositionState } from "@/hooks/useAaveV3PositionState";
import type { AaveV3Neighbours } from "@/lib/aave-v3/event-neighbours";
import {
  isGatewayWithdrawal,
  isSparkLiquidationFee,
  sparkFeeLiquidation,
  type SparkTimelineEvent,
} from "@/lib/spark/liquidation-fee";
import { usePageFixture } from "@/components/shared/page-fixture";

export interface SparkEventCardProps {
  event: BaseActivityEvent & { context: { protocol: "spark"; data: SparkContext } };
  isLast?: boolean;
  eventNumber?: number;
  /** "spark" where the account state around this transaction can be read at
   *  blocks N−1 and N; unset where another of the owner's transactions shares
   *  the block (the read would mix the two). */
  market?: "spark";
  /** This transaction's rows (a liquidation and its fee transfer). */
  siblings?: SparkTimelineEvent[];
  /** The previous transaction, to say what moved the account between events. */
  previous?: AaveV3Neighbours<SparkTimelineEvent>["previous"];
  /** Why there is no `previous`, where the page has not read it. */
  beforeUnread?: ReactNode;
}

// direction "right" = token moves toward the protocol (deposit / repay),
// "left" = toward the wallet (withdraw / borrow). A transfer is neither — the
// spToken changed hands, nothing entered or left the Pool — so it has no entry
// here: the row draws the reserve with the custody badge, its amount on the
// flank the position's balance moved by.
const DIRECTION: Record<
  Exclude<SparkContext["eventType"], "transfer_in" | "transfer_out" | "emode">,
  "right" | "left"
> = {
  supply: "right",
  withdraw: "left",
  borrow: "left",
  repay: "right",
  liquidation: "left",
};

export function SparkEventCard({
  event,
  isLast,
  eventNumber,
  market,
  siblings,
  previous,
  beforeUnread,
}: SparkEventCardProps) {
  const ctx = event.context.data;
  // A transfer to the Spark treasury in a liquidation's transaction is that
  // liquidation's fee (lib/spark/liquidation-fee.ts): it reads the
  // liquidation's account state, so it asks for none of its own.
  const isFee = isSparkLiquidationFee(ctx, siblings);
  const feeOf = sparkFeeLiquidation(ctx, siblings);
  const stateMarket = isFee ? undefined : market;
  const reserveAddress = soleFlowAddress(event.flows, ctx.reserveSymbol);
  const fixture = usePageFixture() != null;
  const prefetch = () => {
    // A fixture page reads nothing live (components/shared/page-fixture.tsx).
    if (!stateMarket || fixture) return;
    prefetchAaveV3PositionState({
      wallet: event.wallet,
      market: stateMarket,
      block: event.blockNumber,
      txHash: event.txHash,
    });
    prefetchAaveV3PositionState({
      wallet: event.wallet,
      market: stateMarket,
      block: previous?.blockNumber,
      txHash: previous?.txHash,
    });
  };
  const isLiq = ctx.eventType === "liquidation";
  const mag = Math.abs(Number(ctx.assetsDelta));
  // Third-party action: the owner neither signed the tx nor made the Pool
  // call. Passive events ride the dotted spine; the pink external-party glyph
  // (the V2 delegate tint) replaces the token flow, and the header keeps the
  // moved amount plus the "by 0x…" chip.
  const extBy = externalActor(ctx, event.wallet);

  const coords: SparkCoords = { txHash: event.txHash, blockNumber: event.blockNumber };
  const kind = ctx.eventType;
  // A withdrawal as ETH through the gateway, and a liquidation's fee, leave the
  // position like a withdrawal: they draw the outgoing flank with the amount.
  // A plain transfer stays a custody row.
  const outFlow = isGatewayWithdrawal(ctx) || isFee;
  const isTransfer = !outFlow && (kind === "transfer_in" || kind === "transfer_out");

  // The reserve's contract goes to the chip alongside its symbol. SparkLend
  // lists a fixed set the house address table already covers, so no row here is
  // drawing a letter today; what changes is that the mark now comes from what
  // the event says moved rather than from a table that has to be kept in step
  // with the reserve list. One flow per symbol or nothing — a shared symbol
  // resolved by picking a flow would be the original mistake, one level down.
  //
  // A transfer is a custody move: the token's icon wears the paper-plane
  // badge, its amount on the flank the position's balance moved by, out to the
  // left or in to the right; the head's clause names the counterparty.
  const tokens =
    isLiq || mag === 0
      ? undefined
      : isTransfer
        ? [
            {
              symbol: ctx.reserveSymbol,
              address: soleFlowAddress(event.flows, ctx.reserveSymbol),
              badge: "send" as const,
              direction: kind === "transfer_out" ? ("left" as const) : ("right" as const),
              value: mag,
              verb: kind === "transfer_out" ? SPARK_HEAD_WORDS.legSent : SPARK_HEAD_WORDS.legReceived,
              side: "collateral" as const,
            },
          ]
        : [
            {
              symbol: ctx.reserveSymbol,
              address: soleFlowAddress(event.flows, ctx.reserveSymbol),
              direction: outFlow ? ("left" as const) : DIRECTION[kind as keyof typeof DIRECTION],
              value: mag,
              // A liquidation's fee to the treasury is a service line: neutral.
              ...(isFee
                ? {}
                : { side: kind === "borrow" || kind === "repay" ? ("debt" as const) : ("collateral" as const) }),
            },
          ];

  // A liquidation's legs, the collateral seized below the debt repaid: the
  // warning node's flank carries them.
  const warningLegs = ((): SpineWarningLeg[] | undefined => {
    if (!isLiq) return undefined;
    const legs: SpineWarningLeg[] = [];
    const coll = Math.abs(Number(ctx.assetsDelta)) || 0;
    if (coll !== 0 && ctx.collateralSymbol)
      legs.push({
        label: SPARK_HEAD_WORDS.legSeized,
        direction: "left",
        value: coll,
        symbol: ctx.collateralSymbol,
        address: soleFlowAddress(event.flows, ctx.collateralSymbol),
      });
    const debt = Math.abs(Number(ctx.debtDelta ?? "0")) || 0;
    if (debt !== 0)
      legs.push({ label: SPARK_HEAD_WORDS.legRepaid, value: debt, symbol: ctx.reserveSymbol, address: reserveAddress });
    return legs;
  })();

  const spine: SpineColumnProps = isLiq
    ? { icon: "warning", warningTone: "critical", warningLegs, isLast: !!isLast }
    : { tokens, externalParty: !!extBy, isLast: !!isLast };

  // The reads start when the card opens.
  const { active, onOpen } = useCardActive(`spark:${event.id}`);
  const body = useSparkEventBody({
    active,
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    wallet: event.wallet,
    market: stateMarket,
    reserveAddress,
    previous,
    eventTs: event.timestamp,
    eventId: event.id,
    label: event.actionLabel,
    fee: isFee,
    feeAlone: isFee && !feeOf,
  });

  // The timeline's head is words (decision 0045); the event page's card keeps
  // the head its title states.
  const page = useContext(EventPageContext) != null;
  const head = sparkHeadSpec({
    mode: page ? "title" : "row",
    actionLabel: event.actionLabel,
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    externalBy: extBy ?? undefined,
    wallet: event.wallet,
    flows: event.flows,
    isFee,
  });
  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "spark",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine,
    head,
    caption: page ? event.actionLabel : sparkT1Caption(ctx, isFee),
    // A transfer received: the sender acted (ui-jobs 304).
    actor: { by: extBy ?? undefined, byOwner: isTransfer && kind === "transfer_in" ? false : undefined },
    cells: body.cells,
    sheet: body.sheet,
    // A fee's row states its change alone: its balances are the liquidation's.
    groupLanes: isFee ? body.groupLanes?.map((l) => ({ ...l, before: undefined, after: undefined })) : body.groupLanes,
    cellsData: body.cellsData,
    ledgers: stateMarket
      ? {
          provider: (children) => (
            <AaveFamilyLedgers
              state={body.state}
              coords={body.stateCoords}
              eventId={event.id}
              eventTs={event.timestamp}
            >
              {children}
            </AaveFamilyLedgers>
          ),
        }
      : feeOf
        ? {
            none: "A liquidation protocol fee's row states the fee; the account's ledgers are on the liquidation's card.",
            standard: "S129",
          }
        : isFee
          ? { none: "A liquidation protocol fee's row states the fee alone.", standard: "S129" }
          : {
              none: "Another of the owner's transactions shares this block, so the account is not read: the cells state the event's balances.",
              standard: "S129",
            },
    notes: beforeUnread ? (
      <>
        {beforeUnread}
        {body.notes}
      </>
    ) : (
      body.notes
    ),
    // The index carries no gas for SparkLend's rows and the account read reads
    // none, so the row states no owner-paid gas.
    price: { gas: null, prices: body.prices },
    explainer: {
      // The explanation leaves the other account unnamed.
      party: isTransfer ? head.clauses : undefined,
      body: (
        <SparkEventExplainer
          ctx={ctx}
          txHash={event.txHash}
          blockNumber={event.blockNumber}
          owner={event.wallet}
          market={stateMarket}
          reserveAddress={reserveAddress}
          id={event.id}
          siblings={siblings}
          previous={previous}
        />
      ),
    },
    learnMore: <LearnMore inline content={sparkLearnMoreContent(ctx, isFee)} />,
    onIntent: prefetch,
    onOpen,
  };

  return <EventCard slots={slots} avatar={null} />;
}

"use client";

// Maple's event card on the shared shell's slots (ui-jobs 309 step 8): the head
// from maple-event-header.tsx, T2 from maple-cells.tsx, the explanation and
// the Learn More from maple-event-explainer.tsx. Gas stands in the price row
// where the wallet signed the transaction (lib/shared/index-gas.ts).

import type { BaseActivityEvent, MapleContext } from "@/lib/shared/types/event-shape";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { ownerPaidGas } from "@/components/shared/event-price-row";

import { externalActor } from "@/lib/shared/external-actor";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { flankedLegProv, sharesLegProv, type MapleCoords } from "@/lib/maple/event-provenance";
import { mapleExplainerTeaser } from "@/lib/maple/explainer-clauses";
import { useMapleHeadSpec } from "./maple-event-header";
import { MAPLE_T1, mapleT1Caption, TRANSFER_LABEL } from "@/lib/maple/event-label";
import { useMapleCells } from "./maple-cells";
import { MapleEventExplainer, mapleLearnMoreContent } from "./maple-event-explainer";
import { LearnMore } from "@/components/shared/learn-more-modal";
import type { MapleRowTimes } from "@/lib/maple/row-times";
import { MapleLedgerProvider } from "./maple-ledger";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { useContext } from "react";

export interface MapleEventCardProps {
  event: BaseActivityEvent & { context: { protocol: "maple"; data: MapleContext } };
  isLast?: boolean;
  eventNumber?: number;
  /** The previous row in this pool and a fill's request, where loaded. */
  times?: MapleRowTimes;
}

// direction "right" = token moves away from the wallet (deposit / escrow),
// "left" = toward the wallet (withdraw / fill / return). A transfer is neither —
// the pool token changed hands, nothing entered or left the pool — so it has
// no entry here: the row wears the paper-plane badge, its amount on the flank
// the position's balance moved by (see `tokens`).
const DIRECTION: Record<Exclude<MapleContext["eventType"], "transfer_in" | "transfer_out">, "right" | "left"> = {
  deposit: "right",
  withdraw: "left",
  request: "right",
  request_decrease: "left",
  request_cancel: "left",
  request_fill: "left",
};

export function MapleEventCard({ event, isLast, eventNumber, times }: MapleEventCardProps) {
  const ctx = event.context.data;
  const kind = ctx.eventType;
  const isTransfer = kind === "transfer_in" || kind === "transfer_out";
  const isAssetEvent = ctx.eventType === "deposit" || ctx.eventType === "withdraw" || ctx.eventType === "request_fill";
  const symbol = isAssetEvent ? ctx.assetSymbol : ctx.poolSymbol;
  // Third-party action: the owner neither signed the tx nor was the event's
  // own caller (a deposit made on behalf, a queue bot fill is NOT external —
  // fills carry no caller and are the queue working as designed).
  const extBy =
    ctx.eventType === "request_fill"
      ? null
      : externalActor({ txFrom: ctx.txFrom, poolCaller: ctx.caller }, event.wallet);

  // The spine value is the header's flanked leg (flankedLegProv).
  const coords: MapleCoords = {
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    pool: ctx.pool,
    account: event.wallet,
  };
  const flanked = flankedLegProv(ctx, coords);
  const mag = flanked ? Math.abs(flanked.value) : 0;
  // The share leg the header also registers on a deposit / withdraw. It gets
  // its own spine row rather than being dropped: the header hands its values
  // off to the spine at ≥sm, so a registered delta with no row to land on was
  // simply disappearing at desktop width. Its direction is the mint/burn
  // mirror of the asset leg — pool tokens come back when assets go in.
  const shares = sharesLegProv(ctx, coords);
  // Both legs name their contract as well as their symbol, read from the flows
  // this event already carries: the asset leg is the pool's underlying, the
  // share leg the pool token itself, and Maple's timeline records each with the
  // address it moved. That address is the only handle the icon chip has on a
  // CDN — a pool share symbol was never going to appear in the house table, so
  // without it those rows fall through to a letter. Matching by symbol keeps
  // the two legs apart, and a symbol on both would resolve to neither.
  //
  // A transfer is a custody move: the token's icon wears the paper-plane
  // badge, its amount on the flank the position's balance moved by, out to the
  // left or in to the right; the head's clause names the counterparty.
  const tokens =
    mag === 0 || !flanked
      ? undefined
      : isTransfer
        ? [
            {
              symbol,
              address: soleFlowAddress(event.flows, symbol),
              badge: "send" as const,
              direction: kind === "transfer_out" ? ("left" as const) : ("right" as const),
              value: mag,
              display: formatHeadlineAmount(mag, symbol),
              unit: symbol,
              verb: kind === "transfer_out" ? MAPLE_T1.legSent : MAPLE_T1.legReceived,
              side: "collateral" as const,
            },
          ]
        : [
            {
              symbol,
              address: soleFlowAddress(event.flows, symbol),
              direction: DIRECTION[kind],
              value: mag,
              display: formatHeadlineAmount(mag, symbol),
              // The token named beside every amount: a request moves shares,
              // a fill pays the asset, and the icons alone look alike.
              unit: symbol,
              side: "collateral" as const,
            },
            ...(shares
              ? [
                  {
                    symbol: shares.symbol,
                    address: soleFlowAddress(event.flows, shares.symbol),
                    direction: (shares.value < 0 ? "right" : "left") as "left" | "right",
                    value: Math.abs(shares.value),
                    display: formatHeadlineAmount(Math.abs(shares.value), shares.symbol),
                    unit: shares.symbol,
                    side: "collateral" as const,
                  },
                ]
              : []),
          ];

  // The timeline's head is words (decision 0045); the event page's card keeps
  // the head its title states.
  const page = useContext(EventPageContext) != null;
  const head = useMapleHeadSpec({
    mode: page ? "title" : "row",
    actionLabel: event.actionLabel,
    ctx,
    timestamp: event.timestamp,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    eventNumber,
    externalBy: extBy ?? undefined,
    wallet: event.wallet,
    flows: event.flows,
    requestAt: times?.requestAt,
  });
  const body = useMapleCells({
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    wallet: event.wallet,
    timestamp: event.timestamp,
    prevAt: times?.prevAt,
    requestAt: times?.requestAt,
    eventId: event.id,
    addresses: {
      [ctx.assetSymbol]: soleFlowAddress(event.flows, ctx.assetSymbol),
      [ctx.poolSymbol]: soleFlowAddress(event.flows, ctx.poolSymbol),
    },
  });

  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "maple",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine: { tokens, externalParty: !!extBy, isLast: !!isLast },
    head,
    caption: page
      ? isTransfer
        ? TRANSFER_LABEL[kind as keyof typeof TRANSFER_LABEL]
        : event.actionLabel
      : mapleT1Caption(ctx),
    actor: {
      by: extBy ?? undefined,
      // A queue fill, and a transfer received: the sender acted (ui-jobs 304).
      byOwner: ctx.eventType === "request_fill" || kind === "transfer_in" ? false : undefined,
      // The event page's caption names the counterparty; the timeline's
      // head states it as its clause.
      custody:
        page && ctx.counterparty && (kind === "transfer_in" || kind === "transfer_out")
          ? { dir: kind === "transfer_out" ? "to" : "from", address: ctx.counterparty }
          : undefined,
    },
    cells: body.cells,
    sheet: body.sheet,
    // The claim opens into its ledger: the pool's flows where the page's
    // panel shows this pool, else its Held and Interest rows.
    ledgers: {
      provider: (children) => (
        <MapleLedgerProvider eventId={event.id} eventTs={event.timestamp} pool={ctx.pool} held={body.held}>
          {children}
        </MapleLedgerProvider>
      ),
    },
    notes: body.notes,
    // The wallet's gas; a fill is the pool's transaction.
    price: { gas: ownerPaidGas(event, ctx.txFrom), prices: [] },
    explainer: {
      body: (
        <MapleEventExplainer
          ctx={ctx}
          txHash={event.txHash}
          blockNumber={event.blockNumber}
          wallet={event.wallet}
          skipLead
        />
      ),
      first: mapleExplainerTeaser(ctx, coords),
    },
    learnMore: <LearnMore inline content={mapleLearnMoreContent(ctx)} />,
  };
  return <EventCard slots={slots} avatar={null} />;
}

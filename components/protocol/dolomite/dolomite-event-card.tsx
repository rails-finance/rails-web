"use client";

// Composer: fills the shared event card's slots (components/shared/
// event-card.tsx; ui-jobs 309) from a Dolomite balance leg: the head, the
// balance sheet (dolomite-event-sheet.tsx; ui-jobs 330) with the account's
// Collateral and Debt ledger cells and the market's balance cell standing
// where the sheet does not, the other account, forensics and spread lines as
// notes, the price row and the explanation.
//
// The rows arrive at the BALANCE grain — one row per BalanceUpdate leg, so a
// liquidation is FOUR rows across two accounts and this account's timeline
// shows its own two. The borrower-side legs (`liquidation`, `seize_out`) are
// critical-toned on the spine and never render a token-flow chip that reads
// like a send — a seizure is not something the borrower did. The
// liquidator-side legs (`seize_in`, `liquidation_payout`) are that account's
// own acts and flow normally.

import type { RailStrandSide } from "@/lib/shared/rail-map/types";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import type { SpineColumnProps, SpineWarningLeg } from "@/components/shared/spine-column";
import { ownerPaidGas } from "@/components/shared/event-price-row";

import { externalActor } from "@/lib/shared/external-actor";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { type DolomiteCoords } from "@/lib/dolomite/event-provenance";
import { dolomiteExplainerTeaser, type DolomiteEvent } from "@/lib/dolomite/explainer-clauses";
import { dolomiteHeadSpec } from "./dolomite-event-header";
import { DOLOMITE_HEAD_WORDS, dolomiteT1Caption } from "@/lib/dolomite/head-words";
import { otherAccountName } from "@/lib/dolomite/asset-catalog";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { useContext } from "react";
import { useDolomiteCells } from "./dolomite-event-detail";
import { useDolomiteSheet } from "./dolomite-event-sheet";
import { DolomiteEventExplainer, dolomiteLearnMoreContent } from "./dolomite-event-explainer";
import { LearnMore } from "@/components/shared/learn-more-modal";

export interface DolomiteEventCardProps {
  event: DolomiteEvent;
  isLast?: boolean;
  eventNumber?: number;
  /** Same-tx sibling legs — the liquidation seam (defaults to just this one). */
  siblings?: DolomiteEvent[];
  /** The page's uint256 account number (decimal STRING). */
  accountNumber?: string;
}

export function DolomiteEventCard({ event, isLast, eventNumber, siblings, accountNumber }: DolomiteEventCardProps) {
  const ctx = event.context.data;
  const sibs = siblings ?? [event];
  // The borrower's side of a liquidation: debt written down / collateral
  // taken — a passive loss, warning-toned, no flow chip.
  const isBorrowerLoss = ctx.eventType === "liquidation" || ctx.eventType === "seize_out";
  const d = Number(ctx.weiDelta ?? "0") || 0;
  const mag = Math.abs(d);
  // Third-party action: the owner neither signed the tx nor was the event's
  // own party. Liquidation legs carry their own critical treatment instead.
  const extBy =
    isBorrowerLoss || ctx.eventType === "seize_in" || ctx.eventType === "liquidation_payout"
      ? null
      : externalActor({ txFrom: ctx.txFrom, poolCaller: ctx.caller }, event.wallet);

  // direction "right" = tokens moving toward the protocol (balance up), "left" = toward the wallet.
  const dir = d > 0 ? ("right" as const) : ("left" as const);
  // The position side (rails-ops decision 0075, point 7): a deposit while the
  // signed par balance stays at or above zero across the move, debt while it
  // stays at or below. A move that crosses zero names no single side.
  const side = ((): RailStrandSide | undefined => {
    const before = Number(ctx.parBefore);
    const after = Number(ctx.parAfter);
    if (ctx.parBefore == null || ctx.parAfter == null || !Number.isFinite(before) || !Number.isFinite(after))
      return undefined;
    if (before >= 0 && after >= 0) return "collateral";
    if (before <= 0 && after <= 0) return "debt";
    return undefined;
  })();
  const coords: DolomiteCoords = {
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    owner: event.wallet,
    marketId: ctx.marketId,
  };
  // Dolomite's markets are registered by the protocol and its listed set is
  // wide and still growing, so the symbol a row shows is quite often one the
  // house address table has never been told about — and without an address the
  // icon chip never reaches a CDN at all. The market's own token address is in
  // the event's flows, and it is exact: it is the contract the transfer moved.
  // Two flows under one symbol resolve to nothing, since a mark on the wrong
  // contract claims more than a letter does.
  const tokens =
    isBorrowerLoss || mag === 0
      ? undefined
      : [
          {
            symbol: ctx.marketSymbol,
            address: soleFlowAddress(event.flows, ctx.marketSymbol),
            direction: dir,
            value: mag,
            side,
          },
        ];

  // The warning node's flank carries the leg's amount: the debt a
  // liquidation repaid, or the collateral it seized.
  const warningLegs: SpineWarningLeg[] | undefined =
    isBorrowerLoss && mag !== 0
      ? [
          {
            label: ctx.eventType === "seize_out" ? DOLOMITE_HEAD_WORDS.legSeized : DOLOMITE_HEAD_WORDS.legRepaid,
            value: mag,
            symbol: ctx.marketSymbol,
            address: ctx.marketToken ?? soleFlowAddress(event.flows, ctx.marketSymbol),
            direction: ctx.eventType === "seize_out" ? "left" : "right",
          },
        ]
      : undefined;

  const spine: SpineColumnProps = isBorrowerLoss
    ? { icon: "warning", warningTone: "critical", warningLegs, isLast: !!isLast }
    : { tokens, externalParty: !!extBy, isLast: !!isLast };

  const cellsInput = {
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    wallet: event.wallet,
    event,
    siblings: sibs,
    accountNumber,
  };
  const { cells, ledgers, notes, prices } = useDolomiteCells({ ...cellsInput, opened: false });
  const gas = ownerPaidGas(event, ctx.txFrom);
  const sheet = useDolomiteSheet({ event, siblings: sibs, coords });

  // The timeline's head is words (decision 0045); the event page's card keeps
  // the head its title states.
  const page = useContext(EventPageContext) != null;
  const ownAccount =
    ctx.counterparty != null &&
    event.wallet != null &&
    ctx.counterparty === event.wallet.toLowerCase() &&
    ctx.counterpartyAccountNumber != null
      ? otherAccountName(ctx.counterpartyAccountNumber)
      : undefined;

  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "dolomite",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine,
    head: dolomiteHeadSpec({
      mode: page ? "title" : "row",
      actionLabel: event.actionLabel,
      ctx,
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      externalBy: extBy ?? undefined,
      wallet: event.wallet,
      flows: event.flows,
    }),
    caption: page ? event.actionLabel : dolomiteT1Caption(ctx, event.actionLabel, ownAccount),
    // A transfer received from another account: the sender acted. One from
    // the owner's other Dolomite account, and any other kind, follows the
    // transaction-sender test (ui-jobs 304).
    actor: {
      by: extBy ?? undefined,
      byOwner:
        ctx.eventType === "transfer_in" && ctx.counterparty?.toLowerCase() !== event.wallet?.toLowerCase()
          ? false
          : undefined,
      sent: { txFrom: ctx.txFrom, caller: ctx.caller, owner: event.wallet },
    },
    cells,
    sheet,
    ledgers,
    notes,
    price: { gas, prices },
    useOpened: () => {
      const open = useDolomiteCells({ ...cellsInput, opened: true });
      return { cells: open.cells, notes: open.notes, price: { gas, prices: open.prices } };
    },
    explainer: {
      body: (
        <DolomiteEventExplainer
          ctx={ctx}
          event={event}
          txHash={event.txHash}
          blockNumber={event.blockNumber}
          wallet={event.wallet}
          siblings={sibs}
          skipLead
        />
      ),
      first: dolomiteExplainerTeaser(ctx, coords, sibs, event) ?? undefined,
    },
    learnMore: <LearnMore inline content={dolomiteLearnMoreContent(ctx)} />,
  };

  return <EventCard slots={slots} avatar={null} />;
}

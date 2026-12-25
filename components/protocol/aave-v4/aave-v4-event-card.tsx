"use client";

// Composer: fills the shared event card's slots for an Aave V4 event — the
// head (aave-v4-head), the cells and prices (aave-v4-event-detail), the
// explanation. Mirrors LiquityEventCard's pattern (ui-jobs 309).
//
// SpineColumn shares the universal event-card API, so the icon-column logic is
// identical across protocols.

import { EventCard, type EventCardSlots } from "@/components/shared/event-card";
import { eventGas } from "@/components/shared/event-price-row";
import { EventLedgerContext, ROW_CELLS } from "@/components/shared/event-ledger-context";
import type { SpineColumnProps, SpineWarningLeg } from "@/components/shared/spine-column";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { usePageFixture } from "@/components/shared/page-fixture";
import { SheetLastContext } from "@/components/shared/group-sheet";
import { useContext } from "react";
import { useCardActive } from "@/hooks/useCardActive";
import { prefetchHealthFactorAround } from "@/lib/aave-v4/use-health-factor-around";
import { AAVE_V4_HEAD_WORDS } from "@/lib/aave-v4/event-templates";
import { externalActor } from "@/lib/shared/external-actor";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { useAaveV4HeadSpec, type AaveV4TxGroup } from "./aave-v4-head";
import { aaveV4Label, aaveV4T1Kind } from "@/lib/aave-v4/event-label";
import { useAaveV4Cells } from "./aave-v4-event-detail";
import { AaveV4EventExplainer, AaveV4PageSentence, aaveV4LearnMoreContent } from "./aave-v4-event-explainer";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { aaveV4EventProse, aaveV4OtherOwner, type AaveV4Event } from "@/lib/aave-v4/event-prose";
import { aaveV4PositionOwner } from "@/lib/aave-v4/other-owner";
import { aaveV4CowView, aaveV4StatedRefund } from "@/lib/aave-v4/swaps";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { CowSurplusLines } from "@/components/protocol/cow/cow-surplus-lines";
import { useTimelineEntry } from "@/components/shared/section-sidebar";
import { GPV2_SETTLEMENT } from "@/lib/aave-v3/event-provenance";

export interface AaveV4EventCardProps {
  event: AaveV4Event;
  isLast?: boolean;
  /** Position + total within shared tx_hash. Drives the "X OF Y" chip. */
  txGroup?: AaveV4TxGroup;
  /** Same-transaction sibling events (chronological asc, self included) — the
   *  combined-act / cross-reference seam. Defaults to just this event. */
  siblings?: AaveV4Event[];
  /** 1-based chronological position within the spoke's event list. */
  eventNumber?: number;
  /** The borrow rate (decimal) the previous event on this spoke recorded for
   *  this event's asset. */
  previousRate?: number;
  /** For a repay that clears its debt: the interest that debt accrued over its life. */
  debtLifeInterest?: number;
  /** The previous event on this spoke, for the sheet's carry layer. */
  previousEvent?: AaveV4Event;
  /** The assets the position once owed on this spoke and owes none of after this event. */
  repaid?: string[];
}

export function AaveV4EventCard({
  event,
  isLast,
  txGroup,
  siblings,
  eventNumber,
  previousRate,
  debtLifeInterest,
  previousEvent,
  repaid,
}: AaveV4EventCardProps) {
  const ctx = event.context.data;
  const isLiquidation = ctx.eventType === "liquidation";
  const isCollateralToggle = ctx.eventType === "collateral_toggle";
  const isIncoming = ctx.eventType === "withdraw" || ctx.eventType === "borrow";
  const alsoToggled = ctx.alsoToggledCollateral;
  // Third-party action: the position owner neither signed the tx nor made the
  // spoke call. Judged against ctx.owner (the row's own `user` param), NOT
  // event.wallet — the timeline includes rows where the queried wallet was
  // the caller on someone else's position. Such events ride the dotted spine
  // and badge the token icon pink; the header names the actor in a "by …"
  // chip. The flow itself still renders — WHO acted annotates WHAT moved.
  // A position swap's spine is solid: the owner signed the order, whoever
  // settled it, and the managers are named in its explanation.
  const swap = ctx.swap;
  const extBy = swap ? null : externalActor({ txFrom: ctx.txFrom, poolCaller: ctx.caller }, ctx.owner ?? event.wallet);

  const amt = ctx.amount ? parseFloat(ctx.amount) : undefined;
  const sym = ctx.reserveSymbol ?? "?";
  // The reserve's own contract, read off the event's flows, so the icon chip
  // has an address to ask a CDN about instead of a symbol to look up in the
  // house table. V4's spokes are a curated set whose symbols that table names,
  // so nothing on this explorer is currently drawing a letter — the point is
  // that the mark no longer depends on the table keeping pace with the spokes.
  // A collateral toggle moves no tokens and so carries no flows: it resolves to
  // undefined and falls back to the symbol lookup exactly as before.
  const symAddress = soleFlowAddress(event.flows, ctx.reserveSymbol);

  // A liquidation's legs, the collateral seized below the debt repaid: the
  // warning node's flank carries them.
  const warningLegs = ((): SpineWarningLeg[] | undefined => {
    if (!isLiquidation) return undefined;
    const legs: SpineWarningLeg[] = [];
    const seized = Number(ctx.liquidatedCollateralAmount ?? "0") || 0;
    if (seized !== 0 && ctx.collateralSymbol)
      legs.push({
        label: AAVE_V4_HEAD_WORDS.legSeized,
        direction: "left",
        value: seized,
        symbol: ctx.collateralSymbol,
        address: soleFlowAddress(event.flows, ctx.collateralSymbol),
      });
    const repaid = Number(ctx.debtToCover ?? "0") || 0;
    if (repaid !== 0 && ctx.reserveSymbol)
      legs.push({ label: AAVE_V4_HEAD_WORDS.legRepaid, value: repaid, symbol: ctx.reserveSymbol, address: symAddress });
    return legs;
  })();

  // A position swap stacks its legs beside the swap node, given then received;
  // the glyph takes the axis the legs share.
  const received = swap?.received as AaveV4Event | undefined;
  const recCtx = received?.context.data;
  const swapLegs = swap
    ? [
        ...(amt && ctx.reserveSymbol ? [{ symbol: ctx.reserveSymbol, address: symAddress, value: amt }] : []),
        ...(recCtx?.amount && recCtx.reserveSymbol
          ? [
              {
                symbol: recCtx.reserveSymbol,
                address: soleFlowAddress(received?.flows, recCtx.reserveSymbol),
                value: parseFloat(recCtx.amount),
              },
            ]
          : []),
      ]
    : undefined;
  const swapAxis =
    swap?.kind === "collateral_swap"
      ? ("supply" as const)
      : swap?.kind === "debt_swap"
        ? ("debt" as const)
        : ("mixed" as const);

  const spine: SpineColumnProps = swap
    ? { icon: "swap", swapLegs, swapAxis, isLast: !!isLast }
    : isLiquidation
      ? { icon: "warning", warningTone: "critical", warningLegs, isLast: !!isLast }
      : isCollateralToggle
        ? // The toggle's check/cross badge is the event's MEANING, so it keeps
          // the icon corner even when a third party flipped it — the dotted
          // spine and the header's "by …" chip carry that fact instead.
          {
            tokens: [{ symbol: sym, address: symAddress, badge: ctx.enabled ? "check" : "cross" }],
            // The shield, the switch's mark on the timeline (decision 0075);
            // the reserve's token stays on the flank.
            mark: ctx.enabled ? "collateral-on" : "collateral-off",
            externalParty: !!extBy,
            isLast: !!isLast,
          }
        : alsoToggled
          ? {
              tokens: [
                {
                  symbol: sym,
                  address: symAddress,
                  badge: "check",
                  direction: "right",
                  value: amt,
                  side: "collateral",
                },
              ],
              // The supply keeps its word; the shield names the switch
              // (decision 0075, Miles 18 Dec 2026).
              mark: "collateral-on",
              markWord: AAVE_V4_HEAD_WORDS.enabled,
              externalParty: !!extBy,
              isLast: !!isLast,
            }
          : {
              tokens: [
                {
                  symbol: sym,
                  address: symAddress,
                  direction: isIncoming ? "left" : "right",
                  value: amt,
                  side: ctx.eventType === "borrow" || ctx.eventType === "repay" ? "debt" : "collateral",
                },
              ],
              externalParty: !!extBy,
              isLast: !!isLast,
            };

  // The timeline's head is words (decision 0045); the event page's card keeps
  // the head its title states.
  const page = useContext(EventPageContext) != null;
  const head = useAaveV4HeadSpec({
    mode: page ? "title" : "row",
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    txGroup,
    externalBy: extBy ?? undefined,
    forOwner: aaveV4OtherOwner(event) ?? undefined,
  });
  // The health-factor read waits for the card to be open; a shown group makes
  // one, its newest member's.
  const readsForGroup = useContext(SheetLastContext) === event.id;
  const { active, onOpen } = useCardActive(`aave-v4:${event.id}`);
  const fixture = usePageFixture() != null;
  const positionOwner = aaveV4PositionOwner(ctx, event.wallet);
  const prefetch = () => {
    if (isCollateralToggle || fixture || !positionOwner) return;
    prefetchHealthFactorAround(ctx.spokeAddress, positionOwner, event.blockNumber, ctx.reserveSymbol, ctx.reserveId);
  };
  // T2: the snapshot as a balance sheet (ui-jobs 330), a collateral toggle as
  // its cell, the prices at this block and the gas in the price row (309).
  const { cells, prices, sheet } = useAaveV4Cells({
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    wallet: event.wallet,
    previousRate,
    previous: previousEvent?.context.data,
    previousBlock: previousEvent?.blockNumber,
    repaid,
    address: symAddress,
    active: active || readsForGroup,
  });

  const cow = ctx.swap ? aaveV4CowView(ctx.swap) : null;
  // A swap row names CoW's settlement, whose disc heads its run on the spine, its Trade log the evidence (anatomy P3.1.1).
  // Other V4 rows declare no entry: the V4 timeline serves none.
  useTimelineEntry(ctx.swap ? event.id : undefined, {
    address: GPV2_SETTLEMENT,
    wallet: event.wallet,
    txHash: event.txHash,
    cowTrade: ctx.swap ? { orderUid: ctx.swap.orderUid, owner: ctx.swap.clone } : undefined,
  });
  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "aave-v4",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine,
    head,
    caption: page ? aaveV4Label(ctx) : aaveV4T1Kind(ctx),
    actor: { by: extBy ?? undefined },
    cells,
    sheet,
    ledgers: { off: "Aave V4's cells draw no ledger: no ledger provider is built for them yet.", standard: "S129" },
    price: { gas: eventGas(event.gas), prices },
    // A CoW swap's surplus and fees, once its settlement is read (server mig 481).
    notes: cow ? (
      <CowSurplusLines
        view={cow.view}
        trade={cow.trade}
        coords={{ block: event.blockNumber, txHash: event.txHash }}
        symbol={cow.view.token.symbol ? aaveV4DisplaySymbol(cow.view.token.symbol) : undefined}
        feeOnly={aaveV4StatedRefund(ctx, { blockNumber: event.blockNumber, txHash: event.txHash }) != null}
      />
    ) : undefined,
    // The explanation reads the position state the card opens with, so the
    // timeline's pane is the body alone, with no teaser. The event page's
    // title is the first sentence, which reads no state: the pane then leaves
    // it out (`AaveV4EventExplainer`).
    explainer: {
      first: page ? <AaveV4PageSentence ctx={ctx} event={event} siblings={siblings ?? [event]} /> : undefined,
      // Its words, for the party chip beside the h1 (the chip draws its mark alone where they name the party).
      firstText: page
        ? aaveV4EventProse({ ctx, siblings: siblings ?? [event], self: event })
            .L4[0]?.segs.map((g) => g.text ?? "")
            .join("")
        : undefined,
      grouped: page || undefined,
      body: (
        <AaveV4EventExplainer
          ctx={ctx}
          event={event}
          siblings={siblings ?? [event]}
          previousRate={previousRate}
          debtLifeInterest={debtLifeInterest}
        />
      ),
    },
    learnMore: <LearnMore inline content={aaveV4LearnMoreContent(ctx)} />,
    onIntent: prefetch,
    onOpen,
  };

  return (
    <EventLedgerContext.Provider value={ROW_CELLS}>
      <EventCard slots={slots} avatar={null} />
    </EventLedgerContext.Provider>
  );
}

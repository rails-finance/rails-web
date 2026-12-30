"use client";

// An Aave V3 event's card (Ethereum, Base, Seamless) on the shared shell's
// slots (rails-ops reference/shared-event-card-spec.md §3, §4; ui-jobs 309
// step 6): the spine, the head (aave-v3-ct-event-header.tsx), the cells, notes
// and prices of T2 (aave-v3-ct-event-detail.tsx), the explanation and the
// Learn-More "?".

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { AaveV3Context } from "@/lib/shared/types/protocols/aave-v3";
import { EventCard, type EventCardSlots } from "@/components/shared/event-card";

import type { SpineColumnProps, SpineWarningLeg } from "@/components/shared/spine-column";
import { EventPageContext } from "@/components/shared/event-page-aside";
import { externalActor } from "@/lib/shared/external-actor";
import { soleFlowAddress } from "@/lib/shared/format-event";
import { type V3Coords } from "@/lib/aave-v3/event-provenance";
import { aaveV3T1Caption, isAaveV3LossRow, useAaveV3HeadSpec } from "./aave-v3-ct-event-header";
import { V3_HEAD_WORDS } from "@/lib/aave-v3/event-templates";
import { getProtocolContract } from "@/lib/shared/known-infrastructure";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { aaveV3CtLabel } from "@/lib/aave-v3/event-label";
import { useAaveV3EventBody } from "./aave-v3-ct-event-detail";
import { AaveFamilyLedgers } from "./aave-family-cells";
import { AaveV3EventExplainer, aaveV3LearnMoreContent } from "./aave-v3-event-explainer";
import { useContext, type ReactNode } from "react";
import { LearnMore } from "@/components/shared/learn-more-modal";
import { useCardActive } from "@/hooks/useCardActive";
import { prefetchAaveV3PositionState } from "@/hooks/useAaveV3PositionState";
import { useChainId } from "@/lib/shared/chain-context";
import { useCaptureSource } from "@/lib/shared/capture-source";
import { useV3Pool } from "@/lib/aave-v3/pool-context";
import { v3Protocol } from "@/lib/aave-v3/protocol-name";
import { feeLiquidation, isLiquidationFee, liquidationFee } from "@/lib/aave-v3/liquidation-fee";
import type { AaveV3Neighbours, AaveV3TimelineEvent } from "@/lib/aave-v3/event-neighbours";
import { useRouterSale } from "@/hooks/useRouterSale";
import { useTimelineEntry } from "@/components/shared/section-sidebar";
import { GPV2_SETTLEMENT } from "@/lib/aave-v3/event-provenance";
import { entryAddress } from "@/lib/shared/tx-entry";
import { usePageFixture } from "@/components/shared/page-fixture";

export interface AaveV3CtEventCardProps {
  event: BaseActivityEvent & { context: { protocol: "aave-v3"; data: AaveV3Context } };
  isLast?: boolean;
  eventNumber?: number;
  /** The served market key (core / prime / etherfi, or "base"). Its presence is
   *  what reads the position state when the card opens; Seamless leaves it
   *  unset and keeps the replayed principal line (rails-ops TO-DO-ui-jobs §19). */
  market?: string;
  /** The rows of this event's transaction, this one included (a liquidation
   *  and its fee transfer to the treasury share one). */
  siblings?: AaveV3TimelineEvent[];
  /** The transaction before this one on the timeline, whose after-state is
   *  where this event's before-state started. */
  previous?: AaveV3Neighbours["previous"];
  /** Why there is no `previous`, where the page has not read it. */
  beforeUnread?: ReactNode;
  /** Another of the owner's transactions shares the block: the card shows
   *  balances only, with no health factor (`blocksSharedByTransactions`). */
  sharedBlock?: boolean;
}

// direction "right" = token moves toward the protocol (deposit / repay),
// "left" = toward the wallet (withdraw / borrow). A transfer is neither — the
// aToken changed hands, nothing entered or left the Pool — so it has no entry
// here: the row draws the reserve with the custody badge, its amount on the
// flank the position's balance moved by.
// A swap is neither too: both legs stayed in the position, so its node wears the
// swap glyph with no flank (rails-ops TO-DO-ui-jobs §15, D1). A withdraw and swap
// is the exception: its value left the position, so it draws the withdrawn
// amount on the left flank, the reserve wearing the swap badge (D3).
const DIRECTION: Record<
  Exclude<AaveV3Context["eventType"], "transfer_in" | "transfer_out" | "swap" | "emode">,
  "right" | "left"
> = {
  supply: "right",
  withdraw: "left",
  borrow: "left",
  repay: "right",
  liquidation: "left",
  // A write-off is a debt decrease from the borrower's side, the same axis
  // movement as a repay without the repayment. Stated for the axis it moves
  // on; the row itself wears the warning glyph with its leg beside it, like a
  // liquidation, so this entry is never drawn today.
  bad_debt_written_off: "right",
};

export function AaveV3CtEventCard({
  event,
  isLast,
  eventNumber,
  market,
  siblings,
  previous,
  beforeUnread,
  sharedBlock,
}: AaveV3CtEventCardProps) {
  const indexed = event.context.data;
  const chainId = useChainId();
  // A transfer out to a router or settlement reads its transaction's receipt;
  // one leg back to the wallet in another token makes the row a sale
  // (rails-ops TO-DO-ui-jobs 438). The figures keep the indexed row: the Aave
  // side is still one transfer out.
  const { sale, to } = useRouterSale({
    enabled: indexed.eventType === "transfer_out" && !isLiquidationFee(indexed, siblings, chainId),
    chainId: chainId ?? MAINNET_CHAIN_ID,
    txHash: event.txHash,
    wallet: event.wallet,
    counterparty: indexed.counterparty,
  });
  // The contract the transaction entered names the product whose disc
  // heads the row's run on the spine: the server's entry contract or `to`,
  // else the sale read's receipt `to` (anatomy P3.1.1).
  // A swap paired on a CoW Trade log names CoW's settlement, whatever contract the transaction entered (a
  // flash-loan router, a solver contract): the Trade log is the evidence.
  const cowSwap = indexed.swap && indexed.swap.route !== "paraswap" && indexed.swap.orderUid ? indexed.swap : undefined;
  const entryTo = cowSwap ? GPV2_SETTLEMENT : (entryAddress(indexed.entry) ?? to);
  useTimelineEntry(event.id, {
    address: entryTo,
    entry: indexed.entry,
    wallet: event.wallet,
    txHash: event.txHash,
    cowTrade: cowSwap ? { orderUid: cowSwap.orderUid!, owner: cowSwap.tradeOwner } : undefined,
  });
  const ctx: AaveV3Context = sale ? { ...indexed, sale } : indexed;
  // Pointer-over or focus of the row starts the position reads the open card
  // makes (this transaction's and the previous one's), so the state is
  // usually in hand by the time the card opens.
  const fixture = usePageFixture() != null;
  const prefetch = () => {
    // A fixture page reads nothing live (components/shared/page-fixture.tsx).
    if (!market || fixture) return;
    const wallet = event.wallet;
    if (isFee) return;
    prefetchAaveV3PositionState({ wallet, market, block: event.blockNumber, txHash: event.txHash });
    prefetchAaveV3PositionState({ wallet, market, block: previous?.blockNumber, txHash: previous?.txHash });
  };
  // A transfer to the Aave treasury in a liquidation's transaction is that
  // liquidation's protocol fee (lib/aave-v3/liquidation-fee.ts).
  const isFee = isLiquidationFee(ctx, siblings, chainId);
  const feeOf = feeLiquidation(ctx, siblings, chainId);
  const fee = liquidationFee(ctx, siblings, chainId);
  // A loss row: the liquidation, or the write-off of the debt it could not
  // cover. Both draw the critical warning glyph on the dotted (passive) spine
  // and hand the amount to the header, which keeps it under `critical`.
  const isLoss = isAaveV3LossRow(ctx);
  const mag = Math.abs(Number(ctx.amount ?? "0")) || 0;
  // Third-party action: the owner neither signed the tx nor made the Pool
  // call. Passive events ride the dotted spine; the pink external-party glyph
  // (the V2 delegate tint) replaces the token flow, and the header keeps the
  // moved amount plus the "by 0x…" chip.
  // A swap's spine is solid: the owner signed the order, whoever relayed it.
  const isSwap = ctx.eventType === "swap";
  const isWithdrawSwap = isSwap && ctx.swap?.kind === "withdraw_and_swap";
  const isSupplySwap = isSwap && ctx.swap?.kind === "supply_from_swap";
  // A swap with one position row draws that row on the flow, wearing the swap
  // badge: withdrawn on the left flank, supplied from a swap on the right (D6).
  // A sale through a router draws like a withdraw and swap: the aTokens out on
  // the left flank, wearing the swap badge.
  const isFlowSwap = isWithdrawSwap || isSupplySwap || !!ctx.sale;
  const extBy = isSwap ? null : externalActor(ctx, event.wallet);

  const coords: V3Coords = {
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    chainId,
    source: useCaptureSource(),
    pool: useV3Pool(),
  };
  const kind = ctx.eventType;
  const isTransfer = kind === "transfer_in" || kind === "transfer_out";

  // The icon chip resolves a mark from an ADDRESS, and given only a symbol it
  // has to find one in the hand-kept house table. The reserve's contract is in
  // the event's flows: soleFlowAddress answers only when exactly one flow
  // claims the symbol, so a transaction that touched two reserves sharing a
  // symbol resolves to nothing.
  //
  // A transfer is a custody move: the reserve's icon wears the paper-plane
  // badge, its amount on the flank the position's balance moved by, out to the
  // left or in to the right; the head's clause names the counterparty. A
  // withdrawal through the WETH gateway and a liquidation's fee to the
  // treasury leave the position like a withdrawal, on the outgoing flank.
  const outFlow =
    isFee ||
    (kind === "transfer_out" && getProtocolContract(ctx.counterparty, chainId ?? MAINNET_CHAIN_ID)?.kind === "gateway");
  const reserveAddress = soleFlowAddress(event.flows, ctx.reserveSymbol);
  // The Trade's other side, on the same flank under the position's row: a
  // withdraw and swap's bought token, a supply from a swap's sold token. Either
  // can be any ERC-20, so its icon resolves by the record's address.
  const tradeLegAmount = Math.abs(Number(ctx.swap?.receivedAmount ?? "0")) || 0;
  const tradeLeg =
    (isWithdrawSwap || isSupplySwap) && tradeLegAmount !== 0 && ctx.swap?.receivedSymbol
      ? {
          symbol: ctx.swap.receivedSymbol,
          address: ctx.swap.receivedAsset,
          direction: isSupplySwap ? ("right" as const) : ("left" as const),
          value: tradeLegAmount,
          verb: isSupplySwap ? V3_HEAD_WORDS.legSold : V3_HEAD_WORDS.legBought,
        }
      : undefined;
  const tokens =
    isLoss || (isSwap && !isFlowSwap) || mag === 0
      ? undefined
      : isFlowSwap
        ? [
            // The spine draws a flank's rows last-first, so the trade's leg,
            // listed first, stands under the position's row.
            ...(tradeLeg ? [tradeLeg] : []),
            {
              symbol: ctx.reserveSymbol ?? "?",
              address: reserveAddress,
              direction: isSupplySwap ? ("right" as const) : ("left" as const),
              value: mag,
              badge: "swap" as const,
              side: "collateral" as const,
            },
          ]
        : outFlow
          ? [
              {
                symbol: ctx.reserveSymbol ?? "?",
                address: reserveAddress,
                direction: "left" as const,
                value: mag,
                // A liquidation's fee to the treasury is a service line: neutral.
                ...(isFee ? {} : { side: "collateral" as const }),
              },
            ]
          : isTransfer
            ? [
                {
                  symbol: ctx.reserveSymbol ?? "?",
                  address: reserveAddress,
                  badge: "send" as const,
                  direction: kind === "transfer_out" ? ("left" as const) : ("right" as const),
                  value: mag,
                  verb: kind === "transfer_out" ? V3_HEAD_WORDS.legSent : V3_HEAD_WORDS.legReceived,
                  side: "collateral" as const,
                },
              ]
            : [
                {
                  symbol: ctx.reserveSymbol ?? "?",
                  address: reserveAddress,
                  direction: DIRECTION[kind as keyof typeof DIRECTION],
                  value: mag,
                  side:
                    kind === "borrow" || kind === "repay" || kind === "bad_debt_written_off"
                      ? ("debt" as const)
                      : ("collateral" as const),
                },
              ];

  // A liquidation's legs, the collateral seized below the debt repaid, and a
  // write-off's debt: the warning node's flank carries them.
  const warningLegs = ((): SpineWarningLeg[] | undefined => {
    if (kind === "liquidation") {
      const legs: SpineWarningLeg[] = [];
      const coll = Math.abs(Number(ctx.liquidatedCollateralAmount ?? "0")) || 0;
      if (coll !== 0 && ctx.collateralSymbol)
        legs.push({
          label: V3_HEAD_WORDS.legSeized,
          direction: "left",
          value: coll,
          symbol: ctx.collateralSymbol,
          address: soleFlowAddress(event.flows, ctx.collateralSymbol),
        });
      const debt = Math.abs(Number(ctx.debtToCover ?? "0")) || 0;
      if (debt !== 0 && ctx.reserveSymbol)
        legs.push({ label: V3_HEAD_WORDS.legRepaid, value: debt, symbol: ctx.reserveSymbol, address: reserveAddress });
      return legs;
    }
    if (kind === "bad_debt_written_off" && mag !== 0 && ctx.reserveSymbol)
      return [{ label: V3_HEAD_WORDS.legWrittenOff, value: mag, symbol: ctx.reserveSymbol, address: reserveAddress }];
    return undefined;
  })();

  // A swap that stayed in the position stacks its legs beside the node, given
  // then received. The glyph takes the axis the legs share.
  const s = ctx.swap;
  const legAxis = (action: string): "supply" | "debt" =>
    action === "repay" || action === "borrow" ? "debt" : "supply";
  const swapAxis = s
    ? legAxis(s.givenAction) === legAxis(s.receivedAction)
      ? legAxis(s.givenAction)
      : ("mixed" as const)
    : undefined;
  const received = Math.abs(Number(s?.receivedAmount ?? "0")) || 0;
  const swapLegs =
    s && isSwap && !isFlowSwap
      ? [
          ...(mag !== 0 && ctx.reserveSymbol
            ? [
                {
                  symbol: ctx.reserveSymbol,
                  address: soleFlowAddress(event.flows, ctx.reserveSymbol),
                  value: mag,
                },
              ]
            : []),
          ...(received !== 0 && s.receivedSymbol
            ? [
                {
                  symbol: s.receivedSymbol,
                  address: s.receivedAsset,
                  value: received,
                },
              ]
            : []),
        ]
      : undefined;

  const spine: SpineColumnProps = isLoss
    ? { icon: "warning", warningTone: "critical", warningLegs, isLast: !!isLast }
    : isSwap && !isFlowSwap
      ? { icon: "swap", swapLegs, swapAxis, isLast: !!isLast }
      : { tokens, externalParty: !!extBy, isLast: !!isLast };

  // The timeline's head is words (decision 0045); the event page's card keeps
  // the head its title states.
  const page = useContext(EventPageContext) != null;
  const head = useAaveV3HeadSpec({
    mode: page ? "title" : "row",
    ctx,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    externalBy: extBy ?? undefined,
    wallet: event.wallet,
    flows: event.flows,
    isFee,
  });
  // The reads start when the card opens.
  const { active, onOpen } = useCardActive(`aave-v3:${event.id}`);
  const body = useAaveV3EventBody({
    active,
    ctx: indexed,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    wallet: event.wallet,
    market,
    isFee,
    feeOf,
    fee,
    previous,
    // A liquidation fee's transfer states the liquidation's account: no ledger.
    eventId: isFee ? undefined : event.id,
    eventTs: event.timestamp,
    balancesOnly: sharedBlock,
  });
  // The read lane (a market, and not a fee's row) opens its side cells into
  // their ledgers once the read has landed; a shared block's row and a fee's
  // row have no read.
  const readLane = !!market && !isFee;

  const slots: EventCardSlots = {
    event: {
      id: event.id,
      family: "aave-v3",
      txHash: event.txHash,
      blockNumber: event.blockNumber,
      timestamp: event.timestamp,
      number: eventNumber,
    },
    spine,
    head,
    caption: page
      ? aaveV3CtLabel(ctx, isFee, chainId, event.wallet)
      : aaveV3T1Caption(ctx, isFee, chainId, event.wallet),
    // A transfer states its counterparty in the caption's words; one received
    // runs dotted, the sender having acted (ui-jobs 304).
    actor: {
      by: extBy ?? undefined,
      byOwner: kind === "transfer_in" ? false : undefined,
      custody:
        page && ctx.counterparty && isTransfer && !ctx.sale
          ? { dir: kind === "transfer_out" ? "to" : "from", address: ctx.counterparty }
          : undefined,
    },
    cells: body.cells,
    sheet: body.sheet,
    groupLanes: body.groupLanes,
    cellsData: body.cellsData,
    ledgers: readLane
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
            none: "A liquidation protocol fee's row states the fee; the position's ledgers are on the liquidation's card.",
            standard: "S129",
          }
        : isFee
          ? { none: "A liquidation protocol fee's row states the fee alone.", standard: "S129" }
          : { none: "No position read for this row: the sheet states the row's balances.", standard: "S129" },
    notes: beforeUnread ? (
      <>
        {beforeUnread}
        {body.notes}
      </>
    ) : (
      body.notes
    ),
    // The index carries no gas for the Aave family's rows and the position read
    // reads none, so the row states no owner-paid gas.
    price: { gas: null, prices: body.prices },
    // The explanation reads the position state the card opens with, so the
    // pane is the body alone, with no teaser.
    explainer: {
      body: (
        <AaveV3EventExplainer
          ctx={ctx}
          txHash={event.txHash}
          blockNumber={event.blockNumber}
          owner={event.wallet}
          market={sharedBlock ? undefined : market}
          id={event.id}
          siblings={siblings}
          previous={previous}
          timestamp={event.timestamp}
        />
      ),
      // The explanation calls an account it cannot name "another account".
      party:
        isTransfer && ctx.counterparty && !getProtocolContract(ctx.counterparty, chainId ?? MAINNET_CHAIN_ID)
          ? head.clauses
          : undefined,
    },
    learnMore: <LearnMore inline content={aaveV3LearnMoreContent(ctx, v3Protocol(coords.pool), chainId, siblings)} />,
    onIntent: prefetch,
    onOpen,
  };

  return <EventCard slots={slots} avatar={null} />;
}

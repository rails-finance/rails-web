"use client";

// The Chart tab's read after a Morpho Blue event. The row holds the position's
// balances; the collateral's value in the loan token takes the oracle price
// its Figures' LTV takes (`morphoHealthMove`), from the request they make, so
// the chart's debt over its collateral is that LTV.

import { MORPHO_EVENT_NOTES } from "@/lib/morpho/receipt-notes";
import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { Provenance } from "@/components/shared/provenance";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import { isMorphoAtBlockHeld, useMorphoAtBlock } from "@/hooks/useMorphoAtBlock";
import { collateralAfterProv, debtAfterProv, supplyAfterProv, type MorphoCoords } from "@/lib/morpho/event-provenance";
import { isCallsPrice, morphoHealthMove, type MorphoAtBlock } from "@/lib/morpho/use-market-at-block";
import type { AfterRead, AfterSide } from "@/lib/shared/after-event";
import { NO_TOTAL, UNSEEN_DEBT } from "@/lib/shared/after-totals";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { listWords } from "@/lib/shared/flows-sum";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import { isMorphoEvent, type BaseActivityEvent, type MorphoContext } from "@/lib/shared/types/event-shape";
import { formatExact } from "@/lib/utils/format";

const none = (why: string): AfterRead => ({ status: "none", why });

const lends = (ctx: MorphoContext): boolean => ctx.eventType === "supply" || ctx.eventType === "withdraw";

/** The collateral left has a value only with the market's price. */
const needsPrice = (event: BaseActivityEvent): boolean =>
  isMorphoEvent(event) &&
  !event.decimalsUnread?.length &&
  !lends(event.context.data) &&
  Number(event.context.data.collateralAfter) > 0;

/** The position right after `event`, in `unit`, the chart's loan token. */
export function morphoAfter(
  event: BaseActivityEvent,
  read: MorphoAtBlock,
  unit: FlowUnit,
  debtMissing: boolean,
): AfterRead | null {
  if (!isMorphoEvent(event)) return none("this event does not state the position after it");
  // A token whose decimals did not load has no scale.
  const unread = event.decimalsUnread ?? [];
  if (unread.length > 0)
    return none(`${listWords(unread.map((x) => x.label))} ${unread.length > 1 ? "were" : "was"} not loaded`);
  const ctx = event.context.data;
  const { collateralSymbol, loanSymbol } = ctx;
  const grain = 10 ** unit.scale;
  const coords: MorphoCoords = { txHash: event.txHash, blockNumber: event.blockNumber, marketId: ctx.marketId };
  const side = (symbol: string, amount: number, value: number, prov: Provenance): AfterSide => ({
    usd: value * grain,
    prov,
    assets: amount > 0 ? [{ symbol, amount, usd: value * grain }] : [],
  });
  // One side's Figures state no total where the position lends and borrows.
  const supplied = Number(ctx.suppliedAfter ?? 0) > 0;
  const borrows = Number(ctx.collateralAfter ?? 0) > 0 || Number(ctx.debtAfter ?? 0) > 0;
  if (supplied && borrows) return none(NO_TOTAL);
  if (lends(ctx)) {
    if (ctx.suppliedAfter == null) return none(NO_TOTAL);
    const held = Number(ctx.suppliedAfter);
    return {
      status: "ready",
      sides: { collateral: side(loanSymbol, held, held, supplyAfterProv(loanSymbol, coords)) },
    };
  }
  if (debtMissing) return none(UNSEEN_DEBT);
  if (ctx.collateralAfter == null || ctx.debtBefore == null || ctx.debtAfter == null) return none(NO_TOTAL);
  const held = Number(ctx.collateralAfter);
  const owed = Number(ctx.debtAfter);
  const debt = side(loanSymbol, owed, owed, debtAfterProv(loanSymbol, coords, ctx.debtWorking));
  if (!needsPrice(event))
    return {
      status: "ready",
      sides: { collateral: side(collateralSymbol, 0, 0, collateralAfterProv(collateralSymbol, coords)), debt },
    };
  if (read.status === "loading") return null;
  if (read.status === "miss") return none("the position after this event was not read");
  const at = morphoHealthMove(ctx, read, event.blockNumber);
  if (!at) return { status: "none", unpriced: [collateralSymbol] };
  const block = at.priceBlock.toLocaleString("en-US");
  return {
    status: "ready",
    sides: {
      collateral: side(collateralSymbol, held, held * at.price, {
        kind: "chain-derived",
        words: MORPHO_EVENT_NOTES.heldWorth,
        pclass: "oracle",
        summary: `Collateral in ${loanSymbol} after this event. The ${collateralSymbol} held times ${isCallsPrice(at.gives) ? "the price the liquidation ran on" : "the market oracle's price"} at the end of block ${block}, the price the event's Figures take.`,
        formula: "collateral × price",
        inputs: [
          {
            label: "collateral",
            value: `${ctx.collateralAfter} ${collateralSymbol}`,
            kind: "chain",
            note: "row, after the event",
          },
          {
            label: "price",
            value: `${at.priceExact ?? formatExact(at.price)} ${loanSymbol}`,
            kind: "chain",
            pclass: "oracle",
            note: `oracle, block ${block}`,
          },
        ],
      }),
      debt,
    },
  };
}

/** `unit`: the chart's; unset while the page has no chart. */
export const useMorphoReadAfter = (unit: FlowUnit | undefined): ReadAfter =>
  useMemo(
    () => ({
      held: (event) =>
        !needsPrice(event) ||
        (isMorphoEvent(event) && isMorphoAtBlockHeld(event.context.data.marketId, event.blockNumber, MAINNET_CHAIN_ID)),
      useRead: (event) => {
        const debtMissing = useUnseenDebt() != null;
        const asks = event != null && !debtMissing && needsPrice(event) && isMorphoEvent(event);
        const read = useMorphoAtBlock(
          asks ? event.context.data.marketId : undefined,
          event?.blockNumber,
          MAINNET_CHAIN_ID,
          false,
        );
        return useMemo(
          () => (event && unit ? morphoAfter(event, read, unit, debtMissing) : null),
          [event, read, debtMissing, unit],
        );
      },
    }),
    [unit],
  );

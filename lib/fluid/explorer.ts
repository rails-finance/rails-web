// The words for one Fluid event: its title, and the name and description its
// address gives the page. An event's address opens the position with that event
// chosen (lib/shared/event-landing.ts).

import { formatDateLong } from "@/lib/date";
import { isFluidEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import { fluidLegAddress } from "@/lib/fluid/asset-catalog";
import { settledImpact } from "@/lib/fluid/liquidation-impact";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (pair: string | null, nftId: string, day: string) =>
    `One transaction from the Fluid ${pair ? `${pair} ` : ""}vault position #${nftId}, on ${day}.`,
};

/** The event's title: T1's word and the amounts its head states (a
 *  liquidation's seized collateral and cleared debt, else the collateral and
 *  debt moved; an ownership move, and a row with a
 *  token whose decimals were not read, state none). Also read on the server. */
export function fluidEventTitle(event: BaseActivityEvent): EventTitle {
  if (!isFluidEvent(event)) return makeEventTitle(event, event.actionLabel, []);
  if (event.decimalsUnread?.length) return makeEventTitle(event, event.actionLabel, []);
  const ctx = event.context.data;
  const supply = ctx.supplySymbol ?? "DEX shares";
  const borrow = ctx.borrowSymbol ?? "DEX shares";
  if (ctx.eventType === "liquidated" || ctx.eventType === "absorbed") {
    const seized = settledImpact(ctx.liqSupplyBefore ?? "0", ctx.liqSupplyAfter ?? "0")?.value ?? NaN;
    const cleared = settledImpact(ctx.liqBorrowBefore ?? "0", ctx.liqBorrowAfter ?? "0")?.value ?? NaN;
    return makeEventTitle(event, event.actionLabel, [
      seized > 0 ? { value: seized, symbol: supply, address: fluidLegAddress(supply), label: "Seized" } : null,
      cleared > 0 ? { value: cleared, symbol: borrow, address: fluidLegAddress(borrow), label: "Cleared" } : null,
    ]);
  }
  if (ctx.eventType === "mint" || ctx.eventType === "transfer") return makeEventTitle(event, event.actionLabel, []);
  return makeEventTitle(event, event.actionLabel, [
    { value: Number(ctx.colDelta ?? "0") || 0, symbol: supply, address: fluidLegAddress(supply) },
    { value: Number(ctx.debtDelta ?? "0") || 0, symbol: borrow, address: fluidLegAddress(borrow) },
  ]);
}

/** The event's heading: the title in words. Also read on the server. */
export function fluidEventHeading(event: BaseActivityEvent): string {
  return eventTitleWords(fluidEventTitle(event));
}

/** The page's metadata description, also read on the server. */
export function fluidEventPageDescription(pair: string | null, nftId: string, timestamp: number): string {
  return `${WORDS.description(pair, nftId, formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}

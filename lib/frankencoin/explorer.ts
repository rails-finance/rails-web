// The words for one Frankencoin event: its title, and the name and description
// its address gives the page. An event's address opens the position with that
// event chosen (lib/shared/event-landing.ts).

import { formatDateLong } from "@/lib/date";
import { isFrankencoinEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle, type EventTitleAmount } from "@/lib/shared/event-title";
import { frankencoinEventProse, frankencoinExplanationRuns } from "@/lib/frankencoin/event-prose";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (symbol: string, position: string, day: string) =>
    `One transaction from the Frankencoin ${symbol} position ${position}, on ${day}.`,
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

const num = (s?: string): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n : 0;
};

/** The event's title: T1's word and the amounts its head states, as the head
 *  words them (an open and an adjust state only the verbs on their amounts, a
 *  challenge or an auction its own labels). Also read on the server. */
export function frankencoinEventTitle(event: BaseActivityEvent): EventTitle {
  if (!isFrankencoinEvent(event)) return makeEventTitle(event, event.actionLabel, []);
  const ctx = event.context.data;
  const sym = ctx.collateralSymbol;
  const zchf = (value: number, label?: string): EventTitleAmount => ({ value, symbol: "ZCHF", label });
  const coll = (value: number, label?: string): EventTitleAmount => ({ value, symbol: sym, label });
  const dMint = ctx.minted != null && ctx.mintedBefore != null ? num(ctx.minted) - num(ctx.mintedBefore) : null;
  const dColl =
    !ctx.collateralUnderstated && ctx.collateral != null && ctx.collateralBefore != null
      ? num(ctx.collateral) - num(ctx.collateralBefore)
      : null;
  const collVerb = (d: number) => (d > 0 ? "Add" : "Withdraw");
  const debtVerb = (d: number) => (d > 0 ? "Mint" : "Repay");
  /** The verbs on the amounts stand in for the word. */
  const verbs = (amounts: EventTitleAmount[]): EventTitle => {
    const t = makeEventTitle(event, event.actionLabel, amounts);
    return t.amounts.length > 0 ? { ...t, kind: "" } : t;
  };
  switch (ctx.eventType) {
    case "open":
    case "clone":
      return makeEventTitle(
        event,
        "Open",
        [
          num(ctx.collateral) > 0 ? coll(num(ctx.collateral), collVerb(1)) : null,
          num(ctx.minted) > 0 ? zchf(num(ctx.minted), debtVerb(1)) : null,
        ].filter((a): a is EventTitleAmount => a != null),
      );
    case "mint":
    case "repay":
      return verbs(dMint != null && dMint !== 0 ? [zchf(dMint, debtVerb(dMint))] : []);
    case "add_collateral":
    case "withdraw_collateral":
      return verbs(dColl != null && dColl !== 0 ? [coll(dColl, collVerb(dColl))] : []);
    case "adjust":
      return verbs([
        ...(dColl != null && dColl !== 0 ? [coll(dColl, collVerb(dColl))] : []),
        ...(dMint != null && dMint !== 0 ? [zchf(dMint, debtVerb(dMint))] : []),
      ]);
    case "close":
      return makeEventTitle(event, event.actionLabel, [
        dColl != null ? coll(dColl) : null,
        dMint != null ? zchf(dMint) : null,
      ]);
    case "auction_settlement":
      return makeEventTitle(event, event.actionLabel, [
        dColl != null ? coll(dColl, "Collateral") : null,
        dMint != null ? zchf(dMint, "Debt cleared") : null,
      ]);
    case "challenge_started":
      return makeEventTitle(event, event.actionLabel, [coll(num(ctx.challengeSize), "Challenged")]);
    case "challenge_averted":
      return makeEventTitle(event, event.actionLabel, [coll(num(ctx.challengeSize), "Averted")]);
    case "challenge_succeeded":
      return makeEventTitle(event, event.actionLabel, [
        coll(num(ctx.acquiredCollateral), "Sold"),
        zchf(num(ctx.bid), "Bid"),
      ]);
    case "forced_sale":
      return makeEventTitle(event, event.actionLabel, [coll(num(ctx.forcedSaleAmount), "Sold")]);
    default:
      return makeEventTitle(event, event.actionLabel, []);
  }
}

/** The event's heading: the title in words. Also read on the server. */
export function frankencoinEventHeading(event: BaseActivityEvent): string {
  return eventTitleWords(frankencoinEventTitle(event));
}

/** The browser title's event words: the Explanation's first sentence, which
 *  the page's h1 states (rails-ops decision 0045, "Ruled since"), read from
 *  the row alone; else the heading. Also read on the server. */
export function frankencoinEventPageTitle(event: BaseActivityEvent): string {
  if (!isFrankencoinEvent(event)) return frankencoinEventHeading(event);
  const prose = frankencoinEventProse({
    ctx: event.context.data,
    timestamp: event.timestamp,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
  });
  return frankencoinExplanationRuns(prose)[0]?.sentences[0]?.text ?? frankencoinEventHeading(event);
}

/** The page's metadata description, also read on the server. */
export function frankencoinEventPageDescription(collateralSymbol: string, position: string, timestamp: number): string {
  return `${WORDS.description(collateralSymbol, short(position), formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}

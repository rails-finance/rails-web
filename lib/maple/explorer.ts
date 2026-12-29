// The words for one Maple event: its title, and the name and description its
// address gives the page. An event's address opens the position with that event
// chosen (lib/shared/event-landing.ts).

import { formatDateLong } from "@/lib/date";
import { isMapleEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import { mapleRowLabel } from "@/lib/maple/event-label";
import { mapleTeaserSentence } from "@/lib/maple/explainer-clauses";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (account: string, day: string) => `One transaction from the Maple lender ${account}, on ${day}.`,
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The event's title: T1's word and the legs its head states (the asset, then
 *  the pool shares a deposit or withdrawal minted or burned; a request's or a
 *  transfer's shares). Also read on the server. */
export function mapleEventTitle(event: BaseActivityEvent): EventTitle {
  const kind = mapleRowLabel(event);
  if (!isMapleEvent(event)) return makeEventTitle(event, kind, []);
  const ctx = event.context.data;
  const shares = (value: number) => ({ value, symbol: ctx.poolSymbol });
  switch (ctx.eventType) {
    case "deposit":
    case "withdraw":
      return makeEventTitle(event, kind, [
        { value: Number(ctx.assetsDelta ?? "0") || 0, symbol: ctx.assetSymbol },
        shares(Number(ctx.sharesDelta ?? "0") || 0),
      ]);
    case "request_fill":
      return makeEventTitle(event, kind, [{ value: Number(ctx.assetsDelta ?? "0") || 0, symbol: ctx.assetSymbol }]);
    case "request":
    case "request_decrease":
    case "request_cancel":
      return makeEventTitle(event, kind, [shares(Number(ctx.requestShares ?? "0") || 0)]);
    case "transfer_in":
    case "transfer_out":
      return makeEventTitle(event, kind, [shares(Number(ctx.sharesDelta ?? "0") || 0)]);
    default:
      return makeEventTitle(event, kind, []);
  }
}

/** The event's heading: the title in words. Also read on the server. */
export function mapleEventHeading(event: BaseActivityEvent): string {
  return eventTitleWords(mapleEventTitle(event));
}

/** The browser title's event words: the Explanation's first sentence, which
 *  the page's h1 states (rails-ops decision 0045, "Ruled since"), else the
 *  heading. Also read on the server. */
export function mapleEventPageTitle(event: BaseActivityEvent): string {
  if (!isMapleEvent(event)) return mapleEventHeading(event);
  const ctx = event.context.data;
  const coords = { txHash: event.txHash, blockNumber: event.blockNumber, pool: ctx.pool, account: event.wallet };
  return mapleTeaserSentence(ctx, coords) ?? mapleEventHeading(event);
}

/** The page's metadata description, also read on the server. */
export function mapleEventPageDescription(wallet: string, timestamp: number): string {
  return `${WORDS.description(short(wallet), formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}

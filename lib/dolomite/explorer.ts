// The words for one Dolomite event: its title, and the name and description its
// address gives the page. An event's address opens the position with that event
// chosen (lib/shared/event-landing.ts).

import { formatDateLong } from "@/lib/date";
import { isDolomiteEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (owner: string, accountNumber: string, day: string) =>
    `One transaction from the Dolomite account ${accountNumber} of ${owner}, on ${day}.`,
};

const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const shortNumber = (n: string) => (n.length > 12 ? `${n.slice(0, 8)}…` : n);

/** The event's title: T1's word and the market asset moved, left out where its
 *  decimals were not read. Also read on the server. */
export function dolomiteEventTitle(event: BaseActivityEvent): EventTitle {
  if (!isDolomiteEvent(event)) return makeEventTitle(event, event.actionLabel, []);
  if (event.decimalsUnread?.length) return makeEventTitle(event, event.actionLabel, []);
  const ctx = event.context.data;
  return makeEventTitle(event, event.actionLabel, [
    { value: Number(ctx.weiDelta ?? "0") || 0, symbol: ctx.marketSymbol, address: ctx.marketToken ?? undefined },
  ]);
}

/** The event's heading: the title in words. Also read on the server. */
export function dolomiteEventHeading(event: BaseActivityEvent): string {
  return eventTitleWords(dolomiteEventTitle(event));
}

/** The page's metadata description, also read on the server. */
export function dolomiteEventPageDescription(owner: string, accountNumber: string, timestamp: number): string {
  return `${WORDS.description(shortAddress(owner), shortNumber(accountNumber), formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}

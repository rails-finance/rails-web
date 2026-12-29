// The words for one PWN event: its title, and the name and description its
// address gives the page. An event's address opens the position with that event
// chosen (lib/shared/event-landing.ts).

import { formatDate, formatDateLong } from "@/lib/date";
import { isPwnEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, kindTitle, type EventTitle } from "@/lib/shared/event-title";
import { pwnT1Caption, pwnT1Words } from "@/lib/pwn/head-words";
import { pwnExplainerTeaser } from "@/lib/pwn/explainer-clauses";
import { firstSentenceText } from "@/lib/shared/sentence-words";
import type { PwnCoords } from "@/lib/pwn/event-provenance";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (loanId: string, wallet: string, day: string) =>
    `One transaction from PWN loan #${loanId} of ${wallet}, on ${day}.`,
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The event's title where the card has no teaser: T1's words (rails-ops
 *  decision 0045). Also read on the server. */
export function pwnEventTitle(event: BaseActivityEvent): EventTitle {
  if (!isPwnEvent(event)) return kindTitle(event.actionLabel);
  const ctx = event.context.data;
  const to =
    ctx.eventType === "extended" && ctx.extendedDefaultTimestamp != null
      ? formatDate(Number(ctx.extendedDefaultTimestamp))
      : null;
  return kindTitle(pwnT1Caption(pwnT1Words(ctx), to));
}

/** The event's heading, the browser title's last words: the Explanation's
 *  first sentence, as the page's h1 states it, else T1's words. `siblings`:
 *  the events of its transaction, which the teaser reads (a mint's or a burn's
 *  economic event). T1's words, which state no amount, where a token's
 *  decimals were not read. Also read on the server. */
export function pwnEventHeading(event: BaseActivityEvent, siblings?: BaseActivityEvent[]): string {
  if (!isPwnEvent(event)) return event.actionLabel;
  if (event.decimalsUnread?.length) return eventTitleWords(pwnEventTitle(event));
  const ctx = event.context.data;
  const coords: PwnCoords = {
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    loanId: ctx.loanId,
    version: ctx.version,
  };
  const sibs = (siblings ?? [event]).filter(isPwnEvent);
  return firstSentenceText(pwnExplainerTeaser(ctx, coords, sibs, event)) ?? eventTitleWords(pwnEventTitle(event));
}

/** The page's metadata description, also read on the server. */
export function pwnEventPageDescription(loanId: string, wallet: string, timestamp: number): string {
  return `${WORDS.description(loanId, short(wallet), formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}

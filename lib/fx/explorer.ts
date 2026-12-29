// The words for one f(x) event: its title, and the name and description its
// address gives the page. An event's address opens the position with that event
// chosen (lib/shared/event-landing.ts).

import { formatDateLong } from "@/lib/date";
import { isFxEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, kindTitle, type EventTitle } from "@/lib/shared/event-title";
import { fxT1Caption, fxT1Words } from "@/lib/fx/head-words";
import { fxExplainerTeaser } from "@/lib/fx/explainer-clauses";
import { firstSentenceText } from "@/lib/shared/sentence-words";
import type { FxCoords } from "@/lib/fx/event-provenance";
import { FX_POOLS, isFxPoolKey, type FxPoolKey } from "@/lib/fx/asset-catalog";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (token: string, positionId: string, day: string) =>
    `One transaction from the f(x) ${token} position #${positionId}, on ${day}.`,
};

/** The event's title where the card has no teaser: T1's words (rails-ops
 *  decision 0045). A pool-wide liquidation's "Debt written off" needs the
 *  page's position reads, so the server's words leave it out. Also read on the
 *  server. */
export function fxEventTitle(event: BaseActivityEvent): EventTitle {
  if (!isFxEvent(event)) return kindTitle(event.actionLabel);
  const ctx = event.context.data;
  const to = ctx.eventType === "transfer" && ctx.transferTo ? ctx.transferTo : null;
  return kindTitle(fxT1Caption(fxT1Words(ctx), to ? `to ${to.slice(0, 6)}…${to.slice(-4)}` : undefined));
}

/** The event's heading, the browser title's last words: the Explanation's
 *  first sentence, as the page's h1 states it, else T1's words. Also read on
 *  the server. */
export function fxEventHeading(event: BaseActivityEvent): string {
  if (!isFxEvent(event)) return event.actionLabel;
  const ctx = event.context.data;
  const meta = isFxPoolKey(ctx.pool) ? FX_POOLS[ctx.pool] : undefined;
  const coords: FxCoords = {
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    pool: meta?.address,
    poolLabel: ctx.poolSymbol,
    positionId: ctx.positionId,
  };
  return firstSentenceText(fxExplainerTeaser(ctx, coords)) ?? eventTitleWords(fxEventTitle(event));
}

/** The page's metadata description, also read on the server. */
export function fxEventPageDescription(pool: FxPoolKey, positionId: string, timestamp: number): string {
  return `${WORDS.description(FX_POOLS[pool].tokenSymbol, positionId, formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}

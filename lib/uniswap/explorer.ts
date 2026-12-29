// Uniswap's explorer adapter: the contracts the shared units read. A position
// event as the shared timeline's record, and the event page's title and rows.
// Server-safe: the event page's metadata reads the title.

import type { EventPageSlot, ExplorerAdapter } from "@/lib/shared/explorer-adapter";
import { formatDateLong } from "@/lib/date";
import { explorerUrl } from "@/lib/shared/chains";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import { movedByFlows, movedPart, type MovedAmount } from "@/lib/shared/moved-amount";
import { marketPair } from "@/lib/shared/position-name";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { uniExplorer } from "./deployments";
import { uniEventLabel } from "./event-label";
import type { PoolPosition } from "./position";
import type { UniEvent } from "./position-events";
import { CARD_WORDS, V4_HISTORY, positionNumber, versionLabel } from "./words";

/** An event as the timeline reads it: its place and its kind. The card draws
 *  the event itself. */
export function uniActivity(e: UniEvent, p: PoolPosition): BaseActivityEvent {
  return {
    id: e.id,
    txHash: e.txHash,
    blockNumber: e.block,
    timestamp: e.time,
    wallet: p.holder,
    actionType: e.kind,
    actionLabel: uniEventLabel(e),
    flows: (["base", "quote"] as const)
      .filter((t) => headAmounts(e)[t] > 0)
      .map((t) => ({
        token: p[t].address.toLowerCase(),
        tokenSymbol: p[t].symbol,
        tokenDecimals: p[t].decimals,
        amount: e.raw[t],
        amountFormatted: headAmounts(e)[t],
        direction: e.kind === "increase" ? ("out" as const) : ("in" as const),
      })),
    etherscanUrl: explorerUrl(p.chainId, "tx", e.txHash),
  };
}

/** What an event moved, for the exports: the tokens its head names, then the
 *  fees in what it paid, unread where one reading of the block cannot split them. */
export function uniMoved(e: UniEvent, p: PoolPosition): MovedAmount[] {
  // A collection of fees alone names them as what it paid.
  const fees = e.feesRaw;
  const allFees = e.kind === "collect" && fees?.base === e.raw.base && fees.quote === e.raw.quote;
  const block = e.v4?.blockFees;
  const as = [
    e.kind === "collect" && !allFees ? "of fees, within the amounts it paid" : "of fees",
    ...(block?.carries ? [V4_HISTORY.blockShort(block.events)] : []),
  ].join(", ");
  return [
    ...movedByFlows(uniActivity(e, p).flows),
    ...(block && !block.carries
      ? [{ symbol: "Fees", exact: null, missing: `counted in event ${block.carrier.toLocaleString("en-US")}` }]
      : fees
        ? allFees && !block
          ? []
          : (["base", "quote"] as const).flatMap((t) => movedPart(p[t].symbol, fees[t], p[t].decimals, as))
        : [{ symbol: "Fees", exact: null, missing: "not known" }]),
  ];
}

/** The tokens an event's head names: what it put in or took out of the
 *  liquidity, or what a collection paid. */
export const headAmounts = (e: UniEvent) => e.moved ?? e.paid ?? { base: 0, quote: 0 };

/** The verb and the amounts, as the card's head states them. */
export function uniEventTitle(e: UniEvent, p: PoolPosition): EventTitle {
  const a = headAmounts(e);
  return makeEventTitle(uniActivity(e, p), uniEventLabel(e), [
    { value: a.base, symbol: p.base.symbol, address: p.base.address },
    { value: a.quote, symbol: p.quote.symbol, address: p.quote.address },
  ]);
}

export const uniEventDescription = (p: PoolPosition, time: number): string =>
  `One event of ${versionLabel(p.version, p.protocol)} position ${positionNumber(p.id)} in the ${marketPair(p.base.symbol, p.quote.symbol)} pool, on ${formatDateLong(time)}. See the whole history in the timeline.`;

export interface UniEventPageInput extends EventPageSlot {
  e: UniEvent;
  p: PoolPosition;
}

export const uniswapExplorer: ExplorerAdapter<UniEventPageInput> = {
  eventPage: ({ e, p, event, ...slot }) => {
    const title = uniEventTitle(e, p);
    return {
      heading: eventTitleWords(title),
      title,
      facts: [
        { key: "market", label: "Pool", value: marketPair(p.base.symbol, p.quote.symbol) },
        {
          key: "wallet",
          label: p.burned ? CARD_WORDS.lastHolder : CARD_WORDS.owner,
          value: p.holder,
          mono: true,
          copy: p.burned ? "Copy the last holder's address" : "Copy the owner's address",
          href: `${uniExplorer(p.protocol, p.chainId, p.version).route}/${p.holder.toLowerCase()}`,
        },
      ],
      ...slot,
      blockNumber: event.blockNumber,
      txHash: event.txHash,
      eventId: event.id,
      description: uniEventDescription(p, event.timestamp),
    };
  },
  eventMarkdown: { off: "No Markdown route serves this family's events yet.", standard: "S140" },
};

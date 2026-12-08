// Lido Lend's explorer adapter: the event page's contract (the market and
// the account, then the shared rows), its title and its description.

import type { EventPageSlot, ExplorerAdapter } from "@/lib/shared/explorer-adapter";
import { formatDateLong } from "@/lib/date";
import { isLidoLendEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import { lidoLendMarket, lidoLendMarketHref, WETH_WSTETH_MARKET } from "@/lib/lido-lend/deployment";
import { LIDO_LEND_EVENT_LABEL, lidoLendFirstSentence } from "@/lib/lido-lend/words";
import { lidoLendView } from "@/lib/lido-lend/view";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export interface LidoLendEventPageInput extends EventPageSlot {
  marketId: string;
  account: string;
}

/** The kind and the amounts the event moved. */
export function lidoLendEventTitle(event: BaseActivityEvent): EventTitle {
  if (!isLidoLendEvent(event)) return makeEventTitle(event, event.actionLabel, []);
  const c = event.context.data;
  return makeEventTitle(
    event,
    LIDO_LEND_EVENT_LABEL[c.src],
    event.flows.map((f) => ({ value: f.amountFormatted, symbol: f.tokenSymbol, address: f.token })),
  );
}

/** The browser title's words: the explanation's first sentence (decision 0045). */
export function lidoLendEventPageTitle(event: BaseActivityEvent): string {
  if (!isLidoLendEvent(event)) return eventTitleWords(lidoLendEventTitle(event));
  // One market is deployed; its tokens price every row.
  const view = lidoLendView(event.context.data, WETH_WSTETH_MARKET);
  return lidoLendFirstSentence(view) || eventTitleWords(lidoLendEventTitle(event));
}

export function lidoLendEventPageDescription(account: string, timestamp: number): string {
  return `One event of the Lido Lend position of ${short(account)} on Ethereum, on ${formatDateLong(timestamp)}. See the whole history in the timeline.`;
}

export const lidoLendExplorer: ExplorerAdapter<LidoLendEventPageInput> = {
  eventPage: ({ marketId, account, event, ...slot }) => {
    const m = lidoLendMarket(marketId) ?? WETH_WSTETH_MARKET;
    return {
      heading: eventTitleWords(lidoLendEventTitle(event)),
      title: lidoLendEventTitle(event),
      facts: [
        { key: "market", label: "Market", value: `${m.label} on Ethereum`, href: lidoLendMarketHref(m.id) },
        { key: "account", label: "Account", value: account, mono: true, copy: "Copy the account's address" },
      ],
      ...slot,
      blockNumber: event.blockNumber,
      txHash: event.txHash,
      eventId: event.id,
      description: lidoLendEventPageDescription(account, event.timestamp),
    };
  },
  eventMarkdown: { off: "No Markdown route serves Lido Lend's events yet (standard 3.1).", standard: "S140" },
};

// The words for one Lido Lend event: its title, and the name and description
// its address gives the page. An event's address opens the position with that
// event chosen (lib/shared/event-landing.ts).

import { formatDateLong } from "@/lib/date";
import { isLidoLendEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import { WETH_WSTETH_MARKET } from "@/lib/lido-lend/deployment";
import { LIDO_LEND_EVENT_LABEL, lidoLendFirstSentence } from "@/lib/lido-lend/words";
import { lidoLendView } from "@/lib/lido-lend/view";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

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

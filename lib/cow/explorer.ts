// CoW Protocol's explorer adapter (rails-ops TO-DO-ui-jobs 307): the event
// page's contract for one trade (ui-jobs 988), at
// `/ethereum/cow/<wallet>/event/<block>-<txIndex>-<logIndex>`. The trade's
// place among the wallet's trades is not read yet: the page states no
// "Event n of N" and draws no previous and next arrows (`unplaced`). The coming
// server read `?trade=<id>` answers { id, n, of, older, newer, row }; its place
// fills `CowTradePlace` and the contract then states it.

import type { EventPageContract, ExplorerAdapter } from "@/lib/shared/explorer-adapter";
import { eventTitleWords, type EventTitle } from "@/lib/shared/event-title";
import { formatDateLong } from "@/lib/date";
import { amountNumber, shortAddress, tokenText, type CowTokenLabel } from "@/lib/cow/trade";
import { cowTradeEventPath, cowTradeTimelinePath } from "@/lib/cow/landing";
import { COW_EVENT_PAGE_WORDS as W } from "@/lib/cow/terms";
import type { CowTrade } from "@/lib/cow/types";

/** The trade's place among the wallet's trades, from the server's `?trade=<id>` read (not served yet). */
export interface CowTradePlace {
  /** 1-based, oldest first, as the timeline numbers. */
  n: number;
  of: number;
  /** The neighbouring trades' ids; null at either end. */
  older: string | null;
  newer: string | null;
}

export interface CowEventPageInput {
  wallet: string;
  trade: CowTrade;
  sell: CowTokenLabel;
  buy: CowTokenLabel;
  /** Absent until the server reads it: the page states no place. */
  place?: CowTradePlace;
}

/** The page's title: the two amounts with their tokens, labelled Sold and Bought. Also read on the server. */
export function cowTradeTitle(trade: CowTrade, sell: CowTokenLabel, buy: CowTokenLabel): EventTitle {
  const sold = amountNumber(trade.sellAmount, sell.decimals);
  const bought = amountNumber(trade.buyAmount, buy.decimals);
  if (sold == null || bought == null) return { kind: W.kind, amounts: [] };
  return {
    kind: "",
    amounts: [
      { label: W.sold, value: sold, symbol: tokenText(sell), address: sell.address },
      { label: W.bought, value: bought, symbol: tokenText(buy), address: buy.address },
    ],
  };
}

export function cowTradeHeading(trade: CowTrade, sell: CowTokenLabel, buy: CowTokenLabel): string {
  return eventTitleWords(cowTradeTitle(trade, sell, buy));
}

export function cowTradeDescription(wallet: string, trade: CowTrade, sell: CowTokenLabel, buy: CowTokenLabel): string {
  return W.description(shortAddress(wallet), tokenText(sell), tokenText(buy), formatDateLong(trade.timestamp));
}

export const cowExplorer: ExplorerAdapter<CowEventPageInput> = {
  eventPage: ({ wallet, trade, sell, buy, place }): EventPageContract => ({
    heading: cowTradeHeading(trade, sell, buy),
    title: cowTradeTitle(trade, sell, buy),
    facts: [
      { key: "owner", label: W.owner, value: wallet, mono: true, copy: W.copy_owner, href: `/ethereum/cow/${wallet}` },
      { key: "order", label: W.order, value: trade.orderUid, mono: true, copy: W.copy_order },
    ],
    blockNumber: trade.blockNumber,
    txHash: trade.txHash,
    eventId: trade.id,
    timelineHref: cowTradeTimelinePath(wallet, trade.id),
    description: cowTradeDescription(wallet, trade, sell, buy),
    ...(place
      ? {
          n: place.n,
          total: place.of,
          previousHref: place.older ? cowTradeEventPath(wallet, place.older) : null,
          nextHref: place.newer ? cowTradeEventPath(wallet, place.newer) : null,
        }
      : { n: 0, total: 0, previousHref: null, nextHref: null, unplaced: true as const }),
  }),
  eventMarkdown: "card",
};

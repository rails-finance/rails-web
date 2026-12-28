// CoW Protocol's explorer adapter (rails-ops TO-DO-ui-jobs 307): the event
// page's contract for one trade (ui-jobs 988), at
// `/ethereum/cow/<wallet>/event/<block>-<txIndex>-<logIndex>`. Its place among
// the wallet's trades is the rail route's `?trade=<id>` (lib/cow/event-page.ts):
// "Trade n of m" and the previous and next arrows. Past the server's heavy gate
// n and m are not read and the arrows stay (`unnumbered`); with no place read
// the page states none (`unplaced`).

import type { EventPageContract, ExplorerAdapter } from "@/lib/shared/explorer-adapter";
import { eventTitleWords, type EventTitle } from "@/lib/shared/event-title";
import { formatDateLong } from "@/lib/date";
import { amountNumber, shortAddress, tokenText, type CowTokenLabel } from "@/lib/cow/trade";
import { cowTradeEventPath, cowTradeTimelinePath } from "@/lib/cow/landing";
import { COW_ETHFLOW_WORDS, COW_EVENT_PAGE_WORDS as W } from "@/lib/cow/terms";
import { COW_NATIVE_ETH, cowRouteKind, type CowTrade } from "@/lib/cow/types";

/** The trade's place among the wallet's trades, from the rail route's `?trade=<id>`. */
export interface CowTradePlace {
  /** 1-based, oldest first, as the timeline numbers; null past the server's heavy gate. */
  n: number | null;
  of: number | null;
  /** The neighbouring trades' ids; null at either end. */
  older: string | null;
  newer: string | null;
}

export interface CowEventPageInput {
  wallet: string;
  trade: CowTrade;
  sell: CowTokenLabel;
  buy: CowTokenLabel;
  /** Null or absent where the place read failed: the page states no place. */
  place?: CowTradePlace | null;
}

/** The page's title: the two amounts with their tokens, labelled Sold and Bought. Also read on the server. */
export function cowTradeTitle(trade: CowTrade, sell: CowTokenLabel, buy: CowTokenLabel): EventTitle {
  const sold = amountNumber(trade.sellAmount, sell.decimals);
  const bought = amountNumber(trade.buyAmount, buy.decimals);
  if (sold == null || bought == null) return { kind: W.kind, amounts: [] };
  // An ETH sell's title sells ETH (the head's words); its heading adds that it settled as WETH.
  const eth = cowRouteKind(trade) === "ethflow";
  return {
    kind: "",
    amounts: [
      eth
        ? { label: W.sold, value: sold, symbol: "ETH", address: COW_NATIVE_ETH }
        : { label: W.sold, value: sold, symbol: tokenText(sell), address: sell.address },
      { label: W.bought, value: bought, symbol: tokenText(buy), address: buy.address },
    ],
  };
}

export function cowTradeHeading(trade: CowTrade, sell: CowTokenLabel, buy: CowTokenLabel): string {
  const words = eventTitleWords(cowTradeTitle(trade, sell, buy));
  return cowRouteKind(trade) === "ethflow" && words !== W.kind
    ? `${words}${COW_ETHFLOW_WORDS.settled(tokenText(sell))}`
    : words;
}

export function cowTradeDescription(wallet: string, trade: CowTrade, sell: CowTokenLabel, buy: CowTokenLabel): string {
  const sold = cowRouteKind(trade) === "ethflow" ? "ETH" : tokenText(sell);
  return W.description(shortAddress(wallet), sold, tokenText(buy), formatDateLong(trade.timestamp));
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
    eventWord: W.kind,
    ...(place
      ? {
          n: place.n ?? 0,
          total: place.of ?? 0,
          previousHref: place.older ? cowTradeEventPath(wallet, place.older) : null,
          nextHref: place.newer ? cowTradeEventPath(wallet, place.newer) : null,
          ...(place.n == null || place.of == null ? { unnumbered: true as const } : {}),
        }
      : { n: 0, total: 0, previousHref: null, nextHref: null, unplaced: true as const }),
  }),
  eventMarkdown: "card",
};

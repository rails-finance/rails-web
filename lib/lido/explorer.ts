// Lido's explorer adapter, as Sky Savings' (lib/sky-savings/explorer.ts): the
// event page of one stETH or wstETH transfer on a wallet's history, at
// /ethereum/lido/<wallet>/event/<token>-<block>-<txIndex>-<logIndex>. The stake
// and the wallet, then the shared rows.

import type { EventPageSlot, ExplorerAdapter } from "@/lib/shared/explorer-adapter";
import { formatDateLong } from "@/lib/date";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { weiNumber, type LidoHistoryRow, type LidoTransferKind } from "@/lib/lido/history";
import { lidoTransferBullets, short } from "@/lib/lido/explainer-clauses";
import { STETH, WSTETH } from "@/lib/lido/types";
import { HISTORY, num } from "@/lib/lido/words";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",
  stake: "Stake",
  stake_value: "stETH and wstETH on Ethereum",
  wallet: "Wallet",
  copy_wallet: "Copy the wallet's address",
  sender: "Sender",
  copy_sender: "Copy the sender's address",
  recipient: "Recipient",
  copy_recipient: "Copy the recipient's address",
  description: (wallet: string, day: string) => `One stETH or wstETH transfer of the Lido wallet ${wallet}, on ${day}.`,
};

/** The wallet's Lido page. */
export const lidoWalletHref = (wallet: string) => `/ethereum/lido/${wallet.toLowerCase()}`;

/** A transfer's event page; `fixture` keeps a fixture's name on the link. */
export const lidoEventHref = (wallet: string, eventId: string, fixture?: string | null) =>
  `${lidoWalletHref(wallet)}/event/${encodeURIComponent(eventId)}${fixture ? `?fixture=${encodeURIComponent(fixture)}` : ""}`;

/** Where the event page puts the event among the rows it read: numbered where it read the whole history, its
 *  neighbours and no number where the list is capped, neither where the event is older than the list. */
export type LidoEventPlace = "numbered" | "unnumbered" | "unplaced";

export interface LidoEventPageInput extends EventPageSlot {
  wallet: string;
  row: LidoHistoryRow;
  kind: LidoTransferKind;
  place: LidoEventPlace;
}

/** The event's title: the kind word and the token amount. Also read on the server. */
export function lidoEventTitle(event: BaseActivityEvent, row: LidoHistoryRow, kind: LidoTransferKind): EventTitle {
  const token = row.token === "steth" ? { symbol: "stETH", address: STETH } : { symbol: "wstETH", address: WSTETH };
  return makeEventTitle(event, HISTORY.kind[kind], [{ value: weiNumber(row.amount), ...token }]);
}

/** The browser title's event words: the explanation's first sentence, which the page's h1 states. */
export function lidoEventPageTitle(row: LidoHistoryRow, kind: LidoTransferKind): string {
  return lidoTransferBullets(row, kind, num(weiNumber(row.amount))).first;
}

/** The page's metadata description, also read on the server. */
export function lidoEventPageDescription(wallet: string, timestamp: number): string {
  return `${WORDS.description(short(wallet), formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}

export const lidoExplorer: ExplorerAdapter<LidoEventPageInput> = {
  eventPage: ({ wallet, row, kind, place, event, ...slot }) => {
    const title = lidoEventTitle(event, row, kind);
    return {
      heading: eventTitleWords(title),
      title,
      facts: [
        { key: "stake", label: WORDS.stake, value: WORDS.stake_value },
        {
          key: "wallet",
          label: WORDS.wallet,
          value: wallet,
          mono: true,
          copy: WORDS.copy_wallet,
          href: lidoWalletHref(wallet),
        },
        ...(kind === "received" || kind === "sent"
          ? [
              {
                key: "counterparty",
                label: kind === "sent" ? WORDS.recipient : WORDS.sender,
                value: row.counterparty.toLowerCase(),
                mono: true,
                copy: kind === "sent" ? WORDS.copy_recipient : WORDS.copy_sender,
              },
            ]
          : []),
      ],
      ...slot,
      blockNumber: event.blockNumber,
      txHash: event.txHash,
      eventId: event.id,
      description: lidoEventPageDescription(wallet, event.timestamp),
      ...(place === "unplaced"
        ? { unplaced: true as const }
        : place === "unnumbered"
          ? { unnumbered: true as const }
          : {}),
    };
  },
  eventMarkdown: { off: "No Markdown route serves Lido's transfers yet.", standard: "S140" },
};

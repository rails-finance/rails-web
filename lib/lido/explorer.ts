// The addresses of a wallet's Lido page and of one stETH or wstETH transfer on
// it, /ethereum/lido/<wallet>/event/<token>-<block>-<txIndex>-<logIndex>, and
// the title and description that address gives the page.

import { formatDateLong } from "@/lib/date";
import { weiNumber, type LidoHistoryRow, type LidoTransferKind } from "@/lib/lido/history";
import { lidoTransferBullets, short } from "@/lib/lido/explainer-clauses";
import { num } from "@/lib/lido/words";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",

  description: (wallet: string, day: string) => `One stETH or wstETH transfer of the Lido wallet ${wallet}, on ${day}.`,
};

/** The wallet's Lido page. */
export const lidoWalletHref = (wallet: string) => `/ethereum/lido/${wallet.toLowerCase()}`;

/** A transfer's event page; `fixture` keeps a fixture's name on the link. */
export const lidoEventHref = (wallet: string, eventId: string, fixture?: string | null) =>
  `${lidoWalletHref(wallet)}/event/${encodeURIComponent(eventId)}${fixture ? `?fixture=${encodeURIComponent(fixture)}` : ""}`;

/** The browser title's event words: the explanation's first sentence, which the page's h1 states. */
export function lidoEventPageTitle(row: LidoHistoryRow, kind: LidoTransferKind): string {
  return lidoTransferBullets(row, kind, num(weiNumber(row.amount))).first;
}

/** The page's metadata description, also read on the server. */
export function lidoEventPageDescription(wallet: string, timestamp: number): string {
  return `${WORDS.description(short(wallet), formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}

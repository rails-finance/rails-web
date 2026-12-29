// A Pendle router event as the shared timeline's record, its title, and the
// description its address gives the page. Server-safe: the event route's
// metadata reads the title.

import { formatDateLong } from "@/lib/date";
import { explorerUrl } from "@/lib/shared/chains";
import { makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import { movedSigned, type MovedAmount } from "@/lib/shared/moved-amount";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventId, eventLabel } from "./event-label";
import { PENDLE_CHAIN_ID, legToken, shortAddress, symbolOf, units } from "./format";
import type { PendleMarketTokens, PendleTimelineRow, PendleTokenMeta } from "./types";

/** A router event as the timeline reads it: its place and its kind. The card
 *  draws the row itself. */
export function pendleActivity(row: PendleTimelineRow, wallet: string): BaseActivityEvent {
  return {
    id: eventId(row),
    txHash: row.txHash,
    blockNumber: row.block,
    timestamp: row.timestamp,
    wallet,
    actionType: row.kind,
    actionLabel: eventLabel(row),
    flows: [],
    etherscanUrl: explorerUrl(PENDLE_CHAIN_ID, "tx", row.txHash),
  };
}

/** What a router event moved, for the exports: every leg on the wallet's side. */
export const pendleMoved = (
  row: PendleTimelineRow,
  tokens: PendleMarketTokens,
  meta: Record<string, PendleTokenMeta>,
): MovedAmount[] => [
  ...row.legs.flatMap((l) => {
    const tok = legToken(l.leg, l.token, tokens, meta);
    return movedSigned(tok ? symbolOf(tok) : l.leg.toUpperCase(), l.amount, tok?.decimals);
  }),
  ...(row.partial ? [{ symbol: "Another leg", exact: null, missing: "not recorded" }] : []),
];

/** The rows as the timeline takes them, oldest first as the server sends them:
 *  their ids do not order two events of one block, so the order given does. */
export const pendleActivities = (rows: readonly PendleTimelineRow[], wallet: string): BaseActivityEvent[] =>
  rows.map((row) => pendleActivity(row, wallet));

/** The verb and the first two amounts, as the card's head states them. */
export function pendleEventTitle(
  row: PendleTimelineRow,
  tokens: PendleMarketTokens,
  meta: Record<string, PendleTokenMeta>,
  wallet: string,
): EventTitle {
  const amounts = row.legs
    .filter((l) => l.amount !== "0")
    .slice(0, 2)
    .map((l) => {
      const tok = legToken(l.leg, l.token, tokens, meta);
      const value = tok && units(l.amount.replace(/^-/, ""), tok.decimals);
      return tok && value != null ? { value, symbol: symbolOf(tok), address: tok.address } : null;
    });
  return makeEventTitle(pendleActivity(row, wallet), eventLabel(row), amounts);
}

export const pendleEventDescription = (wallet: string, market: string, timestamp: number): string =>
  `One Pendle router event of ${shortAddress(wallet)} in the ${market} market, on ${formatDateLong(timestamp)}. See the whole history in the timeline.`;

// Balancer V3's explorer adapter: the contracts the shared units read. An event
// of a wallet in a pool as the shared timeline's record, and the event page's
// title and rows. Server-safe: the event page's metadata reads the title.

import type { EventPageSlot, ExplorerAdapter } from "@/lib/shared/explorer-adapter";
import { formatDateLong } from "@/lib/date";
import { explorerUrl, type ChainId } from "@/lib/shared/chains";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { balChain } from "./chains";
import { BAL_KIND_LABEL } from "./event-label";
import { units, type BalPosition } from "./position";
import type { BalEvent } from "./position-events";
import type { BalPositionRead } from "./types";
import { EVENT_WORDS } from "./words";
import { movedAmount, type MovedAmount } from "@/lib/shared/moved-amount";
import { short } from "../uniswap/words";

/** The pool's ticker for its shares. */
export const BPT = "BPT";

/** What an event brings into the wallet: BPT out is the pool's or another's. */
export const bringsIn = (e: Pick<BalEvent, "kind">): boolean =>
  e.kind === "add" || e.kind === "received" || e.kind === "unstaked" || e.kind === "minted";

/** An event as the timeline reads it: its place and its kind. The card draws
 *  the event itself. */
export function balActivity(e: BalEvent, p: BalPosition): BaseActivityEvent {
  return {
    id: e.id,
    txHash: e.txHash,
    blockNumber: e.block,
    timestamp: e.time,
    wallet: p.wallet,
    actionType: e.kind,
    actionLabel: BAL_KIND_LABEL[e.kind],
    flows:
      e.sharesRaw == null
        ? []
        : [
            {
              token: p.pool.toLowerCase(),
              tokenSymbol: BPT,
              tokenDecimals: 18,
              amount: e.sharesRaw,
              amountFormatted: units(e.sharesRaw, 18),
              direction: bringsIn(e) ? ("in" as const) : ("out" as const),
            },
          ],
    etherscanUrl: explorerUrl(p.chainId as ChainId, "tx", e.txHash),
  };
}

/** Whether an event adds to the position; null where it only changes where its
 *  BPT is held, the wallet or a gauge. */
export const balAdds = (e: Pick<BalEvent, "kind">): boolean | null =>
  e.kind === "self" || e.kind === "staked" || e.kind === "unstaked" ? null : bringsIn(e);

/** The BPT and the tokens an event moved, exact, for the page's exports. */
export function balMoved(e: BalEvent, r: BalPositionRead): MovedAmount[] {
  const into = bringsIn(e);
  const sign = e.kind === "self" ? {} : { sign: into ? ("+" as const) : ("-" as const) };
  const bpt = movedAmount(BPT, e.sharesRaw, 18, sign);
  // The tokens go the other way: an add puts them in and a remove takes them out.
  const flow = e.amounts && r.flows.find((f) => f.txHash === e.txHash && e.id === `${f.txHash}-l${f.orderInTx}`);
  return [
    e.sharesWhy ? { ...bpt, missing: EVENT_WORDS.noSharesShort[e.sharesWhy] } : bpt,
    ...(flow
      ? r.tokens.flatMap((t, i) =>
          BigInt(flow.amountsRaw[i]) === BigInt(0)
            ? []
            : [movedAmount(t.symbol, flow.amountsRaw[i], t.decimals, { sign: into ? "-" : "+" })],
        )
      : []),
  ];
}

/** The verb and the BPT it moved, or the first of its tokens where the BPT is
 *  not known, as the card's head states them. */
export function balEventTitle(e: BalEvent, p: BalPosition): EventTitle {
  const first = e.amounts?.findIndex((a) => a > 0) ?? -1;
  return makeEventTitle(
    balActivity(e, p),
    BAL_KIND_LABEL[e.kind],
    e.sharesRaw != null
      ? [{ value: units(e.sharesRaw, 18), symbol: BPT, address: p.pool }]
      : first >= 0
        ? [{ value: e.amounts![first], symbol: p.tokens[first].symbol, address: p.tokens[first].address }]
        : [],
  );
}

export const balEventDescription = (p: BalPosition, time: number): string =>
  `One event of ${short(p.wallet)} in Balancer V3's ${p.symbol} pool, on ${formatDateLong(time)}. See the whole history in the timeline.`;

export interface BalEventPageInput extends EventPageSlot {
  e: BalEvent;
  p: BalPosition;
}

export const balancerExplorer: ExplorerAdapter<BalEventPageInput> = {
  eventPage: ({ e, p, event, ...slot }) => {
    const title = balEventTitle(e, p);
    return {
      heading: eventTitleWords(title),
      title,
      facts: [
        { key: "market", label: "Pool", value: p.symbol },
        {
          key: "wallet",
          label: "Wallet",
          value: p.wallet,
          mono: true,
          copy: "Copy the wallet's address",
          href: `${balChain(p.chainId).home}/${p.wallet.toLowerCase()}`,
        },
      ],
      ...slot,
      blockNumber: event.blockNumber,
      txHash: event.txHash,
      eventId: event.id,
      description: balEventDescription(p, event.timestamp),
    };
  },
  eventMarkdown: { off: "No Markdown route serves this family's events yet.", standard: "S140" },
};

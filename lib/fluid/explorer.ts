// Fluid's explorer adapter (rails-ops TO-DO-ui-jobs 307): the contracts the
// shared units read. For now the event page's (ui-jobs 236): the vault, the
// position and its owner, then the shared rows.

import type { EventPageSlot, ExplorerAdapter } from "@/lib/shared/explorer-adapter";
import { listingHrefForWallet } from "@/lib/shared/protocols";
import { formatDateLong } from "@/lib/date";
import { isFluidEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { eventTitleWords, makeEventTitle, type EventTitle } from "@/lib/shared/event-title";
import { fluidLegAddress } from "@/lib/fluid/asset-catalog";
import { settledImpact } from "@/lib/fluid/liquidation-impact";

const WORDS = {
  timeline_link: "See the whole history in the timeline.",
  vault: "Vault",
  position: "Position",
  copy_position: "Copy the position's NFT id",
  owner: "Owner",
  description: (pair: string | null, nftId: string, day: string) =>
    `One transaction from the Fluid ${pair ? `${pair} ` : ""}vault position #${nftId}, on ${day}.`,
};

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export interface FluidEventPageInput extends EventPageSlot {
  nftId: string;
  /** The vault's pair as the position card names it; null, with `vault`,
   *  until the position's row is read. */
  pair: string | null;
  /** The vault contract. */
  vault: string | null;
  /** Null where the read has no owner. */
  owner: string | null;
}

/** The event's title: T1's word and the amounts its head states (a
 *  liquidation's seized collateral and cleared debt, else the collateral and
 *  debt moved; an ownership move, and a row with a
 *  token whose decimals were not read, state none). Also read on the server. */
export function fluidEventTitle(event: BaseActivityEvent): EventTitle {
  if (!isFluidEvent(event)) return makeEventTitle(event, event.actionLabel, []);
  if (event.decimalsUnread?.length) return makeEventTitle(event, event.actionLabel, []);
  const ctx = event.context.data;
  const supply = ctx.supplySymbol ?? "DEX shares";
  const borrow = ctx.borrowSymbol ?? "DEX shares";
  if (ctx.eventType === "liquidated" || ctx.eventType === "absorbed") {
    const seized = settledImpact(ctx.liqSupplyBefore ?? "0", ctx.liqSupplyAfter ?? "0")?.value ?? NaN;
    const cleared = settledImpact(ctx.liqBorrowBefore ?? "0", ctx.liqBorrowAfter ?? "0")?.value ?? NaN;
    return makeEventTitle(event, event.actionLabel, [
      seized > 0 ? { value: seized, symbol: supply, address: fluidLegAddress(supply), label: "Seized" } : null,
      cleared > 0 ? { value: cleared, symbol: borrow, address: fluidLegAddress(borrow), label: "Cleared" } : null,
    ]);
  }
  if (ctx.eventType === "mint" || ctx.eventType === "transfer") return makeEventTitle(event, event.actionLabel, []);
  return makeEventTitle(event, event.actionLabel, [
    { value: Number(ctx.colDelta ?? "0") || 0, symbol: supply, address: fluidLegAddress(supply) },
    { value: Number(ctx.debtDelta ?? "0") || 0, symbol: borrow, address: fluidLegAddress(borrow) },
  ]);
}

/** The event's heading: the title in words. Also read on the server. */
export function fluidEventHeading(event: BaseActivityEvent): string {
  return eventTitleWords(fluidEventTitle(event));
}

/** The page's metadata description, also read on the server. */
export function fluidEventPageDescription(pair: string | null, nftId: string, timestamp: number): string {
  return `${WORDS.description(pair, nftId, formatDateLong(timestamp))} ${WORDS.timeline_link}`;
}

export const fluidExplorer: ExplorerAdapter<FluidEventPageInput> = {
  eventPage: ({ nftId, pair, vault, owner, event, ...slot }) => ({
    heading: fluidEventHeading(event),
    title: fluidEventTitle(event),
    facts: [
      ...(pair && vault ? [{ key: "vault", label: WORDS.vault, value: pair, full: vault }] : []),
      {
        key: "position",
        label: WORDS.position,
        value: `#${nftId}`,
        full: nftId,
        mono: true,
        copy: WORDS.copy_position,
      },
      ...(owner
        ? [
            {
              key: "owner",
              label: WORDS.owner,
              value: short(owner),
              full: owner,
              mono: true,
              href: listingHrefForWallet("fluid", owner) ?? undefined,
            },
          ]
        : []),
    ],
    ...slot,
    blockNumber: event.blockNumber,
    txHash: event.txHash,
    eventId: event.id,
    description: fluidEventPageDescription(pair, nftId, event.timestamp),
  }),
  eventMarkdown: { off: "No Markdown route serves this family's events yet.", standard: "S140" },
};

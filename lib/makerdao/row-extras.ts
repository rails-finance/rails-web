// What a Maker vault's page holds about one row (lib/makerdao/vault-history.tsx),
// as the prose generator's extras. Its card and the page's copy both read it.

import type { MakerIlkAt, MakerTxContext } from "@/lib/makerdao/chain-history-types";
import type { MakerRowExtras } from "@/lib/makerdao/event-figures";
import { makerOwnerAt, openedForSigner, type MakerEvent, type MakerVaultHistory } from "@/lib/makerdao/vault-history";
import type { MakerDAOContext } from "@/lib/shared/types/event-shape";

/** The row's transaction: its own hash, else the one in the middle segment of its id. */
export function makerRowTx(eventId: string | undefined, txHash: string | undefined): string | undefined {
  const idTx = eventId?.split(":")[1];
  return (txHash || (idTx && /^0x[0-9a-fA-F]{64}$/.test(idTx) ? idTx : undefined))?.toLowerCase();
}

export function makerRowExtras(
  ctx: MakerDAOContext,
  eventId: string | undefined,
  tx: string | undefined,
  history: MakerVaultHistory,
  /** The row's block and transaction, where they were read for it alone. */
  own: { ilkAt: MakerIlkAt | null; txContext?: MakerTxContext },
): MakerRowExtras {
  const auction = ctx.eventType === "grab" && tx ? history.auctions.get(tx) : undefined;
  let leftoverTakenAt: number | undefined;
  if (auction?.kind === "clipper") {
    for (const link of history.leftover.values()) {
      if (link.role === "out" && link.auction.txHash.toLowerCase() === tx) leftoverTakenAt = link.at;
    }
  }
  const txRows = tx ? history.txRows.get(tx) : undefined;
  const self = eventId ? txRows?.find((r) => r.id === eventId) : undefined;
  return {
    ilkAt: own.ilkAt,
    txRows,
    txContext: tx ? (history.txContext.get(tx) ?? own.txContext) : undefined,
    ownership: eventId ? history.ownership.get(eventId) : undefined,
    ownershipAll: history.ownership,
    matStep: eventId ? history.matSteps.get(eventId) : undefined,
    createdForSigner: self ? openedForSigner(self as MakerEvent, history.txRows) : false,
    ownerAt: self ? makerOwnerAt(history, self.timestamp) : history.owner,
    eventId,
    split: eventId ? history.debtSplit.get(eventId) : undefined,
    previousAt: eventId ? history.previousAt.get(eventId) : undefined,
    leftover: eventId ? history.leftover.get(eventId) : undefined,
    auction,
    leftoverTakenAt,
  };
}

// The newest events of a Maker vault in its page's sentences, for the page's
// copy (lib/makerdao/position-to-markdown.ts; ui-jobs 1244), from what the
// page and the cards opened on it have read.

import type { MakerIlkAt, MakerTxContext } from "@/lib/makerdao/chain-history-types";
import { makerEventProse, makerExplanationRuns } from "@/lib/makerdao/event-prose";
import { makerT1Caption } from "@/lib/makerdao/head-words";
import { ownerChipText } from "@/lib/makerdao/ownership-prose";
import { makerRowExtras, makerRowTx } from "@/lib/makerdao/row-extras";
import { openedForSigner, type MakerVaultHistory } from "@/lib/makerdao/vault-history";
import type { TellEvent } from "@/lib/shared/export-page";
import { externalActor } from "@/lib/shared/external-actor";
import { shortAddr } from "@/lib/shared/format-event";
import { isMakerDAOEvent } from "@/lib/shared/types/event-shape";

export interface MakerHeld {
  history: MakerVaultHistory;
  /** The reads an opened card makes for itself, where one has. */
  ilkAt: (ilk: string, block: number) => MakerIlkAt | undefined;
  txContext: (tx: string) => MakerTxContext | undefined;
}

export const tellMakerEvent =
  ({ history, ilkAt, txContext }: MakerHeld): TellEvent =>
  (e) => {
    if (!isMakerDAOEvent(e)) return null;
    const ctx = e.context.data;
    const tx = makerRowTx(e.id, e.txHash);
    const extras = makerRowExtras(ctx, e.id, tx, history, {
      ilkAt: history.ilkAt.get(e.blockNumber) ?? ilkAt(ctx.ilk, e.blockNumber) ?? null,
      txContext: tx ? txContext(tx) : undefined,
    });
    const give = ctx.eventType === "give";
    const to = give ? (ctx.giveDstOwner ?? ctx.giveDst) : undefined;
    const owner = extras.ownership && ownerChipText(extras.ownership.after, extras.txContext);
    const by = openedForSigner(e, history.txRows)
      ? null
      : externalActor({ txFrom: ctx.txFrom, poolCaller: ctx.txTo }, ctx.ownerAt ?? e.wallet);
    const owes = ctx.eventType === "frob" && Number(ctx.debtAfter) > 0;
    return {
      title:
        makerT1Caption(ctx, to ? { address: owner?.address || to, name: owner?.name } : undefined) +
        (by ? ` · by ${shortAddr(by)}` : ""),
      sentences: makerExplanationRuns(makerEventProse({ ctx, extras })).flatMap((run) =>
        run.sentences.map((s) => s.text),
      ),
      // The fall to the minimum needs the ilk at the block; a liquidation, its
      // auction; an opening or a transfer, its transaction.
      notLoaded:
        (owes && !extras.ilkAt) ||
        (ctx.eventType === "grab" && !extras.auction) ||
        ((give || !!ctx.isOpen) && !extras.txContext),
    };
  };

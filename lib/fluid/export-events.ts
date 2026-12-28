// The newest events of a Fluid position in its page's sentences, for the
// page's copy (lib/fluid/position-to-markdown.ts; ui-jobs 1244).

import { pairLabel } from "@/lib/fluid/asset-catalog";
import { fluidEventSlots, transferRoundTrip, type FluidEvent } from "@/lib/fluid/explainer-clauses";
import { fluidT1Caption } from "@/lib/fluid/head-words";
import { eventClauses } from "@/lib/shared/explainer-prose";
import type { TellEvent } from "@/lib/shared/export-page";
import { externalActor } from "@/lib/shared/external-actor";
import { shortAddr } from "@/lib/shared/format-event";
import { clauseWords } from "@/lib/shared/sentence-words";
import { isFluidEvent } from "@/lib/shared/types/event-shape";

/** `siblings`: each transaction's events, by its hash; `mintOf`: the mint an
 *  opening's row carries, by the row's id. */
export const tellFluidEvent =
  (siblings: ReadonlyMap<string, FluidEvent[]>, mintOf: ReadonlyMap<string, FluidEvent>): TellEvent =>
  (e, notes) => {
    if (!isFluidEvent(e)) return null;
    const ctx = e.context.data;
    const openedBy = mintOf.get(e.id);
    const beside = siblings.get(e.txHash) ?? [e];
    const owner = ctx.ownerAt ?? e.wallet;
    const coords = {
      txHash: e.txHash,
      blockNumber: e.blockNumber,
      vault: ctx.vault,
      pairLabel: pairLabel(ctx.supplySymbol, ctx.borrowSymbol),
      nftId: ctx.nftId,
      owner,
    };
    const word = fluidT1Caption(ctx, e.actionLabel, {
      opened: openedBy != null,
      roundTrip: transferRoundTrip(beside, e) != null,
    });
    // Its sentences say another account sent it, and do not name it.
    const by = externalActor({ txFrom: ctx.txFrom, poolCaller: ctx.initiator }, owner);
    return {
      title: `${word}${by ? ` · by ${shortAddr(by)}` : ""}`,
      sentences: clauseWords(eventClauses(fluidEventSlots(ctx, coords, beside, e, { openedBy })), notes),
    };
  };

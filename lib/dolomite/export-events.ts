// The newest events of a Dolomite account in its page's sentences, for the
// page's copy (lib/dolomite/position-to-markdown.ts; ui-jobs 1244).

import { dolomiteActedBy, dolomiteRowCaption } from "@/components/protocol/dolomite/dolomite-event-header";
import { dolomiteEventSlots, type DolomiteEvent } from "@/lib/dolomite/explainer-clauses";
import { DOLOMITE_HEAD_WORDS as W } from "@/lib/dolomite/head-words";
import { eventClauses } from "@/lib/shared/explainer-prose";
import type { TellEvent } from "@/lib/shared/export-page";
import { shortAddr } from "@/lib/shared/format-event";
import { clauseWords } from "@/lib/shared/sentence-words";
import { isDolomiteEvent } from "@/lib/shared/types/event-shape";

/** `siblings`: each transaction's rows, by its hash. */
export const tellDolomiteEvent =
  (siblings: ReadonlyMap<string, DolomiteEvent[]>): TellEvent =>
  (e, notes) => {
    if (!isDolomiteEvent(e)) return null;
    const ctx = e.context.data;
    const coords = { txHash: e.txHash, blockNumber: e.blockNumber, owner: e.wallet, marketId: ctx.marketId };
    const sentences = clauseWords(
      eventClauses(dolomiteEventSlots(ctx, coords, siblings.get(e.txHash) ?? [e], e)),
      notes,
    );
    if (!sentences) return null;
    // Its explanation says another address made the move, and not which.
    const by = dolomiteActedBy(ctx, e.wallet);
    return { title: `${dolomiteRowCaption(e)}${by ? ` ${W.sep} ${W.by} ${shortAddr(by)}` : ""}`, sentences };
  };

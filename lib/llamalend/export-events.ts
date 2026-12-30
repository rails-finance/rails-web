// The newest events of a LlamaLend position in its page's sentences, for the
// page's copy (lib/llamalend/position-to-markdown.ts; ui-jobs 1244).

import type { LlamalendBlockPlace, LlamalendLoanMark, LlamalendNextRow } from "@/lib/llamalend/event-figures";
import { llamalendClauses, llamalendExplainerTeaser, nextRowToRead } from "@/lib/llamalend/explainer-clauses";
import { LLAMALEND_HEAD_WORDS as W, llamalendT1Caption, llamalendT1Words } from "@/lib/llamalend/head-words";
import { heldLlamalendEventState, isLlamalendEventStateHeld } from "@/lib/llamalend/use-event-state";
import { splitLead } from "@/lib/shared/explainer-prose";
import type { TellEvent } from "@/lib/shared/export-page";
import { shortAddr } from "@/lib/shared/format-event";
import { clauseWords, sentenceWords } from "@/lib/shared/sentence-words";
import { isLlamalendEvent } from "@/lib/shared/types/event-shape";

export interface LlamalendTold {
  /** Which row opens or closes each loan; null where the history is not whole. */
  loanMarks: ReadonlyMap<string, LlamalendLoanMark> | null;
  /** Each loan's next row. */
  next: ReadonlyMap<string, LlamalendNextRow | null>;
  /** The events that share a block with another of the position's. */
  places: ReadonlyMap<string, LlamalendBlockPlace>;
  /** The market's liquidation discount now, from the page's live read. */
  marketDiscount: number | null;
}

export const tellLlamalendEvent =
  ({ loanMarks, next: nextOf, places, marketDiscount }: LlamalendTold): TellEvent =>
  (e, notes) => {
    if (!isLlamalendEvent(e)) return null;
    const ctx = e.context.data;
    const loanMark = loanMarks?.get(e.id) ?? null;
    const next = nextOf.get(e.id) ?? null;
    const place = places.get(e.id) ?? null;
    const coords = { txHash: e.txHash, blockNumber: e.blockNumber, controller: ctx.controller, user: e.wallet };
    const state = heldLlamalendEventState(ctx, e.blockNumber, e.wallet);
    const after = nextRowToRead({ ctx, state, next, place });
    const nextState = after ? heldLlamalendEventState(after.ctx, after.blockNumber, e.wallet) : null;
    // The card's first sentence never waits for its read; the rest is worded from it.
    const first = sentenceWords(llamalendExplainerTeaser(ctx, coords, loanMark), notes);
    const rest = clauseWords(
      splitLead(llamalendClauses({ ctx, coords, state, loanMark, marketDiscount, next, nextState, place })).rest,
      notes,
    );
    const liquidated = ctx.eventType === "liquidation" && !ctx.selfLiquidation && ctx.role !== "self";
    const by = liquidated && ctx.role !== "liquidator" ? ctx.liquidator : null;
    return {
      title: `${llamalendT1Caption(llamalendT1Words(ctx, loanMark))}${by ? ` ${W.sep} by ${shortAddr(by)}` : ""}`,
      sentences: first == null || rest == null ? null : [first, ...rest],
      // Its card reads the position before and after it on opening.
      notLoaded: !isLlamalendEventStateHeld(ctx, e.blockNumber, e.wallet) || (after != null && nextState == null),
    };
  };

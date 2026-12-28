// The newest events of a PWN loan in its page's sentences, for the page's copy
// (lib/pwn/position-to-markdown.ts; ui-jobs 1244).

import { pwnEventSlots, type PwnEvent } from "@/lib/pwn/explainer-clauses";
import { pwnExtendedTo, pwnT1Caption, pwnT1Words } from "@/lib/pwn/head-words";
import { eventClauses } from "@/lib/shared/explainer-prose";
import type { TellEvent } from "@/lib/shared/export-page";
import { clauseWords } from "@/lib/shared/sentence-words";
import { isPwnEvent } from "@/lib/shared/types/event-shape";

/** `siblings`: each transaction's events, by its hash. */
export const tellPwnEvent =
  (siblings: ReadonlyMap<string, PwnEvent[]>): TellEvent =>
  (e, notes) => {
    if (!isPwnEvent(e)) return null;
    const ctx = e.context.data;
    const coords = { txHash: e.txHash, blockNumber: e.blockNumber, loanId: ctx.loanId, version: ctx.version };
    return {
      title: pwnT1Caption(pwnT1Words(ctx), pwnExtendedTo(ctx)),
      sentences: clauseWords(eventClauses(pwnEventSlots(ctx, coords, siblings.get(e.txHash) ?? [e], e)), notes),
      // How reused collateral came back is a read of its own.
      notLoaded: "collateralReturn" in ctx && ctx.collateralReturn === undefined,
    };
  };

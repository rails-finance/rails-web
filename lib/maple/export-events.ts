// The newest events of a Maple lender in its page's sentences, for the page's
// copy (lib/maple/position-to-markdown.ts; ui-jobs 1244).

import { mapleT1Caption, MAPLE_T1 } from "@/lib/maple/event-label";
import { mapleActedBy, mapleEventSlots } from "@/lib/maple/explainer-clauses";
import { eventClauses } from "@/lib/shared/explainer-prose";
import type { TellEvent } from "@/lib/shared/export-page";
import { shortAddr } from "@/lib/shared/format-event";
import { clauseWords } from "@/lib/shared/sentence-words";
import { isMapleEvent } from "@/lib/shared/types/event-shape";

export const tellMapleEvent: TellEvent = (e, notes) => {
  if (!isMapleEvent(e)) return null;
  const ctx = e.context.data;
  const coords = { txHash: e.txHash, blockNumber: e.blockNumber, pool: ctx.pool, account: e.wallet };
  // Its explanation says another address made the move, and not which.
  const by = mapleActedBy(ctx, e.wallet);
  return {
    title: `${mapleT1Caption(ctx)}${by ? ` ${MAPLE_T1.sep} by ${shortAddr(by)}` : ""}`,
    sentences: clauseWords(eventClauses(mapleEventSlots(ctx, coords)), notes),
  };
};

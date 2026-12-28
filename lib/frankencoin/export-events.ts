// The newest events of a Frankencoin position in its page's sentences, for the
// page's copy (lib/frankencoin/position-to-markdown.ts; ui-jobs 1244), from
// what the page and the cards opened on it have read.

import { frankencoinEventProse, frankencoinExplanationRuns } from "@/lib/frankencoin/event-prose";
import { frankencoinT1Caption } from "@/lib/frankencoin/head-words";
import type { FrankencoinPageFacts } from "@/lib/frankencoin/page-facts";
import {
  frankencoinEventSplit,
  type FrankencoinEventRead,
  type FrankencoinEventReadState,
} from "@/lib/frankencoin/use-event-read";
import type { TellEvent } from "@/lib/shared/export-page";
import type { FrankencoinContext } from "@/lib/shared/types/event-shape";
import { isFrankencoinEvent } from "@/lib/shared/types/event-shape";

/** The explanation's runs, as the card and the copy both word an event. */
export const frankencoinSaid = (at: {
  ctx: FrankencoinContext;
  read: FrankencoinEventRead | null;
  facts: FrankencoinPageFacts | null;
  timestamp?: number;
  txHash?: string;
  eventId?: string;
  blockNumber?: number;
}) => {
  const prose = frankencoinEventProse({ ...at, split: frankencoinEventSplit(at.ctx, at.read) });
  return { prose, runs: frankencoinExplanationRuns(prose) };
};

export interface FrankencoinHeldReads {
  facts: FrankencoinPageFacts;
  readOf: (ctx: FrankencoinContext, txHash?: string, eventId?: string) => FrankencoinEventReadState;
}

export const tellFrankencoinEvent =
  ({ facts, readOf }: FrankencoinHeldReads): TellEvent =>
  (e) => {
    if (!isFrankencoinEvent(e)) return null;
    const ctx = e.context.data;
    const { read, pending } = readOf(ctx, e.txHash, e.id);
    const forcedTx = (facts.txKinds[e.txHash] ?? []).includes("forced_sale");
    return {
      title: frankencoinT1Caption(ctx, { forcedTx }),
      sentences: frankencoinSaid({
        ...{ ctx, read, facts, timestamp: e.timestamp, txHash: e.txHash, eventId: e.id, blockNumber: e.blockNumber },
      }).runs.flatMap((run) => run.sentences.map((s) => s.text)),
      // A new owner's sentences take nothing from its read.
      notLoaded:
        (pending && ctx.eventType !== "ownership_transferred") || (ctx.eventType === "open" && !!facts.openingPending),
    };
  };

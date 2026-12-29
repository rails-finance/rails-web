// The newest events of an Ethereum Morpho position in its page's sentences,
// for the page's copy (lib/morpho/position-to-markdown.ts; ui-jobs 1244),
// from the rows and the market reads the page holds.

import type { UnseenDebt } from "@/components/shared/unlisted-debt-context";
import { morphoAdapterRule } from "@/lib/morpho/adapters";
import { morphoEventProse, morphoExplanationRuns } from "@/lib/morpho/event-prose";
import { morphoT1Kind } from "@/lib/morpho/head-words";
import { withHeldDebt } from "@/lib/morpho/held-debt";
import type { MorphoNeighbours } from "@/lib/morpho/timeline-neighbours";
import type { MorphoAtBlock } from "@/lib/morpho/use-market-at-block";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import type { PreviousEventOf } from "@/lib/shared/event-order";
import type { TellEvent } from "@/lib/shared/export-page";
import { externalActor } from "@/lib/shared/external-actor";
import { shortAddr } from "@/lib/shared/format-event";
import { isMorphoEvent } from "@/lib/shared/types/event-shape";

export interface MorphoHeld {
  /** The read of the market around a block, where the page has made it. */
  marketAt: (block: number) => MorphoAtBlock | undefined;
  neighbours: ReadonlyMap<string, MorphoNeighbours>;
  /** Null where the page does not know the events' numbers. */
  previousOf: PreviousEventOf | null;
  /** The debt the live read finds that the events do not show. */
  unlisted: UnseenDebt | null;
}

export const tellMorphoEvent =
  ({ marketAt, neighbours, previousOf, unlisted }: MorphoHeld): TellEvent =>
  (e) => {
    if (!isMorphoEvent(e)) return null;
    const { ctx } = withHeldDebt(e.id, e.context.data, previousOf);
    const { eventType, txFrom, caller } = ctx;
    const near = neighbours.get(e.id);
    const read = marketAt(e.blockNumber);
    const before = eventType === "borrow" || eventType === "repay" ? near?.prevBlock : undefined;
    const prevEventRead = before == null ? undefined : marketAt(before);
    const prose = morphoEventProse({
      ctx,
      unlisted,
      // One not in hand is worded as one that failed, from the row alone.
      read: read ?? { status: "miss" },
      prevEventRead,
      earlierInTx: near?.earlierInTx,
      blockNumber: e.blockNumber,
      chainId: MAINNET_CHAIN_ID,
    });
    const by = externalActor(
      { txFrom, poolCaller: caller, action: eventType },
      e.wallet,
      morphoAdapterRule(MAINNET_CHAIN_ID),
    );
    // Sentences on the liquidation line and the rate need the market's read.
    const reads = eventType === "liquidation" || Number(ctx.debtAfter ?? ctx.borrowedAfter) > 0;
    return {
      title: `${morphoT1Kind(eventType)}${by ? ` · by ${shortAddr(by)}` : ""}`,
      sentences: morphoExplanationRuns(prose).flatMap((run) => run.sentences.map((s) => s.text)),
      notLoaded: reads && (!read || (before != null && !prevEventRead)),
    };
  };

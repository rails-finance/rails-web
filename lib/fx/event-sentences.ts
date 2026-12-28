// An f(x) event's sentences, from the inputs its card takes: the row and the
// position read at its block. The card draws them (fx-event-explainer.tsx) and
// the exports word them (ui-jobs 1244).

import type { FxCoords } from "@/lib/fx/event-provenance";
import { FX_POOLS, isFxPoolKey } from "@/lib/fx/asset-catalog";
import { fxEventSlots } from "@/lib/fx/explainer-clauses";
import { fxBeforeAfter, type FxEventState } from "@/lib/fx/use-event-state";
import { eventClauses, type ClauseInput } from "@/lib/shared/explainer-prose";
import type { FxContext } from "@/lib/shared/types/event-shape";

export interface FxSentenceRow {
  ctx: FxContext;
  txHash?: string;
  blockNumber?: number;
  /** Rebalance rows of this position sharing the block. */
  blockPeers?: number;
}

/** `settled`: the row's read has answered, a miss as null. */
export function fxEventClauses(
  { ctx, txHash, blockNumber, blockPeers }: FxSentenceRow,
  { value, settled }: { value: Pick<FxEventState, "reads" | "fees" | "expenseRatio"> | null; settled: boolean },
): ClauseInput[] {
  const meta = isFxPoolKey(ctx.pool) ? FX_POOLS[ctx.pool] : undefined;
  const coords: FxCoords = {
    txHash,
    blockNumber,
    pool: meta?.address,
    poolLabel: ctx.poolSymbol,
    positionId: ctx.positionId,
  };
  return eventClauses(
    fxEventSlots(ctx, coords, {
      ...fxBeforeAfter(value, blockNumber),
      fees: value?.fees,
      expenseRatio: value?.expenseRatio,
      blockPeers,
      reading: !settled,
    }),
  );
}

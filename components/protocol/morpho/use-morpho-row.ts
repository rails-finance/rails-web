"use client";

// An event's row with its interest worked from the debt the page holds: this
// row's debt before, less the previous row's debt after. Where the page does
// not hold that row, the served interest stands.

import { usePreviousEvent } from "@/components/shared/chain-truth-event";
import type { MorphoCoords } from "@/lib/morpho/event-provenance";
import { isMorphoEvent, type MorphoContext } from "@/lib/shared/types/event-shape";
import { decimalSub } from "@/lib/utils/format";

export function useMorphoRow(
  id: string,
  ctx: MorphoContext,
): { ctx: MorphoContext; previous?: MorphoCoords["previous"] } {
  const event = usePreviousEvent(id, isMorphoEvent);
  const held = event && isMorphoEvent(event) ? event.context.data.debtAfter : undefined;
  if (!event || held == null || ctx.debtBefore == null) return { ctx };
  const previous = { debtAfter: held, block: event.blockNumber };
  if (held === ctx.debtLast) return { ctx, previous };
  const interest = decimalSub(ctx.debtBefore, held);
  return {
    ctx: { ...ctx, debtLast: held, interestSincePrevious: interest && Number(interest) !== 0 ? interest : undefined },
    previous,
  };
}

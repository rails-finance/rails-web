// A row's last debt and the interest since, read from the previous row's stored
// debt where the page holds that row; the served interest stands where it does
// not. The timeline (morpho-event-card.tsx) and the Markdown export both read it here.

import type { PreviousEventOf } from "@/lib/shared/event-order";
import { isMorphoEvent, type MorphoContext } from "@/lib/shared/types/event-shape";
import { decimalSub } from "@/lib/utils/format";
import type { MorphoCoords } from "./event-provenance";

export function withHeldDebt(
  id: string,
  ctx: MorphoContext,
  previousOf: PreviousEventOf | null,
): { ctx: MorphoContext; previous?: MorphoCoords["previous"] } {
  const event = previousOf?.(id, isMorphoEvent);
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

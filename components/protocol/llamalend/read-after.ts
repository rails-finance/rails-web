"use client";

// The Chart tab's read after a LlamaLend event: the totals its Figures state
// (`llamalendSheet`), in the market's borrowed token. The collateral is the
// token in the bands at the AMM's oracle price and the borrowed token the AMM
// holds from selling it, at face; neither is taken off the debt. The read is
// the one the Figures make, of the end of the block, so an earlier transaction
// in the block has none. A read that missed, or has no price, leaves the day's
// close. A position is one Controller's loan, whose debt the read states whole.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import { llamalendEventFigures } from "@/lib/llamalend/event-figures";
import {
  isLlamalendEventStateHeld,
  useLlamalendEventStateRead,
  type LlamalendEventState,
} from "@/lib/llamalend/use-event-state";
import type { AfterRead } from "@/lib/shared/after-event";
import { compareEventsInOrder } from "@/lib/shared/event-order";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import { isLlamalendEvent, type BaseActivityEvent, type LlamalendContext } from "@/lib/shared/types/event-shape";
import { llamalendSheet } from "./llamalend-sheet";

const none = (why: string): AfterRead => ({ status: "none", why });

const moves = (e: BaseActivityEvent): boolean => isLlamalendEvent(e) && e.context.data.role !== "liquidator";

/** The position right after `event`, in `unit`. `state` is its read, null where
 *  that missed; `at` every event of the position in its block, in order. */
export function llamalendAfter(
  event: BaseActivityEvent,
  state: LlamalendEventState | null,
  unit: FlowUnit,
  user: string,
  at: readonly BaseActivityEvent[],
): AfterRead {
  if (!isLlamalendEvent(event) || !moves(event)) return none("this event does not state the position after it");
  if (at.at(-1)?.txHash !== event.txHash) return none("the position has several transactions in its block");
  if (!state) return none("the position after this event was not read");
  const ctx = event.context.data;
  const f = llamalendEventFigures(ctx, state);
  const { collAfter, convAfter, debtAfter, priceAfter } = f;
  const { sides } = llamalendSheet({
    ctx,
    state,
    f,
    coords: { txHash: event.txHash, blockNumber: event.blockNumber, controller: ctx.controller, user },
    loanDiscount: null,
  });
  const [coll, debt] = ["collateral", "debt"].map((k) => sides.find((s) => s.side === k)!);
  if (priceAfter == null || "none" in coll.total) return { status: "none", unpriced: [ctx.collateralSymbol] };
  const grain = 10 ** unit.scale;
  const worth = (total: object, amount: number) =>
    grain * ("cents" in total && typeof total.cents === "number" ? total.cents : amount);
  const owed = worth(debt.total, debtAfter);
  return {
    status: "ready",
    sides: {
      collateral: {
        usd: worth(coll.total, collAfter * priceAfter + convAfter),
        prov: coll.total.info!,
        assets: [
          ...(collAfter > 0
            ? [{ symbol: ctx.collateralSymbol, amount: collAfter, usd: collAfter * priceAfter * grain }]
            : []),
          ...(convAfter > 0 ? [{ symbol: ctx.borrowedSymbol, amount: convAfter, usd: convAfter * grain }] : []),
        ],
      },
      debt: {
        usd: owed,
        prov: ("info" in debt.total ? debt.total.info : undefined) ?? debt.totalAmount!.info!,
        assets: debtAfter > 0 ? [{ symbol: ctx.borrowedSymbol, amount: debtAfter, usd: owed }] : [],
      },
    },
    ...(at.filter((e) => e.txHash === event.txHash).length > 1 ? { of: "this transaction" } : {}),
  };
}

/** Reads nothing: `useLlamalendEventStateRead` has no address for it. */
const NO_EVENT = { role: "liquidator", controller: "" } as unknown as LlamalendContext;

/** `unit`: the chart's; unset while the page has no chart. */
export function useLlamalendReadAfter(
  unit: FlowUnit | undefined,
  user: string,
  events: readonly BaseActivityEvent[],
): ReadAfter {
  return useMemo(
    () => ({
      held: (e) => !isLlamalendEvent(e) || isLlamalendEventStateHeld(e.context.data, e.blockNumber, user),
      useRead: (event) => {
        const ctx = event && unit && isLlamalendEvent(event) ? event.context.data : NO_EVENT;
        const state = useLlamalendEventStateRead(ctx, event?.blockNumber, user);
        return useMemo(() => {
          if (!event || !unit || state === undefined) return null;
          const at = events.filter((e) => e.blockNumber === event.blockNumber && moves(e)).sort(compareEventsInOrder);
          return llamalendAfter(event, state, unit, user, at);
        }, [event, unit, state, events, user]);
      },
    }),
    [unit, user, events],
  );
}

"use client";

// The Chart tab's read after an f(x) event: what the event's Figures state
// (`fxStated`), in fxUSD, each fxUSD owed counted as one. A transaction of the
// position's holds its balances and its price on the row; the pool's events and
// a liquidation take the read their Figures make, or the page's read of the
// pool's events. The balances are the block's, after its last event, so an
// earlier transaction in the block has none. An earlier event of the last
// transaction takes the block's read too, as its Figures do: its row states the
// position partway through. getPosition holds the whole debt.

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import { FX_POOLS, FXUSD_META, isFxPoolKey } from "@/lib/fx/asset-catalog";
import { chainAfterProv, rowStateProv } from "@/lib/fx/event-provenance";
import {
  fxBeforeAfter,
  isFxEventStateHeld,
  useFxEventStateRead,
  type FxEventState,
  type FxStateAt,
} from "@/lib/fx/use-event-state";
import { compareEventsInOrder } from "@/lib/shared/event-order";
import type { AfterRead } from "@/lib/shared/after-event";
import type { FlowUnit } from "@/lib/shared/flows-timeline";
import { isFxEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { fxCoordsOf, fxStated } from "./fx-sheet";

type Reads = Record<string, FxStateAt> | null;
const none = (why: string): AfterRead => ({ status: "none", why });

const moves = (e: BaseActivityEvent): boolean => isFxEvent(e) && e.context.data.eventType !== "transfer";

/** The row does not hold its balances, or its Figures take the read's price. */
const needsRead = (e: BaseActivityEvent): boolean => {
  if (!isFxEvent(e) || !moves(e)) return false;
  const { eventType, collAfter, debtAfter } = e.context.data;
  return eventType !== "operate" || collAfter == null || debtAfter == null;
};

/** The events that moved the position in this one's block, in order. */
const inBlock = (events: readonly BaseActivityEvent[], { blockNumber }: BaseActivityEvent) =>
  events.filter((e) => e.blockNumber === blockNumber && moves(e)).sort(compareEventsInOrder);

/** Another event of the transaction follows it. */
const goesOn = (e: BaseActivityEvent, at: readonly BaseActivityEvent[]): boolean =>
  at.at(-1)?.txHash === e.txHash && at.at(-1)?.id !== e.id;

/** The position right after `event`, in `unit`. `state` is its read, null where
 *  that missed; `at` every event that moved the position in its block, in order. */
export function fxAfter(
  event: BaseActivityEvent,
  state: Pick<FxEventState, "reads"> | null,
  unit: FlowUnit,
  at: readonly BaseActivityEvent[],
): AfterRead {
  if (!isFxEvent(event) || !moves(event)) return none("this event does not state the position after it");
  if (at.at(-1)?.txHash !== event.txHash) return none("the position has several transactions in its block");
  const ctx = event.context.data;
  const { after } = fxBeforeAfter(state, event.blockNumber);
  const coords = fxCoordsOf(ctx, event.txHash, event.blockNumber);
  const stated = after || !goesOn(event, at) ? fxStated(ctx, after, coords) : null;
  if (!stated) return none("the position after this event was not read");
  const symbol = isFxPoolKey(ctx.pool) ? FX_POOLS[ctx.pool].normalizedSymbol : ctx.poolSymbol;
  const { coll, debt, collUsd, debtUsd } = stated;
  if (coll > 0 && !collUsd) return { status: "none", unpriced: [symbol] };
  const grain = 10 ** unit.scale;
  const worth = (collUsd?.usd ?? 0) * grain;
  const owed = debtUsd.usd * grain;
  return {
    status: "ready",
    sides: {
      collateral: {
        usd: worth,
        prov:
          collUsd?.prov ??
          (after ? rowStateProv("coll", "after", symbol, coords) : chainAfterProv("coll", symbol, coords)),
        assets: coll > 0 ? [{ symbol, amount: coll, usd: worth }] : [],
      },
      debt: {
        usd: owed,
        prov: debtUsd.prov,
        assets: debt > 0 ? [{ symbol: FXUSD_META.symbol, amount: debt, usd: owed }] : [],
      },
    },
    ...(at.filter((e) => e.txHash === event.txHash).length > 1 ? { of: "this transaction" } : {}),
  };
}

const NO_EVENT = { eventType: "transfer" } as Parameters<typeof useFxEventStateRead>[0];

/** `unit`: the chart's; unset while the page has no chart. `pool`: the page's
 *  read at the blocks of the pool's events. */
export function useFxReadAfter(
  unit: FlowUnit | undefined,
  pool: Reads,
  events: readonly BaseActivityEvent[],
): ReadAfter {
  return useMemo(() => {
    const read = (e: BaseActivityEvent) => (pool?.[e.blockNumber] && pool[e.blockNumber - 1] ? { reads: pool } : null);
    const asksOf = (e: BaseActivityEvent) => needsRead(e) || (moves(e) && goesOn(e, inBlock(events, e)));
    return {
      held: (e) =>
        !asksOf(e) || read(e) != null || (isFxEvent(e) && isFxEventStateHeld(e.context.data, e.blockNumber, e.txHash)),
      useRead: (event) => {
        const needs = event != null && unit != null && asksOf(event);
        const own = needs ? read(event) : null;
        const asks = needs && !own && isFxEvent(event);
        const { value, settled } = useFxEventStateRead(
          asks ? event.context.data : NO_EVENT,
          event?.blockNumber,
          event?.txHash,
        );
        return useMemo(() => {
          if (!event || !unit || !settled) return null;
          return fxAfter(event, own ?? value, unit, inBlock(events, event));
          // `own` is the page's read, new only with it.
          // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [event, unit, events, pool, value, settled]);
      },
    };
  }, [unit, pool, events]);
}

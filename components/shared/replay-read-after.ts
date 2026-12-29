"use client";

// The Chart tab's read after an event where the page replays the account's
// rows (Moonwell, Dolomite): the replay holds the account after each event, so
// there is no request, and the totals are its figures' (`replayTotals`).

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import type { FlowFocusValue } from "@/components/shared/flow-focus-context";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import type { AfterRead } from "@/lib/shared/after-event";
import { afterTotals } from "@/lib/shared/after-totals";
import { txEventsOf } from "@/lib/shared/flow-focus";
import { flowModelStanding } from "@/lib/shared/flows-read";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import { balanceUsd } from "@/lib/shared/market-balances";
import { replayTotals, type ReplayState } from "@/lib/shared/replay-totals";
import { cellOf } from "@/lib/shared/sheet-usd-rows";
import { txMoves } from "@/lib/shared/tx-lines";

const DUST = 1e-9;

export interface ReplayStates {
  get(id: string): ReplayState | undefined;
}

/** The account right after event `id`, as its figures total it. */
export function replayAfter(
  id: string,
  states: ReplayStates,
  { model, events }: Pick<FlowFocusValue, "model" | "events">,
  debtMissing: boolean,
): AfterRead {
  const state = states.get(id);
  if (!state || !model) return { status: "none", why: "this event does not state the position after it" };
  const moved = txEventsOf(events, id)?.events ?? [];
  const sideOf = (side: FlowSide) => ({
    total: cellOf(replayTotals(side, state, txMoves(model.buckets, moved, side)).after),
    assets: state.balances[side]
      .filter((b) => b.amount > DUST)
      .map((b) => ({ symbol: b.symbol, amount: b.amount, usd: balanceUsd(b) })),
  });
  return afterTotals({ collateral: sideOf("collateral"), debt: sideOf("debt") }, debtMissing);
}

/** The same where the page's replay may still be on its way: null until then. */
export function replayAfterOnce(
  event: BaseActivityEvent,
  states: ReplayStates | null,
  focus: FlowFocusValue,
  debtMissing: boolean,
): AfterRead | null {
  if (flowModelStanding(focus) === "waiting") return null;
  return states
    ? replayAfter(event.id, states, focus, debtMissing)
    : { status: "none", why: "the position after this event was not read" };
}

export const useReplayReadAfter = (states: ReplayStates | null, focus: FlowFocusValue): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) => {
        const debtMissing = useUnseenDebt() != null;
        return useMemo(
          () => event && replayAfterOnce(event, states, focus, debtMissing),
          // The replay can land, or grow, with the event already chosen.
          [event, debtMissing, states, focus],
        );
      },
    }),
    [states, focus],
  );

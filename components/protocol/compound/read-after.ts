"use client";

// The Chart tab's read after a Compound V3 event: the page's replay holds the
// account after each row, so there is no request, and the totals are the
// event's sheet's (compound-event-sheet.tsx).

import { useMemo } from "react";
import type { ReadAfter } from "@/components/shared/chart-after";
import { useUnseenDebt } from "@/components/shared/unlisted-debt-context";
import type { FlowsRead } from "@/components/shared/lifetime-flows-panel";
import { replayedIndex, sideAt, type CompoundFlowReplay } from "@/lib/compound/flows";
import type { AfterRead } from "@/lib/shared/after-event";
import { afterTotals } from "@/lib/shared/after-totals";
import { shownUsd } from "@/lib/shared/shown-usd";
import { isCompoundEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { compoundEventSheet } from "./compound-event-sheet";

const DUST = 1e-9;

/** The account right after `event`, as its figures total it. `debtMissing`:
 *  the live read finds a debt the events do not show; a row that states the
 *  base balance after it states that debt too. */
export function compoundAfter(event: BaseActivityEvent, rp: CompoundFlowReplay, debtMissing: boolean): AfterRead {
  const r = rp.replayed[replayedIndex(rp.replayed, event.id)];
  const sheet =
    r && isCompoundEvent(event)
      ? compoundEventSheet({
          rp,
          eventId: event.id,
          ctx: event.context.data,
          coords: { txHash: event.txHash, blockNumber: event.blockNumber },
          label: "",
          move: null,
          rates: null,
          absorb: null,
          unsettled: "",
        })
      : undefined;
  if (!sheet) return { status: "none", why: "this event does not state the position after it" };
  const [collateral, debt] = (["collateral", "debt"] as const).map((side) => ({
    total: sheet.sides.find((s) => s.side === side)!.total,
    assets: sideAt(rp, r, side)
      .filter((x) => x.amount > DUST)
      .map((x) => ({ symbol: x.symbol, amount: x.amount, usd: x.price == null ? null : shownUsd(x.amount, x.price) })),
  }));
  return afterTotals({ collateral, debt }, debtMissing && r.ev.units.after == null);
}

export const useCompoundReadAfter = (rp: CompoundFlowReplay | null, read: FlowsRead): ReadAfter =>
  useMemo(
    () => ({
      held: () => true,
      useRead: (event) => {
        const debtMissing = useUnseenDebt() != null;
        return useMemo(() => {
          if (!event || (!rp && read === "reading")) return null;
          return rp
            ? compoundAfter(event, rp, debtMissing)
            : { status: "none", why: "the position after this event was not read" };
          // The replay can land, or grow, with the event already chosen.
        }, [event, debtMissing, rp, read]);
      },
    }),
    [rp, read],
  );

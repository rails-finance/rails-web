"use client";

// The scaled balance each side of an event started from: the last earlier row
// for the same reserve and side whose stored one comes to this event's balance
// before (lib/aave-family/lane-rows.ts). A liquidation's fee transfer is an
// earlier log of its transaction, and its balance is past the liquidation's.
// Aave V3 and SparkLend.

import { useContext } from "react";
import { PreviousEventContext } from "@/components/shared/chain-truth-event";
import { laneBefore, laneSymbol, type LaneBefore, type LaneRow, type LaneSide } from "@/lib/aave-family/lane-rows";
import { isAaveV3Event, isSparkEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

const rowOf = (e: BaseActivityEvent): LaneRow | undefined =>
  isAaveV3Event(e) || isSparkEvent(e) ? e.context.data : undefined;

export function useLanesBefore(id: string | undefined, row: LaneRow): Partial<Record<LaneSide, LaneBefore>> {
  const previousOf = useContext(PreviousEventContext);
  const of = (side: LaneSide) => {
    const symbol = laneSymbol(row, side);
    const here = {
      rawBefore: side === "supply" ? row.raw?.supplyBefore : row.raw?.debtBefore,
      index: side === "supply" ? row.raw?.supplyIndex : row.raw?.debtIndex,
    };
    const from = (e: BaseActivityEvent | null | undefined) => {
      const r = e ? rowOf(e) : undefined;
      return laneBefore(r && symbol && laneSymbol(r, side) === symbol ? r : undefined, side, here);
    };
    return from(id ? previousOf?.(id, (e) => from(e) != null) : null);
  };
  return { supply: of("supply"), debt: of("debt") };
}

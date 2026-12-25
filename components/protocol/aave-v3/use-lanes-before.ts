"use client";

// The scaled balance each side of an event started from: the last earlier row
// on the page that stored one for the same reserve and side
// (lib/aave-family/lane-rows.ts). Aave V3 and SparkLend.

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
    const stores = (e: BaseActivityEvent) => {
      const r = rowOf(e);
      const scaled = side === "supply" ? r?.raw?.supplyScaledAfter : r?.raw?.debtScaledAfter;
      return !!r && !!symbol && scaled != null && laneSymbol(r, side) === symbol;
    };
    const last = id ? previousOf?.(id, stores) : null;
    return laneBefore(last ? rowOf(last) : undefined, side, {
      rawBefore: side === "supply" ? row.raw?.supplyBefore : row.raw?.debtBefore,
      index: side === "supply" ? row.raw?.supplyIndex : row.raw?.debtIndex,
    });
  };
  return { supply: of("supply"), debt: of("debt") };
}

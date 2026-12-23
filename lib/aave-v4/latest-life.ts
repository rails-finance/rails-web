// An Aave V4 spoke position's latest life, from its own events' shares: the
// position is empty when no supplied and no drawn shares are left in any
// reserve of the spoke, the index's test. Client-safe.

import { isAaveV4PositionEvent } from "@/lib/aave-v4/flows-timeline";
import { expandAaveV4Swaps } from "@/lib/aave-v4/swaps";
import type { AaveV4ServedStatus } from "@/lib/api/fetch-aave-v4";
import { latestLife, type LatestLife, type LifeRow } from "@/lib/shared/latest-life";
import { isAaveV4Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

export interface AaveV4LatestLife extends LatestLife {
  /** It owed something at some point. */
  borrowed: boolean;
  /** Its events that moved a balance, oldest first, a swap as its two legs. */
  events: BaseActivityEvent[];
}

/** `events`: the position's whole history, oldest first, a block's in the
 *  api's order (transaction, then log). Null where an event that moved a
 *  balance states no shares or no reserve: the api leaves them out at a block
 *  whose hub state it has not read. */
export function aaveV4LatestLife(events: readonly BaseActivityEvent[], spokeName: string): AaveV4LatestLife | null {
  const held = new Set<string>();
  const rows: (LifeRow & { owes: boolean; event: BaseActivityEvent })[] = [];
  for (const e of expandAaveV4Swaps(events)) {
    if (!isAaveV4Event(e) || !isAaveV4PositionEvent(e, e.wallet, spokeName)) continue;
    const c = e.context.data;
    const liquidated = c.eventType === "liquidation";
    // A liquidation moves two reserves: the one it seizes and the one it repays.
    const moved: [side: string, reserve: number | undefined, shares: string | undefined][] = [];
    if (liquidated || c.eventType === "supply" || c.eventType === "withdraw")
      moved.push(["supply", liquidated ? c.collateralReserveId : c.reserveId, c.raw?.supplySharesAfter]);
    if (liquidated || c.eventType === "borrow" || c.eventType === "repay")
      moved.push(["debt", c.reserveId, c.raw?.drawnSharesAfter]);
    if (moved.length === 0) continue;
    for (const [side, reserve, shares] of moved) {
      if (reserve == null || shares == null) return null;
      if (/[1-9]/.test(shares)) held.add(`${side}:${reserve}`);
      else held.delete(`${side}:${reserve}`);
    }
    rows.push({
      timestamp: e.timestamp,
      holds: held.size > 0,
      liquidated,
      event: e,
      owes: [...held].some((k) => k.startsWith("debt:")),
    });
  }
  const life = latestLife(rows, false);
  if (!life) return null;
  const last = rows.slice(life.first);
  return { ...life, borrowed: last.some((r) => r.owes), events: last.map((r) => r.event) };
}

/** What an ended position is told by. */
export interface AaveV4Ending {
  liquidated: boolean;
  /** The liquidations its words count: the latest life's, or every one on the
   *  record where the lives are not known. */
  liquidations: number;
  earlier: LatestLife["earlier"];
  /** Its latest life owed something; null where that is not known. */
  borrowed: boolean | null;
}

/** From its lives where the events give them, else the index's status, else
 *  any liquidation on the record. `liquidations`: each one's time (unix
 *  seconds) in the rows held, oldest first. The index reads Closed only where
 *  the latest life started after every liquidation. */
export function aaveV4Ending(
  life: AaveV4LatestLife | null,
  served: AaveV4ServedStatus | null | undefined,
  liquidations: readonly number[],
): AaveV4Ending {
  if (life)
    return {
      liquidated: life.liquidations > 0,
      liquidations: life.liquidations,
      earlier: life.earlier,
      borrowed: life.borrowed,
    };
  const count = liquidations.length;
  if (served === "closed" && count > 0)
    return {
      liquidated: false,
      liquidations: 0,
      earlier: { liquidations: count, last: liquidations[count - 1] || null },
      borrowed: null,
    };
  return { liquidated: served === "liquidated" || count > 0, liquidations: count, earlier: null, borrowed: null };
}

/** The times of the position's liquidations, for `aaveV4Ending`. */
export const aaveV4LiquidationTimes = (events: readonly BaseActivityEvent[]): number[] =>
  events.filter((e) => isAaveV4Event(e) && e.context.data.eventType === "liquidation").map((e) => e.timestamp);

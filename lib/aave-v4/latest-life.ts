// An Aave V4 spoke position's latest life, from its own events' shares: the
// position is empty when no supplied and no drawn shares are left in any
// reserve of the spoke, the index's test. Client-safe.

import { isAaveV4PositionEvent } from "@/lib/aave-v4/flows-timeline";
import { expandAaveV4Swaps } from "@/lib/aave-v4/swaps";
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

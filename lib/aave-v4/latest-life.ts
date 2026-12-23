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
  /** What stands after its last event, a trace left out: shares whose event
   *  amounts add up to nothing and that are worth `TRACE_TOKENS` or less, or a
   *  debt written off. Its
   *  `to` still goes by the shares, as the index's lives do, so a position with
   *  only a trace left has ended while its life has not. */
  holds: boolean;
  owes: boolean;
  /** Its events that moved a balance, oldest first, a swap as its two legs. */
  events: BaseActivityEvent[];
}

/** The most of a token a trace is worth, the api snapshot's line. */
const TRACE_TOKENS = 0.0001;

/** `events`: the position's whole history, oldest first, a block's in the
 *  api's order (transaction, then log). Null where an event that moved a
 *  balance states no shares or no reserve: the api leaves them out at a block
 *  whose hub state it has not read. */
export function aaveV4LatestLife(events: readonly BaseActivityEvent[], spokeName: string): AaveV4LatestLife | null {
  const held = new Set<string>();
  // The event amounts added up per side and reserve, the index's test of open;
  // null once an event states none. Interest is in no sum, so what is left can
  // be real money at a sum of nothing.
  const sums = new Map<string, bigint | null>();
  const traces = new Set<string>();
  const rows: (LifeRow & { owes: boolean; event: BaseActivityEvent })[] = [];
  for (const e of expandAaveV4Swaps(events)) {
    if (!isAaveV4Event(e) || !isAaveV4PositionEvent(e, e.wallet, spokeName)) continue;
    const c = e.context.data;
    const liquidated = c.eventType === "liquidation";
    // A liquidation moves two reserves: the one it seizes and the one it repays.
    const moved: {
      side: string;
      reserve: number | undefined;
      shares: string | undefined;
      amount: string | undefined;
      after: string | undefined;
    }[] = [];
    if (liquidated || c.eventType === "supply" || c.eventType === "withdraw")
      moved.push({
        side: "supply",
        reserve: liquidated ? c.collateralReserveId : c.reserveId,
        shares: c.raw?.supplySharesAfter,
        amount: liquidated ? c.raw?.liquidatedCollateralAmount : c.raw?.amount,
        after: c.supplyAfter,
      });
    if (liquidated || c.eventType === "borrow" || c.eventType === "repay")
      moved.push({
        side: "debt",
        reserve: c.reserveId,
        shares: c.raw?.drawnSharesAfter,
        amount: c.raw?.amount,
        after: c.debtAfter,
      });
    const adds = c.eventType === "supply" || c.eventType === "borrow";
    if (moved.length === 0) continue;
    for (const { side, reserve, shares, amount, after } of moved) {
      if (reserve == null || shares == null) return null;
      const key = `${side}:${reserve}`;
      if (/[1-9]/.test(shares)) held.add(key);
      else held.delete(key);
      const before = sums.get(key) === undefined ? BigInt(0) : sums.get(key)!;
      const stated = before != null && amount != null && /^\d+$/.test(amount);
      const sum = stated ? (adds ? before + BigInt(amount) : before - BigInt(amount)) : null;
      sums.set(key, sum);
      if (sum != null && sum <= BigInt(0) && after != null && Number(after) <= TRACE_TOKENS) traces.add(key);
      else traces.delete(key);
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
  // A liquidation that takes the last collateral writes the rest of the debt
  // off (Aave V4's Spoke.liquidationCall: _evaluateDeficit, then
  // notifyReportDeficit), and no row states it. So in a position once
  // liquidated, debt shares with no supplied share left stand for no debt. In
  // one never liquidated they do: a liquidator can take the collateral as
  // shares, which no Supply event states, and borrow against it.
  const writtenOff = rows.some((r) => r.liquidated) && ![...held].some((k) => k.startsWith("supply:"));
  const left = [...held].filter((k) => !traces.has(k) && !(writtenOff && k.startsWith("debt:")));
  return {
    ...life,
    borrowed: last.some((r) => r.owes),
    holds: left.length > 0,
    owes: left.some((k) => k.startsWith("debt:")),
    events: last.map((r) => r.event),
  };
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

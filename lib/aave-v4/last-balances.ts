// What an Aave V4 spoke position holds where the spoke was not read (ui-jobs
// 1269): the balances its last event states, interest to that block included,
// each figure with that event's date. The sum of the events' amounts leaves
// the interest out, so a debt worked out from it is too small; it stands only
// where the last event states no balances, and says so. Client-safe.

import { inChainOrder } from "@/lib/shared/event-order";
import { isAaveV4Event, type AaveV4SnapshotItem, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The last event the balances stand at. `basis`: "chain", the spoke's own
 *  figures at that block; "sum", the events' amounts added up. */
export interface AaveV4BalancesAsOf {
  at: number;
  block: number;
  basis: "chain" | "sum";
}

interface Balances {
  supplied: number;
  withdrawn: number;
  liquidatedCollateral: number;
  borrowed: number;
  repaid: number;
  liquidatedDebt: number;
  currentSupplied?: number;
  currentBorrowed?: number;
  statedSupplied?: number;
  statedBorrowed?: number;
}

/** Supplied now: the spoke's read, else the last event's balance, else the sum. */
export const aaveV4Held = (r: Balances): number =>
  r.currentSupplied ?? r.statedSupplied ?? Math.max(0, r.supplied - r.withdrawn - r.liquidatedCollateral);

/** Owed now, the same way. */
export const aaveV4Owed = (r: Balances): number =>
  r.currentBorrowed ?? r.statedBorrowed ?? Math.max(0, r.borrowed - r.repaid - r.liquidatedDebt);

/** A snapshot's amounts per token: a token on two hubs is one sum. */
function perToken(items: readonly AaveV4SnapshotItem[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items) {
    const n = Number(it.amount);
    if (Number.isFinite(n)) m.set(it.symbol, (m.get(it.symbol) ?? 0) + n);
  }
  return m;
}

/** The last event's balances. `events`: the position's own. */
export function aaveV4LastBalances(events: readonly BaseActivityEvent[]): {
  asOf: AaveV4BalancesAsOf;
  stated: { supplied: Map<string, number>; borrowed: Map<string, number> } | null;
} | null {
  const last = inChainOrder([...events]).at(-1);
  if (!last || !isAaveV4Event(last)) return null;
  const { allSupplies, allDebts, balanceBasis, eventType, supplyAfter } = last.context.data;
  const stated = allSupplies && allDebts;
  // The liquidation that took the last collateral wrote the rest of the debt
  // off; its snapshot still lists it (lib/aave-v4/holds.ts).
  const writtenOff = stated && eventType === "liquidation" && allSupplies.length === 0 && Number(supplyAfter) === 0;
  return {
    asOf: {
      at: last.timestamp,
      block: last.blockNumber,
      basis: stated && balanceBasis === "chain" ? "chain" : "sum",
    },
    stated: stated ? { supplied: perToken(allSupplies), borrowed: perToken(writtenOff ? [] : allDebts) } : null,
  };
}

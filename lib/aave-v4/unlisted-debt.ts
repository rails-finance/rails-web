// The debts the spoke's live read finds that the position's events do not
// show. Each event's snapshot lists every debt then, so the newest one says
// what the events know (lib/shared/unlisted-debt.ts has the other families').

import { inChainOrder } from "@/lib/shared/event-order";
import { isAaveV4Event, type BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The snapshots leave out a balance at or under this many tokens. */
const SNAPSHOT_FLOOR = 0.0001;

interface LiveReserve {
  symbol: string;
  decimals: number;
  debtBalanceRaw: string;
  hub?: string | null;
}

/** `events`: the position's. A read older than the newest one says nothing. */
export function aaveV4UnlistedDebts<R extends LiveReserve>(
  events: readonly BaseActivityEvent[],
  read: { chainStale: boolean; blockNumber: number; reserves: readonly R[] } | null,
): R[] {
  const own = inChainOrder(events.filter((e) => isAaveV4Event(e) && !e.context.data.otherPosition));
  const last = own.at(-1);
  if (!read || read.chainStale || !last || !isAaveV4Event(last) || last.blockNumber > read.blockNumber) return [];
  const listed = last.context.data.allDebts;
  if (!listed) return [];
  return read.reserves.filter(
    (r) =>
      Number(r.debtBalanceRaw) / 10 ** r.decimals > SNAPSHOT_FLOOR &&
      !listed.some((d) => d.symbol === r.symbol && (!d.hub || !r.hub || d.hub === r.hub)),
  );
}

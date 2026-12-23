// A Dolomite account's latest life, from the page's events' par
// (lib/dolomite/lives.ts). Client-safe.

import type { DolomiteEvent } from "@/lib/dolomite/explainer-clauses";
import { isDolomiteLiquidation } from "@/lib/dolomite/flows";
import { dolomiteLogs } from "@/lib/dolomite/lives";
import { latestLife, type LatestLife } from "@/lib/shared/latest-life";

/** `events`: the account's whole history, oldest first; a row that states no
 *  par moves no balance. */
export function dolomiteLatestLife(events: readonly DolomiteEvent[], open: boolean): LatestLife | null {
  const rows = events.flatMap((e) => {
    const { marketId, raw, parAfter, eventType } = e.context.data;
    const par = raw?.parAfter ?? parAfter;
    return par == null
      ? []
      : [{ id: e.id, ts: e.timestamp, market: String(marketId), after: Number(par), kind: eventType }];
  });
  const logs = dolomiteLogs(rows).map((l) => ({
    ...l,
    liquidated: rows.slice(l.first, l.last + 1).some((r) => isDolomiteLiquidation(r.kind)),
  }));
  return latestLife(logs, open);
}

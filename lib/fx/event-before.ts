// What an f(x) position held at the event before each of its events: the last
// block with an event of the position, a rebalance, a redemption and a pool-wide
// liquidation included. The row states it where the route served its read; on
// the pool's own events it is the read the page makes at their blocks
// (lib/fx/socialized-reads.tsx). Where neither holds it, the balance is null:
// an older event's never stands in for it.
//
// Client-safe.

import { compareEventsInOrder } from "@/lib/shared/event-order";
import { FXF, type FxReplayed } from "@/lib/fx/flows";
import type { FxStateAt } from "@/lib/sources/chain/fx-event-state";
import type { FxContext } from "@/lib/shared/types/event-shape";
import type { BaseActivityEvent } from "@/lib/shared/types/activity";

export interface FxBefore {
  /** The event before's block; null where a cut history may hold it. */
  block: number | null;
  /** After that block: collateral in the normalized unit, debt in fxUSD. */
  coll: number | null;
  debt: number | null;
  /** The oracle's legs at that block, where they are held. */
  anchor: number | null;
  min: number | null;
  /** The Lifetime flows replay books a debt rise since then as other
   *  positions' bad debt. */
  badDebt: boolean;
}

type FxRow = BaseActivityEvent & { context: { data: FxContext } };

const wad = (s: string | null | undefined): number | null => (s == null ? null : Number(s) / 1e18);
const own = (s: string | null | undefined): number | null => (s == null || s === "" ? null : Number(s));

/** The blocks at which the replay books other positions' bad debt. */
export function fxBadDebtBlocks(replayed: readonly FxReplayed[] | null): Set<number> {
  return new Set((replayed ?? []).filter((r) => r.legs.some((l) => l.bucket === FXF.badDebt)).map((r) => r.row.block));
}

/** Each event's `FxBefore`, by id. The position's first event has none;
 *  "reading" while the read at the event before is out. `cutoff` is the block a
 *  windowed page's own events start at: one it does not hold may stand between
 *  an event and any row before it. */
export function fxEventsBefore(
  events: readonly FxRow[],
  reads: Record<string, FxStateAt> | null,
  badDebtAt: ReadonlySet<number>,
  cutoff: number | null = null,
): Map<string, FxBefore | "reading"> {
  const out = new Map<string, FxBefore | "reading">();
  const blocks = new Map<number, FxRow[]>();
  for (const e of [...events].sort(compareEventsInOrder)) {
    if (e.context.data.eventType === "transfer") continue;
    const at = blocks.get(e.blockNumber);
    if (at) at.push(e);
    else blocks.set(e.blockNumber, [e]);
  }
  let last: [number, FxRow[]] | null = null;
  for (const [block, rows] of blocks) {
    const badDebt = badDebtAt.has(block);
    let before: FxBefore | "reading" | null = null;
    if (cutoff != null && (last == null || last[0] < cutoff))
      before = { block: null, coll: null, debt: null, anchor: null, min: null, badDebt };
    else if (last) {
      const row = last[1].findLast((e) => e.context.data.collAfter != null && e.context.data.debtAfter != null);
      const d = row?.context.data;
      const read = reads?.[String(last[0])];
      before =
        !d && reads == null
          ? "reading"
          : {
              block: last[0],
              coll: own(d?.collAfter) ?? wad(read?.colls),
              debt: own(d?.debtAfter) ?? wad(read?.debts),
              anchor: wad(read?.anchorPrice),
              min: own(d?.oraclePrice) ?? wad(read?.minPrice),
              badDebt,
            };
    }
    if (before) for (const e of rows) out.set(e.id, before);
    last = [block, rows];
  }
  return out;
}

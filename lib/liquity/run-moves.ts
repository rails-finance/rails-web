// What a run of small Liquity V2 adjustments moved. The api serves consecutive
// adjustments under 0.01 of either token as one row, with its collateral change
// sent as 0, so the row's collateral is read against the event before it
// (rails-ops TO-DO-ui-jobs 1214).

import type { BaseActivityEvent } from "@/lib/shared/types/activity";
import type { LiquityContext } from "@/lib/shared/types/protocols/liquity";
import { compareEventsInOrder } from "@/lib/shared/event-order";
import { isLiquityEvent } from "@/lib/shared/types/event-shape";

const WAD = 1e18;

/** `after` less `before` in token units, from the logs' integers; null where
 *  either lacks its integer, since rounded figures cannot show "the same". */
function collDiff(after: LiquityContext["stateAfter"], before: LiquityContext["stateAfter"]): number | null {
  const a = after.raw?.coll;
  const b = before.raw?.coll;
  return a != null && b != null ? Number(BigInt(a) - BigInt(b)) / WAD : null;
}

/** The events with each run's `collNet` set, in the order given. A run with no
 *  event before it in the list, with another event in its one block, or with no
 *  raw balance to compare, keeps none: its collateral cannot be compared. */
export function settleRunMoves<E extends BaseActivityEvent>(events: readonly E[]): E[] {
  if (!events.some((e) => isLiquityEvent(e) && e.context.data.noChangeRun)) return [...events];
  const all: readonly BaseActivityEvent[] = events;
  const order = all.filter(isLiquityEvent).sort(compareEventsInOrder);
  const net = new Map<string, number>();
  order.forEach((e, i) => {
    const run = e.context.data.noChangeRun;
    const prev = order[i - 1]?.context.data.stateAfter;
    if (!run || !prev) return;
    const oneBlock = run.firstBlock === run.lastBlock;
    if (oneBlock && (order[i - 1].blockNumber === run.lastBlock || order[i + 1]?.blockNumber === run.lastBlock)) return;
    const diff = collDiff(e.context.data.stateAfter, prev);
    if (diff != null) net.set(e.id, diff);
  });
  return events.map((e) => {
    if (!isLiquityEvent(e) || !e.context.data.noChangeRun) return e;
    const { collNet: _, ...run } = e.context.data.noChangeRun;
    const collNet = net.get(e.id);
    const data = { ...e.context.data, noChangeRun: collNet == null ? run : { ...run, collNet } };
    return { ...e, context: { ...e.context, data } } as E;
  });
}

/** What a run is named for: "none" where the collateral after it is what it
 *  was before and the debt it moved comes to nothing, "moved" where either
 *  differs, "unknown" where the collateral cannot be compared. */
export function runMoves(ctx: LiquityContext): "none" | "moved" | "unknown" | null {
  const run = ctx.noChangeRun;
  if (!run) return null;
  if (run.collNet == null) return "unknown";
  return run.collNet !== 0 || run.totalDebtChange !== 0 ? "moved" : "none";
}

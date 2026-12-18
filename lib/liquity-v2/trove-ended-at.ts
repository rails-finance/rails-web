// When a closed Trove ended, for its first view's outcome date. Import-free,
// so the unit tests load it (scripts/test/trove-ended-at.test.mjs).

/** The fields of a Trove's event the end reads: a Liquity event's time,
 *  operation and state after it. */
export interface TroveEndEvent {
  timestamp: number;
  context: { data: { operation: string; stateAfter?: { debt: number; coll: number } | null } };
}

/** When the Trove ended: its liquidation, or the event that left it with
 *  no debt and no collateral; its last activity where the page does not
 *  hold that event. A later event (a surplus claim) does not move it.
 *  `events` are the Trove's Liquity events. */
export function troveEndedAt(
  trove: { status: string; activity: { lastActivityAt: number } },
  events: readonly TroveEndEvent[],
): number {
  const liquidated = trove.status === "liquidated";
  let at: number | null = null;
  for (const e of events) {
    if (at != null && e.timestamp >= at) continue;
    const d = e.context.data;
    const after = d.stateAfter;
    if (liquidated ? d.operation === "liquidate" : after != null && after.debt === 0 && after.coll === 0)
      at = e.timestamp;
  }
  return at ?? trove.activity.lastActivityAt;
}

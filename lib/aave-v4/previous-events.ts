// Each Aave V4 event's previous event on its spoke, whose snapshot the event's
// sheet reads for what moved in between. It is the event just before, with a
// snapshot or without: an older one never stands in for it, and the sheet
// states "—" where it has none.
//
// Client-safe.

import type { AaveV4Context } from "@/lib/shared/types/protocols/aave-v4";

type Row = { id: string; context: { data: AaveV4Context } };

/** By event id, from one spoke's events oldest first. The first has none. */
export function aaveV4PreviousEvents<E extends Row>(events: readonly E[]): Map<string, E> {
  return new Map(events.slice(1).map((e, i) => [e.id, events[i]]));
}

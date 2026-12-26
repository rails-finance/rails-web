// The position right after one event, as the Chart tab draws it (rails-ops
// reference/lifetime-flows-scrubber.md): each side's total and what it holds,
// from the read the event's Figures state. Pure.

import type { Provenance } from "@/components/shared/provenance";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { FlowSide, FlowSideState } from "@/lib/shared/flows-timeline";

/** One side, right after the event's transaction, in USD. */
export interface AfterSide {
  usd: number;
  prov: Provenance;
  /** `usd` null where the asset has no price. */
  assets: { symbol: string; amount: number; usd: number | null }[];
}

/** What the read stated, or in a few words why it states nothing. `of`: what
 *  the position is right after, where the event is a part of it. */
export type AfterRead =
  | { status: "ready"; sides: Record<FlowSide, AfterSide>; of?: string }
  | { status: "none"; why: string };

/** The selected event, or the last one of the selected group, once read. */
export interface AfterEvent {
  /** The event's transaction; null for a group. */
  tx: string | null;
  ts: number;
  read: AfterRead;
}

/** Whether the pane's place is what `after` states. */
export const isAt = (after: Pick<AfterEvent, "tx" | "ts">, at: { tx: string | null; to: number } | null): boolean =>
  at != null && at.tx === after.tx && at.to === after.ts;

/** A side of the bars with what it held right after the event in place of the
 *  day's close. What left it stays the day's. */
export function sideAfter(st: FlowSideState, usd: number): FlowSideState {
  const [held, ...rest] = st.bar;
  if (held?.fill !== "held") return st;
  const { key, label, fill } = held;
  return { ...st, now: usd, total: usd + st.out, bar: [{ key, label, fill, width: usd, value: usd }, ...rest] };
}

/** The group's last event among those held: the newest block's. */
export const lastOf = <T extends Pick<BaseActivityEvent, "blockNumber">>(events: readonly T[]): T | null =>
  events.reduce<T | null>((last, e) => (last && last.blockNumber > e.blockNumber ? last : e), null);

// The position right after one event, as the Chart tab draws it (rails-ops
// reference/lifetime-flows-scrubber.md): each side's total and what it holds,
// from the read the event's Figures state. Pure.

import type { Provenance } from "@/components/shared/provenance";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { FlowSideState } from "@/lib/shared/flows-timeline";

/** One side, right after the event's transaction, in the chart's unit: USD, or
 *  grains of its token (`FlowUnit`). */
export interface AfterSide {
  usd: number;
  prov: Provenance;
  /** What `usd` leaves out for want of a price, in its Figures' words
   *  ("without MORPHO"); the receipt says it too. */
  without?: string;
  /** `usd` null where the asset has no price. */
  assets: { symbol: string; amount: number; usd: number | null }[];
}

/** Both sides, or the one a position without debt has. */
export interface AfterSides {
  collateral: AfterSide;
  debt?: AfterSide;
}

/** What the read stated, or why it states nothing: a short clause, or the
 *  assets with no price at the event (`noneWords`, after-totals.ts). `of`: what
 *  the position is right after, where the event is a part of it. */
export type AfterRead =
  | { status: "ready"; sides: AfterSides; of?: string }
  | { status: "none"; why: string }
  | { status: "none"; unpriced: string[] };

/** The selected event, or the last one of the selected group, and its read. */
export interface AfterEvent {
  /** The event's transaction; null for a group. */
  tx: string | null;
  ts: number;
  /** Its number, the group's last: one transaction can hold several. */
  hi: number;
  read: AfterRead | { status: "reading" };
}

/** Whether the pane's place is what `after` states. */
export const isAt = (
  after: Pick<AfterEvent, "tx" | "ts" | "hi">,
  at: (Pick<AfterEvent, "tx" | "hi"> & { to: number }) | null,
): boolean => at != null && at.tx === after.tx && at.to === after.ts && at.hi === after.hi;

/** A side of the bars with what it held right after the event in place of the
 *  day's close. What left it stays the day's. */
export function sideAfter(st: FlowSideState, usd: number): FlowSideState {
  const [held, ...rest] = st.bar;
  if (held?.fill !== "held") return st;
  const { key, label, fill } = held;
  return { ...st, now: usd, total: usd + st.out, bar: [{ key, label, fill, width: usd, value: usd }, ...rest] };
}

/** The group's last event among those held: the newest block's, and in one
 *  block the one with the highest number. */
export const lastOf = <T extends Pick<BaseActivityEvent, "blockNumber">>(
  events: readonly T[],
  numberOf: (event: T) => number,
): T | null =>
  events.reduce<T | null>(
    (last, e) => (last && (last.blockNumber - e.blockNumber || numberOf(last) - numberOf(e)) > 0 ? last : e),
    null,
  );

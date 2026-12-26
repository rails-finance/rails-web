// The position right after one event, as the Chart tab draws it (rails-ops
// reference/lifetime-flows-scrubber.md): each side's total and what it holds,
// from the read the event's Figures state. Pure.

import { listWords } from "@/lib/shared/flows-sum";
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

/** A side as its Figures' total states it: the total of the priced assets
 *  alone where that is what it is, the others listed with no dollars. */
type Total = { none: string } | { text: unknown; info?: Provenance; cents?: number; partial?: { cents: number } };

/** Both sides from their Figures' totals, or why there is none: a debt the
 *  events miss, then an asset with no price. */
export function afterTotals(
  totals: Record<FlowSide, { total: Total; assets: AfterSide["assets"] }>,
  debtMissing = false,
): AfterRead {
  if (debtMissing) return { status: "none", why: "a debt is not listed" };
  const sides = {} as Record<FlowSide, AfterSide>;
  for (const side of ["collateral", "debt"] as const) {
    const { total, assets } = totals[side];
    const usd = "none" in total ? undefined : (total.cents ?? total.partial?.cents);
    if ("none" in total || usd == null || !total.info) {
      const unpriced = [...new Set(assets.filter((a) => a.usd == null).map((a) => a.symbol))];
      return { status: "none", why: unpriced.length > 0 ? `no price for ${listWords(unpriced)}` : "no total stated" };
    }
    sides[side] = { usd, prov: total.info, assets };
  }
  return { status: "ready", sides };
}

/** The selected event, or the last one of the selected group, once read. */
export interface AfterEvent {
  /** The event's transaction; null for a group. */
  tx: string | null;
  ts: number;
  /** Its number, the group's last: one transaction can hold several. */
  hi: number;
  read: AfterRead;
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

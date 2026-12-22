"use client";

// The day the timeline and the Lifetime flows panel share
// (flow-focus-context.tsx; rails-ops reference/lifetime-flows-scrubber.md,
// "The day links the chart and the timeline"). The chart moves in days. The
// last event of each day (the newest, whose close the chart shows) carries the
// day's hook, which the timeline finds the day's card by.
// Every event's ⋮ holds "View on chart" (event-card-menu.tsx), which moves the
// chart's cursor to that day's close, freezes it there and scrolls to the
// chart (`viewOnChart`). The timeline is untouched.

import type { useFlowFocus } from "@/components/shared/flow-focus-context";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";

export const dayStamp = (tsSec: number) => `${shortDate(tsSec)} ${shortDateYear(tsSec)}`;

/** The UTC day (days since the epoch) of a unix-seconds moment. */
export const utcDay = (tsSec: number): number => Math.floor(tsSec / 86_400);

/** Moves the chart to a day's close, frozen there, then scrolls to the panel
 *  and hands it focus. A collapsed panel opens on the same move
 *  (lifetime-flows-panel.tsx). */
export function viewOnChart(store: NonNullable<ReturnType<typeof useFlowFocus>>["store"], tsSec: number): void {
  store.set({ move: { ts: tsSec, n: (store.get().move?.n ?? 0) + 1 } });
  // The shared panel, or the panel a page draws around the scrubber (Aave V4).
  const el =
    document.querySelector<HTMLElement>("[data-lifetime-flows-panel]") ??
    document.querySelector<HTMLElement>("[data-flows-combined]")?.closest<HTMLElement>(".rounded-2xl");
  if (!el) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.tabIndex = -1;
  el.style.outline = "none";
  el.style.scrollMarginTop = "1rem";
  el.focus({ preventScroll: true });
  el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
}

/** An event opened on the timeline: the chart's cursor goes to that day's
 *  close and holds there, and the page stays where it is. While the timeline
 *  follows the chart a cursor move would cut the list, so nothing moves. */
export function cursorToEvent(store: NonNullable<ReturnType<typeof useFlowFocus>>["store"], tsSec: number): void {
  const { cursor, follow, move } = store.get();
  if (!cursor || follow) return;
  store.set({ move: { ts: tsSec, n: (move?.n ?? 0) + 1, quiet: true } });
}

export type FlowDayMarkProps = { ts: number; flash?: boolean };

/** The day's hook on the row that opens it; it draws nothing, the row's stamp
 *  stating the date. `flash` is set briefly after "Sync to chart" or the
 *  timeline chip brings the card into view, and the card header rings while
 *  it is (event-card.tsx). */
export function FlowDayMark({ ts, flash = false }: FlowDayMarkProps) {
  return <span data-flow-day-mark={utcDay(ts)} {...(flash ? { "data-flow-day-flash": "" } : {})} />;
}

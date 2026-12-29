"use client";

// The page-level tie between the Lifetime flows panel, the timeline and the
// event cards (lib/shared/flow-focus.ts; rails-ops TO-DO-ui-jobs 141). A page
// that has it (the Aave and Liquity families) wraps both in <FlowFocusContext.Provider>: a
// click on a chart segment opens a short tip with its line, value and share,
// the toolbar's "Sync to chart" cuts the timeline at the chart cursor's day, each
// day's last card carries the day's date and a button that freezes the chart
// there, and each event card can state the lifetime sum as of its event. A
// page without it keeps the segment panels (Sky Savings).

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { formatUtcDay, parseUtcDay } from "@/hooks/useTimelineEvents";
import { useTimelineDisplay } from "@/components/shared/timeline-display-context";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { flowModelOf, type FlowBucket, type FlowModel, type FlowTimeline } from "@/lib/shared/flows-timeline";
import type { AssetMark } from "@/lib/shared/asset-mark";
import { flowsPatch } from "@/lib/shared/timeline-dates";
import { flowModelStanding, type FlowsRead } from "@/lib/shared/flows-read";
import type { PaneWhy } from "@/lib/shared/pane-tabs";
import {
  createFlowFocusStore,
  type FlowFocusState,
  type FlowFocusStore,
  type FocusEvent,
  type GroupSpan,
} from "@/lib/shared/flow-focus";

export interface FlowFocusValue {
  store: FlowFocusStore;
  /** The whole life's model (not the bars' window), once the day rows land. */
  model: FlowModel | null;
  /** The life's days while `model` is read (`FlowTimeline.daysOnly`): the
   *  protocol's changes are placed by them. */
  days?: FlowModel | null;
  /** The page's events as the flow lines read them, ascending. */
  events: FocusEvent[];
  /** The family's kinds of flow, which say what `events` moved without the day
   *  rows. Unset, a card takes them from `model`. */
  kinds?: readonly FlowBucket[];
  /** Unix seconds from which `events` misses some of the account's: 0 where
   *  older ones are left out, a group's first event where the page holds it
   *  closed. Null where it misses none; unset where the page does not say. */
  unheldFrom?: number | null;
  /** The groups the page holds closed, whose events `events` lacks. */
  groups?: readonly GroupSpan[] | null;
  /** Where the read behind `model` stands, which ends the cards' wait when it
   *  ends without a model (`flowModelStanding`). Unset, the cards wait until
   *  the model lands. */
  read?: FlowsRead;
  /** That read failed, and this reads it again: the event page's card says so
   *  over its figures, and the figures' tips leave the reload out. `event`: the
   *  one the address names, whose card says so on the position page too. */
  unread?: PaneWhy & Required<Pick<PaneWhy, "again">> & { event?: string };
}

export const FlowFocusContext = createContext<FlowFocusValue | null>(null);

export function useFlowFocus(): FlowFocusValue | null {
  return useContext(FlowFocusContext);
}

/** The page's flow model is on its way: a card's ledger cells stand as
 *  placeholder rows. False without a provider, and once the read has ended,
 *  with a model or without. */
export function useFlowModelPending(): boolean {
  const focus = useFlowFocus();
  return focus != null && flowModelStanding(focus) === "waiting";
}

/** An asset's mark on the flows and timeline surfaces (AssetMark): its
 *  address from the page's flow model (`FlowTimeline.addresses`), the book a
 *  family fills with its tokens' addresses. */
export function useFlowMark(): (symbol: string) => AssetMark {
  const book = useFlowFocus()?.model?.addresses;
  return (symbol) => ({ symbol, address: book?.[symbol] ?? null });
}

const NOOP_STORE = createFlowFocusStore();

/** The shared state, read through `select` (a stable result re-renders
 *  nothing). Without a provider, the empty state. */
export function useFlowFocusState<T>(select: (s: FlowFocusState) => T): T {
  const store = useContext(FlowFocusContext)?.store ?? NOOP_STORE;
  return useSyncExternalStore(
    store.subscribe,
    () => select(store.get()),
    () => select(store.get()),
  );
}

/** A page's side of it, in two steps because the timeline's hook comes
 *  before the flow model on a page: `useFlowFocusRoot` (the store and the
 *  page's events), then `useFlowFocusValue` (the context value, once the day
 *  rows are in hand, with where their read stands). */
export interface FlowFocusRoot {
  store: FlowFocusStore;
  events: FocusEvent[];
}

export function useFlowFocusRoot(events: FocusEvent[]): FlowFocusRoot {
  const store = useMemo(() => createFlowFocusStore(), []);
  return useMemo(() => ({ store, events }), [store, events]);
}

export function useFlowFocusValue(
  root: FlowFocusRoot,
  timeline: FlowTimeline | null,
  read?: FlowsRead,
  daysOnly: FlowTimeline | null = null,
): FlowFocusValue {
  const model = useMemo(() => (timeline ? flowModelOf(timeline) : null), [timeline]);
  const days = useMemo(() => (daysOnly ? flowModelOf(daysOnly) : null), [daysOnly]);
  const { store, events } = root;
  return useMemo<FlowFocusValue>(() => ({ store, model, days, events, read }), [store, model, days, events, read]);
}

/** The page's flow-focus store, for a page whose focus value stands only once
 *  its flows are in hand (`value={flows ? flowFocus : null}`: the Liquity V2
 *  and Polaris deposits, the Polaris Floor Loan). Worn around the whole page
 *  from the first render, so the panel can say it is reading and the timeline
 *  holds its Date pill back (ui-jobs 764). */
export const FlowsStoreContext = createContext<FlowFocusStore | null>(null);

/** The store the panel and the timeline's Date pill read: the focus value's,
 *  else the page's FlowsStoreContext. */
export function useFlowsStore(): FlowFocusStore | null {
  const focus = useContext(FlowFocusContext)?.store ?? null;
  const page = useContext(FlowsStoreContext);
  return focus ?? page;
}

/** `useFlowFocusState` over `useFlowsStore()`; null without a store. */
export function useFlowsStoreState<T>(select: (s: FlowFocusState) => T): T | null {
  const store = useFlowsStore();
  const read = () => (store ? select(store.get()) : null);
  return useSyncExternalStore(store ? store.subscribe : NOOP_STORE.subscribe, read, read);
}

/** A Lifetime flows panel's side of the timeline's Date pill (`timelineDates`
 *  in lib/shared/timeline-dates.ts, the steps `flowsPatch`): `waiting` while
 *  it reads the history it draws from, `settled` once it has drawn or found
 *  nothing to draw, and on unmount. */
export function useFlowsWaiting(waiting: boolean): void {
  const store = useFlowsStore();
  const write = (step: "layout" | "effect" | "unmount", w: boolean) => {
    const next = store ? flowsPatch(step, w, store.get().flows) : null;
    if (store && next) store.set({ flows: next });
  };
  useLayoutEffect(() => write("layout", waiting));
  useEffect(() => write("effect", waiting));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => write("unmount", false), [store]);
}

const DAY_S = 86_400;

/** The cut in the address bar: `?to=2025-06-15`, the UTC day whose close it
 *  ends at. On mount a `to` before today restores the cut and freezes the
 *  chart's cursor on its day. A link from before Dates was removed on these
 *  pages carries `from` and `to`; it lands on the cut at `to`, the range's last
 *  day, and `from` goes. After that the param follows the cut: written when
 *  "Sync to chart" moves it, removed with the chip's ×. Other params stay as they are. */
export function useRewindParam(store: FlowFocusStore | null): void {
  useEffect(() => {
    if (!store) return;
    const write = (endTs: number | null) => {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("from");
        if (endTs == null) url.searchParams.delete("to");
        else url.searchParams.set("to", formatUtcDay(endTs));
        const next = `${url.pathname}${url.search}${url.hash}`;
        const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (next !== current) window.history.replaceState(window.history.state, "", next);
      } catch {
        /* non-fatal: the cut stands, it just is not in the link */
      }
    };
    let last: number | null = store.get().rewind?.endTs ?? null;
    try {
      const sp = new URLSearchParams(window.location.search);
      const day = parseUtcDay(sp.get("to"));
      const today = Math.floor(Date.now() / 1000 / DAY_S) * DAY_S;
      if (day != null && day < today && last == null) {
        const endTs = day + DAY_S - 1;
        store.set({
          rewind: { endTs, word: `${shortDate(day)} ${shortDateYear(day)}` },
          restore: { endTs, n: (store.get().restore?.n ?? 0) + 1 },
        });
        last = endTs;
        if (sp.has("from")) write(endTs);
      } else if (sp.has("from") || sp.has("to")) write(last);
    } catch {
      /* a malformed query string restores nothing */
    }
    return store.subscribe(() => {
      const endTs = store.get().rewind?.endTs ?? null;
      if (endTs === last) return;
      last = endTs;
      write(endTs);
    });
  }, [store]);
}

/** "Follows chart" (ui-jobs 305) kept with Display's other preferences.
 *  The sync button beside Display sets the store's `follow`, which the chart and
 *  the timeline read; this hook, mounted inside the Display provider, keeps
 *  the two level: the stored preference into the store on load, a change
 *  into the preference. */
export function useFollowPreference(store: FlowFocusStore | null): void {
  const { followChart, set } = useTimelineDisplay();
  useEffect(() => {
    if (store && store.get().follow !== followChart) store.set({ follow: followChart });
  }, [store, followChart]);
  useEffect(() => {
    if (!store) return;
    let last = store.get().follow;
    return store.subscribe(() => {
      const { follow } = store.get();
      if (follow !== last) {
        last = follow;
        set("followChart", follow);
      }
    });
  }, [store, set]);
}

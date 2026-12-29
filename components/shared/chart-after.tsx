"use client";

// The Chart tab's read of the position right after the selected event. A
// family whose events' Figures come from a read of the account gives the page
// that read (`ReadAfter`), and this asks it for the selected event, or a
// group's last, while the charts show. The charts draw the answer in place of
// the day's close (lifetime-flows-combined.tsx). It asks once the selection
// has stood still, so a drag or quick steps read nothing on the way.

import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import {
  TODAY_CARD,
  useEventPane,
  useEventPaneState,
  type EventPane,
  type PanePlace,
} from "@/components/shared/event-pane";
import { isAt, type AfterRead } from "@/lib/shared/after-event";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** The page asks for nothing at this event, so the day's close stands. */
export const UNASKED = { status: "unasked" } as const;

/** A family's read of the account around an event, the one its Figures make. */
export interface ReadAfter {
  /** The read of `event`, a hook: null while it is under way and for no
   *  event, `UNASKED` where the page does not read this one. The same answer
   *  is the same object. */
  useRead: (event: BaseActivityEvent | null) => AfterRead | typeof UNASKED | null;
  /** The answer is in hand. */
  held: (event: BaseActivityEvent) => boolean;
}
export const ReadAfterContext = createContext<ReadAfter | null>(null);

/** What the selected row holds: its event, or its group's last. */
export interface AfterTarget {
  event: BaseActivityEvent | null;
  /** Reads a group's events, where they are not held yet. */
  ask?: () => void;
  /** Why the last cannot be had. */
  why?: string;
}

const SETTLE_MS = 300;
const READING = { status: "reading" } as const;

interface Props {
  /** The row at a place, by the ids it holds; null where it is no event. */
  find: (events: readonly string[], at: PanePlace) => AfterTarget | null;
}

export function ChartAfterEvent(props: Props) {
  const pane = useEventPane();
  const read = useContext(ReadAfterContext);
  return pane && !pane.still && read ? <Reader {...props} pane={pane} read={read} /> : null;
}

function Reader({ find, pane, read }: Props & { pane: EventPane; read: ReadAfter }) {
  // Over the timeline the charts stand over every tab.
  const shows = useEventPaneState((s) => (s.place === "over" ? s.open : s.tab === "chart"));
  const card = useEventPaneState((s) => s.card);
  const events = useEventPaneState((s) => s.events);
  const at = useEventPaneState((s) => s.at);
  const target = shows && card && card !== TODAY_CARD && at ? find(events, at) : null;
  const key = target ? card : null;
  // A range of dates can cut a group short of its last event.
  const event = target?.event && isAt({ tx: at!.tx, ts: target.event.timestamp, hi: at!.hi }, at) ? target.event : null;
  const held = event != null && read.held(event);
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    if (key == null || held) return setSettled(key);
    const t = window.setTimeout(() => setSettled(key), SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [key, held]);
  const go = key != null && (settled === key || held);
  const got = read.useRead(go ? event : null);
  const ask = go && !event ? target?.ask : undefined;
  const asks = ask != null;
  useEffect(() => {
    if (asks) ask?.();
    // Once for a group; `ask` is made on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asks, key]);
  const why = event ? null : (target?.why ?? null);
  // An event to come, or its answer. A group cut short of its last has neither.
  const waits = event != null || (target != null && target.event == null && target.ask != null);
  const tx = at?.tx ?? null;
  const ts = at?.to ?? 0;
  const hi = at?.hi ?? 0;
  useLayoutEffect(() => {
    const said = why != null ? ({ status: "none", why } as const) : (got ?? (waits ? READING : null));
    pane.set({ after: key != null && said && said.status !== "unasked" ? { tx, ts, hi, read: said } : null });
  }, [pane, key, tx, ts, hi, got, why, waits]);
  useEffect(() => () => pane.set({ after: null }), [pane]);
  return null;
}

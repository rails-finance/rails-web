"use client";

// A long position's list, read by place (lib/shared/timeline-place.ts): it
// opens on the newest rows, and a press on an older date, a link to an event
// or a scroll towards a gap reads the rows there. What the page states of the
// whole history stays on the rows it opened with and their opening balance
// (`record`); the list alone grows.

import { useCallback, useMemo, useRef, useState } from "react";
import { fetchTimelinePlace, placeAnswerOf, type TimelinePlaceResult } from "@/lib/api/fetch-timeline-place";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { GroupedTimelineFields, ServedTimelineRow } from "@/lib/shared/timeline-folder";
import {
  cutAbove,
  gapsIn,
  heldEvents,
  withAnswer,
  type HeldRows,
  type PlaceAsk,
  type PlaceGap,
  type PlaceRow,
} from "@/lib/shared/timeline-place";

/** Rows one read takes on a side. */
const ROWS = 60;
const DAY = 86_400;

export type GapStatus = "idle" | "reading" | "failed";

/** What the timeline draws and asks of a list read by place. */
export interface PlacedTimeline {
  /** Changes when the history does: a group's id holds while it stands. */
  tip: string | null;
  /** Events in the whole history, and in the rows held. */
  total: number;
  held: number;
  /** Each loose event's number in the whole history. */
  numbers: ReadonlyMap<string, number>;
  /** Newest first. */
  gaps: readonly PlaceGap[];
  statusOf: (gap: PlaceGap) => GapStatus;
  subscribe: (heard: () => void) => () => void;
  /** Reads on into a gap from the row at one end of it. */
  readOn: (gap: PlaceGap, from: "newer" | "older") => Promise<boolean>;
  /** Reads the rows round a UTC day's last event, which `gap` can hold. */
  readDay: (gap: PlaceGap, day: number) => Promise<boolean>;
  /** Asks again for what a gap did not answer. */
  retry: (gap: PlaceGap) => Promise<boolean>;
  /** Reads the rows round an event; false where the history has none such. */
  readEvent: (id: string) => Promise<boolean>;
  /** Run just before the rows change, so the page can keep its place. */
  beforeRows: { current: (() => void) | null };
}

const keyOf = (g: PlaceGap) => `${g.lo}-${g.hi}`;
const served = (r: PlaceRow<BaseActivityEvent>): ServedTimelineRow<BaseActivityEvent> =>
  r.kind === "event" ? { kind: "event", event: r.event } : r;
const looseOf = (rows: readonly PlaceRow<BaseActivityEvent>[]) =>
  rows.flatMap((r) => (r.kind === "event" ? [r.event] : []));

/** The rows a page opened on as its grouped answer: those above the block its
 *  opening balance ends at. */
export function groupedOf(seed: TimelinePlaceResult): GroupedTimelineFields & {
  events: BaseActivityEvent[];
  cutoffBlock: number | null;
} {
  const answer = placeAnswerOf(seed);
  const cut = cutAbove(answer.rows);
  const rows = cut ? answer.rows.slice(cut.from) : answer.rows;
  return {
    grouped: true,
    events: looseOf(rows),
    rowPlan: rows.map((r) => (r.kind === "event" ? { kind: "event" } : r)),
    eventsServed: heldEvents({ ...answer, rows }),
    boundBy: null,
    cutoffBlock: cut?.cutoffBlock ?? null,
  };
}

export function usePlacedTimeline({
  seed,
  path,
  params,
}: {
  /** The newest rows, as the server read them; null on a page read whole. */
  seed: TimelinePlaceResult | null;
  path: string;
  params: Record<string, string>;
}): { placed: PlacedTimeline; events: BaseActivityEvent[]; rows: ServedTimelineRow<BaseActivityEvent>[] } | null {
  const [held, setHeld] = useState<HeldRows<BaseActivityEvent> | null>(() => (seed ? placeAnswerOf(seed) : null));
  // What each gap's read is at. A gap is named by its ends, so one that a read
  // narrowed is a new gap, and idle.
  const reads = useRef(new Map<string, { status: GapStatus; ask: PlaceAsk }>());
  const heard = useRef(new Set<() => void>());
  const out = useRef(new Map<string, Promise<boolean>>());
  const beforeRows = useRef<(() => void) | null>(null);
  const paramsKey = JSON.stringify(params);

  const say = useCallback((key: string, status: GapStatus, ask: PlaceAsk) => {
    if (status === "idle") reads.current.delete(key);
    else reads.current.set(key, { status, ask });
    for (const h of heard.current) h();
  }, []);
  const read = useCallback(
    (key: string, ask: PlaceAsk): Promise<boolean> => {
      const go = async () => {
        say(key, "reading", ask);
        try {
          const got = await fetchTimelinePlace(path, JSON.parse(paramsKey) as Record<string, string>, ask);
          if (got) {
            beforeRows.current?.();
            setHeld((was) => (was ? withAnswer(was, got) : was));
          }
          say(key, "idle", ask);
          return got != null;
        } catch (err) {
          console.warn("Timeline rows not read:", err);
          say(key, "failed", ask);
          return false;
        }
      };
      // One read of a gap at a time: another waits for it.
      const before = out.current.get(key);
      const mine = before ? before.then(go) : go();
      out.current.set(key, mine);
      void mine.then(() => out.current.get(key) === mine && out.current.delete(key));
      return mine;
    },
    [path, paramsKey, say],
  );

  const actions = useMemo(
    () => ({
      statusOf: (g: PlaceGap) => reads.current.get(keyOf(g))?.status ?? "idle",
      subscribe: (h: () => void) => {
        heard.current.add(h);
        return () => void heard.current.delete(h);
      },
      // The read opens on the row beside the gap, which says whether the
      // numbers still stand.
      readOn: (g: PlaceGap, from: "newer" | "older") =>
        read(
          keyOf(g),
          from === "newer"
            ? { ordinal: g.hi + 1, older: ROWS, newer: 0 }
            : { ordinal: g.lo - 1, older: 0, newer: ROWS },
        ),
      readDay: (g: PlaceGap, day: number) => read(keyOf(g), { at: (day + 1) * DAY - 1, older: ROWS, newer: ROWS }),
      retry: (g: PlaceGap) => {
        const was = reads.current.get(keyOf(g));
        return was ? read(keyOf(g), was.ask) : Promise.resolve(false);
      },
      readEvent: (id: string) => read(id, { event: id, older: ROWS, newer: ROWS }),
      beforeRows,
    }),
    [read],
  );

  return useMemo(() => {
    if (!held) return null;
    return {
      placed: {
        ...actions,
        tip: held.tip,
        total: held.totalEvents,
        held: heldEvents(held),
        numbers: new Map(held.rows.flatMap((r) => (r.kind === "event" ? [[r.event.id, r.ordinal] as const] : []))),
        gaps: gapsIn(held),
      },
      events: looseOf(held.rows),
      rows: held.rows.map(served),
    };
  }, [held, actions]);
}

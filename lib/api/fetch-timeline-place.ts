// A family's grouped rows round one place in a position's history
// (`/timeline/place`; the rows and their gaps are lib/shared/timeline-place.ts).

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { PlaceAnswer, PlaceAsk, PlaceRow } from "@/lib/shared/timeline-place";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { fromTimelineWire, type WireTimeline } from "@/lib/shared/timeline-wire";
import { fetchPatiently } from "@/lib/api/fetch-patiently";
import { settleFetchMark } from "@/lib/perf/settle-marks";

/** The answer as it travels: the events flat, and what puts them back among
 *  the groups. */
export interface TimelinePlaceResult {
  tip: string | null;
  totalEvents: number;
  events: BaseActivityEvent[];
  plan: ({ kind: "event"; ordinal: number } | { kind: "folder"; folder: ServedFolder })[];
  /** The history's ends, null where the rows reach them. */
  firstAt: number | null;
  lastAt: number | null;
}

export function placeAnswerOf(got: TimelinePlaceResult): PlaceAnswer<BaseActivityEvent> {
  let at = 0;
  const rows = got.plan.flatMap((p): PlaceRow<BaseActivityEvent>[] => {
    if (p.kind === "folder") return [p];
    const event = got.events[at++];
    return event ? [{ ...p, event }] : [];
  });
  const [first, last] = [rows[0], rows[rows.length - 1]];
  return {
    tip: got.tip,
    totalEvents: got.totalEvents,
    rows,
    firstAt: got.firstAt ?? (first?.kind === "event" ? first.event.timestamp : (first?.folder.firstAt ?? null)),
    lastAt: got.lastAt ?? (last?.kind === "event" ? last.event.timestamp : (last?.folder.lastAt ?? null)),
  };
}

/** The history changed while the backend read it: ask again. */
const CHANGED = "HISTORY_CHANGED";
const WAIT_MS = 15_000;

/** The rows round `ask`, or null where the history does not hold its event. */
export async function fetchTimelinePlace(
  path: string,
  params: Record<string, string>,
  ask: PlaceAsk,
  again = true,
): Promise<PlaceAnswer<BaseActivityEvent> | null> {
  const qs = new URLSearchParams(params);
  for (const [k, v] of Object.entries(ask)) qs.set(k, String(v));
  const done = settleFetchMark("timeline-place");
  try {
    const res = await fetchPatiently(() =>
      fetch(`${path}?${qs.toString()}`, { cache: "no-store", signal: AbortSignal.timeout(WAIT_MS) }),
    );
    if (res.ok) {
      const got = (await res.json()) as WireTimeline<TimelinePlaceResult>;
      done(true);
      return placeAnswerOf(fromTimelineWire<TimelinePlaceResult>(got));
    }
    const { code } = ((await res.json().catch(() => null)) ?? {}) as { code?: string };
    done(false);
    if (code === "UNKNOWN_EVENT") return null;
    if (code === CHANGED && again) return fetchTimelinePlace(path, params, ask, false);
    throw new Error(`fetchTimelinePlace failed: ${res.status} ${code ?? res.statusText}`);
  } catch (err) {
    done(false);
    throw err;
  }
}

// A family's grouped rows round one place in a position's history
// (`/timeline/place`; the rows and their gaps are lib/shared/timeline-place.ts).

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { rankRows, type PlaceAnswer, type PlaceAsk, type PlaceRow } from "@/lib/shared/timeline-place";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { fromTimelineWire, type WireTimeline } from "@/lib/shared/timeline-wire";
import { fetchPatiently, laterOf, TRIES } from "@/lib/api/fetch-patiently";
import type { ReadTerms } from "@/lib/shared/waited-read";
import { settleFetchMark } from "@/lib/perf/settle-marks";

/** The answer as it travels: the events flat, and what puts them back among
 *  the groups. */
export interface TimelinePlaceResult {
  tip: string | null;
  totalEvents: number;
  events: BaseActivityEvent[];
  plan: (
    | { kind: "event"; ordinal: number }
    | {
        kind: "folder";
        folder: ServedFolder;
        /** Under a filter: how many of the group match, and the numbers of the
         *  matches carried among the events. */
        matched?: number;
        members?: number[];
        membersCut?: boolean;
      }
  )[];
  /** Under a filter: the events that match, how many are older than these rows,
   *  and the UTC days all of them fall on (absent from an older backend). */
  matching?: { events: number; before: number; days?: number[] };
  /** Where the read asked: the whole history's events by type and assets. */
  counts?: PlaceCount[];
  /** The history's ends, null where the rows reach them. */
  firstAt: number | null;
  lastAt: number | null;
}

/** Events of one type and one set of assets: in the whole history, and in the
 *  dates the read was given. */
export interface PlaceCount {
  action: string;
  assets: string[];
  count: number;
  inSpan: number;
}

/** What a read leaves out. */
export interface PlaceFilter {
  hideActions: string[];
  hideAssets: string[];
  /** Unix seconds, both ends included. */
  dates: [number, number] | null;
}

export const filterParams = (f: PlaceFilter | null): Record<string, string> => ({
  ...(f?.hideActions.length ? { hideActions: f.hideActions.join(",") } : {}),
  ...(f?.hideAssets.length ? { hideAssets: f.hideAssets.join(",") } : {}),
  ...(f?.dates ? { from: String(f.dates[0]), to: String(f.dates[1]) } : {}),
});

export function placeAnswerOf(got: TimelinePlaceResult): PlaceAnswer<BaseActivityEvent> {
  let at = 0;
  const all = got.plan.flatMap((p): PlaceRow<BaseActivityEvent>[] => {
    if (p.kind === "folder") {
      const { kind, folder, matched } = p;
      if (matched == null) return [{ kind, folder }];
      const members = (p.members ?? []).flatMap((ordinal) => {
        const event = got.events[at++];
        return event ? [{ ordinal, event }] : [];
      });
      return [{ kind, folder, matches: { matched, members: members.length === matched ? members : null } }];
    }
    const event = got.events[at++];
    return event ? [{ ...p, event }] : [];
  });
  const rows = got.matching ? rankRows(all, got.matching.before) : all;
  const [first, last] = [rows[0], rows[rows.length - 1]];
  return {
    tip: got.tip,
    totalEvents: got.totalEvents,
    ...(got.matching ? { matching: got.matching.events } : {}),
    ...(got.matching?.days ? { days: got.matching.days } : {}),
    rows,
    firstAt: got.firstAt ?? (first?.kind === "event" ? first.event.timestamp : (first?.folder.firstAt ?? null)),
    lastAt: got.lastAt ?? (last?.kind === "event" ? last.event.timestamp : (last?.folder.lastAt ?? null)),
  };
}

/** The history changed while the backend read it: ask again. */
const CHANGED = "HISTORY_CHANGED";
/** The history is past the length the backend reads by place, by day or under a
 *  filter, so asking again cannot answer. */
export const HISTORY_TOO_LONG = "HISTORY_TOO_LONG";
export class HistoryTooLong extends Error {}

/** The answer as it travels, or null where the history does not hold the event
 *  asked for. */
async function readPlaceWire(
  path: string,
  params: Record<string, string>,
  ask: PlaceAsk,
  { signal, asking }: Partial<ReadTerms> = {},
  again = true,
): Promise<TimelinePlaceResult | null> {
  let left = asking?.tries ?? TRIES;
  const qs = new URLSearchParams(params);
  for (const [k, v] of Object.entries(ask)) qs.set(k, String(v));
  const done = settleFetchMark("timeline-place");
  try {
    const res = await fetchPatiently(() => fetch(`${path}?${qs.toString()}`, { cache: "no-store", signal }), signal, {
      ...asking,
      onAsk: () => (left--, asking?.onAsk?.()),
    });
    if (res.ok) {
      const got = (await res.json()) as WireTimeline<TimelinePlaceResult>;
      done(true);
      return fromTimelineWire<TimelinePlaceResult>(got);
    }
    const later = laterOf(res);
    if (later) throw later;
    const { code } = ((await res.json().catch(() => null)) ?? {}) as { code?: string };
    done(false);
    if (code === "UNKNOWN_EVENT") return null;
    if (code === CHANGED && again && left > 0)
      return await readPlaceWire(path, params, ask, { signal, asking: { ...asking, tries: left } }, false);
    if (code === HISTORY_TOO_LONG) throw new HistoryTooLong("fetchTimelinePlace: the history is too long");
    throw new Error(`fetchTimelinePlace failed: ${res.status} ${code ?? res.statusText}`);
  } catch (err) {
    done(false);
    throw err;
  }
}

/** The rows round `ask` that `filter` admits, or null where the history does
 *  not hold its event. An answer to a filter with no `matching` is from a
 *  backend that knows none, and its rows are unfiltered. */
export async function fetchTimelinePlace(
  path: string,
  params: Record<string, string>,
  ask: PlaceAsk,
  filter: PlaceFilter | null = null,
  terms?: Partial<ReadTerms>,
): Promise<PlaceAnswer<BaseActivityEvent> | null> {
  const asked = filter ? { ...params, ...filterParams(filter), days: "1" } : params;
  const got = await readPlaceWire(path, asked, ask, terms);
  return got && placeAnswerOf(got);
}

/** The whole history's counts, with those in `dates` beside them; null from a
 *  backend that has none, or for a history too long for it. */
export async function fetchPlaceCounts(
  path: string,
  params: Record<string, string>,
  dates: [number, number] | null,
  terms?: Partial<ReadTerms>,
): Promise<PlaceCount[] | null> {
  const filter = { hideActions: [], hideAssets: [], dates };
  const ask = { ordinal: 1, older: 0, newer: 0 };
  const got = await readPlaceWire(path, { ...params, ...filterParams(filter), counts: "1" }, ask, terms).catch(
    (err) => {
      if (err instanceof HistoryTooLong) return null;
      throw err;
    },
  );
  return got?.counts ?? null;
}

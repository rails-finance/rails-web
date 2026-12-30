// A made-up history read by place, answered from its events in the page: what
// the backend's `/timeline/place` answers, for a sample too long to open whole
// (`?fixture=long`). It makes no request.

import type { PlaceReader } from "@/hooks/usePlacedTimeline";
import { placeAnswerOf, type PlaceCount, type PlaceFilter } from "@/lib/api/fetch-timeline-place";
import type { OpeningPlace } from "@/lib/shared/timeline-place-load";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { actionHidden, getEventActionKey, getEventAssetKeys } from "@/lib/shared/event-filter-helpers";
import { cutAbove, rankRows, type PlaceAnswer, type PlaceAsk, type PlaceRow } from "@/lib/shared/timeline-place";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

const DAY = 86_400;

/** The rows round `ask` that `filter` admits; `life` ascending. */
export function placeOfEvents<E extends BaseActivityEvent>(
  life: readonly E[],
  ask: PlaceAsk,
  filter: PlaceFilter | null,
): PlaceAnswer<E> | null {
  const hidden = new Set(filter?.hideActions);
  const assets = new Set(filter?.hideAssets);
  const [from, to] = filter?.dates ?? [-Infinity, Infinity];
  const all = life.flatMap((event, i): PlaceRow<E>[] => {
    const of = getEventAssetKeys(event);
    const out =
      actionHidden(event, hidden) ||
      (of.length > 0 && of.every((a) => assets.has(a))) ||
      event.timestamp < from ||
      event.timestamp > to;
    return out ? [] : [{ kind: "event", ordinal: i + 1, event }];
  });
  const ranked = filter ? rankRows(all, 0) : all;
  const is = (r: PlaceRow<E>) => r.kind === "event" && "event" in ask && r.event.id === ask.event;
  const past = (r: PlaceRow<E>) =>
    r.kind === "event" && ("at" in ask ? r.event.timestamp > ask.at : "ordinal" in ask && r.ordinal > ask.ordinal);
  const found = "event" in ask ? ranked.findIndex(is) + 1 : ranked.findIndex(past);
  if ("event" in ask && found === 0) return null;
  const at = found < 0 ? ranked.length : found;
  return {
    tip: "made-up",
    totalEvents: life.length,
    ...(filter
      ? {
          matching: ranked.length,
          days: [...new Set(ranked.flatMap((r) => (r.kind === "event" ? [Math.floor(r.event.timestamp / DAY)] : [])))],
        }
      : {}),
    rows: ranked.slice(Math.max(at - Math.max(ask.older, 1), 0), at + ask.newer),
    firstAt: life[0]?.timestamp ?? null,
    lastAt: life.at(-1)?.timestamp ?? null,
  };
}

/** The history's events by type and assets, with those in `dates` beside. */
export function countsOfEvents(life: readonly BaseActivityEvent[], dates: [number, number] | null): PlaceCount[] {
  const out = new Map<string, PlaceCount>();
  for (const e of life) {
    const [action, assets] = [getEventActionKey(e), getEventAssetKeys(e)];
    const name = `${action} ${assets.join()}`;
    const c = out.get(name) ?? { action, assets, count: 0, inSpan: 0 };
    c.count++;
    if (!dates || (e.timestamp >= dates[0] && e.timestamp <= dates[1])) c.inSpan++;
    out.set(name, c);
  }
  return [...out.values()];
}

const ANSWER_MS = 600;

/** The newest `rows` of a made-up history, as a page that opens by place reads
 *  them, and the opening balance of what is below. */
export function openingOfEvents<E extends BaseActivityEvent>(
  life: readonly E[],
  rows: number,
  flows: (below: readonly E[]) => TimelineOpeningBalance["flows"],
): { place: OpeningPlace; cutoffBlock: number | null; opening: TimelineOpeningBalance | null } {
  const events = life.slice(-rows);
  const first = life.length - events.length + 1;
  const place = {
    tip: "made-up",
    totalEvents: life.length,
    events,
    plan: events.map((_, i) => ({ kind: "event" as const, ordinal: first + i })),
    firstAt: life[0]?.timestamp ?? null,
    lastAt: null,
  };
  const cutoffBlock = cutAbove(placeAnswerOf(place).rows)?.cutoffBlock ?? null;
  if (cutoffBlock == null) return { place: { ...place, cutoffBlock }, cutoffBlock, opening: null };
  const below = life.filter((e) => e.blockNumber < cutoffBlock);
  const tally = (keysOf: (e: E) => string[]) => {
    const counts = new Map<string, number>();
    for (const e of below) for (const key of keysOf(e)) counts.set(key, (counts.get(key) ?? 0) + 1);
    return [...counts].map(([key, count]) => ({ key, count }));
  };
  return {
    place: { ...place, cutoffBlock },
    cutoffBlock,
    opening: {
      cutoffBlock,
      totalEvents: below.length,
      firstTimestamp: below[0]?.timestamp ?? null,
      lastTimestamp: below.at(-1)?.timestamp ?? null,
      firstBlock: below[0]?.blockNumber ?? null,
      lastBlock: below.at(-1)?.blockNumber ?? null,
      byAction: tally((e) => [getEventActionKey(e)]),
      byDay: tally((e) => [String(Math.floor(e.timestamp / DAY) * DAY)]),
      byAsset: tally(getEventAssetKeys),
      actors: null,
      flows: flows(below),
      omitted: [{ field: "actors", why: "This made-up history does not count who sent each event." }],
    },
  };
}

/** Answers a page's place reads from a made-up history, as long after as a read
 *  takes. */
export function readerOfEvents(life: readonly BaseActivityEvent[]): PlaceReader {
  const wait = (signal?: AbortSignal) =>
    new Promise<void>((go, stop) => {
      const t = setTimeout(go, ANSWER_MS);
      signal?.addEventListener("abort", () => (clearTimeout(t), stop(signal.reason)));
    });
  return {
    place: (_path, _params, ask, filter = null, terms) =>
      wait(terms?.signal).then(() => placeOfEvents(life, ask, filter)),
    counts: async (_path, _params, dates) => countsOfEvents(life, dates),
  };
}

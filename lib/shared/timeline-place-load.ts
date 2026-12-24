// A position page's opening rows by place, read in the render: the newest rows
// of the whole history's grouping, or the rows round one event. SERVER-ONLY. A
// family gives its place read; the backend's answers to it are remembered per
// family. The shape and the rows are lib/shared/timeline-place.ts.

import { HISTORY_TOO_LONG, placeAnswerOf, type TimelinePlaceResult } from "@/lib/api/fetch-timeline-place";
import type { SsrHop } from "@/lib/shared/listing-ssr";
import { answerTimeline, type ProxyAnswer } from "@/lib/shared/proxy-answer";
import { cutAbove, firstOf } from "@/lib/shared/timeline-place";
import { withReadDeadline } from "@/lib/sources/chain/read-scope";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

/** Rows a page opens on. */
const OPENING_ROWS = 60;
/** Rows an event's page holds either side of its event. */
const EVENT_ROWS = 5;
/** How long a read beside the page's opening may take. It is half the page's
 *  budget (position-tail-page-data.ts), so the older read still fits after it. */
export const OPENING_READ_MS = 4000;
/** How long a backend found without a route is not asked for it. */
export const NO_ROUTE_MS = 10 * 60_000;

/** The opening rows, and the block the opening balance ends at. */
export type OpeningPlace = TimelinePlaceResult & { cutoffBlock: number | null };

/** A family's place reads for its pages. Each answers "too long" where the
 *  history is past the backend's bound, or null where the backend does not
 *  answer: it has no such route, the history does not hold the event, or the
 *  read failed. */
export function placeLoader(o: {
  /** The loader's name in the log. */
  label: string;
  /** The read's name in a thrown error. */
  what: string;
  read: (sp: URLSearchParams, hop: SsrHop) => Promise<ProxyAnswer<unknown>>;
}) {
  let noPlaceUntil = 0;

  async function readPlace(
    wallet: string,
    hop: SsrHop,
    ask: Record<string, string>,
  ): Promise<TimelinePlaceResult | "too long" | null> {
    if (Date.now() < noPlaceUntil) return null;
    try {
      const answer = await withReadDeadline(
        OPENING_READ_MS,
        () => o.read(new URLSearchParams({ wallet, ...ask }), hop),
        () => {
          throw new Error(`no answer in ${OPENING_READ_MS} ms`);
        },
      );
      if (answer.ok) return answerTimeline<TimelinePlaceResult>(answer, o.what);
      if (answer.body.code === HISTORY_TOO_LONG) return "too long";
      // A 404 with a code is the route's own: the event is not in the history.
      if (answer.status === 404 && !answer.body.code) noPlaceUntil = Date.now() + NO_ROUTE_MS;
    } catch (err) {
      console.error(`${o.label}: the place read failed`, err);
    }
    return null;
  }

  /** The page's opening rows by place; without them the page reads its newest
   *  rows the older way. */
  async function readOpening(wallet: string, hop: SsrHop): Promise<OpeningPlace | "too long" | null> {
    const at = String(Math.floor(Date.now() / 1000));
    const place = await readPlace(wallet, hop, { at, older: String(OPENING_ROWS), newer: "0" });
    if (!place || place === "too long") return place;
    const { rows, totalEvents } = placeAnswerOf(place);
    const cut = cutAbove(rows);
    // Older events and no block to divide them at: no opening balance can
    // state them.
    if (!cut && rows.length > 0 && firstOf(rows[0]) > 1) return null;
    if (!cut && rows.length === 0 && totalEvents > 0) return null;
    return { ...place, cutoffBlock: cut?.cutoffBlock ?? null };
  }

  /** The rows round one event. */
  async function readRoundEvent(wallet: string, hop: SsrHop, eventId: string): Promise<TimelinePlaceResult | null> {
    const rows = String(EVENT_ROWS);
    const got = await readPlace(wallet, hop, { event: eventId, older: rows, newer: rows });
    return got === "too long" ? null : got;
  }

  return { readOpening, readRoundEvent };
}

/** What an event's page opens on: `tail`, the newest rows, and where they do
 *  not hold the event, the rows `round` it as `place`. */
export async function withEventPlace<T extends { events: BaseActivityEvent[] | null | undefined }>(
  tail: T,
  eventId: string,
  hop: SsrHop | null,
  round: (hop: SsrHop) => Promise<TimelinePlaceResult | null>,
) {
  // Newest rows that did not arrive say nothing about the event.
  if (!hop || !tail.events || tail.events.some((e) => e.id === eventId))
    return { ...tail, event: eventIn(tail.events, eventId) };
  const place = await round(hop);
  return { ...tail, place, event: eventIn(place?.events, eventId) };
}

/** The event, and the rows it was found among. */
function eventIn(events: BaseActivityEvent[] | null | undefined, id: string) {
  const event = events?.find((e) => e.id === id);
  return event && events ? { event, events } : null;
}

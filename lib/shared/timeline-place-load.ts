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

/** The query that names one history: its wallet, and its market where the
 *  family has several. */
type LifeKey = Record<string, string>;

/** A family's place reads for its pages. Each answers "too long" where the
 *  history is past the backend's bound, "failed" where the read did, or null
 *  where the backend has no such route or the history does not hold the event. */
export function placeLoader(o: {
  /** The loader's name in the log. */
  label: string;
  /** The read's name in a thrown error. */
  what: string;
  read: (sp: URLSearchParams, hop: SsrHop) => Promise<ProxyAnswer<unknown>>;
}) {
  let noPlaceUntil = 0;

  async function readPlace(
    life: LifeKey,
    hop: SsrHop,
    ask: Record<string, string>,
  ): Promise<TimelinePlaceResult | "too long" | "failed" | null> {
    if (Date.now() < noPlaceUntil) return null;
    try {
      const answer = await withReadDeadline(
        OPENING_READ_MS,
        () => o.read(new URLSearchParams({ ...life, ...ask }), hop),
        () => {
          throw new Error(`no answer in ${OPENING_READ_MS} ms`);
        },
      );
      if (answer.ok) return answerTimeline<TimelinePlaceResult>(answer, o.what);
      if (answer.body.code === HISTORY_TOO_LONG) return "too long";
      // A 404 with a code is the route's own: the event is not in the history.
      if (answer.status === 404) {
        if (!answer.body.code) noPlaceUntil = Date.now() + NO_ROUTE_MS;
        return null;
      }
    } catch (err) {
      console.error(`${o.label}: the place read failed`, err);
    }
    return "failed";
  }

  /** The page's opening rows by place; without them the page reads its newest
   *  rows the older way. */
  async function readOpening(life: LifeKey, hop: SsrHop): Promise<OpeningPlace | "too long" | null> {
    const at = String(Math.floor(Date.now() / 1000));
    const place = await readPlace(life, hop, { at, older: String(OPENING_ROWS), newer: "0" });
    if (place === "failed") return null;
    if (!place || place === "too long") return place;
    const { rows, totalEvents } = placeAnswerOf(place);
    const cut = cutAbove(rows);
    // Older events and no block to divide them at: no opening balance can
    // state them.
    if (!cut && rows.length > 0 && firstOf(rows[0]) > 1) return null;
    if (!cut && rows.length === 0 && totalEvents > 0) return null;
    return { ...place, cutoffBlock: cut?.cutoffBlock ?? null };
  }

  /** The rows round one event, with its whole transaction. */
  async function readRoundEvent(
    life: LifeKey,
    hop: SsrHop,
    eventId: string,
  ): Promise<TimelinePlaceResult | "too long" | "failed" | null> {
    const round = (rows: number) => readPlace(life, hop, { event: eventId, older: String(rows), newer: String(rows) });
    const got = await round(EVENT_ROWS);
    if (!got || typeof got === "string" || !cutsTransaction(got, eventId)) return got;
    const more = await round(OPENING_ROWS);
    return more && typeof more !== "string" ? more : got;
  }

  return { readOpening, readRoundEvent };
}

/** The event's transaction reaches one end of the rows, and the history goes on
 *  past it. */
function cutsTransaction(got: TimelinePlaceResult, eventId: string): boolean {
  const tx = got.events.find((e) => e.id === eventId)?.txHash;
  if (tx == null) return false;
  const { rows, totalEvents } = placeAnswerOf(got);
  const [first, last] = [rows[0], rows[rows.length - 1]];
  return (
    (first.kind === "event" && first.event.txHash === tx && first.ordinal > 1) ||
    (last.kind === "event" && last.event.txHash === tx && last.ordinal < totalEvents)
  );
}

/** What an event's page opens on: `tail`, the newest rows, and where they do
 *  not hold the event, the rows `round` it as `place`. `eventFailed`: those were
 *  asked for and not read. `tooLong`: they were refused, the history being too
 *  long. */
export async function withEventPlace<T extends { events: BaseActivityEvent[] | null | undefined; tooLong: boolean }>(
  tail: T,
  eventId: string,
  hop: SsrHop | null,
  round: (hop: SsrHop) => Promise<TimelinePlaceResult | "too long" | "failed" | null>,
  is?: (e: BaseActivityEvent) => boolean,
) {
  // Newest rows that did not arrive say nothing about the event.
  if (!hop || !tail.events || eventIn(tail.events, eventId, is))
    return { ...tail, event: eventIn(tail.events, eventId, is), eventFailed: false };
  const got = await round(hop);
  const place = typeof got === "string" ? null : got;
  return {
    ...tail,
    place,
    tooLong: tail.tooLong || got === "too long",
    event: eventIn(place?.events, eventId, is),
    eventFailed: got === "failed",
  };
}

/** The event, and the rows it was found among. `is`: another way an event
 *  answers to the id. */
export function eventIn(
  events: BaseActivityEvent[] | null | undefined,
  id: string,
  is: (e: BaseActivityEvent) => boolean = () => false,
) {
  const event = events?.find((e) => e.id === id) ?? events?.find(is);
  return event && events ? { event, events } : null;
}

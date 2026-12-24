// Compound V2's position tail, read server-side. SERVER-ONLY — imported only
// from the position page's server component. The shape and the failure rules
// live in lib/shared/position-tail-page-data.ts.
//
// The live Comptroller read stays a client-side second wave: the risk surfaces
// it feeds simply stay unrendered when it fails, which is not a reason to make
// the document wait for a chain round trip.
//
// The three reads go to the BOX and run the proxy routes' shaping here, in the
// render (lib/compound-v2/proxy-reads.ts), in place of a fetch of each route.

import { cache } from "react";
import { loadPositionTail } from "@/lib/shared/position-tail-page-data";
import { boxOnlyHop, type SsrHop } from "@/lib/shared/listing-ssr";
import { answerBody, answerEnvelope, answerTimeline } from "@/lib/shared/proxy-answer";
import type { CompoundV2PositionsResult } from "@/lib/api/fetch-compound-v2-positions";
import type { CompoundV2GroupedTimelineResult } from "@/lib/api/fetch-compound-v2-timeline";
import type { CompoundV2TimelineResult } from "@/lib/sources/api/compound-v2-timeline";
import {
  readCompoundV2Days,
  readCompoundV2OpeningBalance,
  readCompoundV2Place,
  readCompoundV2Positions,
  readCompoundV2Timeline,
} from "@/lib/compound-v2/proxy-reads";
import { HISTORY_TOO_LONG, placeAnswerOf, type TimelinePlaceResult } from "@/lib/api/fetch-timeline-place";
import type { CompoundV2Days } from "@/lib/compound-v2/flow-days";
import { cutAbove } from "@/lib/shared/timeline-place";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";

/** The newest rows of the whole history's grouping, and the block the opening
 *  balance ends at. */
type PlacedTail = TimelinePlaceResult & { cutoffBlock: number | null; days: CompoundV2Days | null };

/** Rows the page opens on. */
const OPENING_ROWS = 60;
/** How long a backend found without the place route is not asked for it. */
const NO_PLACE_MS = 10 * 60_000;
let noPlaceUntil = 0;

/** One place read; "too long" where the history is past the backend's bound, or
 *  null where the backend does not answer: it has no such route, the history
 *  does not hold the event, or the read failed. */
async function readPlace(
  wallet: string,
  hop: SsrHop,
  ask: Record<string, string>,
): Promise<TimelinePlaceResult | "too long" | null> {
  if (Date.now() < noPlaceUntil) return null;
  try {
    const answer = await readCompoundV2Place(new URLSearchParams({ wallet, ...ask }), hop);
    if (answer.ok) return answerTimeline<TimelinePlaceResult>(answer, "readCompoundV2Place");
    if (answer.body.code === HISTORY_TOO_LONG) return "too long";
    // A 404 with a code is the route's own: the event is not in the history.
    if (answer.status === 404 && !answer.body.code) noPlaceUntil = Date.now() + NO_PLACE_MS;
  } catch (err) {
    console.error("compound-v2-position-page-data: the place read failed", err);
  }
  return null;
}

let noDaysUntil = 0;

/** The account's days with events, or null where the backend does not answer:
 *  the scrubber then waits for the whole history. */
async function readDays(wallet: string, hop: SsrHop): Promise<CompoundV2Days | null> {
  if (Date.now() < noDaysUntil) return null;
  try {
    const answer = await readCompoundV2Days(wallet, hop);
    if (answer.ok) return answer.body;
    if (answer.status === 404) noDaysUntil = Date.now() + NO_PLACE_MS;
  } catch (err) {
    console.error("compound-v2-position-page-data: the days read failed", err);
  }
  return null;
}

/** The page's opening rows by place; without them the page reads its newest
 *  rows the older way. */
async function readOpeningPlace(wallet: string, hop: SsrHop): Promise<PlacedTail | "too long" | null> {
  const at = String(Math.floor(Date.now() / 1000));
  const [place, days] = await Promise.all([
    readPlace(wallet, hop, { at, older: String(OPENING_ROWS), newer: "0" }),
    readDays(wallet, hop),
  ]);
  if (!place || place === "too long") return place;
  const { rows, totalEvents } = placeAnswerOf(place);
  const cut = cutAbove(rows);
  // Older events and no block to divide them at: no opening balance can
  // state them.
  if (!cut && rows.length > 0 && rows[0].kind === "folder" && rows[0].folder.ordinalFirst > 1) return null;
  if (!cut && rows.length === 0 && totalEvents > 0) return null;
  // Rows that reach the first event are the history: the page replays them.
  return { ...place, cutoffBlock: cut?.cutoffBlock ?? null, days: place.firstAt == null ? null : days };
}

/**
 * ONE timeline read, whichever shape the URL asked for — the SparkLend and
 * Aave V3 loaders' rule: the grouped answer REPLACES the flat window, and
 * `grouped` is a boolean because `cache()` keys on argument identity. It
 * defaults to FALSE for the callers that omit it, the opengraph images and the
 * event page, which name ONE event and need it findable by id; a grouped
 * answer carries only the ungrouped events. The page passes the URL's answer.
 * "place" is the grouped answer read by place where the backend can: the
 * position page's, whose list grows from it.
 */
export const loadCompoundV2PositionTail = cache(async (wallet: string, shape: boolean | "place" = false) => {
  const grouped = shape !== false;
  let tooLong = false;
  const tail = await loadPositionTail<
    CompoundV2PositionsResult,
    CompoundV2TimelineResult | CompoundV2GroupedTimelineResult | PlacedTail
  >({
    label: "compound-v2",
    readPositions: async (baseUrl, headers) =>
      answerEnvelope(
        await readCompoundV2Positions(new URLSearchParams({ wallet, limit: "1" }), { baseUrl, headers }),
        "readCompoundV2Positions",
        1,
      ),
    readTimeline: async (baseUrl, headers) => {
      const placed = shape === "place" ? await readOpeningPlace(wallet, { baseUrl, headers }) : null;
      tooLong = placed === "too long";
      if (placed && placed !== "too long") return placed;
      return answerTimeline<CompoundV2TimelineResult | CompoundV2GroupedTimelineResult>(
        await readCompoundV2Timeline(
          new URLSearchParams(grouped ? { wallet, group: "1" } : { wallet, recent: String(TIMELINE_WINDOW_ROWS) }),
          { baseUrl, headers },
        ),
        "readCompoundV2Timeline",
      );
    },
    readOpening: async (baseUrl, cutoffBlock, headers) =>
      answerBody(
        await readCompoundV2OpeningBalance(new URLSearchParams({ wallet, cutoffBlock: String(cutoffBlock) }), {
          baseUrl,
          headers,
        }),
        "readCompoundV2OpeningBalance",
      ) as TimelineOpeningBalance,
    hop: boxOnlyHop,
  });
  return {
    ...tail,
    /** The timeline is the newest rows alone, because the history is too long
     *  for the backend to read by place. */
    tooLong,
    position: tail.positions?.data[0] ?? null,
    place: tail.timeline && "plan" in tail.timeline ? tail.timeline : null,
    days: tail.timeline && "days" in tail.timeline ? tail.timeline.days : null,
    // The flag alone does not prove a grouped answer arrived.
    grouped: tail.timeline && "grouped" in tail.timeline ? tail.timeline : null,
  };
});

/** Rows an event's page holds either side of its event. */
const EVENT_ROWS = 5;

/** What an event's page opens on: the newest rows, and where they do not hold
 *  the event, the rows round it as `place`. */
export const loadCompoundV2EventTail = cache(async (wallet: string, grouped: boolean, eventId: string) => {
  const tail = await loadCompoundV2PositionTail(wallet, grouped);
  const hop = await boxOnlyHop();
  // Newest rows that did not arrive say nothing about the event.
  if (!hop || !tail.events || tail.events.some((e) => e.id === eventId))
    return { ...tail, event: eventIn(tail.events, eventId) };
  const rows = String(EVENT_ROWS);
  const got = await readPlace(wallet, hop, { event: eventId, older: rows, newer: rows });
  const place = got === "too long" ? null : got;
  return { ...tail, place, event: eventIn(place?.events, eventId) };
});

/** The event, and the rows it was found among. */
function eventIn(events: BaseActivityEvent[] | null | undefined, id: string) {
  const event = events?.find((e) => e.id === id);
  return event && events ? { event, events } : null;
}

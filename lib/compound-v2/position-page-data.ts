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
import {
  NO_ROUTE_MS,
  OPENING_READ_MS,
  placeLoader,
  eventIn,
  withEventPlace,
  type OpeningPlace,
} from "@/lib/shared/timeline-place-load";
import { withReadDeadline } from "@/lib/sources/chain/read-scope";
import { compoundV2LifeOf, type CompoundV2Days, type CompoundV2Life } from "@/lib/compound-v2/flow-days";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";

type PlacedTail = OpeningPlace & { days: CompoundV2Days | null; life?: CompoundV2Life | null };

const places = placeLoader({
  label: "compound-v2-position-page-data",
  what: "readCompoundV2Place",
  read: readCompoundV2Place,
});

let noDaysUntil = 0;

/** The account's days with events, or null where the backend does not answer:
 *  the scrubber then waits for the whole history. */
async function readDays(wallet: string, hop: SsrHop): Promise<CompoundV2Days | null> {
  if (Date.now() < noDaysUntil) return null;
  try {
    const answer = await withReadDeadline(
      OPENING_READ_MS,
      () => readCompoundV2Days(wallet, hop),
      () => {
        throw new Error(`no answer in ${OPENING_READ_MS} ms`);
      },
    );
    if (answer.ok) return answer.body;
    if (answer.status === 404) noDaysUntil = Date.now() + NO_ROUTE_MS;
  } catch (err) {
    console.error("compound-v2-position-page-data: the days read failed", err);
  }
  return null;
}

/** The page's opening rows by place, with the account's days beside them. */
async function readOpeningPlace(wallet: string, hop: SsrHop): Promise<PlacedTail | "too long" | null> {
  const [place, days] = await Promise.all([places.readOpening({ wallet }, hop), readDays(wallet, hop)]);
  if (!place || place === "too long") return place;
  // Rows that reach the first event are the history: the page replays them.
  return { ...place, days: place.firstAt == null ? null : days };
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
export const loadCompoundV2PositionTail = cache((wallet: string, shape: boolean | "place" = false) =>
  readTail(wallet, shape !== false, shape === "place" ? (hop) => readOpeningPlace(wallet, hop) : null),
);

/** `readPlaced`: the timeline by place, tried before the older read. */
async function readTail(
  wallet: string,
  grouped: boolean,
  readPlaced: ((hop: SsrHop) => Promise<PlacedTail | "too long" | null>) | null,
) {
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
      const placed = readPlaced ? await readPlaced({ baseUrl, headers }) : null;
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
    life: tail.timeline && "life" in tail.timeline ? (tail.timeline.life ?? null) : null,
  };
}

/** The rows round an event: one read a request, whoever asks. */
const readRound = cache(async (wallet: string, eventId: string) => {
  const hop = await boxOnlyHop();
  return hop ? places.readRoundEvent({ wallet }, hop, eventId) : null;
});

/** What an event's page opens on: the rows round the event, with what its
 *  figures need of the life; where they are not read by place, the newest rows.
 *  A page that names no folders (`?folders=0`) reads the newest rows first. */
export const loadCompoundV2EventTail = cache(async (wallet: string, grouped: boolean, eventId: string) => {
  if (!grouped) {
    const tail = await loadCompoundV2PositionTail(wallet, false);
    return withEventPlace(tail, eventId, await boxOnlyHop(), () => readRound(wallet, eventId));
  }
  let failed = false;
  const tail = await readTail(wallet, true, async (hop) => {
    const [place, days] = await Promise.all([readRound(wallet, eventId), readDays(wallet, hop)]);
    failed = place === "failed";
    if (place === "too long") return place;
    if (!place || place === "failed") return null;
    return { ...place, cutoffBlock: null, days: null, life: days && compoundV2LifeOf(days) };
  });
  const event = eventIn(tail.events, eventId);
  return { ...tail, event, eventFailed: failed && !event };
});

/** One event for its share card, by the smallest read that holds it. */
export async function loadCompoundV2Event(wallet: string, eventId: string): Promise<BaseActivityEvent | null> {
  const place = await readRound(wallet, eventId);
  const found = place && typeof place !== "string" ? eventIn(place.events, eventId) : null;
  // A grouped event is not among them.
  return (found ?? (await loadCompoundV2EventTail(wallet, false, eventId)).event)?.event ?? null;
}
